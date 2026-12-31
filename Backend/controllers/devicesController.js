const crypto = require("crypto");
const mongoose = require("mongoose");
const DeviceToken = require("../models/DeviceTokenModel");
const {
  ensureFcmDiagnostics,
  getLastPushAttempt,
  hasUserForegroundDevice,
  isDeviceForeground,
  sendFcmTestPush,
} = require("../utils/notificationService");
const {
  listAuthorizedChatUsers,
  UNKNOWN_MEMBER_LABEL,
} = require("../utils/hrmsIdentityResolver");

function hashUserId(uid) {
  return crypto
    .createHash("sha256")
    .update(String(uid || ""))
    .digest("hex")
    .slice(0, 6);
}

function expandUserIds(ids) {
  const out = [];
  const seen = new Set();
  for (const raw of ids || []) {
    const s = String(raw || "").trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (mongoose.isValidObjectId(s)) {
      out.push(new mongoose.Types.ObjectId(s));
    }
  }
  return out;
}

const lastTestByUser = new Map(); // userId -> { at, sent, failed, errorCodes }

const DEFAULT_PREFS = {
  messages: true,
  calls: true,
  showPreview: true,
};

const DEFAULT_CAPABILITIES = {
  dataMessages: false,
  callUi: false,
};

function extractCapabilities(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  if (typeof raw.dataMessages === "boolean") {
    out.dataMessages = raw.dataMessages;
  }
  if (typeof raw.callUi === "boolean") {
    out.callUi = raw.callUi;
  }
  return out;
}

function cleanStr(val, maxLen = 256) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

const registerDevice = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    const organizationId = String(req.identity?.orgId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const token = cleanStr(req.body?.token, 512);
    const deviceId = cleanStr(req.body?.deviceId, 128);
    const platform = cleanStr(req.body?.platform || "android", 20).toLowerCase();
    const appVersion = cleanStr(req.body?.appVersion || "", 40);

    if (!token || token.length < 10) {
      return res.status(400).json({ status: false, msg: "Valid token is required" });
    }
    if (!deviceId) {
      return res.status(400).json({ status: false, msg: "deviceId is required" });
    }
    if (platform !== "android") {
      return res.status(400).json({ status: false, msg: "Unsupported platform" });
    }

    const caps = extractCapabilities(req.body?.capabilities);
    const setFields = {
      organizationId,
      userId,
      token,
      platform: "android",
      deviceId,
      appVersion,
      lastSeenAt: new Date(),
    };
    const setOnInsertFields = {
      prefs: { ...DEFAULT_PREFS },
    };
    if (caps.dataMessages !== undefined) {
      setFields["capabilities.dataMessages"] = caps.dataMessages;
    } else {
      setOnInsertFields["capabilities.dataMessages"] = DEFAULT_CAPABILITIES.dataMessages;
    }
    if (caps.callUi !== undefined) {
      setFields["capabilities.callUi"] = caps.callUi;
    } else {
      setOnInsertFields["capabilities.callUi"] = DEFAULT_CAPABILITIES.callUi;
    }

    await DeviceToken.deleteMany({
      $or: [
        { token, userId: { $ne: userId } },
        { deviceId, userId: { $ne: userId } },
      ],
    });

    const doc = await DeviceToken.findOneAndUpdate(
      { token },
      {
        $set: setFields,
        $setOnInsert: setOnInsertFields,
      },
      { upsert: true, new: true }
    ).lean();

    console.log(`[push] register user=${hashUserId(userId)} ok`);

    return res.status(200).json({
      status: true,
      deviceId: doc.deviceId,
      prefs: doc.prefs || DEFAULT_PREFS,
      capabilities: {
        dataMessages: Boolean(doc.capabilities?.dataMessages),
        callUi: Boolean(doc.capabilities?.callUi),
      },
    });
  } catch (err) {
    console.error("registerDevice error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to register device" });
  }
};

const unregisterDevice = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const token = cleanStr(req.body?.token, 512);
    if (!token) {
      return res.status(400).json({ status: false, msg: "token is required" });
    }

    await DeviceToken.deleteOne({ token, userId });
    return res.status(200).json({ status: true });
  } catch (err) {
    console.error("unregisterDevice error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to unregister device" });
  }
};

const getDevicePrefs = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const deviceId = cleanStr(req.query?.deviceId, 128);
    if (!deviceId) {
      return res.status(400).json({ status: false, msg: "deviceId is required" });
    }

    const doc = await DeviceToken.findOne({ userId, deviceId })
      .select("prefs")
      .lean();

    return res.status(200).json({
      status: true,
      prefs: doc?.prefs || DEFAULT_PREFS,
    });
  } catch (err) {
    console.error("getDevicePrefs error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load preferences" });
  }
};

const updateDevicePrefs = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const deviceId = cleanStr(req.body?.deviceId, 128);
    const rawPrefs = req.body?.prefs;
    if (!deviceId || !rawPrefs || typeof rawPrefs !== "object") {
      return res.status(400).json({ status: false, msg: "deviceId and prefs are required" });
    }

    const update = {};
    for (const key of ["messages", "calls", "showPreview"]) {
      if (rawPrefs[key] !== undefined) {
        if (typeof rawPrefs[key] !== "boolean") {
          return res.status(400).json({
            status: false,
            msg: `prefs.${key} must be a boolean`,
          });
        }
        update[`prefs.${key}`] = rawPrefs[key];
      }
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ status: false, msg: "No valid preference fields provided" });
    }

    const updated = await DeviceToken.findOneAndUpdate(
      { userId, deviceId },
      { $set: update },
      { new: true }
    )
      .select("prefs")
      .lean();

    if (!updated) {
      return res.status(404).json({ status: false, msg: "Device not found" });
    }

    return res.status(200).json({
      status: true,
      prefs: updated.prefs || DEFAULT_PREFS,
    });
  } catch (err) {
    console.error("updateDevicePrefs error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to update preferences" });
  }
};

const getDeviceStatus = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const deviceId = cleanStr(req.query?.deviceId, 128);
    const docs = await DeviceToken.find({ userId })
      .select("deviceId platform lastSeenAt prefs capabilities -_id")
      .sort({ lastSeenAt: -1 })
      .lean();

    const matched = deviceId
      ? docs.find((d) => String(d.deviceId || "") === deviceId)
      : null;

    const fcmDiag = await ensureFcmDiagnostics();
    const targetDevice = matched || docs[0] || null;
    const foreground = deviceId
      ? isDeviceForeground(deviceId)
      : hasUserForegroundDevice(userId);

    return res.status(200).json({
      fcmConfigured: fcmDiag.fcmConfigured,
      projectId: fcmDiag.projectId,
      fcmReason: fcmDiag.fcmReason,
      fcmApiCheck: fcmDiag.fcmApiCheck,
      fcmApiCode: fcmDiag.fcmApiCode,
      tokenCount: docs.length,
      thisDeviceRegistered: Boolean(matched),
      lastRegistrationAt: targetDevice?.lastSeenAt || null,
      dataMessages: Boolean(targetDevice?.capabilities?.dataMessages),
      foreground: Boolean(foreground),
      devices: docs.map((d) => ({
        deviceId: String(d.deviceId || ""),
        platform: String(d.platform || "android"),
        lastSeenAt: d.lastSeenAt || null,
        capabilities: {
          dataMessages: Boolean(d.capabilities?.dataMessages),
          callUi: Boolean(d.capabilities?.callUi),
        },
      })),
      prefs: targetDevice?.prefs || DEFAULT_PREFS,
      lastPushAttempt: getLastPushAttempt(userId),
      lastTest: lastTestByUser.get(userId) || null,
    });
  } catch (err) {
    console.error("getDeviceStatus error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load device status" });
  }
};

const sendTestPush = async (req, res) => {
  try {
    const userId = String(req.identity?.subjectId || "");
    if (!userId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const fcmDiag = await ensureFcmDiagnostics();
    if (!fcmDiag.fcmConfigured) {
      return res.status(200).json({
        ok: false,
        fcmConfigured: false,
        fcmReason: fcmDiag.fcmReason,
        fcmApiCheck: fcmDiag.fcmApiCheck,
        fcmApiCode: fcmDiag.fcmApiCode,
      });
    }

    const deviceId = cleanStr(req.body?.deviceId, 128);
    const pushType =
      cleanStr(req.body?.type || "message", 20).toLowerCase() === "call"
        ? "call"
        : "message";
    const testId = cleanStr(req.body?.testId, 64) || `test-${Date.now()}`;
    const rawDelay = Number(req.body?.delaySec);
    const delaySec = Number.isFinite(rawDelay)
      ? Math.max(0, Math.min(10, Math.round(rawDelay)))
      : 0;

    const query = { userId };
    if (deviceId) {
      query.deviceId = deviceId;
    }

    const runSend = async () => {
      const docs = await DeviceToken.find(query)
        .select("token capabilities -_id")
        .lean();
      const result = await sendFcmTestPush({
        userId,
        docs,
        type: pushType,
        testId,
        callerName: req.identity?.name || "Test Caller",
      });
      const record = {
        at: new Date().toISOString(),
        type: result.type,
        testId: result.testId,
        sent: result.sent,
        failed: result.failed,
        errorCodes: result.errorCodes,
      };
      lastTestByUser.set(userId, record);
      return {
        ok: result.fcmConfigured && result.sent > 0,
        fcmConfigured: result.fcmConfigured,
        type: result.type,
        testId: result.testId,
        tokensFound: docs.filter((d) => d?.token).length,
        sent: result.sent,
        failed: result.failed,
        errorCodes: result.errorCodes,
      };
    };

    if (delaySec > 0) {
      setTimeout(() => {
        runSend().catch(() => {});
      }, delaySec * 1000);
      return res.status(200).json({ ok: true, scheduled: true });
    }

    const outcome = await runSend();
    return res.status(200).json(outcome);
  } catch (err) {
    console.error("sendTestPush error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to send test notification" });
  }
};

function formatAdminDevice(d) {
  return {
    deviceId: String(d.deviceId || ""),
    platform: String(d.platform || "android"),
    appVersion: String(d.appVersion || ""),
    lastSeenAt: d.lastSeenAt || null,
    capabilities: {
      dataMessages: Boolean(d.capabilities?.dataMessages),
      callUi: Boolean(d.capabilities?.callUi),
    },
    prefs: d.prefs || DEFAULT_PREFS,
  };
}

const adminPushSummary = async (req, res) => {
  try {
    const orgId = String(req.identity?.orgId || "");
    const rawLimit = parseInt(req.query?.limit, 10);
    const limit = Math.max(1, Math.min(100, Number.isFinite(rawLimit) ? rawLimit : 50));
    const offset = Math.max(0, parseInt(req.query?.cursor, 10) || 0);

    const orgUsers = await listAuthorizedChatUsers({
      excludeId: null,
      orgId,
      isGlobalSuper: !orgId,
    });

    const allUserIds = (orgUsers || []).map((u) => String(u._id)).filter(Boolean);
    const tokenDocs = allUserIds.length
      ? await DeviceToken.find({ userId: { $in: expandUserIds(allUserIds) } })
          .select("userId deviceId platform appVersion lastSeenAt capabilities prefs -_id")
          .sort({ lastSeenAt: -1 })
          .lean()
      : [];

    const byUser = new Map();
    for (const d of tokenDocs) {
      const uid = String(d.userId || "");
      if (!byUser.has(uid)) byUser.set(uid, []);
      byUser.get(uid).push(formatAdminDevice(d));
    }

    let usersWithDevice = 0;
    for (const uid of allUserIds) {
      if ((byUser.get(uid) || []).length > 0) usersWithDevice += 1;
    }

    const pageUsers = (orgUsers || []).slice(offset, offset + limit).map((u) => {
      const uid = String(u._id);
      const devices = byUser.get(uid) || [];
      return {
        userId: uid,
        name: u.username || UNKNOWN_MEMBER_LABEL,
        deviceCount: devices.length,
        devices,
      };
    });

    const nextCursor =
      offset + pageUsers.length < allUserIds.length
        ? String(offset + pageUsers.length)
        : null;

    return res.status(200).json({
      users: pageUsers,
      totals: {
        users: allUserIds.length,
        usersWithDevice,
        usersWithoutDevice: allUserIds.length - usersWithDevice,
      },
      nextCursor,
    });
  } catch (err) {
    console.error("adminPushSummary error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load push summary" });
  }
};

const adminPushUser = async (req, res) => {
  try {
    const orgId = String(req.identity?.orgId || "");
    const targetUserId = String(req.params?.userId || "").trim();
    if (!targetUserId || !mongoose.isValidObjectId(targetUserId)) {
      return res.status(400).json({ status: false, msg: "Valid userId is required" });
    }

    const orgUsers = await listAuthorizedChatUsers({
      excludeId: null,
      orgId,
      isGlobalSuper: !orgId,
    });
    const target = (orgUsers || []).find((u) => String(u._id) === targetUserId);
    if (!target) {
      return res.status(404).json({ status: false, msg: "User not found in organization" });
    }

    const docs = await DeviceToken.find({ userId: { $in: expandUserIds([targetUserId]) } })
      .select("deviceId platform appVersion lastSeenAt capabilities prefs -_id")
      .sort({ lastSeenAt: -1 })
      .lean();

    const devices = docs.map(formatAdminDevice);
    return res.status(200).json({
      userId: targetUserId,
      name: target.username || UNKNOWN_MEMBER_LABEL,
      deviceCount: devices.length,
      devices,
    });
  } catch (err) {
    console.error("adminPushUser error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load user devices" });
  }
};

const adminTestPush = async (req, res) => {
  try {
    const orgId = String(req.identity?.orgId || "");
    const targetUserId = String(req.body?.userId || "").trim();
    if (!targetUserId || !mongoose.isValidObjectId(targetUserId)) {
      return res.status(400).json({ status: false, msg: "Valid userId is required" });
    }

    const orgUsers = await listAuthorizedChatUsers({
      excludeId: null,
      orgId,
      isGlobalSuper: !orgId,
    });
    const target = (orgUsers || []).find((u) => String(u._id) === targetUserId);
    if (!target) {
      return res.status(404).json({ status: false, msg: "User not found in organization" });
    }

    const docs = await DeviceToken.find({ userId: { $in: expandUserIds([targetUserId]) } })
      .select("token -_id")
      .lean();
    const tokens = docs.map((d) => d.token).filter(Boolean);
    const result = await sendFcmTestPush({ tokens });
    return res.status(200).json({
      tokensFound: tokens.length,
      sent: result.sent,
      failed: result.failed,
      errorCodes: result.errorCodes,
    });
  } catch (err) {
    console.error("adminTestPush error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to send test push" });
  }
};

module.exports = {
  registerDevice,
  unregisterDevice,
  getDevicePrefs,
  updateDevicePrefs,
  getDeviceStatus,
  sendTestPush,
  adminPushSummary,
  adminPushUser,
  adminTestPush,
};
