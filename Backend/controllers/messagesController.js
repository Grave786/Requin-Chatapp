const mongoose = require("mongoose");
const Messages = require("../models/messageModel");
const Chat = require("../models/chatModel");
const Channel = require("../models/ChannelModel")
const {
  hydrateDocsWithHrmsUsers,
  findHrmsUserById,
  listAuthorizedChatUsers,
  resolveSenders,
  UNKNOWN_MEMBER_LABEL,
} = require("../utils/hrmsIdentityResolver");
const { buildNotificationPreview, createAndDispatchNotifications, setSocketContext, sendFcmMissedCall } = require("../utils/notificationService");
const {
  SAFE_INLINE_EXTENSIONS,
  validateUploadFile,
  buildUniqueObjectKey,
  buildSpacesObjectUrl,
  uploadPrivateObject,
  signSpacesUrl,
} = require("../utils/fileUploadGuard");
const { consumeVerifiedUpload } = require("../routes/uploadRoute");
const {
  authorizeMessageConversation,
  getClearedAt,
  getClearedAtMap,
} = require("../utils/conversationAuth");
const { emitCallLogUpdated } = require("./callHistoryController");

const DELETE_FOR_EVERYONE_WINDOW_MS = 48 * 60 * 60 * 1000;
const MAX_MESSAGE_LENGTH = 20000;
const FEEDBACK_CATEGORIES = new Set(["comments", "bug", "question"]);
const FEEDBACK_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);
const FEEDBACK_MAX_FILES = 3;
const FEEDBACK_MAX_FILE_BYTES = 5 * 1024 * 1024;
const FEEDBACK_MIN_CHARS = 5;
const FEEDBACK_MAX_CHARS = 1000;
const FEEDBACK_MAX_PER_HOUR = 5;

function detectImageMimeFromBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return "";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return "image/png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return "image/gif";
  }
  if (
    buf.slice(0, 4).toString("ascii") === "RIFF" &&
    buf.slice(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }
  return "";
}

async function signFeedbackAttachments(attachments) {
  if (!Array.isArray(attachments) || attachments.length === 0) return [];
  return Promise.all(
    attachments.map(async (att) => ({
      url: att?.url ? await signSpacesUrl(att.url) : "",
      fileName: att?.fileName || "",
      fileSize: Number(att?.fileSize || 0),
      mimeType: att?.mimeType || "",
    }))
  );
}

function isMessageDeletedForEveryone(msg) {
  return Boolean(msg?.isDeletedForEveryone || msg?.isDeleted);
}

async function buildReplySnapshot(replyToMessageId, { chatId = null, channelId = null, from = null, peerUsername = null } = {}) {
  if (!replyToMessageId || !mongoose.isValidObjectId(replyToMessageId)) {
    return null;
  }
  const orig = await Messages.findById(replyToMessageId).lean();
  if (!orig) return null;

  if (chatId) {
    if (String(orig.chat || "") !== String(chatId)) return null;
  } else if (channelId) {
    if (String(orig.channels || "") !== String(channelId)) return null;
  } else if (from && peerUsername) {
    if (orig.chat || orig.channels) return null;
    const users = Array.isArray(orig.users) ? orig.users.map(String) : [];
    if (!users.includes(String(from)) || !users.includes(String(peerUsername))) {
      return null;
    }
  } else {
    return null;
  }

  let senderName = orig.senderName || "";
  const senderId = orig.sender ? String(orig.sender) : "";
  if (senderId || senderName) {
    const resolvedMap = await resolveSenders(
      [senderId, senderName].filter(Boolean)
    );
    const resolved =
      (senderId && resolvedMap.get(senderId)) ||
      (senderName && resolvedMap.get(senderName)) ||
      null;
    if (resolved?.resolved) {
      senderName = resolved.name;
    } else if (!senderName) {
      senderName = UNKNOWN_MEMBER_LABEL;
    }
  } else {
    senderName = UNKNOWN_MEMBER_LABEL;
  }

  if (orig.isDeletedForEveryone || orig.isDeleted) {
    return {
      messageId: orig._id,
      senderId,
      senderName,
      snippet: "Message deleted",
      type: "deleted",
      thumbnailUrl: "",
    };
  }

  const rawText = String(orig.message?.text || "");
  if (orig.messageType === "feedback") {
    return {
      messageId: orig._id,
      senderId,
      senderName,
      snippet: `Feedback: ${rawText.trim().slice(0, 40)}`,
      type: "feedback",
      thumbnailUrl: "",
    };
  }
  if (orig.messageType === "call" || orig.call?.kind) {
    return {
      messageId: orig._id,
      senderId,
      senderName,
      snippet: orig.call?.kind === "video" ? "Video Call" : "Voice Call",
      type: "call",
      thumbnailUrl: "",
    };
  }

  if (/^https?:\/\//i.test(rawText)) {
    let pathname = "";
    try {
      pathname = new URL(rawText).pathname.toLowerCase();
    } catch {
      pathname = rawText.split("?")[0].split("#")[0].toLowerCase();
    }
    if (/\.(jpe?g|png|webp|gif)$/i.test(pathname)) {
      return {
        messageId: orig._id,
        senderId,
        senderName,
        snippet: "Photo",
        type: "image",
        thumbnailUrl: rawText,
      };
    }
    if (/\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(pathname)) {
      return {
        messageId: orig._id,
        senderId,
        senderName,
        snippet: "Voice message",
        type: "audio",
        thumbnailUrl: "",
      };
    }
    return {
      messageId: orig._id,
      senderId,
      senderName,
      snippet: orig.messageDetails?.fileName || orig.messageDetails?.files?.name || "File",
      type: "file",
      thumbnailUrl: "",
    };
  }

  return {
    messageId: orig._id,
    senderId,
    senderName,
    snippet: rawText.slice(0, 120),
    type: "text",
    thumbnailUrl: "",
  };
}

async function formatReplyToForResponse(replyTo, clearedAt = null) {
  if (!replyTo || !replyTo.messageId) return null;
  if (clearedAt) {
    const orig = await Messages.findById(replyTo.messageId)
      .select("createdAt")
      .lean();
    if (orig?.createdAt && new Date(orig.createdAt) <= clearedAt) {
      return {
        messageId: replyTo.messageId,
        senderId: replyTo.senderId || "",
        senderName: replyTo.senderName || UNKNOWN_MEMBER_LABEL,
        snippet: "Message cleared",
        type: "deleted",
        thumbnailUrl: "",
      };
    }
  }
  const thumb = replyTo.thumbnailUrl ? await signSpacesUrl(replyTo.thumbnailUrl) : "";
  return {
    messageId: replyTo.messageId,
    senderId: replyTo.senderId || "",
    senderName: replyTo.senderName || UNKNOWN_MEMBER_LABEL,
    snippet: replyTo.snippet || "",
    type: replyTo.type || "text",
    thumbnailUrl: thumb,
  };
}
const AWS = require("aws-sdk");
const path = require("path"); // Import path module
require("dotenv").config();

async function dispatchDmNotification({ req, toUsername, text, messageDetails, messageId, type = "dm" }) {
  try {
    const senderId = req.identity?.subjectId || req.user?.id;
    if (!senderId || !toUsername) return;
    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const [senderUser, candidates] = await Promise.all([
      findHrmsUserById(senderId),
      listAuthorizedChatUsers({
        excludeId: senderId,
        search: toUsername,
        orgId,
        isGlobalSuper,
      }),
    ]);

    const targetKey = String(toUsername).trim().toLowerCase();
    const recipient = (candidates || []).find(
      (u) => String(u?.username || "").trim().toLowerCase() === targetKey
    );
    if (!recipient?._id) return;

    await createAndDispatchNotifications({
      senderId,
      senderName: senderUser?.username || req.identity?.username || "Someone",
      senderAvatar: senderUser?.profilePicture || "",
      orgId,
      isGlobalSuper,
      recipientIds: [recipient._id],
      type,
      conversationId: String(senderId),
      conversationName: "",
      messageId: messageId ? String(messageId) : "",
      preview: buildNotificationPreview({ text, messageDetails, type }),
    });
  } catch (err) {
    // Never fail message send due to notification dispatch
  }
}

async function dispatchGroupNotification({ req, chat, senderId, senderName, text, messageDetails, messageId, type = "group" }) {
  try {
    if (!chat?._id || !senderId) return;
    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const senderUser = await findHrmsUserById(senderId);
    const eligibleIds = (chat.users || [])
      .filter((u) => u?.userId && u?.status !== "left")
      .map((u) => u.userId);

    await createAndDispatchNotifications({
      senderId,
      senderName: senderUser?.username || senderName || "Someone",
      senderAvatar: senderUser?.profilePicture || "",
      orgId,
      isGlobalSuper,
      recipientIds: eligibleIds,
      type,
      conversationId: String(chat._id),
      conversationName: chat.chatName || "Group",
      messageId: messageId ? String(messageId) : "",
      preview: buildNotificationPreview({ text, messageDetails, type }),
    });
  } catch (err) {
    // Never fail group send
  }
}

async function dispatchChannelNotification({ req, channel, senderId, senderName, text, messageDetails, messageId, type = "channel" }) {
  try {
    if (!channel?._id || !senderId) return;
    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const senderUser = await findHrmsUserById(senderId);
    const participantIds = (channel.participants || [])
      .map((p) => p?.user?._id || p?.user)
      .filter(Boolean);

    await createAndDispatchNotifications({
      senderId,
      senderName: senderUser?.username || senderName || "Someone",
      senderAvatar: senderUser?.profilePicture || "",
      orgId,
      isGlobalSuper,
      recipientIds: participantIds,
      type,
      conversationId: String(channel._id),
      conversationName: channel.name || "Channel",
      messageId: messageId ? String(messageId) : "",
      preview: buildNotificationPreview({ text, messageDetails, type }),
    });
  } catch (err) {
    // Never fail channel send
  }
}

const s3 = new AWS.S3({
  endpoint: "https://nyc3.digitaloceanspaces.com",
  region: "us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY,
  correctClockSkew: true, // Automatically adjusts for clock skew
});


function hasNonEmptyText(val) {
  return (
    String(val || "")
      .replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "")
      .length > 0
  );
}

const addMessage = async (req, res, next) => {
  try {
    const senderId = String(req.identity?.subjectId || "");
    const { to, message, replyToMessageId } = req.body || {};
    if (!senderId || !to || !hasNonEmptyText(message)) {
      return res.status(400).json({
        status: 400,
        msg: "Recipient and non-empty message are required.",
      });
    }
    if (String(message).length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        status: 400,
        msg: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
      });
    }

    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const [senderUser, candidates] = await Promise.all([
      findHrmsUserById(senderId),
      listAuthorizedChatUsers({
        excludeId: null,
        search: to,
        orgId,
        isGlobalSuper,
      }),
    ]);

    if (!senderUser?.username) {
      return res.status(401).json({ status: 401, msg: "Unauthorized" });
    }

    const targetKey = String(to).trim().toLowerCase();
    const recipient = (candidates || []).find(
      (u) => String(u?.username || "").trim().toLowerCase() === targetKey
    );
    if (!recipient?.username) {
      return res.status(403).json({
        status: 403,
        msg: "Forbidden: Recipient not accessible in your organization.",
      });
    }

    const from = senderUser.username;
    const replyTo = replyToMessageId
      ? await buildReplySnapshot(replyToMessageId, {
          from,
          peerUsername: recipient.username,
        })
      : null;
    const data = await Messages.create({
      message: { text: message },
      users: [from, recipient.username],
      sender: from,
      ...(replyTo ? { replyTo } : {}),
    });

    dispatchDmNotification({
      req,
      toUsername: recipient.username,
      text: message,
      messageId: data._id,
      type: "dm",
    });

    return res.json({
      status: 200,
      success: true,
      msg: "Message added successfully.",
      data: data,
    });
  } catch (error) {
    console.error("Error adding message:", error);
    return res.status(400).json({
      status: 400,
      msg: error.message || "An error occurred",
    });
  }
};

// api to get all the text messages for single user (supports optional limit & before cursor)
const getallMessage = async (req, res) => {
  try {
    const actorId = String(req.identity?.subjectId || "");
    const actor = await findHrmsUserById(actorId);
    if (!actor?.username) {
      return res.status(401).json({ status: 401, msg: "Unauthorized" });
    }

    const requestedFrom = req.body?.from;
    if (
      requestedFrom &&
      String(requestedFrom).trim().toLowerCase() !==
        actor.username.trim().toLowerCase()
    ) {
      return res.status(403).json({
        status: 403,
        msg: "Forbidden: Cannot read another user's conversation.",
      });
    }

    const from = actor.username;
    const { to } = req.body || {};
    if (!to) {
      return res.status(400).json({ status: 400, msg: "Recipient is required." });
    }

    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const candidates = await listAuthorizedChatUsers({
      excludeId: null,
      search: to,
      orgId,
      isGlobalSuper,
    });
    const targetKey = String(to).trim().toLowerCase();
    const peer = (candidates || []).find(
      (u) => String(u?.username || "").trim().toLowerCase() === targetKey
    );
    if (!peer && targetKey !== from.trim().toLowerCase() && !isGlobalSuper) {
      return res.status(403).json({
        status: 403,
        msg: "Forbidden: Cross-organization conversation access denied.",
      });
    }
    const peerUsername = peer?.username || to;
    const clearedAt = peer?._id
      ? await getClearedAt(actorId, "dm", String(peer._id))
      : null;

    const rawLimit = req.body?.limit;
    const rawBefore = req.body?.before;
    const rawAfter = req.body?.after;
    const parsedLimit =
      rawLimit !== undefined && rawLimit !== null && rawLimit !== ""
        ? parseInt(rawLimit, 10)
        : NaN;
    const hasPagination = !Number.isNaN(parsedLimit);
    const hasAfter = Boolean(
      hasPagination && rawAfter && mongoose.isValidObjectId(rawAfter)
    );

    const query = {
      users: {
        $all: [from, peerUsername],
      },
      parentMessageId: null,
      "deletedFor.userId": { $ne: actorId },
      ...(clearedAt ? { createdAt: { $gt: clearedAt } } : {}),
      $and: [
        { $or: [{ chat: { $exists: false } }, { chat: null }] },
        { $or: [{ channels: { $exists: false } }, { channels: null }] },
      ],
    };

    if (hasPagination && !hasAfter && rawBefore && mongoose.isValidObjectId(rawBefore)) {
      query._id = { $lt: rawBefore };
    } else if (hasAfter) {
      query._id = { $gt: rawAfter };
    }
    const rawAround = req.body?.around;
    const hasAround = Boolean(rawAround && mongoose.isValidObjectId(rawAround));

    const mapDmMsg = async (msg) => {
      const deleted = isMessageDeletedForEveryone(msg);
      return {
        fromSelf: msg.sender?.toString() === from,
        message: deleted ? "" : await signSpacesUrl(msg.message?.text || ""),
        messageDetails: deleted ? null : msg.messageDetails,
        messageType: deleted ? "text" : msg.messageType || undefined,
        call: deleted ? null : msg.call || null,
        feedback: deleted ? null : msg.feedback || null,
        attachments: deleted ? [] : await signFeedbackAttachments(msg.attachments),
        date: msg.createdAt,
        deliveredAt: msg.deliveredAt || null,
        readAt: msg.readAt || null,
        replyCount: Number(msg.replyCount || 0),
        lastReplyAt: msg.lastReplyAt || null,
        lastReplySenderName: msg.lastReplySenderName || "",
        isDeleted: deleted,
        isDeletedForEveryone: deleted,
        deletedAt: msg.deletedAt || null,
        deletedBy: msg.deletedBy || "",
        editedAt: msg.editedAt || null,
        replyTo: deleted ? null : await formatReplyToForResponse(msg.replyTo, clearedAt),
        reactions: deleted ? [] : Array.isArray(msg.reactions) ? msg.reactions : [],
        Id: msg._id,
        id: msg._id,
      };
    };

    if (hasAround) {
      const safeLimit = Math.max(1, Math.min(100, parsedLimit || 30));
      const half = Math.max(1, Math.floor(safeLimit / 2));
      const [olderDocs, newerDocs] = await Promise.all([
        Messages.find({ ...query, _id: { $lte: rawAround } })
          .sort({ _id: -1 })
          .limit(half + 1)
          .select({ message: 1, messageDetails: 1, sender: 1, createdAt: 1, deliveredAt: 1, readAt: 1, messageType: 1, call: 1, feedback: 1, attachments: 1, replyCount: 1, lastReplyAt: 1, lastReplySenderName: 1, isDeleted: 1, isDeletedForEveryone: 1, deletedAt: 1, deletedBy: 1, editedAt: 1, replyTo: 1, reactions: 1 })
          .lean(),
        Messages.find({ ...query, _id: { $gt: rawAround } })
          .sort({ _id: 1 })
          .limit(half + 1)
          .select({ message: 1, messageDetails: 1, sender: 1, createdAt: 1, deliveredAt: 1, readAt: 1, messageType: 1, call: 1, feedback: 1, attachments: 1, replyCount: 1, lastReplyAt: 1, lastReplySenderName: 1, isDeleted: 1, isDeletedForEveryone: 1, deletedAt: 1, deletedBy: 1, editedAt: 1, replyTo: 1, reactions: 1 })
          .lean(),
      ]);
      const hasMore = olderDocs.length > half;
      const hasMoreNewer = newerDocs.length > half;
      const combined = [...olderDocs.slice(0, half).reverse(), ...newerDocs.slice(0, half)];
      const projectedMessages = await Promise.all(combined.map(mapDmMsg));
      return res.json({
        success: true,
        data: projectedMessages,
        hasMore,
        hasMoreNewer,
        nextCursor: projectedMessages.length > 0 ? projectedMessages[0].Id : null,
        newerCursor:
          projectedMessages.length > 0
            ? projectedMessages[projectedMessages.length - 1].Id
            : null,
        deleteForEveryoneWindowMs: DELETE_FOR_EVERYONE_WINDOW_MS,
      });
    }

    if (hasPagination) {
      const safeLimit = Math.max(1, Math.min(50, parsedLimit || 30));
      const docs = await Messages.find(query)
        .sort({ createdAt: hasAfter ? 1 : -1, _id: hasAfter ? 1 : -1 })
        .limit(safeLimit + 1)
        .select({ message: 1, messageDetails: 1, sender: 1, createdAt: 1, deliveredAt: 1, readAt: 1, messageType: 1, call: 1, feedback: 1, attachments: 1, replyCount: 1, lastReplyAt: 1, lastReplySenderName: 1, isDeleted: 1, isDeletedForEveryone: 1, deletedAt: 1, deletedBy: 1, editedAt: 1, replyTo: 1, reactions: 1 })
        .lean();

      const hasMore = hasAfter ? false : docs.length > safeLimit;
      const hasMoreNewer = hasAfter ? docs.length > safeLimit : false;
      const sliced = hasAfter
        ? docs.slice(0, safeLimit)
        : docs.slice(0, safeLimit).reverse();
      const projectedMessages = await Promise.all(sliced.map(mapDmMsg));
      const nextCursor = projectedMessages.length > 0 ? projectedMessages[0].Id : null;
      const newerCursor =
        projectedMessages.length > 0
          ? projectedMessages[projectedMessages.length - 1].Id
          : null;

      return res.json({
        success: true,
        data: projectedMessages,
        hasMore,
        hasMoreNewer,
        nextCursor,
        newerCursor,
        deleteForEveryoneWindowMs: DELETE_FOR_EVERYONE_WINDOW_MS,
      });
    }

    const messages = await Messages.find(query)
      .sort({ createdAt: 1 })
      .select({ message: 1, messageDetails: 1, sender: 1, createdAt: 1, deliveredAt: 1, readAt: 1, messageType: 1, call: 1, replyCount: 1, lastReplyAt: 1, lastReplySenderName: 1, isDeleted: 1, isDeletedForEveryone: 1, deletedAt: 1, deletedBy: 1, editedAt: 1, replyTo: 1, reactions: 1 })
      .lean();

    const projectedMessages = await Promise.all(messages.map(mapDmMsg));
    res.setHeader("X-Delete-Window-Ms", String(DELETE_FOR_EVERYONE_WINDOW_MS));
    res.json(projectedMessages);
  } catch (error) {
    return res.json({
      status: 400,
      msg: error.msg || error.message,
    });
  }
};

const getMsgHistory = async (req, res) => {
  try {
    const subjectId = String(req.identity?.subjectId || "");
    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const actor = await findHrmsUserById(subjectId);
    if (!actor?.username) {
      return res.status(401).json({ status: 401, msg: "Unauthorized" });
    }

    const myUsername = actor.username;
    const myUsernameLower = myUsername.trim().toLowerCase();

    // 1. Groups and Channels the user is currently a member of
    const [memberChats, memberChannels, orgUsers] = await Promise.all([
      Chat.find({
        users: { $elemMatch: { userId: subjectId, status: { $ne: "left" } } },
      })
        .select("_id chatName")
        .lean(),
      Channel.find({
        isChannel: true,
        $or: [
          { "participants.user": subjectId },
          { privacy: "public", status: "approved" },
        ],
      })
        .select("_id name createdBy")
        .lean(),
      listAuthorizedChatUsers({
        excludeId: null,
        orgId,
        isGlobalSuper,
      }),
    ]);

    const chatMap = new Map(memberChats.map((c) => [String(c._id), c]));
    const allowedChannels = [];
    for (const ch of memberChannels) {
      if (!isGlobalSuper && orgId && ch.createdBy) {
        const creator = await findHrmsUserById(ch.createdBy);
        if (creator?.orgId && creator.orgId !== String(orgId)) continue;
      }
      allowedChannels.push(ch);
    }
    const channelMap = new Map(allowedChannels.map((c) => [String(c._id), c]));

    const userByUsernameLower = new Map(
      (orgUsers || []).map((u) => [
        String(u.username || "").trim().toLowerCase(),
        u,
      ])
    );

    const orClauses = [
      { users: myUsername, chat: null, channels: null },
      { sender: subjectId, chat: null, channels: null },
    ];
    if (memberChats.length > 0) {
      orClauses.push({ chat: { $in: memberChats.map((c) => c._id) } });
    }
    if (allowedChannels.length > 0) {
      orClauses.push({ channels: { $in: allowedChannels.map((c) => c._id) } });
    }

    const [rawFiles, clearedMap] = await Promise.all([
      Messages.find({
        isDeleted: { $ne: true },
        isDeletedForEveryone: { $ne: true },
        "deletedFor.userId": { $ne: subjectId },
        "message.text": { $regex: /^https?:\/\//i },
        $or: orClauses,
      })
        .sort({ createdAt: -1 })
        .lean(),
      getClearedAtMap(subjectId),
    ]);

    const hydrated = await hydrateDocsWithHrmsUsers(rawFiles, ["sender"]);

    const classifyFile = (url, details) => {
      const mime = String(
        details?.mimeType || details?.files?.type || details?.type || ""
      ).toLowerCase();
      let pathname = "";
      try {
        pathname = new URL(url).pathname.toLowerCase();
      } catch {
        pathname = String(url).split("?")[0].split("#")[0].toLowerCase();
      }

      if (
        mime.startsWith("image/") ||
        /\.(jpe?g|png|gif|webp|svg|bmp|avif)$/i.test(pathname)
      ) {
        return { category: "media", mediaKind: "image" };
      }
      if (
        mime.startsWith("video/") ||
        /\.(mp4|mov|avi|mkv|m4v)$/i.test(pathname)
      ) {
        return { category: "media", mediaKind: "video" };
      }
      if (
        mime.startsWith("audio/") ||
        /\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(pathname)
      ) {
        return { category: "media", mediaKind: "audio" };
      }
      if (mime === "application/pdf" || pathname.endsWith(".pdf")) {
        return { category: "docs", mediaKind: "pdf" };
      }
      return { category: "docs", mediaKind: "doc" };
    };

    const enriched = [];
    for (const msg of hydrated) {
      const url = String(msg.message?.text || "");
      const details = msg.messageDetails || {};
      const { category, mediaKind } = classifyFile(url, details);

      let senderName = msg.senderName || "";
      let senderAvatar = "";
      let fromSelf = false;

      if (msg.sender && typeof msg.sender === "object" && msg.sender.username) {
        senderName = msg.sender.username;
        senderAvatar = msg.sender.profilePicture || "";
        fromSelf = String(msg.sender._id) === subjectId;
      } else {
        const senderStr = String(msg.sender || senderName || "");
        const matched = userByUsernameLower.get(senderStr.trim().toLowerCase());
        senderName = matched?.username || senderStr || "Unknown";
        senderAvatar = matched?.profilePicture || "";
        fromSelf =
          senderStr === subjectId ||
          senderStr.trim().toLowerCase() === myUsernameLower;
      }

      let conversationType = "dm";
      let conversationId = "";
      let conversationName = "";

      if (msg.chat) {
        conversationType = "group";
        conversationId = String(msg.chat);
        conversationName =
          chatMap.get(conversationId)?.chatName || msg.chatName || "Group";
      } else if (msg.channels) {
        conversationType = "channel";
        conversationId = String(msg.channels);
        conversationName =
          channelMap.get(conversationId)?.name || "Channel";
      } else {
        const otherUsername =
          (msg.users || []).find(
            (u) => String(u || "").trim().toLowerCase() !== myUsernameLower
          ) || myUsername;
        const otherUser = userByUsernameLower.get(
          String(otherUsername || "").trim().toLowerCase()
        );
        // Enforce org isolation for DM files
        if (!otherUser && otherUsername.trim().toLowerCase() !== myUsernameLower && !isGlobalSuper) {
          continue;
        }
        conversationType = "dm";
        conversationId = otherUser?._id ? String(otherUser._id) : "";
        conversationName = otherUser?.username || otherUsername;
      }

      const clearedAt = clearedMap.get(`${conversationType}:${conversationId}`);
      if (clearedAt && msg.createdAt && new Date(msg.createdAt) <= clearedAt) {
        continue;
      }

      let fallbackName = "";
      try {
        fallbackName = decodeURIComponent(path.basename(new URL(url).pathname));
      } catch {
        fallbackName = "File";
      }
      const fileName =
        details?.fileName || details?.files?.name || fallbackName || "File";
      const fileSize = Number(details?.fileSize || details?.files?.size || 0) || null;

      enriched.push({
        _id: String(msg._id),
        url,
        message: msg.message,
        messageDetails: details,
        fileName,
        fileSize,
        mimeType: details?.mimeType || details?.files?.type || "",
        category,
        mediaKind,
        senderName,
        senderAvatar,
        fromSelf,
        conversationType,
        conversationId,
        conversationName,
        users: msg.users,
        chat: msg.chat,
        channels: msg.channels,
        createdAt: msg.createdAt,
      });
    }

    const tab = String(req.query.tab || "all").toLowerCase();
    const sharedBy = String(req.query.sharedBy || "all").trim();

    // Filter by sharedBy first so tab counts reflect the selected person
    const bySender = enriched.filter((item) => {
      if (!sharedBy || sharedBy.toLowerCase() === "all") return true;
      if (sharedBy.toLowerCase() === "me") return item.fromSelf;
      return item.senderName.trim().toLowerCase() === sharedBy.toLowerCase();
    });

    const counts = {
      all: bySender.length,
      media: bySender.filter((i) => i.category === "media").length,
      docs: bySender.filter((i) => i.category === "docs").length,
    };

    const filtered =
      tab === "media"
        ? bySender.filter((i) => i.category === "media")
        : tab === "docs"
        ? bySender.filter((i) => i.category === "docs")
        : bySender;

    const senders = [
      ...new Set(enriched.map((i) => i.senderName).filter(Boolean)),
    ].sort((a, b) => a.localeCompare(b));

    const hasPagination = req.query.limit !== undefined || req.query.page !== undefined;
    if (hasPagination) {
      const limit = Math.max(1, Math.min(60, Number(req.query.limit) || 24));
      const page = Math.max(1, Number(req.query.page) || 1);
      const start = (page - 1) * limit;
      const pagedSlice = filtered.slice(start, start + limit);
      const paged = await Promise.all(
        pagedSlice.map(async (item) => {
          const signedUrl = item.url ? await signSpacesUrl(item.url) : "";
          return {
            ...item,
            url: signedUrl,
            message: item.message ? { ...item.message, text: signedUrl } : item.message,
          };
        })
      );
      return res.json({
        status: 200,
        data: paged,
        hasMore: start + limit < filtered.length,
        total: filtered.length,
        page,
        counts,
        senders,
      });
    }

    const signedAll = await Promise.all(
      filtered.map(async (item) => {
        const signedUrl = item.url ? await signSpacesUrl(item.url) : "";
        return {
          ...item,
          url: signedUrl,
          message: item.message ? { ...item.message, text: signedUrl } : item.message,
        };
      })
    );

    return res.json({
      status: 200,
      data: signedAll,
      total: signedAll.length,
      counts,
      senders,
    });
  } catch (error) {
    console.error("getMsgHistory error:", error.message);
    return res.status(500).json({
      status: 500,
      msg: error.message,
    });
  }
};

function sanitizeCaption(raw) {
  if (typeof raw !== "string") return "";
  const stripped = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  return stripped.slice(0, 1000);
}

const getUploadFile = async (req, res) => {
  try {
    const uploadFiles = req.files;
    const { to, uploadedKey, uploadId } = req.body;
    const caption = sanitizeCaption(req.body?.caption);
    const senderId = String(req.identity?.subjectId || "");
    const actor = await findHrmsUserById(senderId);
    if (!actor?.username) {
      return res.status(401).json({ status: 401, message: "Unauthorized" });
    }
    const from = actor.username;

    let uploadedFileUrl = "";
    let fileName = "";
    let fileSize = 0;
    let mimeType = "application/octet-stream";

    if (uploadedKey && uploadId) {
      const verified = consumeVerifiedUpload({
        key: uploadedKey,
        uploadId,
        userId: senderId,
        conversationType: "dm",
      });
      if (!verified) {
        return res.status(400).json({ status: 400, message: "Invalid or expired upload reference." });
      }
      uploadedFileUrl = buildSpacesObjectUrl(verified.key);
      fileName = verified.fileName;
      fileSize = verified.size;
      mimeType = verified.mimeType;
    } else {
      // Legacy small-file path (<= 25 MB)
      if (!uploadFiles || !uploadFiles.files) {
        return res.status(400).json({ status: 400, message: "No files found in the request." });
      }
      const validation = validateUploadFile(uploadFiles.files);
      if (!validation.ok) {
        return res.status(400).json({ status: 400, message: validation.error });
      }
      const key = buildUniqueObjectKey("dm", validation.cleanName);
      const uploaded = await uploadPrivateObject({
        buffer: uploadFiles.files.data,
        key,
        contentType: validation.mime,
        originalName: validation.cleanName,
      });
      uploadedFileUrl = uploaded.Location;
      fileName = validation.cleanName;
      fileSize = validation.size;
      mimeType = validation.mime;
    }

    // Save message in the database
    const data = new Messages({
      message: { text: uploadedFileUrl || "" },
      messageDetails: {
        fileName,
        fileSize,
        mimeType,
        ...(uploadedKey ? { key: uploadedKey } : {}),
        ...(caption ? { caption } : {}),
      },
      users: [from, to],
      sender: from,
    });
    await data.save();

    dispatchDmNotification({
      req,
      toUsername: to,
      text: uploadedFileUrl,
      messageDetails: { fileName, ...(caption ? { caption } : {}) },
      messageId: data._id,
      type: "dm",
    });

    const signedUrl = await signSpacesUrl(uploadedFileUrl);
    const responseData = {
      ...data.toObject(),
      message: { text: signedUrl },
    };

    return res.status(200).json({
      status: 200,
      msg: "File uploaded successfully.",
      data: responseData,
    });
  } catch (error) {
    console.error("Error in getUploadFile:", error);
    return res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};


//api for voice recording audio files
const getaudioUrl = async (req, res) => {
  try {
    const { from, to, audio } = req.body;

    if (!audio) {
      return res.status(400).json({
        status: 400,
        msg: "Audio file is required.",
      });
    }

    const isMp3 = /^data:audio\/(mp3|mpeg)/i.test(audio);
    const ext = isMp3 ? "mp3" : "webm";
    const contentType = isMp3 ? "audio/mpeg" : "audio/webm";
    const base64Data = audio.replace(/^data:audio\/[^;]+(?:;[^;]+)*;base64,/i, "");
    const buffer = Buffer.from(base64Data, "base64");

    const params = {
      Bucket: process.env.AWS_BUCKETNAME,
      Key: `audio/${Date.now()}.${ext}`,
      Body: buffer,
      ContentType: contentType,
      ACL:'public-read'
    };

    const awsUploadResponse = await s3.upload(params).promise();

    const data = new Messages({
      message: { text: awsUploadResponse.Location },
      users: [from, to],
      sender: from,
    });

    await data.save();

    dispatchDmNotification({
      req,
      toUsername: to,
      text: awsUploadResponse.Location,
      messageId: data._id,
      type: "dm",
    });

    return res.status(200).json({
      status: 200,
      msg: "Audio file uploaded successfully.",
      data: data,
    });
  } catch (error) {
    return res.status(400).json({
      status: 400,
      msg: error.message,
    });
  }
};

const getUploadFileUrl = async (req, res) => {
  try {
    const fileUrl = req.body?.file;
    const messageId = req.body?.messageId;
    if (!fileUrl && !messageId) {
      return res.status(400).json({ status: 400, msg: "file or messageId is required" });
    }

    if (messageId) {
      const msg = await Messages.findById(messageId).lean();
      if (!msg) {
        return res.status(404).json({ status: 404, msg: "Message not found" });
      }
      const authz = await authorizeMessageConversation(msg, req.identity);
      if (!authz.allowed) {
        return res.status(authz.status || 403).json({ status: 403, msg: authz.msg });
      }
      const signed = await signSpacesUrl(msg.message?.text || "", {
        downloadName: req.body?.download ? msg.messageDetails?.fileName : "",
      });
      return res.status(200).json({ status: 200, data: signed });
    }

    const actor = await findHrmsUserById(req.identity?.subjectId);
    if (!actor?.username) {
      return res.status(401).json({ status: 401, msg: "Unauthorized" });
    }
    const candidate = await Messages.findOne({ "message.text": String(fileUrl) }).lean();
    if (candidate) {
      const authz = await authorizeMessageConversation(candidate, req.identity);
      if (!authz.allowed) {
        return res.status(403).json({ status: 403, msg: "Forbidden" });
      }
    }

    const signed = await signSpacesUrl(String(fileUrl));
    return res.status(200).json({ status: 200, data: signed });
  } catch (error) {
    return res.status(400).json({
      status: 400,
      msg: error.message,
    });
  }
};

const uploadFileOnly = async (fileContent, fileName, ContentEncoding) => {
  const key = buildUniqueObjectKey("uploads", fileName);
  try {
    const uploaded = await uploadPrivateObject({
      buffer: fileContent,
      key,
      originalName: fileName,
    });
    return { statusCode: 200, data: uploaded.Location };
  } catch (err) {
    return { statusCode: 500, error: err };
  }
};

const sendMessageToGroup = async (req, res) => {
  const {
    chatId,
    chatName,
    messageContent,
    messageDetails,
    replyToMessageId,
  } = req.body;

  const senderId = String(req.identity?.subjectId || "");

  if (!chatId || !hasNonEmptyText(messageContent)) {
    return res.status(400).json({ error: "Chat ID and non-empty message are required." });
  }
  if (String(messageContent).length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      error: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
    });
  }

  try {
    const senderUser = await findHrmsUserById(senderId);
    if (!senderUser) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const senderName = senderUser.username;

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({ error: "Chat not found." });
    }
    const userInChat = chat.users.find(
      (user) => user.userId && user.userId.toString() === senderId
    );

    if (!userInChat) {
      return res.status(403).json({ error: "User is not part of the group." });
    }

    if (userInChat.status === "left") {
      return res
        .status(403)
        .json({ error: "You have left the group and cannot send messages." });
    }
    const replyTo = replyToMessageId
      ? await buildReplySnapshot(replyToMessageId, { chatId })
      : null;
    const newMessage = new Messages({
      message: { text: messageContent },
      chatName: chatName,
      chat: chatId,
      messageDetails: messageDetails || {},
      users: chat.users,
      sender: senderId,
      senderName: senderName,
      ...(replyTo ? { replyTo } : {}),
    });
    const savedMessage = await newMessage.save();

    chat.latestMessage = savedMessage._id;
    await chat.save();
    const populatedMsgDoc = await Messages.findById(savedMessage._id)
      .populate("chat");
    const msgObj = populatedMsgDoc ? populatedMsgDoc.toObject() : savedMessage.toObject();
    const [hydratedMsg] = await hydrateDocsWithHrmsUsers([msgObj], ["sender"]);
    if (hydratedMsg.chat) {
      const [hydratedChat] = await hydrateDocsWithHrmsUsers([hydratedMsg.chat], ["users.userId"]);
      hydratedMsg.chat = hydratedChat;
    }
    const populatedMessage = hydratedMsg;
      // console.log("populatedMessage",populatedMessage);

    dispatchGroupNotification({
      req,
      chat,
      senderId,
      senderName,
      text: messageContent,
      messageDetails,
      messageId: savedMessage._id,
      type: "group",
    });
     
    res.status(200).json(populatedMessage);
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ error: "An error occurred while sending the message." });
  }
};

const getGroupMessages = async (req, res) => {
  try {
    const { chatId, userId } = req.params;
    const rawLimit = req.query.limit;
    const rawBefore = req.query.before;
    const rawAfter = req.query.after;
    const rawAround = req.query.around;
    const parsedLimit =
      rawLimit !== undefined && rawLimit !== null && rawLimit !== ""
        ? parseInt(rawLimit, 10)
        : NaN;
    const hasPagination = !Number.isNaN(parsedLimit);
    const hasAround = Boolean(rawAround && mongoose.isValidObjectId(rawAround));
    const hasAfter = Boolean(
      hasPagination && rawAfter && mongoose.isValidObjectId(rawAfter)
    );

    const chat = await Chat.findById(chatId).select("isGroupChat users").lean();

    if (!chat || !chat.isGroupChat) {
      return res
        .status(404)
        .json({ success: false, msg: "Group chat not found." });
    }

    const userDetail = chat.users.find(
      (item) => item.userId && item.userId.toString() === userId
    );
    if (!userDetail) {
      return res.status(403).json({
        success: false,
        msg: "You are not a member of this group chat.",
      });
    }

    const groupClearedAt = await getClearedAt(
      String(req.identity?.subjectId || userId),
      "group",
      chatId
    );
    const condition = {
      chat: chatId,
      parentMessageId: null,
      "deletedFor.userId": { $ne: String(req.identity?.subjectId || userId) },
    };
    if (userDetail.status === "left" && userDetail.leftAt) {
      condition.createdAt = { $lt: new Date(userDetail.leftAt) };
    }
    if (groupClearedAt) {
      condition.createdAt = { ...(condition.createdAt || {}), $gt: groupClearedAt };
    }
    if (hasPagination && !hasAround && !hasAfter && rawBefore && mongoose.isValidObjectId(rawBefore)) {
      condition._id = { $lt: rawBefore };
    } else if (hasAfter && !hasAround) {
      condition._id = { $gt: rawAfter };
    }

    const groupSelect = {
      message: 1,
      messageDetails: 1,
      messageType: 1,
      feedback: 1,
      attachments: 1,
      sender: 1,
      createdAt: 1,
      replyCount: 1,
      lastReplyAt: 1,
      lastReplySenderName: 1,
      isDeleted: 1,
      isDeletedForEveryone: 1,
      deletedAt: 1,
      deletedBy: 1,
      editedAt: 1,
      replyTo: 1,
      reactions: 1,
    };

    let rawMessages;
    let hasMore = false;
    let hasMoreNewer = false;
    if (hasAround) {
      const safeLimit = Math.max(1, Math.min(100, parsedLimit || 30));
      const half = Math.max(1, Math.floor(safeLimit / 2));
      const [olderDocs, newerDocs] = await Promise.all([
        Messages.find({ ...condition, _id: { $lte: rawAround } })
          .sort({ _id: -1 })
          .limit(half + 1)
          .select(groupSelect)
          .lean(),
        Messages.find({ ...condition, _id: { $gt: rawAround } })
          .sort({ _id: 1 })
          .limit(half + 1)
          .select(groupSelect)
          .lean(),
      ]);
      hasMore = olderDocs.length > half;
      hasMoreNewer = newerDocs.length > half;
      rawMessages = [...olderDocs.slice(0, half).reverse(), ...newerDocs.slice(0, half)];
    } else if (hasPagination) {
      const safeLimit = Math.max(1, Math.min(50, parsedLimit || 30));
      const docs = await Messages.find(condition)
        .sort({ createdAt: hasAfter ? 1 : -1, _id: hasAfter ? 1 : -1 })
        .limit(safeLimit + 1)
        .select(groupSelect)
        .lean();
      hasMore = hasAfter ? false : docs.length > safeLimit;
      hasMoreNewer = hasAfter ? docs.length > safeLimit : false;
      rawMessages = hasAfter ? docs.slice(0, safeLimit) : docs.slice(0, safeLimit).reverse();
    } else {
      rawMessages = await Messages.find(condition)
        .sort({ createdAt: 1 })
        .select(groupSelect)
        .lean();
    }

    const messages = await hydrateDocsWithHrmsUsers(rawMessages, ["sender"]);

    const projectedMessages = await Promise.all(
      messages.map(async (msg) => {
        const deleted = isMessageDeletedForEveryone(msg);
        return {
          message: deleted ? "" : msg.message?.text || "",
          messageDetails: deleted ? null : msg.messageDetails,
          messageType: deleted ? "text" : msg.messageType || undefined,
          feedback: deleted ? null : msg.feedback || null,
          attachments: deleted ? [] : await signFeedbackAttachments(msg.attachments),
          date: msg.createdAt,
          id: msg._id,
          replyCount: Number(msg.replyCount || 0),
          lastReplyAt: msg.lastReplyAt || null,
          lastReplySenderName: msg.lastReplySenderName || "",
          isDeleted: deleted,
          isDeletedForEveryone: deleted,
          deletedAt: msg.deletedAt || null,
          deletedBy: msg.deletedBy || "",
          editedAt: msg.editedAt || null,
          replyTo: deleted ? null : await formatReplyToForResponse(msg.replyTo, groupClearedAt),
          reactions: deleted ? [] : Array.isArray(msg.reactions) ? msg.reactions : [],
          fromSelf: msg.sender?._id?.toString() === userId,
          sender: {
            id: msg.sender?._id,
            username: msg.sender?.username,
            profilePicture: msg.sender?.profilePicture,
            email: msg.sender?.email,
          },
        };
      })
    );

    const nextCursor = projectedMessages.length > 0 ? projectedMessages[0].id : null;
    const newerCursor =
      projectedMessages.length > 0
        ? projectedMessages[projectedMessages.length - 1].id
        : null;

    return res.json({
      success: true,
      data: projectedMessages,
      users: chat.users,
      deleteForEveryoneWindowMs: DELETE_FOR_EVERYONE_WINDOW_MS,
      ...(hasPagination || hasAround
        ? { hasMore, hasMoreNewer, nextCursor, newerCursor }
        : {}),
    });
  } catch (error) {
    //console.error("Error fetching group messages:", error);
    return res
      .status(500)
      .json({ success: false, msg: "Error fetching group chat messages." });
  }
};

const getUploadFileForGroup = async (req, res) => {
  try {
    const uploadFiles = req.files;
    const { chatName, chatId, uploadedKey, uploadId } = req.body;
    const sender = String(req.identity?.subjectId || "");
    const actor = await findHrmsUserById(sender);
    const senderName = actor?.username || "Unknown";

    if (!chatId || !sender) {
      return res.status(400).json({
        status: 400,
        message: "Chat ID is required.",
      });
    }

    const chat = await Chat.findById(chatId);

    if (!chat || !chat.isGroupChat) {
      return res.status(404).json({
        status: 404,
        message: "Group chat not found.",
      });
    }

    const userInChat = chat.users.find(
      (user) => user.userId && user.userId.toString() === sender
    );

    if (!userInChat) {
      return res.status(403).json({
        status: 403,
        message: "User is not part of the group.",
      });
    }

    // Check if the user's status is "left"
    if (userInChat.status === "left") {
      return res.status(403).json({
        status: 403,
        message: "You have left the group and cannot upload files.",
      });
    }

    let uploadedFileUrl = "";
    let fileName = "";
    let fileSize = 0;
    let mimeType = "application/octet-stream";

    if (uploadedKey && uploadId) {
      const verified = consumeVerifiedUpload({
        key: uploadedKey,
        uploadId,
        userId: sender,
        conversationType: "group",
        conversationId: String(chatId),
      });
      if (!verified) {
        return res.status(400).json({ status: 400, message: "Invalid or expired upload reference." });
      }
      uploadedFileUrl = buildSpacesObjectUrl(verified.key);
      fileName = verified.fileName;
      fileSize = verified.size;
      mimeType = verified.mimeType;
    } else {
      const validation = validateUploadFile(uploadFiles?.files);
      if (!validation.ok) {
        return res.status(400).json({ status: 400, message: validation.error });
      }
      const key = buildUniqueObjectKey("group", validation.cleanName);
      const uploaded = await uploadPrivateObject({
        buffer: uploadFiles.files.data,
        key,
        contentType: validation.mime,
        originalName: validation.cleanName,
      });
      uploadedFileUrl = uploaded.Location;
      fileName = validation.cleanName;
      fileSize = validation.size;
      mimeType = validation.mime;
    }

    const data = new Messages({
      message: { text: uploadedFileUrl },
      messageDetails: {
        fileName,
        fileSize,
        mimeType,
        ...(uploadedKey ? { key: uploadedKey } : {}),
        ...(sanitizeCaption(req.body?.caption)
          ? { caption: sanitizeCaption(req.body?.caption) }
          : {}),
      },
      users: chat.users.map((user) => user._id),
      sender: sender,
      chatName: chatName,
      senderName: senderName,
      chat: chatId,
    });
    
    await data.save();

    const groupCaption = sanitizeCaption(req.body?.caption);
    dispatchGroupNotification({
      req,
      chat,
      senderId: sender,
      senderName,
      text: uploadedFileUrl,
      messageDetails: { fileName, ...(groupCaption ? { caption: groupCaption } : {}) },
      messageId: data._id,
      type: "group",
    });

    const signedUrl = await signSpacesUrl(uploadedFileUrl);
    const responseData = {
      ...data.toObject(),
      message: { text: signedUrl },
    };

    return res.status(200).json({
      status: 200,
      msg: "File uploaded to group chat",
      data: responseData,
    });
  } catch (error) {
    //console.error("Error in getUploadFileForGroup:", error);
    return res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};


const getAudioUrlForGroup = async (req, res) => {
  try {
    const { chatName, senderName, sender, chatId, audio } = req.body;

    if (!audio || !chatId) {
      return res.status(400).json({
        status: 400,
        msg: "Audio file and chatId are required.",
      });
    }

    const isMp3 = /^data:audio\/(mp3|mpeg)/i.test(audio);
    const ext = isMp3 ? "mp3" : "webm";
    const contentType = isMp3 ? "audio/mpeg" : "audio/webm";
    const base64Data = audio.replace(/^data:audio\/[^;]+(?:;[^;]+)*;base64,/i, "");
    const buffer = Buffer.from(base64Data, "base64");

    const chat = await Chat.findById(chatId);

    if (!chat) {
      return res.status(404).json({
        status: 404,
        msg: "Chat not found.",
      });
    }

    if (!chat.isGroupChat) {
      return res.status(400).json({
        status: 400,
        msg: "The chat is not a valid group chat.",
      });
    }

    const userInChat = chat.users.find(
      (user) => user.userId && user.userId.toString() === sender.toString()
    );

    if (!userInChat) {
      return res.status(400).json({
        status: 400,
        msg: "User is not part of the group.",
      });
    }

    // Check if the user has left the group
    if (userInChat.status === "left") {
      return res.status(403).json({
        status: 403,
        msg: "You have left the group and cannot upload audio files.",
      });
    }


    // Prepare S3 upload parameters
    const params = {
      Bucket: process.env.AWS_BUCKETNAME,
      Key: `audio/group/${Date.now()}.${ext}`,
      Body: buffer,
      ContentType: contentType,
      ACL:'public-read'
    };

    const awsUploadResponse = await s3.upload(params).promise();

    const messageData = new Messages({
      message: { text: awsUploadResponse.Location },
      users: chat.users.map((user) => user._id),
      sender: sender,
      chatName: chatName,
      senderName: senderName,
      chat: chatId,
    });

    await messageData.save();

    dispatchGroupNotification({
      req,
      chat,
      senderId: sender,
      senderName,
      text: awsUploadResponse.Location,
      messageId: messageData._id,
      type: "group",
    });

    return res.status(200).json({
      status: 200,
      msg: "Audio file uploaded successfully to the group.",
      data: messageData,
    });
  } catch (error) {
    return res.status(500).json({
      status: 500,
      msg: "Server error. Please try again later.",
      error: error.message,
    });
  }
};
const TERMINAL_CALL_STATUSES = ["completed", "missed", "declined", "cancelled", "failed"];

async function emitCallMessageRealtime({
  req,
  ioOverride = null,
  messageDoc,
  conversationType = "dm",
  isCreate = false,
} = {}) {
  const io = ioOverride || req?.app?.get?.("io");
  const onlineUsers = global.onlineUsers;
  if (!io || !messageDoc?._id) return;

  const doc = messageDoc;
  const docId = String(doc._id);
  const createdAt = doc.createdAt || new Date();
  const deletedSet = new Set(
    Array.isArray(doc.deletedFor) ? doc.deletedFor.map(String) : []
  );

  const orgUsers = await listAuthorizedChatUsers({
    excludeId: null,
    orgId: req?.identity?.orgId || "",
    isGlobalSuper: req?.identity?.globalRole === "super_admin",
  }).catch(() => []);

  const nameToId = new Map();
  const idToName = new Map();
  for (const u of orgUsers || []) {
    if (!u?._id) continue;
    const uid = String(u._id);
    const uname = String(u.username || "").trim();
    if (uname) nameToId.set(uname.toLowerCase(), uid);
    idToName.set(uid, uname);
  }

  const rawParticipants = Array.isArray(doc.users) ? doc.users : [];
  const participantIds = new Set();
  for (const entry of rawParticipants) {
    const raw =
      entry && typeof entry === "object"
        ? String(entry.userId || entry._id || "")
        : String(entry || "");
    if (!raw) continue;
    if (/^[0-9a-fA-F]{24}$/.test(raw)) {
      participantIds.add(raw);
    } else {
      const mapped = nameToId.get(raw.trim().toLowerCase());
      if (mapped) participantIds.add(mapped);
    }
  }
  if (doc.sender) {
    const sRaw = String(doc.sender);
    if (/^[0-9a-fA-F]{24}$/.test(sRaw)) participantIds.add(sRaw);
    else {
      const mapped = nameToId.get(sRaw.trim().toLowerCase());
      if (mapped) participantIds.add(mapped);
    }
  }

  const convIdForPref =
    conversationType === "group" && doc.chat ? String(doc.chat) : "";
  const clearedMap = new Map();
  if (participantIds.size > 0) {
    try {
      const ConversationPreference = require("../models/ConversationPreferenceModel");
      const prefQuery = {
        userId: { $in: Array.from(participantIds) },
        conversationType,
        clearedAt: { $ne: null },
      };
      if (convIdForPref) prefQuery.conversationId = convIdForPref;
      const prefs = await ConversationPreference.find(prefQuery)
        .select("userId conversationId clearedAt")
        .lean();
      for (const p of prefs || []) {
        if (p?.userId && p?.clearedAt) {
          clearedMap.set(
            `${String(p.userId)}:${String(p.conversationId || "")}`,
            new Date(p.clearedAt).getTime()
          );
        }
      }
    } catch {
      // ignore pref lookup errors
    }
  }

  const msgTs = new Date(createdAt).getTime();
  const senderLower = String(doc.sender || "").trim().toLowerCase();
  const dmPeerName =
    conversationType === "dm"
      ? rawParticipants.find(
          (u) => typeof u === "string" && u.trim().toLowerCase() !== senderLower
        ) || ""
      : "";

  const callUpdatePayload = {
    id: docId,
    messageId: docId,
    messageType: "call",
    call: doc.call || null,
    message: doc.message?.text || "",
    sender: doc.sender || "",
    to: dmPeerName,
    ...(doc.chat ? { chatId: String(doc.chat) } : {}),
    createdAt,
    date: createdAt,
  };

  if (isCreate && conversationType === "group" && doc.chat) {
    io.to(String(doc.chat)).emit("group-msg-receive", {
      id: docId,
      message: doc.message?.text || "",
      messageType: "call",
      call: doc.call || null,
      senderName: doc.sender || "Unknown",
      chatName: doc.chatName || "",
      sender: nameToId.get(senderLower) || String(doc.sender || ""),
      chatId: String(doc.chat),
      date: createdAt,
      createdAt,
    });
  }

  for (const uid of participantIds) {
    if (deletedSet.has(uid)) continue;
    const uname = idToName.get(uid) || "";
    const otherUid =
      conversationType === "dm"
        ? Array.from(participantIds).find((id) => id !== uid) || ""
        : convIdForPref;
    const clearedTs = clearedMap.get(`${uid}:${otherUid}`) || 0;
    if (clearedTs && msgTs <= clearedTs) continue;

    if (
      isCreate &&
      conversationType === "dm" &&
      uname.trim().toLowerCase() !== senderLower
    ) {
      io.to(`user:${uid}`).emit("msg-recieve", {
        id: docId,
        message: doc.message?.text || "",
        messageType: "call",
        call: doc.call || null,
        sender: doc.sender || "",
        date: createdAt,
        createdAt,
      });
    }
    io.to(`user:${uid}`).emit("messages:call-updated", callUpdatePayload);
  }

  if (participantIds.size === 0 && onlineUsers) {
    for (const uname of rawParticipants) {
      if (typeof uname !== "string") continue;
      const sockId = onlineUsers.get(uname);
      if (sockId) {
        io.to(sockId).emit("messages:call-updated", callUpdatePayload);
      }
    }
  }
}

//start voice call api 
const startCall = async(req, res) => {
  try {
      const { from, to, message } = req.body;

      const voiceCall = await Messages.create({
          message: { text: message || "Voice Call" },
          users: [from, to],
          sender: from,
          messageType: "call",
          call: {
            kind: "voice",
            status: "ringing",
            startedAt: null,
            endedAt: null,
            durationSec: 0,
          },
      });
      
      if (voiceCall) {
          emitCallLogUpdated({ req, messageDoc: voiceCall }).catch(() => {});
          emitCallMessageRealtime({
            req,
            messageDoc: voiceCall,
            conversationType: "dm",
            isCreate: true,
          }).catch(() => {});
          try {
            global.onCallMessageCreated?.({
              callMessageId: String(voiceCall._id),
              createdAt: voiceCall.createdAt,
              callerKey: from,
              calleeKey: to,
            });
          } catch {
            // watchdog failure must never break a call
          }
          dispatchDmNotification({
            req,
            toUsername: to,
            text: message,
            messageId: voiceCall._id,
            type: "voice_call",
          });
          res.status(201).json({
              status: 201,
              success: true,
              message: "Voice call started",
              data: voiceCall,
          });
      } else {
          res.status(500).json({
              status: 500,
              success: false,
              message: "Failed to start the voice call",
          });
      }
  } catch (error) {
      res.status(400).json({
          status: 400,
          message: error.message,
      });
  }
};

//start video call api
const startVideoCall = async (req, res) => {
  try {
    const { from, to, message } = req.body;
    const videoCall = await Messages.create({
      message: { text: message || "Video Call" },
      users: [from, to],
      sender: from,
      messageType: "call",
      call: {
        kind: "video",
        status: "ringing",
        startedAt: null,
        endedAt: null,
        durationSec: 0,
      },
    });

    if (videoCall) {
      emitCallLogUpdated({ req, messageDoc: videoCall }).catch(() => {});
      emitCallMessageRealtime({
        req,
        messageDoc: videoCall,
        conversationType: "dm",
        isCreate: true,
      }).catch(() => {});
      try {
        global.onCallMessageCreated?.({
          callMessageId: String(videoCall._id),
          createdAt: videoCall.createdAt,
          callerKey: from,
          calleeKey: to,
        });
      } catch {
        // watchdog failure must never break a call
      }
      dispatchDmNotification({
        req,
        toUsername: to,
        text: message,
        messageId: videoCall._id,
        type: "video_call",
      });
      res.status(201).json({
        status: 201,
        success: true,
        message: "videoCall call started",
        data: videoCall,
      });
    } else {
      res.status(500).json({
        status: 500,
        success: false,
        message: "Failed to start the videoCall call",
      });
    }
  } catch (error) {
    res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};

const startGroupCall = async (req, res) => {
  try {
    const { from, chatId, message } = req.body;
    const chat = await Chat.findById(chatId);

    const groupVoiceCall = await Messages.create({
      message: { text: message || "Voice Call" },
      chat: chatId,
      chatName: chat?.chatName || "",
      users: chat.users,
      sender: from,
      messageType: "call",
      call: {
        kind: "voice",
        status: "ringing",
        startedAt: null,
        endedAt: null,
        durationSec: 0,
      },
    });

    if (groupVoiceCall) {
      emitCallLogUpdated({ req, messageDoc: groupVoiceCall }).catch(() => {});
      emitCallMessageRealtime({
        req,
        messageDoc: groupVoiceCall,
        conversationType: "group",
        isCreate: true,
      }).catch(() => {});
      dispatchGroupNotification({
        req,
        chat,
        senderId: req.identity?.subjectId || from,
        senderName: from,
        text: message,
        messageId: groupVoiceCall._id,
        type: "group_voice_call",
      });
      res.status(201).json({
        status: 201,
        success: true,
        message: "Group voice call started",
        data: groupVoiceCall,
      });
    } else {
      res.status(500).json({
        status: 500,
        success: false,
        message: "Failed to start the group voice call",
      });
    }
  } catch (error) {
    res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};

const startGroupVideoCall = async (req, res) => {
  try {
    const { from, chatId, message } = req.body;
    const groupChat = await Chat.findById(chatId);

    const groupVideoCall = await Messages.create({
      message: { text: message || "Video Call" },
      chat: chatId,
      chatName: groupChat?.chatName || "",
      users: groupChat.users,
      sender: from,
      messageType: "call",
      call: {
        kind: "video",
        status: "ringing",
        startedAt: null,
        endedAt: null,
        durationSec: 0,
      },
    });
    if (groupVideoCall) {
      emitCallLogUpdated({ req, messageDoc: groupVideoCall }).catch(() => {});
      emitCallMessageRealtime({
        req,
        messageDoc: groupVideoCall,
        conversationType: "group",
        isCreate: true,
      }).catch(() => {});
      dispatchGroupNotification({
        req,
        chat: groupChat,
        senderId: req.identity?.subjectId || from,
        senderName: from,
        text: message,
        messageId: groupVideoCall._id,
        type: "group_video_call",
      });
      res.status(201).json({
        status: 201,
        success: true,
        message: "Group video call started",
        data: groupVideoCall,
      });
    } else {
      res.status(500).json({
        status: 500,
        success: false,
        message: "Failed to start the group video call",
      });
    }
  } catch (error) {
    res.status(400).json({
      status: 400,
      message: error.message,
    });
  }
};

const sendMessageToChannel = async (req,res)=>{
try {
  const {channelId, messageContent, messageDetails, replyToMessageId} = req.body;
  if (!channelId || !hasNonEmptyText(messageContent)) {
    return res.status(400).json({ message: "Channel ID and non-empty message are required." });
  }
  if (String(messageContent).length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      message: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
    });
  }
  const senderId = String(req.identity?.subjectId || "");
  const actor = await findHrmsUserById(senderId);
  const senderName = actor?.username || "Unknown";

  const channel = await Channel.findById(channelId)
  if(!channel){
    return res.status(404).json({message:"Channel Not Found"})
  }
  const isParticipant = (channel.participants || []).some(
    (p) => String(p?.user?._id || p?.user || "") === senderId
  );
  const isApprovedPublic =
    channel.privacy === "public" && channel.status === "approved";
  if (!isParticipant && !isApprovedPublic && req.identity?.globalRole !== "super_admin") {
    return res.status(403).json({ message: "Forbidden: Not a channel member" });
  }

  const replyTo = replyToMessageId
    ? await buildReplySnapshot(replyToMessageId, { channelId })
    : null;

  //Create a new Message
  const newMessage = new Messages({
    message:{text:messageContent},
    chatName:channel.name,
    sender:senderId,
    senderName:senderName,
    users: channel.participants.map(participant => participant.user.toString()),
    channels:channelId,
    messageDetails:messageDetails || {},
    ...(replyTo ? { replyTo } : {}),
  })

//  console.log("new Message",newMessage);
  
  await newMessage.save()

  channel.messages.push(newMessage._id)
  await channel.save()
 
  const rawChannelMessage = await Messages.findById(newMessage._id).populate("channels").lean();
  const [hydratedChannelMsg] = await hydrateDocsWithHrmsUsers([rawChannelMessage], ["sender"]);
  if (hydratedChannelMsg && hydratedChannelMsg.channels) {
    const [hydratedChannel] = await hydrateDocsWithHrmsUsers([hydratedChannelMsg.channels], ["participants.user"]);
    hydratedChannelMsg.channels = hydratedChannel;
  }
  const populatedChannelMessage = hydratedChannelMsg;
//  console.log("populatedChannelMessage",populatedChannelMessage);

  dispatchChannelNotification({
    req,
    channel,
    senderId,
    senderName,
    text: messageContent,
    messageDetails,
    messageId: newMessage._id,
    type: "channel",
  });
  
  return res.status(201).json({message:"Message Sent",data:populatedChannelMessage})
} catch (error) {
  console.error(err);
  return res.status(500).json({message:"Server Error",error:err.message})
}
}

const getChannelMessages = async (req, res) => {
  try {
    const { channelId, userId } = req.params;
    const rawLimit = req.query.limit;
    const rawBefore = req.query.before;
    const rawAfter = req.query.after;
    const rawAround = req.query.around;
    const parsedLimit =
      rawLimit !== undefined && rawLimit !== null && rawLimit !== ""
        ? parseInt(rawLimit, 10)
        : NaN;
    const hasPagination = !Number.isNaN(parsedLimit);
    const hasAround = Boolean(rawAround && mongoose.isValidObjectId(rawAround));
    const hasAfter = Boolean(
      hasPagination && rawAfter && mongoose.isValidObjectId(rawAfter)
    );

    const channel = await Channel.findById(channelId)
      .select("isChannel participants")
      .lean();

    // Check if the channel exists and is a valid channel
    if (!channel || !channel.isChannel) {
      return res.status(404).json({
        success: false,
        message: "Channel not found or not a valid channel.",
      });
    }

    const channelClearedAt = await getClearedAt(
      String(req.identity?.subjectId || userId),
      "channel",
      channelId
    );
    const condition = {
      channels: channelId,
      parentMessageId: null,
      "deletedFor.userId": { $ne: String(req.identity?.subjectId || userId) },
      ...(channelClearedAt ? { createdAt: { $gt: channelClearedAt } } : {}),
    };
    if (hasPagination && !hasAround && !hasAfter && rawBefore && mongoose.isValidObjectId(rawBefore)) {
      condition._id = { $lt: rawBefore };
    } else if (hasAfter && !hasAround) {
      condition._id = { $gt: rawAfter };
    }

    const channelSelect = {
      message: 1,
      messageDetails: 1,
      messageType: 1,
      feedback: 1,
      attachments: 1,
      sender: 1,
      createdAt: 1,
      replyCount: 1,
      lastReplyAt: 1,
      lastReplySenderName: 1,
      isDeleted: 1,
      isDeletedForEveryone: 1,
      deletedAt: 1,
      deletedBy: 1,
      editedAt: 1,
      replyTo: 1,
      reactions: 1,
    };

    let rawMessages;
    let hasMore = false;
    let hasMoreNewer = false;
    if (hasAround) {
      const safeLimit = Math.max(1, Math.min(100, parsedLimit || 30));
      const half = Math.max(1, Math.floor(safeLimit / 2));
      const [olderDocs, newerDocs] = await Promise.all([
        Messages.find({ ...condition, _id: { $lte: rawAround } })
          .sort({ _id: -1 })
          .limit(half + 1)
          .select(channelSelect)
          .lean(),
        Messages.find({ ...condition, _id: { $gt: rawAround } })
          .sort({ _id: 1 })
          .limit(half + 1)
          .select(channelSelect)
          .lean(),
      ]);
      hasMore = olderDocs.length > half;
      hasMoreNewer = newerDocs.length > half;
      rawMessages = [...olderDocs.slice(0, half).reverse(), ...newerDocs.slice(0, half)];
    } else if (hasPagination) {
      const safeLimit = Math.max(1, Math.min(50, parsedLimit || 30));
      const docs = await Messages.find(condition)
        .sort({ createdAt: hasAfter ? 1 : -1, _id: hasAfter ? 1 : -1 })
        .limit(safeLimit + 1)
        .select(channelSelect)
        .lean();
      hasMore = hasAfter ? false : docs.length > safeLimit;
      hasMoreNewer = hasAfter ? docs.length > safeLimit : false;
      rawMessages = hasAfter ? docs.slice(0, safeLimit) : docs.slice(0, safeLimit).reverse();
    } else {
      rawMessages = await Messages.find(condition)
        .sort({ createdAt: 1 })
        .select(channelSelect)
        .lean();
    }

    const messages = await hydrateDocsWithHrmsUsers(rawMessages, ["sender"]);

    // Project the messages to match the desired response structure
    const projectedChannelMessages = await Promise.all(
      messages.map(async (msg) => {
        const deleted = isMessageDeletedForEveryone(msg);
        return {
          message: deleted ? "" : msg.message?.text || "",
          messageDetails: deleted ? null : msg.messageDetails,
          messageType: deleted ? "text" : msg.messageType || undefined,
          feedback: deleted ? null : msg.feedback || null,
          attachments: deleted ? [] : await signFeedbackAttachments(msg.attachments),
          date: msg.createdAt,
          id: msg._id,
          replyCount: Number(msg.replyCount || 0),
          lastReplyAt: msg.lastReplyAt || null,
          lastReplySenderName: msg.lastReplySenderName || "",
          isDeleted: deleted,
          isDeletedForEveryone: deleted,
          deletedAt: msg.deletedAt || null,
          deletedBy: msg.deletedBy || "",
          editedAt: msg.editedAt || null,
          replyTo: deleted ? null : await formatReplyToForResponse(msg.replyTo, channelClearedAt),
          reactions: deleted ? [] : Array.isArray(msg.reactions) ? msg.reactions : [],
          fromSelf: msg.sender?._id?.toString() === userId,
          sender: {
            id: msg.sender?._id,
            username: msg.sender?.username,
            profilePicture: msg.sender?.profilePicture,
            email: msg.sender?.email,
          },
        };
      })
    );

    const nextCursor =
      projectedChannelMessages.length > 0 ? projectedChannelMessages[0].id : null;
    const newerCursor =
      projectedChannelMessages.length > 0
        ? projectedChannelMessages[projectedChannelMessages.length - 1].id
        : null;

    // Return the response
    return res.status(200).json({
      success: true,
      message: "Messages fetched successfully.",
      data: projectedChannelMessages,
      participants: channel.participants,
      deleteForEveryoneWindowMs: DELETE_FOR_EVERYONE_WINDOW_MS,
      ...(hasPagination || hasAround
        ? { hasMore, hasMoreNewer, nextCursor, newerCursor }
        : {}),
    });
  } catch (error) {
    console.error("Error fetching channel messages:", error);
    return res.status(500).json({
      success: false,
      message: "Server error while fetching channel messages.",
      error: error.message,
    });
  }
};


const getUploadFileForChannel = async (req, res) => {
 try {
  const uploadFiles = req.files;
  const { channelId, senderName, uploadedKey, uploadId } = req.body;
  const sender = String(req.identity?.subjectId || "");

  if (!channelId || !sender) {
    return res.status(400).json({ message: "Channel ID and sender are required." });
  }

  const channel = await Channel.findById(channelId);

  if (!channel || !channel.isChannel) {
    return res.status(404).json({ message: "Channel not found." });
  }

  let uploadedFileUrl = "";
  let fileName = "";
  let fileSize = 0;
  let mimeType = "application/octet-stream";

  if (uploadedKey && uploadId) {
    const verified = consumeVerifiedUpload({
      key: uploadedKey,
      uploadId,
      userId: sender,
      conversationType: "channel",
      conversationId: String(channelId),
    });
    if (!verified) {
      return res.status(400).json({ message: "Invalid or expired upload reference." });
    }
    uploadedFileUrl = buildSpacesObjectUrl(verified.key);
    fileName = verified.fileName;
    fileSize = verified.size;
    mimeType = verified.mimeType;
  } else {
    const validation = validateUploadFile(uploadFiles?.files);
    if (!validation.ok) {
      return res.status(400).json({ message: validation.error });
    }
    const key = buildUniqueObjectKey("channel", validation.cleanName);
    const uploaded = await uploadPrivateObject({
      buffer: uploadFiles.files.data,
      key,
      contentType: validation.mime,
      originalName: validation.cleanName,
    });
    uploadedFileUrl = uploaded.Location;
    fileName = validation.cleanName;
    fileSize = validation.size;
    mimeType = validation.mime;
  }

  const channelCaption = sanitizeCaption(req.body?.caption);
  const newMessage = new Messages({
    message: { text: uploadedFileUrl },
    chatName: channel.name,
    sender: sender,
    senderName: senderName,
    users: channel.participants.map((participant) => participant.user.toString()),
    channels: channelId,
    messageDetails: {
      fileName,
      fileSize,
      mimeType,
      ...(uploadedKey ? { key: uploadedKey } : {}),
      ...(channelCaption ? { caption: channelCaption } : {}),
    },
  });

  await newMessage.save();
  dispatchChannelNotification({
    req,
    channel,
    senderId: sender,
    senderName,
    text: uploadedFileUrl,
    messageDetails: { fileName, ...(channelCaption ? { caption: channelCaption } : {}) },
    messageId: newMessage._id,
    type: "channel",
  });
  const signedUrl = await signSpacesUrl(uploadedFileUrl);
  const responseData = {
    ...newMessage.toObject(),
    message: { text: signedUrl },
  };
  return res.status(200).json({ message: "File uploaded successfully.", data: responseData });
 } catch (error) {
  console.error("Error uploading file:", error);
  return res.status(500).json({ message: "File upload failed.", error: error.message });
 }
}

const getAudioForChannel = async(req, res) => {
  try {
    const {channelId,senderName,sender, audio} = req.body
    if(!audio || !channelId){
      return res.status(400).json({message:"Audio and Channel ID are required"})
    }
    const isMp3 = /^data:audio\/(mp3|mpeg)/i.test(audio);
    const ext = isMp3 ? "mp3" : "webm";
    const contentType = isMp3 ? "audio/mpeg" : "audio/webm";
    const base64Data = audio.replace(/^data:audio\/[^;]+(?:;[^;]+)*;base64,/i, "");
    const buffer = Buffer.from(base64Data, "base64");

    const channel = await Channel.findById(channelId)

    if (!channel || !channel.isChannel) {        
      return res.status(404).json({ message: "Channel not found." });
    }
    const params = {
      Bucket: process.env.AWS_BUCKETNAME,
      Key: `audio/channel/${Date.now()}.${ext}`,
      Body: buffer,
      ContentType: contentType,
      ACL:'public-read'
    };

    const awsUploadResponse = await s3.upload(params).promise();

    const newMessage = new Messages({
      message: { text: awsUploadResponse.Location },
      chatName: channel.name,
      sender: sender,
      senderName: senderName,
      users: channel.participants.map((participant) => participant.user.toString()),
      channels: channelId,
    })

    await newMessage.save()
    dispatchChannelNotification({
      req,
      channel,
      senderId: sender,
      senderName,
      text: awsUploadResponse.Location,
      messageId: newMessage._id,
      type: "channel",
    });
    return res.status(200).json({ message: "Audio uploaded successfully." ,data: newMessage });
  } catch (error) {
    console.error("Error uploading audio:", error);
    return res.status(500).json({ message: "Audio upload failed.", error: error.message });
    }
 
}
const getRecentChats = async (req, res) => {
  try {
    const userId = req.user?.id || req.identity?.subjectId;
    const hrmsUser = await findHrmsUserById(userId);
    if (!hrmsUser || !hrmsUser.username) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const myUsername = hrmsUser.username;
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

    const myUsernameLower = myUsername.trim().toLowerCase();
    const buildRecentLastMessage = (doc, isGroupOrChannel = false) => {
      if (!doc || !doc._id) return null;
      const deleted = isMessageDeletedForEveryone(doc);
      const senderStr = String(doc.sender || "").trim();
      const fromSelf = isGroupOrChannel
        ? senderStr === String(userId) ||
          (doc.senderName &&
            String(doc.senderName).trim().toLowerCase() === myUsernameLower)
        : senderStr.toLowerCase() === myUsernameLower;
      return {
        id: String(doc._id),
        _id: String(doc._id),
        message: deleted ? "" : String(doc.message?.text || ""),
        messageType: deleted ? "text" : doc.messageType || "",
        messageDetails: deleted ? null : doc.messageDetails || null,
        call: deleted ? null : doc.call || null,
        sender: senderStr,
        senderName: String(doc.senderName || (!isGroupOrChannel ? senderStr : "")),
        fromSelf,
        deliveredAt: doc.deliveredAt || null,
        readAt: doc.readAt || null,
        isDeletedForEveryone: deleted,
        createdAt: doc.createdAt,
        date: doc.createdAt,
      };
    };

    const dmPromise = Messages.aggregate([
      {
        $match: {
          users: myUsername,
          parentMessageId: null,
          "deletedFor.userId": { $ne: String(userId) },
          createdAt: { $gte: fortyEightHoursAgo },
          $and: [
            { $or: [{ chat: { $exists: false } }, { chat: null }] },
            { $or: [{ channels: { $exists: false } }, { channels: null }] },
          ],
        },
      },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $project: {
          _id: 1,
          createdAt: 1,
          sender: 1,
          "message.text": 1,
          messageType: 1,
          messageDetails: 1,
          call: 1,
          deliveredAt: 1,
          readAt: 1,
          isDeleted: 1,
          isDeletedForEveryone: 1,
          otherUser: {
            $first: {
              $filter: {
                input: "$users",
                as: "u",
                cond: { $ne: ["$$u", myUsername] },
              },
            },
          },
        },
      },
      {
        $match: {
          otherUser: { $type: "string", $ne: "" },
        },
      },
      {
        $group: {
          _id: "$otherUser",
          lastMessageAt: { $first: "$createdAt" },
          lastDoc: { $first: "$$ROOT" },
        },
      },
      { $sort: { lastMessageAt: -1 } },
      { $limit: 20 },
    ]);

    const groupPromise = (async () => {
      const userGroups = await Chat.find({
        isGroupChat: true,
        users: {
          $elemMatch: {
            userId: userId,
            status: { $ne: "left" },
          },
        },
      })
        .select("_id chatName")
        .lean();

      if (!userGroups.length) return [];

      const groupIds = userGroups.map((g) => g._id);
      const nameById = new Map(userGroups.map((g) => [String(g._id), g.chatName]));

      const groupAgg = await Messages.aggregate([
        {
          $match: {
            chat: { $in: groupIds },
            parentMessageId: null,
            "deletedFor.userId": { $ne: String(userId) },
            createdAt: { $gte: fortyEightHoursAgo },
          },
        },
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $group: {
            _id: "$chat",
            lastMessageAt: { $first: "$createdAt" },
            lastDoc: { $first: "$$ROOT" },
          },
        },
        { $sort: { lastMessageAt: -1 } },
        { $limit: 20 },
      ]);

      return groupAgg.map((g) => ({
        type: "group",
        chatId: String(g._id),
        chatName: nameById.get(String(g._id)) || "",
        lastMessageAt: g.lastMessageAt,
        lastMessage: buildRecentLastMessage(g.lastDoc, true),
      }));
    })();

    const channelPromise = (async () => {
      const userChannels = await Channel.find({
        isChannel: true,
        status: { $ne: "rejected" },
        "participants.user": userId,
      })
        .select("_id name")
        .lean();

      if (!userChannels.length) return [];
      const channelIds = userChannels.map((c) => c._id);
      const nameById = new Map(userChannels.map((c) => [String(c._id), c.name]));

      const chAgg = await Messages.aggregate([
        {
          $match: {
            channels: { $in: channelIds },
            parentMessageId: null,
            "deletedFor.userId": { $ne: String(userId) },
            createdAt: { $gte: fortyEightHoursAgo },
          },
        },
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $group: {
            _id: "$channels",
            lastMessageAt: { $first: "$createdAt" },
            lastDoc: { $first: "$$ROOT" },
          },
        },
        { $sort: { lastMessageAt: -1 } },
        { $limit: 20 },
      ]);

      return chAgg.map((c) => ({
        type: "channel",
        channelId: String(c._id),
        channelName: nameById.get(String(c._id)) || "",
        lastMessageAt: c.lastMessageAt,
        lastMessage: buildRecentLastMessage(c.lastDoc, true),
      }));
    })();

    const [dmRecentRaw, groupRecent, channelRecent, clearedMap] = await Promise.all([
      dmPromise,
      groupPromise,
      channelPromise,
      getClearedAtMap(userId),
    ]);

    const dmRecent = dmRecentRaw.map((d) => ({
      type: "dm",
      username: d._id,
      lastMessageAt: d.lastMessageAt,
      lastMessage: buildRecentLastMessage(d.lastDoc, false),
    }));

    let recentCandidates = [...dmRecent, ...groupRecent, ...channelRecent];
    if (clearedMap.size > 0) {
      const dmNames = dmRecent.map((d) => d.username).filter(Boolean);
      const dmResolvedMap = dmNames.length > 0 ? await resolveSenders(dmNames, { actorId: userId }) : new Map();
      recentCandidates = recentCandidates.filter((item) => {
        if (item.type === "group") {
          const clearedAt = clearedMap.get(`group:${item.chatId}`);
          return !clearedAt || new Date(item.lastMessageAt) > clearedAt;
        }
        if (item.type === "channel") {
          const clearedAt = clearedMap.get(`channel:${item.channelId}`);
          return !clearedAt || new Date(item.lastMessageAt) > clearedAt;
        }
        const resolved = dmResolvedMap.get(String(item.username || "").trim());
        const clearedAt = resolved?.id ? clearedMap.get(`dm:${resolved.id}`) : null;
        return !clearedAt || new Date(item.lastMessageAt) > clearedAt;
      });
    }

    const recent = recentCandidates
      .sort((a, b) => new Date(b.lastMessageAt) - new Date(a.lastMessageAt))
      .slice(0, 20);

    return res.status(200).json({ status: true, data: recent });
  } catch (error) {
    console.error("Error fetching recent chats:", error.message);
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const markMessagesDelivered = async (req, res) => {
  try {
    const userId = req.identity?.subjectId || req.user?.id;
    const recipient = await findHrmsUserById(userId);
    if (!recipient?.username) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const { messageIds, fromUsername } = req.body || {};

    if (fromUsername) {
      const candidates = await listAuthorizedChatUsers({
        excludeId: userId,
        search: fromUsername,
        orgId,
        isGlobalSuper,
      });
      const targetKey = String(fromUsername).trim().toLowerCase();
      const senderUser = (candidates || []).find(
        (u) => String(u?.username || "").trim().toLowerCase() === targetKey
      );
      if (!senderUser) {
        return res.status(403).json({ status: false, msg: "Forbidden" });
      }
    }

    const filter = {
      users: recipient.username,
      sender: fromUsername ? String(fromUsername) : { $ne: recipient.username },
      deliveredAt: null,
      $and: [
        { $or: [{ chat: { $exists: false } }, { chat: null }] },
        { $or: [{ channels: { $exists: false } }, { channels: null }] },
      ],
    };

    if (Array.isArray(messageIds) && messageIds.length > 0) {
      filter._id = { $in: messageIds };
    }

    const pending = await Messages.find(filter)
      .select("_id sender")
      .lean();

    if (pending.length === 0) {
      return res.status(200).json({ status: true, updatedCount: 0 });
    }

    const now = new Date();
    const ids = pending.map((m) => m._id);
    await Messages.updateMany(
      { _id: { $in: ids }, deliveredAt: null },
      { $set: { deliveredAt: now } }
    );

    // Notify online senders by socket
    const bySender = new Map();
    for (const m of pending) {
      if (!m.sender) continue;
      if (!bySender.has(m.sender)) bySender.set(m.sender, []);
      bySender.get(m.sender).push(String(m._id));
    }

    const io = req.app?.get("io");
    const onlineUsers = global.onlineUsers;
    if (io) {
      for (const [senderUsername, msgIds] of bySender.entries()) {
        const senderCandidates = await listAuthorizedChatUsers({
          excludeId: userId,
          search: senderUsername,
          orgId,
          isGlobalSuper,
        });
        const skey = String(senderUsername).trim().toLowerCase();
        const senderMatch = (senderCandidates || []).find(
          (u) => String(u?.username || "").trim().toLowerCase() === skey
        );
        const statusPayload = {
          ids: msgIds,
          deliveredAt: now,
          recipientUsername: recipient.username,
        };
        if (senderMatch?._id) {
          io.to(`user:${String(senderMatch._id)}`).emit("messages:status", statusPayload);
        }
        const senderSocketId = onlineUsers?.get(senderUsername);
        if (senderSocketId) {
          io.to(senderSocketId).emit("messages:status", statusPayload);
        }
      }
    }

    return res.status(200).json({ status: true, updatedCount: ids.length, deliveredAt: now });
  } catch (error) {
    console.error("markMessagesDelivered error:", error.message);
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const markMessagesRead = async (req, res) => {
  try {
    const userId = req.identity?.subjectId || req.user?.id;
    const reader = await findHrmsUserById(userId);
    if (!reader?.username) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const { fromUsername, messageIds } = req.body || {};
    if (!fromUsername) {
      return res.status(400).json({ status: false, msg: "fromUsername is required" });
    }

    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const candidates = await listAuthorizedChatUsers({
      excludeId: userId,
      search: fromUsername,
      orgId,
      isGlobalSuper,
    });
    const targetKey = String(fromUsername).trim().toLowerCase();
    const senderUser = (candidates || []).find(
      (u) => String(u?.username || "").trim().toLowerCase() === targetKey
    );
    if (!senderUser) {
      return res.status(403).json({ status: false, msg: "Forbidden" });
    }

    const filter = {
      users: { $all: [reader.username, senderUser.username] },
      sender: senderUser.username,
      readAt: null,
      $and: [
        { $or: [{ chat: { $exists: false } }, { chat: null }] },
        { $or: [{ channels: { $exists: false } }, { channels: null }] },
      ],
    };

    if (Array.isArray(messageIds) && messageIds.length > 0) {
      filter._id = { $in: messageIds };
    }

    const unread = await Messages.find(filter).select("_id deliveredAt").lean();
    if (unread.length === 0) {
      return res.status(200).json({ status: true, updatedCount: 0 });
    }

    const now = new Date();
    const allIds = unread.map((m) => m._id);
    const undeliveredIds = unread.filter((m) => !m.deliveredAt).map((m) => m._id);

    await Messages.updateMany(
      { _id: { $in: allIds }, readAt: null },
      { $set: { readAt: now } }
    );
    if (undeliveredIds.length > 0) {
      await Messages.updateMany(
        { _id: { $in: undeliveredIds }, deliveredAt: null },
        { $set: { deliveredAt: now } }
      );
    }

    const io = req.app?.get("io");
    const onlineUsers = global.onlineUsers;
    if (io) {
      const statusPayload = {
        ids: allIds.map(String),
        deliveredAt: now,
        readAt: now,
        recipientUsername: reader.username,
      };
      // Emit to ALL sockets/tabs of the sender via their authenticated user:<id> room
      io.to(`user:${String(senderUser._id)}`).emit("messages:status", statusPayload);
      const senderSocketId = onlineUsers?.get(senderUser.username);
      if (senderSocketId) {
        io.to(senderSocketId).emit("messages:status", statusPayload);
      }
    }

    return res.status(200).json({ status: true, updatedCount: allIds.length, readAt: now });
  } catch (error) {
    console.error("markMessagesRead error:", error.message);
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

async function finalizeCallMessageById({
  id,
  status = "completed",
  startedAt = null,
  endedAt = null,
  durationSec = 0,
  req = null,
  io = null,
} = {}) {
  if (!id || !mongoose.isValidObjectId(id)) return null;
  const allowedStatuses = ["completed", "missed", "declined", "cancelled", "failed"];
  const safeStatus = allowedStatuses.includes(status) ? status : "completed";

  const existing = await Messages.findById(id).lean();
  if (!existing) return null;

  if (existing.call?.status && TERMINAL_CALL_STATUSES.includes(existing.call.status)) {
    try {
      global.onCallMessageFinalized?.(String(id));
    } catch {
      // ignore
    }
    return { doc: existing, alreadyFinalized: true };
  }

  const startMs = startedAt ? Date.parse(startedAt) : NaN;
  const endMs = endedAt ? Date.parse(endedAt) : Date.now();
  const computedDuration =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
      ? Math.round((endMs - startMs) / 1000)
      : Math.max(0, Number(durationSec) || 0);

  const nextCall = {
    kind:
      existing.call?.kind ||
      (/video/i.test(existing.message?.text || "") ? "video" : "voice"),
    status: safeStatus,
    startedAt: Number.isFinite(startMs) ? new Date(startMs) : existing.call?.startedAt || null,
    endedAt: Number.isFinite(endMs) ? new Date(endMs) : new Date(),
    durationSec: safeStatus === "completed" ? Math.min(4 * 3600, computedDuration) : 0,
  };

  const updated = await Messages.findOneAndUpdate(
    {
      _id: id,
      "call.status": { $nin: TERMINAL_CALL_STATUSES },
    },
    {
      $set: {
        messageType: "call",
        call: nextCall,
      },
    },
    { new: true }
  ).lean();

  try {
    global.onCallMessageFinalized?.(String(id));
  } catch {
    // ignore
  }

  if (!updated) {
    const latest = await Messages.findById(id).lean();
    return { doc: latest || existing, alreadyFinalized: true };
  }

  const activeIo = io || req?.app?.get?.("io");
  const convType = updated.chat ? "group" : "dm";
  if (activeIo) {
    emitCallMessageRealtime({
      req,
      ioOverride: activeIo,
      messageDoc: updated,
      conversationType: convType,
      isCreate: false,
    }).catch(() => {});

    if (safeStatus === "missed" && !updated.chat && !updated.channels && Array.isArray(updated.users)) {
      try {
        const orgUsers = await listAuthorizedChatUsers({
          excludeId: null,
          orgId: req?.identity?.orgId || "",
          isGlobalSuper: req?.identity?.globalRole === "super_admin",
        }).catch(() => []);
        const nameToId = new Map(
          (orgUsers || []).map((u) => [String(u.username || "").trim().toLowerCase(), String(u._id)])
        );
        const callerLower = String(updated.sender || "").trim().toLowerCase();
        const calleeName = updated.users.find(
          (u) => u && String(u).trim().toLowerCase() !== callerLower
        );
        const calleeId = calleeName
          ? nameToId.get(String(calleeName).trim().toLowerCase())
          : "";
        const callerId = callerLower ? nameToId.get(callerLower) || "" : "";
        if (calleeId) {
          sendFcmMissedCall({
            calleeId,
            callType: updated.call?.kind || "voice",
            callerName: updated.sender || "Someone",
            conversationId: callerId,
          }).catch(() => {});
        }
      } catch {
        // fire-and-forget
      }
    }

    emitCallLogUpdated({ req, messageDoc: updated }).catch(() => {});
  }

  return { doc: updated, alreadyFinalized: false };
}

const finalizeCallMessage = async (req, res) => {
  try {
    const userId = req.identity?.subjectId || req.user?.id;
    const actor = await findHrmsUserById(userId);
    if (!actor?.username) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    const { id } = req.params;
    const { status, startedAt, endedAt, durationSec } = req.body || {};

    const existing = await Messages.findById(id).lean();
    if (!existing) {
      return res.status(404).json({ status: false, msg: "Call message not found" });
    }

    const isParticipant =
      existing.sender === actor.username ||
      (Array.isArray(existing.users) && existing.users.includes(actor.username));
    if (!isParticipant) {
      return res.status(403).json({ status: false, msg: "Forbidden" });
    }

    const result = await finalizeCallMessageById({
      id,
      status,
      startedAt,
      endedAt,
      durationSec,
      req,
    });
    if (!result?.doc) {
      return res.status(404).json({ status: false, msg: "Call message not found" });
    }
    return res.status(200).json({
      status: true,
      data: result.doc,
      ...(result.alreadyFinalized ? { alreadyFinalized: true } : {}),
    });
  } catch (error) {
    console.error("finalizeCallMessage error:", error.message);
    return res.status(500).json({ status: false, msg: "Server error" });
  }
};

const getAdminConversations = async (req, res) => {
  try {
    const type = req.query.type === "group" ? "group" : "direct";
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(50, parseInt(req.query.limit, 10) || 20));
    const search = String(req.query.search || "").trim().toLowerCase();

    const orgId = req.identity?.orgId ? String(req.identity.orgId) : "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const orgUsers = await listAuthorizedChatUsers({
      excludeId: null,
      orgId,
      isGlobalSuper,
    });
    const orgUserIds = new Set((orgUsers || []).map((u) => String(u._id)));
    const orgUsernames = (orgUsers || []).map((u) => u.username).filter(Boolean);
    const userByUsernameLower = new Map(
      (orgUsers || []).map((u) => [String(u.username || "").trim().toLowerCase(), u])
    );

    if (type === "group") {
      const groupFilter = { isGroupChat: true };
      if (search) {
        groupFilter.chatName = {
          $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
          $options: "i",
        };
      }
      const allGroups = await Chat.find(groupFilter)
        .select("_id chatName users updatedAt createdAt")
        .sort({ updatedAt: -1 })
        .lean();

      const scopedGroups = allGroups.filter((g) => {
        if (isGlobalSuper || !orgId) return true;
        return (g.users || []).some((m) => orgUserIds.has(String(m?.userId || "")));
      });

      const total = scopedGroups.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * limit;
      const pageGroups = scopedGroups.slice(start, start + limit).map((g) => ({
        id: String(g._id),
        type: "group",
        title: g.chatName || "Unnamed Group",
        memberCount: Array.isArray(g.users) ? g.users.length : 0,
        lastMessageAt: g.updatedAt || g.createdAt,
      }));

      return res.status(200).json({
        success: true,
        data: pageGroups,
        total,
        page: safePage,
        limit,
        totalPages,
        hasMore: safePage < totalPages,
      });
    }

    const dmMatch = {
      parentMessageId: null,
      $and: [
        { $or: [{ chat: { $exists: false } }, { chat: null }] },
        { $or: [{ channels: { $exists: false } }, { channels: null }] },
      ],
    };
    if (!isGlobalSuper && orgId) {
      if (orgUsernames.length === 0) {
        return res.status(200).json({
          success: true,
          data: [],
          total: 0,
          page: 1,
          limit,
          totalPages: 1,
          hasMore: false,
        });
      }
      dmMatch.users = { $in: orgUsernames };
    }

    const basePipeline = [
      { $match: dmMatch },
      {
        $project: {
          users: 1,
          createdAt: 1,
          messageText: "$message.text",
          messageType: 1,
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: {
            $cond: [
              {
                $lte: [
                  { $ifNull: [{ $arrayElemAt: ["$users", 0] }, ""] },
                  { $ifNull: [{ $arrayElemAt: ["$users", 1] }, ""] },
                ],
              },
              [
                { $ifNull: [{ $arrayElemAt: ["$users", 0] }, ""] },
                { $ifNull: [{ $arrayElemAt: ["$users", 1] }, ""] },
              ],
              [
                { $ifNull: [{ $arrayElemAt: ["$users", 1] }, ""] },
                { $ifNull: [{ $arrayElemAt: ["$users", 0] }, ""] },
              ],
            ],
          },
          lastMessageAt: { $first: "$createdAt" },
          lastMessageText: { $first: "$messageText" },
          lastMessageType: { $first: "$messageType" },
          messageCount: { $sum: 1 },
        },
      },
      { $sort: { lastMessageAt: -1 } },
    ];

    if (!search) {
      const [facetResult] = await Messages.aggregate([
        ...basePipeline,
        {
          $facet: {
            metadata: [{ $count: "total" }],
            data: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          },
        },
      ]);
      const total = facetResult?.metadata?.[0]?.total || 0;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const pageRows = facetResult?.data || [];
      const participantKeys = [];
      for (const row of pageRows) {
        if (Array.isArray(row._id)) {
          if (row._id[0]) participantKeys.push(String(row._id[0]).trim());
          if (row._id[1]) participantKeys.push(String(row._id[1]).trim());
        }
      }
      const resolvedMap = await resolveSenders(participantKeys, { conversationType: "dm" });
      const data = pageRows
        .map((row) => {
          const pair = Array.isArray(row._id) ? row._id : [];
          const userA = String(pair[0] || "").trim();
          const userB = String(pair[1] || "").trim();
          if (!userA && !userB) return null;
          const resA = userA ? resolvedMap.get(userA) : null;
          const resB = userB ? resolvedMap.get(userB) : null;
          const labelA = (resA?.resolved ? resA.name : "") || userA || UNKNOWN_MEMBER_LABEL;
          const labelB = (resB?.resolved ? resB.name : "") || userB || UNKNOWN_MEMBER_LABEL;
          return {
            id: `${userA}::${userB}`,
            type: "direct",
            userA,
            userB,
            title: `${labelA} ↔ ${labelB}`,
            avatars: [resA?.avatar || "", resB?.avatar || ""],
            messageCount: row.messageCount || 0,
            lastMessageAt: row.lastMessageAt,
            preview:
              row.lastMessageType === "call"
                ? "Call"
                : String(row.lastMessageText || "").startsWith("http")
                ? "Attachment"
                : String(row.lastMessageText || "").slice(0, 60),
          };
        })
        .filter(Boolean);

      return res.status(200).json({
        success: true,
        data,
        total,
        page: safePage,
        limit,
        totalPages,
        hasMore: safePage < totalPages,
      });
    }

    const rawPairs = await Messages.aggregate(basePipeline);

    const mappedPairs = rawPairs
      .map((row) => {
        const pair = Array.isArray(row._id) ? row._id : [];
        const userA = String(pair[0] || "").trim();
        const userB = String(pair[1] || "").trim();
        if (!userA && !userB) return null;
        const resolvedA = userByUsernameLower.get(userA.toLowerCase());
        const resolvedB = userByUsernameLower.get(userB.toLowerCase());
        const labelA = resolvedA?.username || userA || UNKNOWN_MEMBER_LABEL;
        const labelB = resolvedB?.username || userB || UNKNOWN_MEMBER_LABEL;
        return {
          id: `${userA}::${userB}`,
          type: "direct",
          userA,
          userB,
          title: `${labelA} ↔ ${labelB}`,
          avatars: [resolvedA?.profilePicture || "", resolvedB?.profilePicture || ""],
          messageCount: row.messageCount || 0,
          lastMessageAt: row.lastMessageAt,
          preview:
            row.lastMessageType === "call"
              ? "Call"
              : String(row.lastMessageText || "").startsWith("http")
              ? "Attachment"
              : String(row.lastMessageText || "").slice(0, 60),
        };
      })
      .filter((item) => {
        if (!item) return false;
        if (!search) return true;
        return item.title.toLowerCase().includes(search);
      });

    const total = mappedPairs.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;

    return res.status(200).json({
      success: true,
      data: mappedPairs.slice(start, start + limit),
      total,
      page: safePage,
      limit,
      totalPages,
      hasMore: safePage < totalPages,
    });
  } catch (error) {
    console.error("getAdminConversations error:", error.message);
    return res.status(500).json({ success: false, msg: "Failed to load conversations" });
  }
};

const getAdminConversationMessages = async (req, res) => {
  try {
    const { type, conversationId } = req.params;
    const safeLimit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 30));
    const rawBefore = req.query.before;

    const orgId = req.identity?.orgId ? String(req.identity.orgId) : "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const orgUsers = await listAuthorizedChatUsers({
      excludeId: null,
      orgId,
      isGlobalSuper,
    });
    const orgUserIds = new Set((orgUsers || []).map((u) => String(u._id)));
    const userByUsernameLower = new Map(
      (orgUsers || []).map((u) => [String(u.username || "").trim().toLowerCase(), u])
    );

    let condition;
    if (type === "group") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ success: false, msg: "Invalid group id" });
      }
      const chat = await Chat.findById(conversationId)
        .select("_id isGroupChat chatName users")
        .lean();
      if (!chat || !chat.isGroupChat) {
        return res.status(404).json({ success: false, msg: "Group not found" });
      }
      if (
        !isGlobalSuper &&
        orgId &&
        !(chat.users || []).some((m) => orgUserIds.has(String(m?.userId || "")))
      ) {
        return res.status(403).json({ success: false, msg: "Forbidden: Cross-organization access denied" });
      }
      condition = { chat: conversationId, parentMessageId: null };
    } else if (type === "direct") {
      const userA = String(req.query.userA || "").trim();
      const userB = String(req.query.userB || "").trim();
      if (!userA || !userB) {
        return res.status(400).json({ success: false, msg: "Participants are required" });
      }
      if (!isGlobalSuper && orgId) {
        const aInOrg = userByUsernameLower.has(userA.toLowerCase());
        const bInOrg = userByUsernameLower.has(userB.toLowerCase());
        if (!aInOrg && !bInOrg) {
          return res.status(403).json({ success: false, msg: "Forbidden: Cross-organization access denied" });
        }
      }
      condition = {
        users: { $all: [userA, userB] },
        parentMessageId: null,
        $and: [
          { $or: [{ chat: { $exists: false } }, { chat: null }] },
          { $or: [{ channels: { $exists: false } }, { channels: null }] },
        ],
      };
    } else {
      return res.status(400).json({ success: false, msg: "Invalid conversation type" });
    }

    if (rawBefore && mongoose.isValidObjectId(rawBefore)) {
      condition._id = { $lt: rawBefore };
    }

    const docs = await Messages.find(condition)
      .sort({ _id: -1 })
      .limit(safeLimit + 1)
      .select({
        message: 1,
        messageDetails: 1,
        sender: 1,
        senderName: 1,
        createdAt: 1,
        messageType: 1,
        call: 1,
        isDeleted: 1,
        isDeletedForEveryone: 1,
        deletedAt: 1,
        editedAt: 1,
      })
      .lean();

    const hasMore = docs.length > safeLimit;
    const pageDocs = docs.slice(0, safeLimit).reverse();

    const senderKeys = [];
    for (const d of pageDocs) {
      if (d.sender) senderKeys.push(String(d.sender));
      if (d.senderName) senderKeys.push(String(d.senderName));
    }
    const senderMap = await resolveSenders(senderKeys, {
      conversationType: type === "direct" ? "dm" : type,
    });

    const projected = await Promise.all(
      pageDocs.map(async (msg) => {
        const rawSender = msg.sender ? String(msg.sender).trim() : "";
        const rawSenderName = msg.senderName ? String(msg.senderName).trim() : "";
        const resolved =
          (rawSender && senderMap.get(rawSender)) ||
          (rawSenderName && senderMap.get(rawSenderName)) ||
          null;

        const senderName = resolved?.name || UNKNOWN_MEMBER_LABEL;
        const senderAvatar = resolved?.avatar || "";
        const senderRole = resolved?.role || "";

        const deleted = isMessageDeletedForEveryone(msg);
        return {
          id: msg._id,
          senderName,
          senderAvatar,
          senderRole,
          message: deleted ? "Message deleted by sender" : await signSpacesUrl(msg.message?.text || ""),
          messageDetails: deleted ? null : msg.messageDetails || null,
          messageType: deleted ? "text" : msg.messageType || "text",
          call: deleted ? null : msg.call || null,
          date: msg.createdAt,
          isDeleted: deleted,
          isDeletedForEveryone: deleted,
          deletedAt: msg.deletedAt || null,
          editedAt: msg.editedAt || null,
        };
      })
    );

    const nextCursor = projected.length > 0 ? projected[0].id : null;

    return res.status(200).json({
      success: true,
      data: projected,
      hasMore,
      nextCursor,
    });
  } catch (error) {
    console.error("getAdminConversationMessages error:", error.message);
    return res.status(500).json({ success: false, msg: "Failed to load conversation messages" });
  }
};

const toggleMessageReaction = async (req, res) => {
  try {
    const { messageId } = req.params;
    const emoji = String(req.body?.emoji || "").trim().slice(0, 16);
    const userId = String(req.identity?.subjectId || "");

    if (!userId || !mongoose.isValidObjectId(messageId) || !emoji) {
      return res.status(400).json({ status: false, msg: "Valid messageId and emoji are required" });
    }

    const msg = await Messages.findById(messageId).lean();
    if (!msg) {
      return res.status(404).json({ status: false, msg: "Message not found" });
    }

    const auth = await authorizeMessageConversation(msg, req.identity);
    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ status: false, msg: auth.msg || "Forbidden" });
    }

    const existing = (msg.reactions || []).find((r) => String(r.userId) === userId);
    const isRemoving = existing && existing.emoji === emoji;

    await Messages.updateOne(
      { _id: messageId },
      { $pull: { reactions: { userId } } }
    );

    let updated;
    if (!isRemoving) {
      const actor = await findHrmsUserById(userId);
      updated = await Messages.findByIdAndUpdate(
        messageId,
        {
          $push: {
            reactions: {
              emoji,
              userId,
              userName: actor?.username || req.identity?.name || "User",
              reactedAt: new Date(),
            },
          },
        },
        { new: true }
      )
        .select("_id reactions chat channels users")
        .lean();
    } else {
      updated = await Messages.findById(messageId)
        .select("_id reactions chat channels users")
        .lean();
    }

    const reactions = Array.isArray(updated?.reactions) ? updated.reactions : [];
    const payload = {
      messageId: String(messageId),
      reactions,
    };

    const io = req.app?.get("io");
    if (io) {
      if (updated?.chat) {
        io.to(String(updated.chat)).emit("message-reaction-updated", payload);
      } else if (updated?.channels) {
        io.to(String(updated.channels)).emit("message-reaction-updated", payload);
      } else if (Array.isArray(updated?.users)) {
        const orgId = req.identity?.orgId || "";
        const isGlobalSuper = req.identity?.globalRole === "super_admin";
        const orgUsers = await listAuthorizedChatUsers({
          excludeId: null,
          orgId,
          isGlobalSuper,
        });
        const byName = new Map(
          (orgUsers || []).map((u) => [String(u.username || "").trim().toLowerCase(), String(u._id)])
        );
        for (const uname of updated.users) {
          const uid = byName.get(String(uname || "").trim().toLowerCase());
          if (uid) {
            io.to(`user:${uid}`).emit("message-reaction-updated", payload);
          } else if (global.onlineUsers?.get(uname)) {
            io.to(global.onlineUsers.get(uname)).emit("message-reaction-updated", payload);
          }
        }
      }
    }

    return res.status(200).json({ status: true, ...payload });
  } catch (error) {
    console.error("toggleMessageReaction error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to update reaction" });
  }
};

const downloadMessageFile = async (req, res) => {
  try {
    const { messageId } = req.params;
    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ status: false, msg: "Invalid message id" });
    }

    const subjectId = String(req.identity?.subjectId || "");
    const msg = await Messages.findById(messageId).lean();
    if (
      !msg ||
      isMessageDeletedForEveryone(msg) ||
      (msg.deletedFor || []).some((d) => String(d.userId) === subjectId)
    ) {
      return res.status(404).json({ status: false, msg: "File message not found" });
    }

    const auth = await authorizeMessageConversation(msg, req.identity);
    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ status: false, msg: auth.msg || "Forbidden" });
    }

    const storedUrl = String(msg.message?.text || "").trim();
    if (!/^https?:\/\//i.test(storedUrl)) {
      return res.status(400).json({ status: false, msg: "Message does not contain a downloadable file" });
    }

    let fallbackName = "file";
    try {
      fallbackName = path.basename(new URL(storedUrl).pathname) || "file";
    } catch {
      fallbackName = "file";
    }

    const fileName =
      msg.messageDetails?.fileName ||
      msg.messageDetails?.files?.name ||
      fallbackName;
    const size = Number(
      msg.messageDetails?.fileSize || msg.messageDetails?.files?.size || 0
    );
    const ext = path.extname(String(fileName || "")).toLowerCase();
    const isInline =
      req.query.disposition === "inline" && SAFE_INLINE_EXTENSIONS.has(ext);

    const signedUrl = await signSpacesUrl(storedUrl, {
      expiresInSeconds: 90,
      downloadName: fileName,
      inline: isInline,
    });

    return res.status(200).json({
      status: true,
      url: signedUrl,
      fileName,
      size,
    });
  } catch (error) {
    console.error("downloadMessageFile error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to prepare download" });
  }
};

const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const scope =
      req.body?.scope === "everyone" || req.query?.scope === "everyone"
        ? "everyone"
        : "me";
    const subjectId = String(req.identity?.subjectId || "");

    if (!subjectId || !mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ status: false, msg: "Valid messageId is required" });
    }

    const msg = await Messages.findById(messageId).lean();
    if (!msg) {
      return res.status(404).json({ status: false, msg: "Message not found" });
    }

    const auth = await authorizeMessageConversation(msg, req.identity);
    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ status: false, msg: auth.msg || "Forbidden" });
    }

    const conversationType = msg.chat ? "group" : msg.channels ? "channel" : "dm";
    const conversationId = msg.chat
      ? String(msg.chat)
      : msg.channels
      ? String(msg.channels)
      : "";

    const io = req.app?.get("io");

    if (scope === "me") {
      await Messages.updateOne(
        { _id: messageId, "deletedFor.userId": { $ne: subjectId } },
        { $push: { deletedFor: { userId: subjectId, at: new Date() } } }
      );
      if (io) {
        io.to(`user:${subjectId}`).emit("message-deleted", {
          messageId: String(messageId),
          scope: "me",
          conversationType,
          conversationId,
        });
      }
      return res.status(200).json({
        status: true,
        messageId: String(messageId),
        scope: "me",
      });
    }

    const actor = await findHrmsUserById(subjectId);
    const actorNameLower = String(actor?.username || req.identity?.name || "")
      .trim()
      .toLowerCase();
    const isSender =
      String(msg.sender || "") === subjectId ||
      (actorNameLower && String(msg.sender || "").trim().toLowerCase() === actorNameLower);

    if (!isSender) {
      return res.status(403).json({
        status: false,
        msg: "You can only delete your own messages for everyone",
      });
    }

    const ageMs = Date.now() - new Date(msg.createdAt).getTime();
    if (ageMs > DELETE_FOR_EVERYONE_WINDOW_MS) {
      return res.status(403).json({
        status: false,
        msg: "Delete for everyone window has expired",
      });
    }

    const deletedAt = msg.deletedAt || new Date();
    if (!isMessageDeletedForEveryone(msg)) {
      await Messages.updateOne(
        { _id: messageId },
        {
          $set: {
            isDeleted: true,
            isDeletedForEveryone: true,
            deletedAt,
            deletedBy: subjectId,
            "message.text": "",
            messageDetails: null,
            call: null,
            reactions: [],
          },
        }
      );
    }

    const payload = {
      messageId: String(messageId),
      scope: "everyone",
      conversationType,
      conversationId,
      deletedAt,
      deletedBy: subjectId,
    };

    if (io) {
      if (msg.chat) {
        io.to(String(msg.chat)).emit("message-deleted", payload);
      } else if (msg.channels) {
        io.to(String(msg.channels)).emit("message-deleted", payload);
      } else if (Array.isArray(msg.users)) {
        const orgUsers = await listAuthorizedChatUsers({
          excludeId: null,
          orgId: req.identity?.orgId || "",
          isGlobalSuper: req.identity?.globalRole === "super_admin",
        });
        const byName = new Map(
          (orgUsers || []).map((u) => [String(u.username || "").trim().toLowerCase(), String(u._id)])
        );
        for (const uname of msg.users) {
          const uid = byName.get(String(uname || "").trim().toLowerCase());
          if (uid) {
            io.to(`user:${uid}`).emit("message-deleted", payload);
          } else if (global.onlineUsers?.get(uname)) {
            io.to(global.onlineUsers.get(uname)).emit("message-deleted", payload);
          }
        }
      }
    }

    return res.status(200).json({ status: true, ...payload });
  } catch (error) {
    console.error("deleteMessage error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to delete message" });
  }
};

const searchConversationMessages = async (req, res) => {
  try {
    const subjectId = String(req.identity?.subjectId || "");
    const orgId = req.identity?.orgId ? String(req.identity.orgId) : "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const conversationType = String(req.query.conversationType || "").trim().toLowerCase();
    const conversationId = String(req.query.conversationId || "").trim();
    const rawQ = String(req.query.q || "").trim().slice(0, 100);
    const filterType = String(req.query.type || "all").trim().toLowerCase();
    const fromFilter = String(req.query.from || "").trim();
    const rawDateFrom = String(req.query.dateFrom || "").trim();
    const rawDateTo = String(req.query.dateTo || "").trim();
    const rawBefore = String(req.query.before || "").trim();
    const safeLimit = Math.max(1, Math.min(50, parseInt(req.query.limit, 10) || 20));

    let fromDate = null;
    let toDate = null;
    if (rawDateFrom) {
      fromDate = new Date(rawDateFrom);
      if (Number.isNaN(fromDate.getTime())) {
        return res.status(400).json({ status: false, msg: "Invalid dateFrom parameter" });
      }
    }
    if (rawDateTo) {
      toDate = new Date(rawDateTo);
      if (Number.isNaN(toDate.getTime())) {
        return res.status(400).json({ status: false, msg: "Invalid dateTo parameter" });
      }
    }
    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      return res.status(400).json({ status: false, msg: "dateFrom must be before or equal to dateTo" });
    }

    if (!subjectId || !["dm", "group", "channel"].includes(conversationType) || !conversationId) {
      return res.status(400).json({ status: false, msg: "Valid conversationType and conversationId are required" });
    }
    if (
      rawQ.length < 2 &&
      filterType === "all" &&
      (!fromFilter || fromFilter === "all") &&
      !fromDate &&
      !toDate
    ) {
      return res.status(200).json({ status: true, data: [], hasMore: false, nextCursor: null });
    }

    const actor = await findHrmsUserById(subjectId);
    if (!actor?.username) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }

    let baseFilter;
    if (conversationType === "dm") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ status: false, msg: "Invalid user id" });
      }
      const peer = await findHrmsUserById(conversationId);
      if (!peer?.username) {
        return res.status(404).json({ status: false, msg: "Conversation user not found" });
      }
      if (!isGlobalSuper && orgId && peer.orgId && String(peer.orgId) !== orgId) {
        return res.status(403).json({ status: false, msg: "Forbidden: Cross-organization access denied" });
      }
      baseFilter = {
        users: { $all: [actor.username, peer.username] },
        $and: [
          { $or: [{ chat: { $exists: false } }, { chat: null }] },
          { $or: [{ channels: { $exists: false } }, { channels: null }] },
        ],
      };
    } else if (conversationType === "group") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ status: false, msg: "Invalid group id" });
      }
      const chat = await Chat.findById(conversationId).select("isGroupChat users groupAdmin").lean();
      if (!chat || !chat.isGroupChat) {
        return res.status(404).json({ status: false, msg: "Group not found" });
      }
      const member = (chat.users || []).find((u) => String(u?.userId) === subjectId);
      if (!member || member.status === "left") {
        return res.status(403).json({ status: false, msg: "Forbidden: Not a group member" });
      }
      baseFilter = { chat: conversationId };
    } else {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ status: false, msg: "Invalid channel id" });
      }
      const channel = await Channel.findById(conversationId).select("isChannel participants privacy status createdBy").lean();
      if (!channel || !channel.isChannel) {
        return res.status(404).json({ status: false, msg: "Channel not found" });
      }
      const isParticipant = (channel.participants || []).some(
        (p) => String(p?.user?._id || p?.user || "") === subjectId
      );
      const isApprovedPublic = channel.privacy === "public" && channel.status === "approved";
      if (!isParticipant && !isApprovedPublic && !isGlobalSuper) {
        return res.status(403).json({ status: false, msg: "Forbidden: Not a channel member" });
      }
      baseFilter = { channels: conversationId };
    }

    const andClauses = [
      ...(baseFilter.$and || []),
      { isDeleted: { $ne: true } },
      { isDeletedForEveryone: { $ne: true } },
      { "deletedFor.userId": { $ne: subjectId } },
      { messageType: { $ne: "call" } },
      { $or: [{ call: null }, { call: { $exists: false } }] },
    ];

    if (rawQ.length >= 2) {
      const escaped = rawQ.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      andClauses.push({
        $or: [
          { "message.text": rx },
          { "messageDetails.fileName": rx },
          { "messageDetails.caption": rx },
          { "replyTo.snippet": rx },
        ],
      });
    }

    if (filterType === "files") {
      andClauses.push({
        $or: [
          { "messageDetails.fileName": { $exists: true, $nin: ["", null] } },
          { "message.text": { $regex: /^https?:\/\/[^ ]*\.(pdf|docx?|xlsx?|png|jpe?g|webp|webm|mp3|wav)/i } },
        ],
      });
    } else if (filterType === "links") {
      andClauses.push({
        "message.text": { $regex: /https?:\/\//i },
        $or: [
          { "messageDetails.fileName": { $exists: false } },
          { "messageDetails.fileName": "" },
          { "messageDetails.fileName": null },
        ],
      });
    }

    if (fromFilter && fromFilter !== "all") {
      const targetUserId = fromFilter === "me" ? subjectId : fromFilter;
      if (mongoose.isValidObjectId(targetUserId)) {
        const targetUser =
          targetUserId === subjectId ? actor : await findHrmsUserById(targetUserId);
        if (targetUser) {
          andClauses.push({
            sender: { $in: [String(targetUser._id), targetUser.username] },
          });
        }
      }
    }

    if (fromDate) {
      andClauses.push({ createdAt: { $gte: fromDate } });
    }
    if (toDate) {
      andClauses.push({ createdAt: { $lte: toDate } });
    }

    const clearedAt = await getClearedAt(subjectId, conversationType, conversationId);
    const finalFilter = {
      ...baseFilter,
      ...(clearedAt ? { createdAt: { $gt: clearedAt } } : {}),
      $and: andClauses,
    };
    if (rawBefore && mongoose.isValidObjectId(rawBefore)) {
      finalFilter._id = { $lt: rawBefore };
    }

    const docs = await Messages.find(finalFilter)
      .sort({ _id: -1 })
      .limit(safeLimit + 1)
      .select({
        _id: 1,
        parentMessageId: 1,
        sender: 1,
        senderName: 1,
        "message.text": 1,
        "messageDetails.fileName": 1,
        "messageDetails.caption": 1,
        messageType: 1,
        createdAt: 1,
      })
      .lean();

    const hasMore = docs.length > safeLimit;
    const pageDocs = docs.slice(0, safeLimit);

    const senderKeys = [];
    for (const d of pageDocs) {
      if (d.sender) senderKeys.push(String(d.sender));
      if (d.senderName) senderKeys.push(String(d.senderName));
    }
    const senderMap = await resolveSenders(senderKeys, {
      conversationType,
      actorId: subjectId,
    });

    const results = pageDocs.map((d) => {
      const rawSender = String(d.sender || "").trim();
      const rawSenderName = String(d.senderName || "").trim();
      const matched =
        (rawSender && senderMap.get(rawSender)) ||
        (rawSenderName && senderMap.get(rawSenderName)) ||
        null;
      const rawText = String(d.message?.text || "");
      const fileName = d.messageDetails?.fileName || "";
      const isUrl = /^https?:\/\//i.test(rawText);
      const snippet =
        d.messageType === "feedback"
          ? `Feedback: ${rawText.trim().slice(0, 40)}`
          : fileName
          ? `File: ${fileName}`
          : isUrl && rawText.includes("digitaloceanspaces.com")
          ? "Attachment"
          : rawText.slice(0, 140);

      return {
        id: String(d._id),
        parentMessageId: d.parentMessageId ? String(d.parentMessageId) : null,
        sender: {
          id: matched?.id || "",
          name: matched?.name || UNKNOWN_MEMBER_LABEL,
          avatar: matched?.avatar || "",
        },
        snippet,
        fileName,
        messageType: d.messageType || (fileName ? "file" : "text"),
        createdAt: d.createdAt,
      };
    });

    const nextCursor = results.length > 0 ? results[results.length - 1].id : null;
    return res.status(200).json({ status: true, data: results, hasMore, nextCursor });
  } catch (error) {
    console.error("searchConversationMessages error:", error.message);
    return res.status(500).json({ status: false, msg: "Failed to search messages" });
  }
};

const BULK_DELETE_MAX = 100;

const bulkDeleteMessages = async (req, res) => {
  try {
    const subjectId = String(req.identity?.subjectId || "");
    const conversationType = String(req.body?.conversationType || "")
      .trim()
      .toLowerCase();
    const conversationId = String(req.body?.conversationId || "").trim();
    const scope = req.body?.scope === "everyone" ? "everyone" : "me";
    const rawIds = Array.isArray(req.body?.messageIds) ? req.body.messageIds : [];

    if (!subjectId) {
      return res.status(401).json({ status: false, msg: "Unauthorized" });
    }
    if (
      !["dm", "group", "channel"].includes(conversationType) ||
      !conversationId
    ) {
      return res.status(400).json({
        status: false,
        msg: "Valid conversationType and conversationId are required",
      });
    }

    const dedupedIds = [];
    const seen = new Set();
    for (const raw of rawIds) {
      const idStr = String(raw || "").trim();
      if (!idStr || seen.has(idStr)) continue;
      seen.add(idStr);
      dedupedIds.push(idStr);
    }

    if (dedupedIds.length === 0) {
      return res
        .status(400)
        .json({ status: false, msg: "messageIds array is required" });
    }
    if (dedupedIds.length > BULK_DELETE_MAX) {
      return res.status(400).json({
        status: false,
        msg: `Maximum ${BULK_DELETE_MAX} messages can be deleted at once`,
      });
    }

    const orgId = req.identity?.orgId ? String(req.identity.orgId) : "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    const actor = await findHrmsUserById(subjectId);
    const actorNameLower = String(actor?.username || req.identity?.name || "")
      .trim()
      .toLowerCase();

    let peerUser = null;
    if (conversationType === "group") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ status: false, msg: "Invalid group id" });
      }
      const chat = await Chat.findById(conversationId)
        .select("isGroupChat users")
        .lean();
      if (!chat || !chat.isGroupChat) {
        return res.status(404).json({ status: false, msg: "Group not found" });
      }
      const isMember = (chat.users || []).some(
        (u) => String(u.userId || "") === subjectId
      );
      if (!isMember) {
        return res
          .status(403)
          .json({ status: false, msg: "Not a member of this group" });
      }
    } else if (conversationType === "channel") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res
          .status(400)
          .json({ status: false, msg: "Invalid channel id" });
      }
      const channel = await Channel.findById(conversationId)
        .select("isChannel participants")
        .lean();
      if (!channel || !channel.isChannel) {
        return res
          .status(404)
          .json({ status: false, msg: "Channel not found" });
      }
      const isMember = (channel.participants || []).some(
        (p) => String(p.userId || "") === subjectId
      );
      if (!isMember) {
        return res
          .status(403)
          .json({ status: false, msg: "Not a participant of this channel" });
      }
    } else {
      if (!actor?.username) {
        return res.status(401).json({ status: false, msg: "Unauthorized" });
      }
      const orgUsers = await listAuthorizedChatUsers({
        excludeId: null,
        orgId,
        isGlobalSuper,
      });
      peerUser = (orgUsers || []).find(
        (u) =>
          String(u?._id || "") === conversationId ||
          String(u?.username || "").trim().toLowerCase() ===
            conversationId.toLowerCase()
      );
      if (!peerUser?.username) {
        return res.status(403).json({
          status: false,
          msg: "Forbidden: Conversation not accessible in your organization",
        });
      }
    }

    const validIds = dedupedIds.filter((id) => mongoose.isValidObjectId(id));
    const docs =
      validIds.length > 0
        ? await Messages.find({ _id: { $in: validIds } })
            .select(
              "_id sender createdAt chat channels users isDeleted isDeletedForEveryone deletedAt deletedBy deletedFor"
            )
            .lean()
        : [];

    const docMap = new Map(docs.map((d) => [String(d._id), d]));
    const peerNameLower = String(peerUser?.username || "")
      .trim()
      .toLowerCase();
    const now = new Date();
    const nowMs = now.getTime();

    const bulkOps = [];
    const results = [];
    const deletedIds = [];

    for (const id of dedupedIds) {
      if (!mongoose.isValidObjectId(id)) {
        results.push({ id, status: "skipped", reason: "invalid_id" });
        continue;
      }

      const doc = docMap.get(id);
      if (!doc) {
        results.push({ id, status: "skipped", reason: "not_found" });
        continue;
      }

      let inConversation = false;
      if (conversationType === "group") {
        inConversation = String(doc.chat || "") === conversationId;
      } else if (conversationType === "channel") {
        inConversation = String(doc.channels || "") === conversationId;
      } else {
        const usersLower = Array.isArray(doc.users)
          ? doc.users.map((u) => String(u || "").trim().toLowerCase())
          : [];
        inConversation =
          !doc.chat &&
          !doc.channels &&
          usersLower.includes(actorNameLower) &&
          usersLower.includes(peerNameLower);
      }

      if (!inConversation) {
        results.push({ id, status: "skipped", reason: "wrong_conversation" });
        continue;
      }

      if (scope === "me") {
        const already = (doc.deletedFor || []).some(
          (d) => String(d.userId) === subjectId
        );
        if (already) {
          results.push({ id, status: "deleted", reason: "already_deleted" });
          deletedIds.push(id);
          continue;
        }
        bulkOps.push({
          updateOne: {
            filter: { _id: doc._id, "deletedFor.userId": { $ne: subjectId } },
            update: { $push: { deletedFor: { userId: subjectId, at: now } } },
          },
        });
        results.push({ id, status: "deleted", reason: null });
        deletedIds.push(id);
        continue;
      }

      if (isMessageDeletedForEveryone(doc)) {
        results.push({ id, status: "deleted", reason: "already_deleted" });
        deletedIds.push(id);
        continue;
      }

      const isSender =
        String(doc.sender || "") === subjectId ||
        (actorNameLower &&
          String(doc.sender || "").trim().toLowerCase() === actorNameLower);

      if (!isSender) {
        results.push({ id, status: "skipped", reason: "not_sender" });
        continue;
      }

      const ageMs = nowMs - new Date(doc.createdAt).getTime();
      if (ageMs > DELETE_FOR_EVERYONE_WINDOW_MS) {
        results.push({ id, status: "skipped", reason: "window_expired" });
        continue;
      }

      bulkOps.push({
        updateOne: {
          filter: { _id: doc._id },
          update: {
            $set: {
              isDeleted: true,
              isDeletedForEveryone: true,
              deletedAt: now,
              deletedBy: subjectId,
              "message.text": "",
              messageDetails: null,
              call: null,
              reactions: [],
            },
          },
        },
      });
      results.push({ id, status: "deleted", reason: null });
      deletedIds.push(id);
    }

    if (bulkOps.length > 0) {
      await Messages.bulkWrite(bulkOps, { ordered: false });
    }

    const io = req.app?.get("io");
    if (io && deletedIds.length > 0) {
      const payload = {
        messageIds: deletedIds,
        scope,
        conversationType,
        conversationId,
        deletedAt: now,
        deletedBy: subjectId,
      };
      if (scope === "me") {
        io.to(`user:${subjectId}`).emit("messages-deleted", payload);
      } else if (conversationType === "group" || conversationType === "channel") {
        io.to(String(conversationId)).emit("messages-deleted", payload);
      } else if (peerUser) {
        io.to(`user:${subjectId}`).emit("messages-deleted", payload);
        const peerId = String(peerUser._id || "");
        if (peerId && peerId !== subjectId) {
          io.to(`user:${peerId}`).emit("messages-deleted", payload);
        } else if (global.onlineUsers?.get(peerUser.username)) {
          io.to(global.onlineUsers.get(peerUser.username)).emit(
            "messages-deleted",
            payload
          );
        }
      }
    }

    return res.status(200).json({
      status: true,
      scope,
      conversationType,
      conversationId,
      deletedIds,
      deletedCount: deletedIds.length,
      skippedCount: results.length - deletedIds.length,
      results,
    });
  } catch (error) {
    console.error("bulkDeleteMessages error:", error.message);
    return res
      .status(500)
      .json({ status: false, msg: "Failed to bulk delete messages" });
  }
};

const sendFeedbackMessage = async (req, res) => {
  try {
    const subjectId = String(req.identity?.subjectId || "").trim();
    const orgId = req.identity?.orgId || "";
    const isGlobalSuper = req.identity?.globalRole === "super_admin";
    if (!subjectId) {
      return res.status(401).json({ ok: false, msg: "Unauthorized" });
    }

    const senderUser = await findHrmsUserById(subjectId);
    if (!senderUser?.username) {
      return res.status(401).json({ ok: false, msg: "Unauthorized" });
    }

    const conversationType = String(req.body?.conversationType || "")
      .trim()
      .toLowerCase();
    const conversationId = String(req.body?.conversationId || "").trim();
    if (!["dm", "group", "channel"].includes(conversationType) || !conversationId) {
      return res.status(400).json({
        ok: false,
        msg: "Valid conversationType and conversationId are required.",
      });
    }

    const category = String(req.body?.category || req.body?.type || "")
      .trim()
      .toLowerCase();
    if (!FEEDBACK_CATEGORIES.has(category)) {
      return res.status(400).json({
        ok: false,
        msg: "Feedback category must be comments, bug, or question.",
      });
    }

    const text = String(req.body?.message || "").trim();
    if (text.length < FEEDBACK_MIN_CHARS || text.length > FEEDBACK_MAX_CHARS) {
      return res.status(400).json({
        ok: false,
        msg: `Feedback message must be between ${FEEDBACK_MIN_CHARS} and ${FEEDBACK_MAX_CHARS} characters.`,
      });
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentCount = await Messages.countDocuments({
      messageType: "feedback",
      sender: { $in: [subjectId, senderUser.username] },
      createdAt: { $gte: oneHourAgo },
    });
    if (recentCount >= FEEDBACK_MAX_PER_HOUR) {
      return res.status(429).json({
        ok: false,
        msg: "Too many feedback messages. Please try again later.",
      });
    }

    let rawFiles = req.files?.files || [];
    if (!Array.isArray(rawFiles)) {
      rawFiles = rawFiles ? [rawFiles] : [];
    }
    if (rawFiles.length > FEEDBACK_MAX_FILES) {
      return res.status(400).json({
        ok: false,
        msg: `Maximum ${FEEDBACK_MAX_FILES} image attachments allowed.`,
      });
    }

    const validatedFiles = [];
    for (const f of rawFiles) {
      const validation = validateUploadFile(f, {
        maxSizeBytes: FEEDBACK_MAX_FILE_BYTES,
      });
      if (!validation.ok) {
        return res.status(400).json({ ok: false, msg: validation.error });
      }
      const declaredMime = String(validation.mime || "").toLowerCase();
      const realMime = detectImageMimeFromBuffer(f.data);
      if (
        !realMime ||
        !FEEDBACK_IMAGE_MIMES.has(realMime) ||
        !FEEDBACK_IMAGE_MIMES.has(declaredMime)
      ) {
        return res.status(400).json({
          ok: false,
          msg: "Only valid PNG, JPG, WebP, and GIF images are allowed.",
        });
      }
      validatedFiles.push({
        file: f,
        cleanName: validation.cleanName,
        size: validation.size,
        mime: realMime,
      });
    }

    let dmRecipient = null;
    let groupChat = null;
    let channelDoc = null;

    if (conversationType === "dm") {
      const candidates = await listAuthorizedChatUsers({
        excludeId: null,
        orgId,
        isGlobalSuper,
      });
      const targetLower = conversationId.toLowerCase();
      dmRecipient = (candidates || []).find(
        (u) =>
          String(u?._id || "") === conversationId ||
          String(u?.username || "").trim().toLowerCase() === targetLower
      );
      if (!dmRecipient?.username) {
        return res.status(403).json({
          ok: false,
          msg: "Forbidden: Recipient not accessible in your organization.",
        });
      }
    } else if (conversationType === "group") {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ ok: false, msg: "Invalid group id." });
      }
      groupChat = await Chat.findById(conversationId);
      if (!groupChat || !groupChat.isGroupChat) {
        return res.status(404).json({ ok: false, msg: "Group chat not found." });
      }
      const userInChat = (groupChat.users || []).find(
        (u) => u?.userId && u.userId.toString() === subjectId
      );
      if (!userInChat) {
        return res.status(403).json({ ok: false, msg: "Forbidden: Not a group member." });
      }
      if (userInChat.status === "left") {
        return res.status(403).json({
          ok: false,
          msg: "You have left the group and cannot send messages.",
        });
      }
    } else {
      if (!mongoose.isValidObjectId(conversationId)) {
        return res.status(400).json({ ok: false, msg: "Invalid channel id." });
      }
      channelDoc = await Channel.findById(conversationId);
      if (!channelDoc || !channelDoc.isChannel) {
        return res.status(404).json({ ok: false, msg: "Channel not found." });
      }
      const isParticipant = (channelDoc.participants || []).some(
        (p) => String(p?.user?._id || p?.user || "") === subjectId
      );
      const isApprovedPublic =
        channelDoc.privacy === "public" && channelDoc.status === "approved";
      if (!isParticipant && !isApprovedPublic && !isGlobalSuper) {
        return res.status(403).json({ ok: false, msg: "Forbidden: Not a channel member." });
      }
      if (!isGlobalSuper && orgId && channelDoc.createdBy) {
        const creator = await findHrmsUserById(channelDoc.createdBy);
        if (creator?.orgId && String(creator.orgId) !== String(orgId)) {
          return res.status(403).json({
            ok: false,
            msg: "Forbidden: Cross-organization channel access denied.",
          });
        }
      }
    }

    const uploadedAttachments = [];
    for (const item of validatedFiles) {
      const key = buildUniqueObjectKey("feedback", item.cleanName);
      const uploaded = await uploadPrivateObject({
        buffer: item.file.data,
        key,
        contentType: item.mime,
        originalName: item.cleanName,
      });
      uploadedAttachments.push({
        url: uploaded.Location || buildSpacesObjectUrl(key),
        fileName: item.cleanName,
        fileSize: item.size,
        mimeType: item.mime,
        key,
      });
    }

    let createdDoc;
    if (conversationType === "dm") {
      createdDoc = await Messages.create({
        message: { text },
        messageType: "feedback",
        feedback: { category },
        attachments: uploadedAttachments,
        users: [senderUser.username, dmRecipient.username],
        sender: senderUser.username,
      });
      dispatchDmNotification({
        req,
        toUsername: dmRecipient.username,
        text,
        messageId: createdDoc._id,
        type: "feedback",
      });
    } else if (conversationType === "group") {
      createdDoc = await Messages.create({
        message: { text },
        messageType: "feedback",
        feedback: { category },
        attachments: uploadedAttachments,
        chatName: groupChat.chatName,
        chat: groupChat._id,
        users: groupChat.users,
        sender: subjectId,
        senderName: senderUser.username,
      });
      groupChat.latestMessage = createdDoc._id;
      await groupChat.save();
      dispatchGroupNotification({
        req,
        chat: groupChat,
        senderId: subjectId,
        senderName: senderUser.username,
        text,
        messageId: createdDoc._id,
        type: "feedback",
      });
    } else {
      createdDoc = await Messages.create({
        message: { text },
        messageType: "feedback",
        feedback: { category },
        attachments: uploadedAttachments,
        chatName: channelDoc.name,
        sender: subjectId,
        senderName: senderUser.username,
        users: (channelDoc.participants || []).map((p) =>
          String(p?.user?._id || p?.user || "")
        ),
        channels: channelDoc._id,
      });
      channelDoc.messages.push(createdDoc._id);
      await channelDoc.save();
      dispatchChannelNotification({
        req,
        channel: channelDoc,
        senderId: subjectId,
        senderName: senderUser.username,
        text,
        messageId: createdDoc._id,
        type: "feedback",
      });
    }

    const signedAttachments = await signFeedbackAttachments(uploadedAttachments);

    return res.status(201).json({
      ok: true,
      data: {
        id: createdDoc._id,
        _id: createdDoc._id,
        message: text,
        messageType: "feedback",
        feedback: { category },
        attachments: signedAttachments,
        date: createdDoc.createdAt,
        createdAt: createdDoc.createdAt,
      },
    });
  } catch (error) {
    console.error("sendFeedbackMessage error:", error.message);
    return res.status(500).json({
      ok: false,
      msg: "Could not send feedback. Please try again.",
    });
  }
};

module.exports = {
  addMessage,
  getallMessage,
  getRecentChats,
  markMessagesDelivered,
  markMessagesRead,
  finalizeCallMessage,
  finalizeCallMessageById,
  getMsgHistory,
  getAdminConversations,
  getAdminConversationMessages,
  toggleMessageReaction,
  downloadMessageFile,
  deleteMessage,
  bulkDeleteMessages,
  searchConversationMessages,
  sendFeedbackMessage,
  getUploadFile,
  getUploadFileUrl,
  sendMessageToGroup,
  getGroupMessages,
  getUploadFileForGroup,
  getAudioUrlForGroup,
  getaudioUrl,
  startCall,
  startVideoCall,
  startGroupCall,
  startGroupVideoCall,sendMessageToChannel,getChannelMessages,getUploadFileForChannel,getAudioForChannel
};
