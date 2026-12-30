const DeviceToken = require("../models/DeviceTokenModel");
const {
  ensureFcmDiagnostics,
  sendFcmTestPush,
} = require("../utils/notificationService");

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

    const doc = await DeviceToken.findOneAndUpdate(
      { token },
      {
        $set: setFields,
        $setOnInsert: setOnInsertFields,
      },
      { upsert: true, new: true }
    ).lean();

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

    return res.status(200).json({
      fcmConfigured: fcmDiag.fcmConfigured,
      projectId: fcmDiag.projectId,
      fcmReason: fcmDiag.fcmReason,
      fcmApiCheck: fcmDiag.fcmApiCheck,
      fcmApiCode: fcmDiag.fcmApiCode,
      tokenCount: docs.length,
      thisDeviceRegistered: Boolean(matched),
      devices: docs.map((d) => ({
        deviceId: String(d.deviceId || ""),
        platform: String(d.platform || "android"),
        lastSeenAt: d.lastSeenAt || null,
        capabilities: {
          dataMessages: Boolean(d.capabilities?.dataMessages),
          callUi: Boolean(d.capabilities?.callUi),
        },
      })),
      prefs: matched?.prefs || docs[0]?.prefs || DEFAULT_PREFS,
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
    const rawDelay = Number(req.body?.delaySec);
    const delaySec = Number.isFinite(rawDelay)
      ? Math.max(0, Math.min(10, Math.round(rawDelay)))
      : 0;

    const query = { userId };
    if (deviceId) {
      query.deviceId = deviceId;
    }

    const runSend = async () => {
      const docs = await DeviceToken.find(query).select("token -_id").lean();
      const tokens = docs.map((d) => d.token).filter(Boolean);
      const result = await sendFcmTestPush({ tokens });
      const record = {
        at: new Date().toISOString(),
        sent: result.sent,
        failed: result.failed,
        errorCodes: result.errorCodes,
      };
      lastTestByUser.set(userId, record);
      return {
        ok: result.fcmConfigured && result.sent > 0,
        fcmConfigured: result.fcmConfigured,
        tokensFound: tokens.length,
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

module.exports = {
  registerDevice,
  unregisterDevice,
  getDevicePrefs,
  updateDevicePrefs,
  getDeviceStatus,
  sendTestPush,
};
