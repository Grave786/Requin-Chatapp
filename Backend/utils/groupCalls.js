const crypto = require("crypto");
const mongoose = require("mongoose");
const Chat = require("../models/chatModel");
const Messages = require("../models/messageModel");
const { findHrmsUserById } = require("./hrmsIdentityResolver");

const MAX_GROUP_VOICE_PARTICIPANTS = 6;
const MAX_GROUP_VIDEO_PARTICIPANTS = 4;
const DISCONNECT_GRACE_MS = 10000;

// Map<chatId, {
//   callId, type, organizationId, starterId, callMessageId,
//   startedAt, firstConnectedAt, finalized,
//   participants: Map<userId, { userId, name, avatar, peerId, muted, cameraOff, joinedAt, socketIds: Set<string> }>,
//   ringingUserIds: Set<string>,
//   ringTimer,
//   disconnectTimers: Map<userId, Timeout>
// }>
const activeGroupCalls = new Map();

function createCallId() {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : crypto.randomBytes(16).toString("hex");
}

function getMaxParticipants(type) {
  return type === "video"
    ? MAX_GROUP_VIDEO_PARTICIPANTS
    : MAX_GROUP_VOICE_PARTICIPANTS;
}

function serializeParticipant(p) {
  if (!p) return null;
  return {
    userId: String(p.userId),
    name: String(p.name || "Unknown"),
    avatar: String(p.avatar || ""),
    peerId: String(p.peerId || `rq-${p.userId}`),
    muted: Boolean(p.muted),
    cameraOff: Boolean(p.cameraOff),
  };
}

function getActiveCallStatus(chatId) {
  const cid = String(chatId || "").trim();
  const call = activeGroupCalls.get(cid);
  if (!call) {
    return { active: false, callId: null, type: null, participantCount: 0 };
  }
  return {
    active: true,
    callId: call.callId,
    type: call.type,
    participantCount: call.participants.size,
  };
}

async function verifyGroupAccess({ chatId, userId, orgId, isGlobalSuper }) {
  const cid = String(chatId || "").trim();
  const uid = String(userId || "").trim();
  if (!cid || !uid || !mongoose.isValidObjectId(cid)) {
    return { ok: false, code: "INVALID_CHAT" };
  }
  const chat = await Chat.findById(cid)
    .select("isGroupChat chatName users groupAdmin")
    .lean();
  if (!chat || !chat.isGroupChat) {
    return { ok: false, code: "NOT_FOUND" };
  }
  const activeUsers = (chat.users || []).filter((u) => u?.status !== "left");
  const isMember = activeUsers.some((u) => String(u?.userId || "") === uid);
  if (!isMember && !isGlobalSuper) {
    return { ok: false, code: "FORBIDDEN" };
  }
  if (!isGlobalSuper && orgId && chat.groupAdmin) {
    const admin = await findHrmsUserById(chat.groupAdmin);
    if (admin?.orgId && String(admin.orgId) !== String(orgId)) {
      return { ok: false, code: "FORBIDDEN" };
    }
  }
  return {
    ok: true,
    chatId: cid,
    groupName: String(chat.chatName || "Group"),
    memberIds: activeUsers.map((u) => String(u?.userId || "")).filter(Boolean),
  };
}

async function finalizeGroupCallMessage(call, reason) {
  if (!call || call.finalized || !call.callMessageId) return;
  call.finalized = true;
  if (!mongoose.isValidObjectId(call.callMessageId)) return;

  const status = reason === "no-answer" ? "missed" : "completed";
  const endedAt = new Date();
  const startRef = call.firstConnectedAt || call.startedAt || endedAt;
  const durationSec =
    status === "completed" && call.firstConnectedAt
      ? Math.max(0, Math.round((endedAt.getTime() - startRef.getTime()) / 1000))
      : 0;

  try {
    await Messages.findByIdAndUpdate(call.callMessageId, {
      $set: {
        "call.status": status,
        "call.startedAt": call.firstConnectedAt || null,
        "call.endedAt": endedAt,
        "call.durationSec": durationSec,
      },
    });
  } catch {
    // ignore DB finalize errors
  }
}

module.exports = {
  activeGroupCalls,
  MAX_GROUP_VOICE_PARTICIPANTS,
  MAX_GROUP_VIDEO_PARTICIPANTS,
  DISCONNECT_GRACE_MS,
  createCallId,
  getMaxParticipants,
  serializeParticipant,
  getActiveCallStatus,
  verifyGroupAccess,
  finalizeGroupCallMessage,
};
