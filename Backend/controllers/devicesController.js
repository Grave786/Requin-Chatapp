const DeviceToken = require("../models/DeviceTokenModel");

const DEFAULT_PREFS = {
  messages: true,
  calls: true,
  showPreview: true,
};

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

    const doc = await DeviceToken.findOneAndUpdate(
      { token },
      {
        $set: {
          organizationId,
          userId,
          token,
          platform: "android",
          deviceId,
          appVersion,
          lastSeenAt: new Date(),
        },
        $setOnInsert: {
          prefs: { ...DEFAULT_PREFS },
        },
      },
      { upsert: true, new: true }
    ).lean();

    return res.status(200).json({
      status: true,
      deviceId: doc.deviceId,
      prefs: doc.prefs || DEFAULT_PREFS,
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

module.exports = {
  registerDevice,
  unregisterDevice,
  getDevicePrefs,
  updateDevicePrefs,
};
