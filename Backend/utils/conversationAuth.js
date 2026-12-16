const Chat = require("../models/chatModel");
const Channel = require("../models/ChannelModel");
const {
  findHrmsUserById,
  listAuthorizedChatUsers,
} = require("./hrmsIdentityResolver");

async function authorizeMessageConversation(message, identity, { requireWrite = false } = {}) {
  if (!message || !identity?.subjectId) {
    return { allowed: false, status: 403, msg: "Unauthorized" };
  }

  const subjectId = String(identity.subjectId);
  const actor = await findHrmsUserById(subjectId);
  if (!actor) {
    return { allowed: false, status: 401, msg: "Authenticated HRMS identity not found" };
  }
  const username = String(actor.username || identity.username || "").trim();
  const orgId = String(identity.orgId || actor.orgId || "");
  const isGlobalSuper = identity.globalRole === "super_admin";

  if (message.chat) {
    const chat = await Chat.findById(message.chat).lean();
    if (!chat) {
      return { allowed: false, status: 404, msg: "Group conversation not found" };
    }

    const userEntry = (chat.users || []).find(
      (u) => String(u?.userId) === subjectId
    );
    if (!userEntry || userEntry.status === "left") {
      return { allowed: false, status: 403, msg: "You are not a current member of this group" };
    }

    if (!isGlobalSuper && orgId && chat.groupAdmin) {
      const adminUser = await findHrmsUserById(chat.groupAdmin);
      if (adminUser?.orgId && String(adminUser.orgId) !== orgId) {
        return { allowed: false, status: 403, msg: "Cross-organization access denied" };
      }
    }

    const activeIds = (chat.users || [])
      .filter((u) => u?.userId && u?.status !== "left")
      .map((u) => String(u.userId));

    return {
      allowed: true,
      conversationType: "group",
      conversationId: String(chat._id),
      conversationName: chat.chatName || "Group",
      chat,
      participantIds: activeIds,
    };
  }

  if (message.channels) {
    const channel = await Channel.findById(message.channels).lean();
    if (!channel || !channel.isChannel) {
      return { allowed: false, status: 404, msg: "Channel not found" };
    }

    const isParticipant = (channel.participants || []).some(
      (p) => String(p?.user?._id || p?.user || "") === subjectId
    );
    const isApprovedPublic =
      channel.privacy === "public" && channel.status === "approved";

    if (!isParticipant && !isApprovedPublic && !isGlobalSuper) {
      return { allowed: false, status: 403, msg: "You do not have access to this channel" };
    }

    if (!isGlobalSuper && orgId && channel.createdBy) {
      const creator = await findHrmsUserById(channel.createdBy);
      if (creator?.orgId && creator.orgId !== String(orgId)) {
        return { allowed: false, status: 403, msg: "Cross-organization access denied" };
      }
    }

    const participantIds = (channel.participants || [])
      .map((p) => String(p?.user?._id || p?.user || ""))
      .filter(Boolean);

    return {
      allowed: true,
      conversationType: "channel",
      conversationId: String(channel._id),
      conversationName: channel.name || "Channel",
      channel,
      participantIds,
    };
  }

  // 1:1 Direct Message
  const dmUsers = Array.isArray(message.users) ? message.users : [];
  const lowerMe = username.toLowerCase();
  const isParticipant = dmUsers.some((u) => {
    const val = String(u || "").trim();
    return val === subjectId || (lowerMe && val.toLowerCase() === lowerMe);
  });
  if (!isParticipant) {
    return { allowed: false, status: 403, msg: "You are not a participant in this conversation" };
  }

  const otherEntry =
    dmUsers.find((u) => {
      const val = String(u || "").trim();
      return val && val !== subjectId && (!lowerMe || val.toLowerCase() !== lowerMe);
    }) || username;

  const candidates = await listAuthorizedChatUsers({
    excludeId: subjectId,
    search: otherEntry,
    orgId,
    isGlobalSuper,
  });

  const otherLower = String(otherEntry).trim().toLowerCase();
  const otherUser = (candidates || []).find(
    (u) =>
      String(u?._id || "") === String(otherEntry).trim() ||
      String(u?.username || "").trim().toLowerCase() === otherLower
  );

  if (!otherUser && otherLower !== lowerMe) {
    return { allowed: false, status: 403, msg: "Conversation participant not accessible in your organization" };
  }

  const participantIds = [subjectId];
  if (otherUser?._id) {
    participantIds.push(String(otherUser._id));
  }

  return {
    allowed: true,
    conversationType: "dm",
    conversationId: otherUser?._id ? String(otherUser._id) : subjectId,
    conversationName: otherUser?.username || otherEntry,
    dmUsers,
    otherUser: otherUser || null,
    participantIds,
  };
}

module.exports = {
  authorizeMessageConversation,
};
