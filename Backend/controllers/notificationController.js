const Notification = require("../models/notificationModel");
const PushSubscription = require("../models/pushSubscriptionModel");
const {
  getVapidPublicKey,
  isPushConfigured,
} = require("../utils/notificationService");
const { getClearedAtMap } = require("../utils/conversationAuth");

const getVapidKey = async (req, res) => {
  return res.status(200).json({
    status: true,
    enabled: isPushConfigured(),
    publicKey: getVapidPublicKey(),
  });
};

const getNotifications = async (req, res) => {
  try {
    const userId = req.identity?.subjectId;
    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const filter = { recipientId: userId };
    if (!isGlobalSuper && orgId) {
      filter.$or = [{ orgId }, { orgId: "" }];
    }

    const [rawNotifications, clearedMap] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(50).lean(),
      getClearedAtMap(userId),
    ]);

    const notifications = (rawNotifications || []).filter((n) => {
      if (!n?.conversationId) return true;
      const convType =
        n.type === "group" || n.type === "group_call" || n.type === "group_video_call"
          ? "group"
          : n.type === "channel"
          ? "channel"
          : "dm";
      const clearedAt = clearedMap.get(`${convType}:${String(n.conversationId)}`);
      if (clearedAt && new Date(n.createdAt) <= clearedAt) return false;
      return true;
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return res.status(200).json({
      status: true,
      data: notifications,
      unreadCount,
    });
  } catch (error) {
    console.error("getNotifications error:", error.message);
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const markAsRead = async (req, res) => {
  try {
    const userId = req.identity?.subjectId;
    const { id } = req.params;

    const updated = await Notification.findOneAndUpdate(
      { _id: id, recipientId: userId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ status: false, msg: "Notification not found" });
    }

    return res.status(200).json({ status: true, data: updated });
  } catch (error) {
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const markConversationAsRead = async (req, res) => {
  try {
    const userId = req.identity?.subjectId;
    const { conversationId } = req.params;

    await Notification.updateMany(
      {
        recipientId: userId,
        conversationId: String(conversationId),
        isRead: false,
      },
      { $set: { isRead: true, readAt: new Date() } }
    );

    return res.status(200).json({ status: true });
  } catch (error) {
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const markAllAsRead = async (req, res) => {
  try {
    const userId = req.identity?.subjectId;
    await Notification.updateMany(
      { recipientId: userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );

    return res.status(200).json({ status: true });
  } catch (error) {
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const subscribePush = async (req, res) => {
  try {
    const userId = req.identity?.subjectId;
    const orgId = req.identity?.orgId || "";
    const { subscription } = req.body || {};

    if (
      !subscription ||
      !subscription.endpoint ||
      !subscription.keys?.p256dh ||
      !subscription.keys?.auth
    ) {
      return res
        .status(400)
        .json({ status: false, msg: "Invalid push subscription payload" });
    }

    await PushSubscription.findOneAndUpdate(
      { endpoint: String(subscription.endpoint) },
      {
        $set: {
          userId,
          orgId,
          endpoint: String(subscription.endpoint),
          keys: {
            p256dh: String(subscription.keys.p256dh),
            auth: String(subscription.keys.auth),
          },
          userAgent: String(req.headers["user-agent"] || "").slice(0, 250),
        },
      },
      { upsert: true, new: true }
    );

    return res.status(200).json({ status: true });
  } catch (error) {
    console.error("subscribePush error:", error.message);
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const unsubscribePush = async (req, res) => {
  try {
    const userId = req.identity?.subjectId;
    const { endpoint } = req.body || {};

    if (!endpoint) {
      return res.status(400).json({ status: false, msg: "Endpoint is required" });
    }

    await PushSubscription.deleteOne({
      endpoint: String(endpoint),
      userId,
    });

    return res.status(200).json({ status: true });
  } catch (error) {
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

module.exports = {
  getVapidKey,
  getNotifications,
  markAsRead,
  markConversationAsRead,
  markAllAsRead,
  subscribePush,
  unsubscribePush,
};
