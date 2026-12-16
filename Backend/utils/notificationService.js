const webPush = require("web-push");
const Notification = require("../models/notificationModel");
const PushSubscription = require("../models/pushSubscriptionModel");
const { findHrmsUsersByIds } = require("./hrmsIdentityResolver");

let ioRef = null;
let onlineUsersRef = null;

function setSocketContext(io, onlineUsers) {
  ioRef = io;
  onlineUsersRef = onlineUsers;
}

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || "";
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || "";
const vapidSubject = process.env.VAPID_SUBJECT || "mailto:support@requinsolutions.com";

const pushEnabled = Boolean(vapidPublicKey && vapidPrivateKey);
if (pushEnabled) {
  try {
    webPush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  } catch (err) {
    console.error("Failed to configure VAPID details:", err.message);
  }
}

function isPushConfigured() {
  return pushEnabled;
}

function getVapidPublicKey() {
  return vapidPublicKey;
}

function buildNotificationPreview({ text = "", messageDetails = null, type = "dm" }) {
  if (type === "voice_call" || type === "group_voice_call") {
    return "Incoming voice call";
  }
  if (type === "video_call" || type === "group_video_call") {
    return "Incoming video call";
  }

  const raw = String(text || "").trim();
  if (raw.startsWith("http")) {
    let pathname = "";
    try {
      pathname = new URL(raw).pathname.toLowerCase();
    } catch {
      pathname = raw.split("?")[0].split("#")[0].toLowerCase();
    }
    if (/\.(jpe?g|png|webp|gif)$/i.test(pathname)) {
      return "Sent an image";
    }
    if (/\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(pathname)) {
      return "Sent a voice message";
    }
    const fileName =
      messageDetails?.fileName || messageDetails?.files?.name || "";
    if (pathname.endsWith(".pdf")) {
      return fileName ? `Sent PDF: ${fileName}` : "Sent a PDF document";
    }
    return fileName ? `Sent file: ${fileName}` : "Sent an attachment";
  }

  if (!raw) return "New message";
  return raw.length > 120 ? `${raw.slice(0, 117)}...` : raw;
}

async function sendWebPushToUsers(recipientIds, payloadObj) {
  if (!pushEnabled || !recipientIds.length) return;

  try {
    const subs = await PushSubscription.find({
      userId: { $in: recipientIds },
    }).lean();

    if (!subs.length) return;

    const payload = JSON.stringify(payloadObj);

    await Promise.allSettled(
      subs.map(async (sub) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: sub.keys,
            },
            payload
          );
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
          }
        }
      })
    );
  } catch (err) {
    console.error("Web Push dispatch error:", err.message);
  }
}

async function createAndDispatchNotifications({
  senderId,
  senderName,
  senderAvatar = "",
  orgId = "",
  isGlobalSuper = false,
  recipientIds = [],
  type,
  conversationId,
  conversationName = "",
  messageId = "",
  preview = "",
}) {
  try {
    if (!senderId || !conversationId || !type) return [];

    const senderStr = String(senderId);
    const uniqueRecipientIds = [
      ...new Set(
        (recipientIds || [])
          .map((id) => (id ? String(id) : ""))
          .filter((id) => id && id !== senderStr)
      ),
    ];

    if (uniqueRecipientIds.length === 0) return [];

    // Resolve recipients via HRMS only and enforce organization isolation
    const userMap = await findHrmsUsersByIds(uniqueRecipientIds);
    const eligibleRecipients = [];
    for (const rid of uniqueRecipientIds) {
      const u = userMap.get(rid);
      if (!u) continue;
      if (!isGlobalSuper && orgId && u.orgId && u.orgId !== String(orgId)) {
        continue;
      }
      eligibleRecipients.push(u);
    }

    if (eligibleRecipients.length === 0) return [];

    const createdDocs = [];
    for (const recipient of eligibleRecipients) {
      const rid = String(recipient._id);
      const dedupeKey = messageId
        ? `${rid}:${type}:${String(conversationId)}:${String(messageId)}`
        : undefined;

      if (dedupeKey) {
        const existing = await Notification.findOne({ dedupeKey }).lean();
        if (existing) continue;
      }

      try {
        const doc = await Notification.create({
          recipientId: recipient._id,
          senderId,
          senderName: senderName || "Unknown",
          senderAvatar: senderAvatar || "",
          orgId: recipient.orgId || orgId || "",
          type,
          conversationId: String(conversationId),
          conversationName: conversationName || "",
          messageId: messageId ? String(messageId) : "",
          ...(dedupeKey ? { dedupeKey } : {}),
          preview: preview || "New notification",
          isRead: false,
        });
        createdDocs.push(doc.toObject());
      } catch (err) {
        if (err?.code !== 11000) {
          console.error("Notification persist error:", err.message);
        }
      }
    }

    if (createdDocs.length === 0) return [];

    // Emit real-time Socket.IO events to each recipient's user room (supports multi-device)
    if (ioRef) {
      for (const notif of createdDocs) {
        ioRef
          .to(`user:${String(notif.recipientId)}`)
          .emit("notification:new", notif);
      }
    }

    // Dispatch Web Push in the background (never blocks caller)
    const first = createdDocs[0];
    const title =
      type === "group" || type === "group_voice_call" || type === "group_video_call"
        ? `${first.senderName} in ${conversationName || "Group"}`
        : type === "channel"
        ? `${first.senderName} in #${conversationName || "channel"}`
        : first.senderName;

    const dedupeId = messageId
      ? `${type}:${String(conversationId)}:${String(messageId)}`
      : String(first._id);

    await Promise.allSettled(
      createdDocs.map((notifDoc) => {
        const params = new URLSearchParams({
          notifType: String(type),
          notifConv: String(conversationId),
          notifId: String(notifDoc._id),
        });
        if (messageId) {
          params.set("notifMsg", String(messageId));
        }
        return sendWebPushToUsers([notifDoc.recipientId], {
          title,
          body: notifDoc.preview,
          icon: notifDoc.senderAvatar || "/favicon.ico",
          tag: `${type}:${conversationId}`,
          data: {
            notificationId: String(notifDoc._id),
            messageId: messageId ? String(messageId) : "",
            dedupeId,
            type,
            conversationId: String(conversationId),
            conversationName: conversationName || "",
            senderId: String(senderId),
            senderName: notifDoc.senderName,
            url: `/?${params.toString()}`,
          },
        });
      })
    ).catch(() => {});

    return createdDocs;
  } catch (err) {
    console.error("createAndDispatchNotifications error:", err.message);
    return [];
  }
}

module.exports = {
  setSocketContext,
  isPushConfigured,
  getVapidPublicKey,
  buildNotificationPreview,
  createAndDispatchNotifications,
};
