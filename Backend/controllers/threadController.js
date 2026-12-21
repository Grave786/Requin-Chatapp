const mongoose = require("mongoose");
const AWS = require("aws-sdk");
const path = require("path");
const Messages = require("../models/messageModel");
const Chat = require("../models/chatModel");
const Channel = require("../models/ChannelModel");
const {
  authorizeMessageConversation,
  getClearedAt,
  getClearedAtMap,
} = require("../utils/conversationAuth");
const {
  findHrmsUserById,
  resolveSenders,
  UNKNOWN_MEMBER_LABEL,
} = require("../utils/hrmsIdentityResolver");
const {
  buildNotificationPreview,
  createAndDispatchNotifications,
} = require("../utils/notificationService");
const {
  validateUploadFile,
  buildUniqueObjectKey,
  buildSpacesObjectUrl,
  uploadPrivateObject,
  signSpacesUrl,
} = require("../utils/fileUploadGuard");
const { consumeVerifiedUpload } = require("../routes/uploadRoute");

const s3 = new AWS.S3({
  endpoint: "https://nyc3.digitaloceanspaces.com",
  region: "us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY,
  correctClockSkew: true,
});

function uploadBufferToSpaces(buffer, originalName, folder = "") {
  const safeName = path.basename(originalName || "file").replace(/[^\w.\-() ]+/g, "_");
  const key = folder
    ? `${folder}/${Date.now()}-${safeName}`
    : `${Date.now()}-${safeName}`;
  return s3
    .upload({
      Bucket: process.env.AWS_BUCKETNAME,
      Key: key,
      Body: buffer,
      ACL: "public-read",
    })
    .promise();
}

function projectThreadMessage(doc, identity, senderMap = new Map()) {
  const subjectId = String(identity?.subjectId || "");
  const usernameLower = String(identity?.username || "").trim().toLowerCase();

  let resolved = null;
  if (doc.sender && typeof doc.sender === "object" && doc.sender._id) {
    resolved = {
      id: String(doc.sender._id),
      name: doc.sender.username || UNKNOWN_MEMBER_LABEL,
      avatar: doc.sender.profilePicture || "",
      role: doc.sender.roleName || doc.sender.designation || doc.sender.role || "",
      resolved: doc.sender.username && doc.sender.username !== UNKNOWN_MEMBER_LABEL,
    };
  } else {
    const rawSender = String(doc.sender || "").trim();
    const rawSenderName = String(doc.senderName || "").trim();
    resolved =
      (rawSender && senderMap.get(rawSender)) ||
      (rawSenderName && senderMap.get(rawSenderName)) ||
      null;
  }

  const fromSelf =
    (resolved?.id && String(resolved.id) === subjectId) ||
    String(doc.sender || "") === subjectId ||
    String(doc.sender || "").trim().toLowerCase() === usernameLower;

  const deleted = Boolean(doc.isDeletedForEveryone || doc.isDeleted);
  return {
    id: doc._id,
    Id: doc._id,
    parentMessageId: doc.parentMessageId || null,
    message: deleted ? "This message was deleted" : doc.message?.text || "",
    messageDetails: deleted ? null : doc.messageDetails || null,
    messageType: deleted ? "text" : doc.messageType || "text",
    call: deleted ? null : doc.call || null,
    date: doc.createdAt,
    editedAt: doc.editedAt || null,
    isDeleted: deleted,
    isDeletedForEveryone: deleted,
    deletedAt: doc.deletedAt || null,
    deletedBy: doc.deletedBy || "",
    replyCount: Number(doc.replyCount || 0),
    lastReplyAt: doc.lastReplyAt || null,
    lastReplySenderName: doc.lastReplySenderName || "",
    fromSelf,
    sender: resolved?.resolved
      ? {
          id: resolved.id || null,
          username: resolved.name,
          profilePicture: resolved.avatar || "",
          role: resolved.role || "",
        }
      : {
          id: null,
          username: UNKNOWN_MEMBER_LABEL,
          profilePicture: "",
          role: "",
        },
  };
}

const getThreadReplies = async (req, res) => {
  try {
    const { parentMessageId } = req.params;
    if (!mongoose.isValidObjectId(parentMessageId)) {
      return res.status(400).json({ status: false, msg: "Invalid parent message ID" });
    }

    const parentDoc = await Messages.findById(parentMessageId).lean();
    if (!parentDoc) {
      return res.status(404).json({ status: false, msg: "Parent message not found" });
    }

    const authz = await authorizeMessageConversation(parentDoc, req.identity);
    if (!authz.allowed) {
      return res.status(authz.status || 403).json({ status: false, msg: authz.msg });
    }

    const subjectId = String(req.identity.subjectId);
    const clearedAt = await getClearedAt(
      subjectId,
      authz.conversationType,
      authz.conversationId
    );
    if (clearedAt && new Date(parentDoc.createdAt) <= clearedAt) {
      return res.status(404).json({ status: false, msg: "Thread is no longer available" });
    }

    const rawLimit = Math.max(1, Math.min(100, Number(req.query.limit) || 50));
    const rawBefore = req.query.before;

    const query = {
      parentMessageId: parentDoc._id,
      "deletedFor.userId": { $ne: subjectId },
    };
    if (clearedAt) {
      query.createdAt = { $gt: clearedAt };
    }
    if (rawBefore) {
      const beforeDate = new Date(rawBefore);
      if (!isNaN(beforeDate.getTime())) {
        query.createdAt = { ...(query.createdAt || {}), $lt: beforeDate };
      }
    }

    const docs = await Messages.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(rawLimit + 1)
      .lean();

    const hasMore = docs.length > rawLimit;
    const ordered = docs.slice(0, rawLimit).reverse();
    const allDocs = [parentDoc, ...ordered];
    const senderKeys = [];
    for (const d of allDocs) {
      if (d.sender) senderKeys.push(String(d.sender));
      if (d.senderName) senderKeys.push(String(d.senderName));
    }

    const actor = await findHrmsUserById(subjectId);
    let dmParticipants = null;
    if (authz.conversationType === "dm" && Array.isArray(parentDoc.users)) {
      const dmResolved = await resolveSenders(parentDoc.users, { actorId: subjectId });
      const actorNameLower = String(actor?.username || "").trim().toLowerCase();
      const otherKey = parentDoc.users.find(
        (u) => String(u || "").trim().toLowerCase() !== actorNameLower
      );
      dmParticipants = {
        self: actor
          ? {
              id: String(actor._id),
              name: actor.username,
              avatar: actor.profilePicture || "",
              role: actor.roleName || actor.designation || "",
            }
          : null,
        peer: otherKey ? dmResolved.get(String(otherKey).trim()) || null : null,
      };
    }

    const senderMap = await resolveSenders(senderKeys, {
      conversationType: authz.conversationType,
      actorId: subjectId,
      dmParticipants,
    });

    const identityWithName = {
      ...req.identity,
      username: actor?.username || req.identity.username || "",
    };

    return res.status(200).json({
      status: true,
      conversation: {
        type: authz.conversationType,
        id: authz.conversationId,
        name: authz.conversationName,
      },
      parent: projectThreadMessage(parentDoc, identityWithName, senderMap),
      replies: ordered.map((r) => projectThreadMessage(r, identityWithName, senderMap)),
      replyCount: Number(parentDoc.replyCount || 0),
      hasMore,
      nextCursor: ordered.length > 0 ? ordered[0].createdAt : null,
    });
  } catch (err) {
    console.error("getThreadReplies error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load thread replies" });
  }
};

const createThreadReply = async (req, res) => {
  try {
    const { parentMessageId } = req.params;
    if (!mongoose.isValidObjectId(parentMessageId)) {
      return res.status(400).json({ status: false, msg: "Invalid parent message ID" });
    }

    const parentDoc = await Messages.findById(parentMessageId).lean();
    if (!parentDoc) {
      return res.status(404).json({ status: false, msg: "Parent message not found" });
    }
    if (parentDoc.parentMessageId) {
      return res.status(400).json({ status: false, msg: "Nested threads are not supported" });
    }

    const authz = await authorizeMessageConversation(parentDoc, req.identity, {
      requireWrite: true,
    });
    if (!authz.allowed) {
      return res.status(authz.status || 403).json({ status: false, msg: authz.msg });
    }

    const senderId = String(req.identity.subjectId);
    const senderUser = await findHrmsUserById(senderId);
    const senderUsername = senderUser?.username || req.identity.username || "Unknown";

    let messageText = String(req.body?.text || req.body?.message || "").trim();
    let messageDetails = "";
    let messageType = "text";

    const uploadFile = req.files?.files || req.files?.file;
    const rawAudio = req.body?.audio;
    const { uploadedKey, uploadId } = req.body || {};

    if (uploadedKey && uploadId) {
      const verified = consumeVerifiedUpload({
        key: uploadedKey,
        uploadId,
        userId: senderId,
        conversationType: "thread",
        conversationId: String(parentDoc._id),
      });
      if (!verified) {
        return res.status(400).json({ status: false, msg: "Invalid or expired upload reference" });
      }
      messageText = buildSpacesObjectUrl(verified.key);
      messageDetails = {
        fileName: verified.fileName,
        fileSize: verified.size,
        mimeType: verified.mimeType,
        key: verified.key,
      };
      messageType = "file";
    } else if (uploadFile) {
      if (!process.env.AWS_BUCKETNAME) {
        return res.status(500).json({ status: false, msg: "File storage is not configured" });
      }
      const validation = validateUploadFile(uploadFile);
      if (!validation.ok) {
        return res.status(400).json({ status: false, msg: validation.error });
      }
      const key = buildUniqueObjectKey("threads", validation.cleanName);
      const uploaded = await uploadPrivateObject({
        buffer: uploadFile.data,
        key,
        contentType: validation.mime,
        originalName: validation.cleanName,
      });
      messageText = uploaded.Location;
      messageDetails = {
        fileName: validation.cleanName,
        fileSize: validation.size,
        mimeType: validation.mime,
      };
      messageType = "file";
    } else if (rawAudio && typeof rawAudio === "string" && rawAudio.startsWith("data:audio/")) {
      if (!process.env.AWS_BUCKETNAME) {
        return res.status(500).json({ status: false, msg: "Audio storage is not configured" });
      }
      const isMp3 = /^data:audio\/(mp3|mpeg)/i.test(rawAudio);
      const ext = isMp3 ? "mp3" : "webm";
      const base64Data = rawAudio.replace(/^data:audio\/[^;]+(?:;[^;]+)*;base64,/i, "");
      const buffer = Buffer.from(base64Data, "base64");
      const key = buildUniqueObjectKey("audio/threads", `voice-reply.${ext}`);
      const uploaded = await uploadPrivateObject({
        buffer,
        key,
        contentType: isMp3 ? "audio/mpeg" : "audio/webm",
        originalName: `voice-reply.${ext}`,
      });
      messageText = uploaded.Location;
      messageDetails = { fileName: `voice-reply.${ext}` };
      messageType = "audio";
    }

    if (!messageText) {
      return res.status(400).json({ status: false, msg: "Reply content is required" });
    }

    const newReplyPayload = {
      parentMessageId: parentDoc._id,
      message: { text: messageText },
      messageDetails,
      messageType,
      sender: authz.conversationType === "dm" ? senderUsername : senderId,
      senderName: senderUsername,
    };

    if (authz.conversationType === "group") {
      newReplyPayload.chat = parentDoc.chat;
      newReplyPayload.chatName = parentDoc.chatName || authz.conversationName;
    } else if (authz.conversationType === "channel") {
      newReplyPayload.channels = parentDoc.channels;
    } else {
      newReplyPayload.users = authz.dmUsers;
    }

    const savedReply = await Messages.create(newReplyPayload);

    const updatedParent = await Messages.findByIdAndUpdate(
      parentDoc._id,
      {
        $inc: { replyCount: 1 },
        $set: {
          lastReplyAt: savedReply.createdAt,
          lastReplySenderName: senderUsername,
        },
      },
      { new: true }
    ).lean();

    const replyObj = projectThreadMessage(
      {
        ...savedReply.toObject(),
        message: { text: await signSpacesUrl(messageText) },
        sender: senderUser || { _id: senderId, username: senderUsername },
      },
      req.identity
    );

    const parentUpdate = {
      parentMessageId: String(parentDoc._id),
      conversationType: authz.conversationType,
      conversationId: authz.conversationId,
      replyCount: Number(updatedParent?.replyCount || 1),
      lastReplyAt: updatedParent?.lastReplyAt || savedReply.createdAt,
      lastReplySenderName: senderUsername,
    };

    const io = req.app.get("io");
    if (io && Array.isArray(authz.participantIds)) {
      for (const pid of authz.participantIds) {
        const isRecipientSelf = String(pid) === senderId;
        const personalizedReply = {
          ...replyObj,
          fromSelf: isRecipientSelf,
        };
        io.to(`user:${pid}`).emit("thread-reply-received", {
          parentMessageId: String(parentDoc._id),
          conversationType: authz.conversationType,
          conversationId: authz.conversationId,
          reply: personalizedReply,
          parentUpdate,
        });
        io.to(`user:${pid}`).emit("thread-reply-count-updated", parentUpdate);
      }
    }

    // Dispatch notification to other authorized participants
    createAndDispatchNotifications({
      senderId,
      senderName: senderUsername,
      senderAvatar: senderUser?.profilePicture || "",
      orgId: req.identity.orgId || "",
      isGlobalSuper: req.identity.globalRole === "super_admin",
      recipientIds: authz.participantIds,
      type: authz.conversationType,
      conversationId: authz.conversationId,
      conversationName:
        authz.conversationType === "dm" ? "" : authz.conversationName,
      messageId: String(savedReply._id),
      preview: `Replied in thread: ${buildNotificationPreview({
        text: messageText,
        messageDetails,
        type: authz.conversationType,
      })}`,
    }).catch(() => {});

    return res.status(201).json({
      status: true,
      reply: replyObj,
      parentUpdate,
    });
  } catch (err) {
    console.error("createThreadReply error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to send thread reply" });
  }
};

const updateThreadReply = async (req, res) => {
  try {
    const { replyId } = req.params;
    const text = String(req.body?.text || req.body?.message || "").trim();
    if (!mongoose.isValidObjectId(replyId) || !text) {
      return res.status(400).json({ status: false, msg: "Valid reply ID and text are required" });
    }

    const reply = await Messages.findById(replyId).lean();
    if (!reply || !reply.parentMessageId) {
      return res.status(404).json({ status: false, msg: "Thread reply not found" });
    }
    if (reply.isDeleted) {
      return res.status(400).json({ status: false, msg: "Cannot edit a deleted reply" });
    }

    const authz = await authorizeMessageConversation(reply, req.identity, {
      requireWrite: true,
    });
    if (!authz.allowed) {
      return res.status(authz.status || 403).json({ status: false, msg: authz.msg });
    }

    const subjectId = String(req.identity.subjectId);
    const actor = await findHrmsUserById(subjectId);
    const usernameLower = String(actor?.username || req.identity.username || "").trim().toLowerCase();
    const isOwner =
      String(reply.sender || "") === subjectId ||
      String(reply.sender || "").trim().toLowerCase() === usernameLower;

    if (!isOwner) {
      return res.status(403).json({ status: false, msg: "You can only edit your own replies" });
    }

    const updated = await Messages.findByIdAndUpdate(
      replyId,
      { $set: { "message.text": text, editedAt: new Date() } },
      { new: true }
    ).lean();

    const io = req.app.get("io");
    if (io) {
      for (const pid of authz.participantIds) {
        io.to(`user:${pid}`).emit("thread-reply-updated", {
          parentMessageId: String(reply.parentMessageId),
          replyId: String(replyId),
          message: updated.message?.text || text,
          editedAt: updated.editedAt,
        });
      }
    }

    return res.status(200).json({
      status: true,
      replyId: String(replyId),
      message: updated.message?.text || text,
      editedAt: updated.editedAt,
    });
  } catch (err) {
    console.error("updateThreadReply error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to update reply" });
  }
};

const deleteThreadReply = async (req, res) => {
  try {
    const { replyId } = req.params;
    if (!mongoose.isValidObjectId(replyId)) {
      return res.status(400).json({ status: false, msg: "Invalid reply ID" });
    }

    const reply = await Messages.findById(replyId).lean();
    if (!reply || !reply.parentMessageId) {
      return res.status(404).json({ status: false, msg: "Thread reply not found" });
    }

    const authz = await authorizeMessageConversation(reply, req.identity);
    if (!authz.allowed) {
      return res.status(authz.status || 403).json({ status: false, msg: authz.msg });
    }

    const subjectId = String(req.identity.subjectId);
    const actor = await findHrmsUserById(subjectId);
    const usernameLower = String(actor?.username || req.identity.username || "").trim().toLowerCase();
    const isOwner =
      String(reply.sender || "") === subjectId ||
      String(reply.sender || "").trim().toLowerCase() === usernameLower;
    const isAdmin =
      req.identity.role === "admin" || req.identity.globalRole === "super_admin";

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ status: false, msg: "You cannot delete this reply" });
    }

    if (!reply.isDeleted) {
      await Messages.updateOne(
        { _id: replyId },
        { $set: { isDeleted: true, "message.text": "This message was deleted", messageDetails: null } }
      );
      await Messages.updateOne(
        { _id: reply.parentMessageId, replyCount: { $gt: 0 } },
        { $inc: { replyCount: -1 } }
      );
    }

    const parentAfter = await Messages.findById(reply.parentMessageId)
      .select("replyCount lastReplyAt lastReplySenderName")
      .lean();

    const parentUpdate = {
      parentMessageId: String(reply.parentMessageId),
      conversationType: authz.conversationType,
      conversationId: authz.conversationId,
      replyCount: Number(parentAfter?.replyCount || 0),
      lastReplyAt: parentAfter?.lastReplyAt || null,
      lastReplySenderName: parentAfter?.lastReplySenderName || "",
    };

    const io = req.app.get("io");
    if (io) {
      for (const pid of authz.participantIds) {
        io.to(`user:${pid}`).emit("thread-reply-deleted", {
          parentMessageId: String(reply.parentMessageId),
          replyId: String(replyId),
          parentUpdate,
        });
        io.to(`user:${pid}`).emit("thread-reply-count-updated", parentUpdate);
      }
    }

    return res.status(200).json({
      status: true,
      replyId: String(replyId),
      parentUpdate,
    });
  } catch (err) {
    console.error("deleteThreadReply error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to delete reply" });
  }
};

const listUserThreads = async (req, res) => {
  try {
    const subjectId = String(req.identity.subjectId);
    const actor = await findHrmsUserById(subjectId);
    const username = String(actor?.username || req.identity.username || "").trim();
    const orgId = req.identity.orgId || "";
    const isGlobalSuper = req.identity.globalRole === "super_admin";
    const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
    const page = Math.max(1, Number(req.query.page) || 1);

    const [userChats, userChannels] = await Promise.all([
      Chat.find({
        users: { $elemMatch: { userId: subjectId, status: { $ne: "left" } } },
      })
        .select("_id chatName users")
        .lean(),
      Channel.find({
        isChannel: true,
        $or: [
          { "participants.user": subjectId },
          { privacy: "public", status: "approved" },
        ],
      })
        .select("_id name participants createdBy")
        .lean(),
    ]);

    const chatMap = new Map(userChats.map((c) => [String(c._id), c]));
    const channelMap = new Map(userChannels.map((ch) => [String(ch._id), ch]));

    const query = {
      parentMessageId: null,
      replyCount: { $gt: 0 },
      $or: [
        { users: username, chat: null, channels: null },
        ...(userChats.length > 0 ? [{ chat: { $in: userChats.map((c) => c._id) } }] : []),
        ...(userChannels.length > 0 ? [{ channels: { $in: userChannels.map((ch) => ch._id) } }] : []),
      ],
    };

    const parents = await Messages.find(query)
      .sort({ lastReplyAt: -1, updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit + 1)
      .lean();

    const hasMore = parents.length > limit;
    const sliced = parents.slice(0, limit);

    const senderKeys = [];
    for (const p of sliced) {
      if (p.sender) senderKeys.push(String(p.sender));
      if (p.senderName) senderKeys.push(String(p.senderName));
    }
    const [senderMap, clearedMap] = await Promise.all([
      resolveSenders(senderKeys, { actorId: subjectId }),
      getClearedAtMap(subjectId),
    ]);
    const results = [];

    for (const parent of sliced) {
      let conversation = null;
      if (parent.chat) {
        const ch = chatMap.get(String(parent.chat));
        const clearedAt = clearedMap.get(`group:${String(parent.chat)}`);
        if (clearedAt && new Date(parent.createdAt) <= clearedAt) continue;
        conversation = {
          type: "group",
          id: String(parent.chat),
          name: ch?.chatName || parent.chatName || "Group",
        };
      } else if (parent.channels) {
        const ch = channelMap.get(String(parent.channels));
        const clearedAt = clearedMap.get(`channel:${String(parent.channels)}`);
        if (clearedAt && new Date(parent.createdAt) <= clearedAt) continue;
        if (!isGlobalSuper && orgId && ch?.createdBy) {
          const creator = await findHrmsUserById(ch.createdBy);
          if (creator?.orgId && creator.orgId !== String(orgId)) continue;
        }
        conversation = {
          type: "channel",
          id: String(parent.channels),
          name: ch?.name || "Channel",
        };
      } else {
        const otherUsername = (parent.users || []).find(
          (u) => String(u || "").trim().toLowerCase() !== username.toLowerCase()
        );
        const peerResolved = otherUsername
          ? (await resolveSenders([otherUsername], { actorId: subjectId })).get(
              String(otherUsername).trim()
            )
          : null;
        const dmClearedAt = peerResolved?.id
          ? clearedMap.get(`dm:${String(peerResolved.id)}`)
          : null;
        if (dmClearedAt && new Date(parent.createdAt) <= dmClearedAt) continue;
        conversation = {
          type: "dm",
          id: peerResolved?.id || "",
          name: otherUsername || username,
          username: otherUsername || username,
        };
      }

      results.push({
        parent: projectThreadMessage(parent, { ...req.identity, username }, senderMap),
        conversation,
      });
    }

    return res.status(200).json({
      status: true,
      data: results,
      hasMore,
      page,
    });
  } catch (err) {
    console.error("listUserThreads error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load threads" });
  }
};

module.exports = {
  getThreadReplies,
  createThreadReply,
  updateThreadReply,
  deleteThreadReply,
  listUserThreads,
};
