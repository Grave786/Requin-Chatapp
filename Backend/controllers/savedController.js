const mongoose = require("mongoose");
const SavedItem = require("../models/savedItemModel");
const Messages = require("../models/messageModel");
const { authorizeMessageConversation } = require("../utils/conversationAuth");
const {
  resolveSenders,
  UNKNOWN_MEMBER_LABEL,
} = require("../utils/hrmsIdentityResolver");

function classifyMessageKind(text = "") {
  const raw = String(text || "").trim();
  if (!raw.startsWith("http")) return "text";
  let pathname = "";
  try {
    pathname = new URL(raw).pathname.toLowerCase();
  } catch {
    pathname = raw.split("?")[0].split("#")[0].toLowerCase();
  }
  if (/\.(jpe?g|png|webp|gif)$/i.test(pathname)) return "image";
  if (/\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(pathname)) return "audio";
  if (pathname.endsWith(".pdf")) return "pdf";
  return "file";
}

const getSavedItemIds = async (req, res) => {
  try {
    const ownerId = String(req.identity.subjectId);
    const items = await SavedItem.find({ ownerId })
      .select("messageId")
      .lean();
    return res.status(200).json({
      status: true,
      ids: items.map((i) => String(i.messageId)),
    });
  } catch (err) {
    return res.status(500).json({ status: false, msg: "Failed to load saved IDs" });
  }
};

const getSavedItems = async (req, res) => {
  try {
    const ownerId = String(req.identity.subjectId);
    const filter = String(req.query.filter || "all").toLowerCase(); // all | messages | media
    const search = String(req.query.search || "").trim().toLowerCase();
    const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
    const page = Math.max(1, Number(req.query.page) || 1);

    const allSaved = await SavedItem.find({ ownerId })
      .sort({ savedAt: -1, _id: -1 })
      .lean();

    if (allSaved.length === 0) {
      return res.status(200).json({ status: true, data: [], hasMore: false, total: 0 });
    }

    const msgIds = allSaved.map((s) => s.messageId).filter(Boolean);
    const rawMsgs = await Messages.find({ _id: { $in: msgIds } }).lean();
    const msgMap = new Map(rawMsgs.map((m) => [String(m._id), m]));

    const senderKeys = [];
    for (const m of rawMsgs) {
      if (m.sender) senderKeys.push(String(m.sender));
      if (m.senderName) senderKeys.push(String(m.senderName));
    }
    const senderMap = await resolveSenders(senderKeys, { actorId: ownerId });

    const enriched = [];
    for (const saved of allSaved) {
      const msg = msgMap.get(String(saved.messageId));
      const deletedForMe = Boolean(
        msg && (msg.deletedFor || []).some((d) => String(d.userId) === ownerId)
      );
      const deletedForEveryone = Boolean(
        msg && (msg.isDeletedForEveryone || msg.isDeleted)
      );
      const unavailable = !msg || deletedForMe || deletedForEveryone;

      let senderName = UNKNOWN_MEMBER_LABEL;
      let senderAvatar = "";
      let messageText = "";
      let messageDetails = null;
      let kind = "text";
      let originalDate = saved.createdAt;
      let attachmentUnavailable = false;
      let parentMessageId = null;

      if (!unavailable) {
        messageText = msg.message?.text || "";
        messageDetails = msg.messageDetails || null;
        kind = classifyMessageKind(messageText);
        originalDate = msg.createdAt;
        parentMessageId = msg.parentMessageId ? String(msg.parentMessageId) : null;

        const rawSender = String(msg.sender || "").trim();
        const rawSenderName = String(msg.senderName || "").trim();
        const liveResolved =
          (rawSender && senderMap.get(rawSender)) ||
          (rawSenderName && senderMap.get(rawSenderName)) ||
          null;

        if (liveResolved?.resolved) {
          senderName = liveResolved.name;
          senderAvatar = liveResolved.avatar || "";
        } else if (saved.senderSnapshot?.name) {
          senderName = saved.senderSnapshot.name;
          senderAvatar = saved.senderSnapshot.avatar || "";
        } else {
          senderName = UNKNOWN_MEMBER_LABEL;
          senderAvatar = "";
        }

        if (kind !== "text" && (!messageText || !messageText.startsWith("http"))) {
          attachmentUnavailable = true;
        }
      } else if (saved.senderSnapshot?.name) {
        senderName = saved.senderSnapshot.name;
        senderAvatar = saved.senderSnapshot.avatar || "";
      }

      if (filter === "messages" && (unavailable || kind !== "text")) continue;
      if (filter === "media" && (unavailable || kind === "text")) continue;

      if (search) {
        const hay = `${senderName} ${messageText} ${saved.conversationName} ${
          messageDetails?.fileName || ""
        }`.toLowerCase();
        if (!hay.includes(search)) continue;
      }

      enriched.push({
        _id: String(saved._id),
        messageId: String(saved.messageId),
        parentMessageId,
        conversationId: saved.conversationId,
        conversationType: saved.conversationType,
        conversationName: saved.conversationName || "Conversation",
        savedAt: saved.savedAt,
        originalDate,
        senderName,
        senderAvatar,
        message: unavailable ? "Original message is no longer available" : messageText,
        messageDetails,
        kind: unavailable ? "unavailable" : kind,
        unavailable,
        attachmentUnavailable,
      });
    }

    const total = enriched.length;
    const start = (page - 1) * limit;
    const paged = enriched.slice(start, start + limit);
    const hasMore = start + limit < total;

    return res.status(200).json({
      status: true,
      data: paged,
      hasMore,
      total,
      page,
    });
  } catch (err) {
    console.error("getSavedItems error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load saved items" });
  }
};

const saveMessage = async (req, res) => {
  try {
    const ownerId = String(req.identity.subjectId);
    const orgId = req.identity.orgId || "";
    const { messageId } = req.body || {};

    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ status: false, msg: "Valid messageId is required" });
    }

    const msg = await Messages.findById(messageId).lean();
    if (!msg) {
      return res.status(404).json({ status: false, msg: "Message not found" });
    }

    const authz = await authorizeMessageConversation(msg, req.identity);
    if (!authz.allowed) {
      return res.status(authz.status || 403).json({ status: false, msg: authz.msg });
    }

    const rawSender = String(msg.sender || "").trim();
    const rawSenderName = String(msg.senderName || "").trim();
    const senderMap = await resolveSenders(
      [rawSender, rawSenderName].filter(Boolean),
      { actorId: ownerId }
    );
    const resolvedSender =
      (rawSender && senderMap.get(rawSender)) ||
      (rawSenderName && senderMap.get(rawSenderName)) ||
      null;

    const saved = await SavedItem.findOneAndUpdate(
      { ownerId, messageId: msg._id },
      {
        $setOnInsert: {
          ownerId,
          orgId,
          messageId: msg._id,
          conversationId: authz.conversationId,
          conversationType: authz.conversationType,
          conversationName: authz.conversationName || "",
          senderId: resolvedSender?.id || rawSender,
          senderSnapshot: resolvedSender?.resolved
            ? { name: resolvedSender.name, avatar: resolvedSender.avatar || "" }
            : null,
          savedAt: new Date(),
        },
      },
      { upsert: true, new: true }
    ).lean();

    return res.status(200).json({
      status: true,
      data: saved,
      messageId: String(msg._id),
    });
  } catch (err) {
    console.error("saveMessage error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to save message" });
  }
};

const removeSavedMessage = async (req, res) => {
  try {
    const ownerId = String(req.identity.subjectId);
    const { messageId } = req.params;

    if (!mongoose.isValidObjectId(messageId)) {
      return res.status(400).json({ status: false, msg: "Valid messageId is required" });
    }

    await SavedItem.deleteOne({ ownerId, messageId });

    return res.status(200).json({
      status: true,
      messageId: String(messageId),
    });
  } catch (err) {
    console.error("removeSavedMessage error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to remove saved item" });
  }
};

module.exports = {
  getSavedItemIds,
  getSavedItems,
  saveMessage,
  removeSavedMessage,
};
