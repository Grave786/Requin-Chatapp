const mongoose = require("mongoose");
const Messages = require("../models/messageModel");
const Chat = require("../models/chatModel");
const {
  findHrmsUserById,
  listAuthorizedChatUsers,
  resolveSenders,
  UNKNOWN_MEMBER_LABEL,
} = require("../utils/hrmsIdentityResolver");
const { getClearedAtMap } = require("../utils/conversationAuth");

function encodeCursor(createdAt, id) {
  if (!createdAt || !id) return null;
  const payload = JSON.stringify({
    t: new Date(createdAt).toISOString(),
    id: String(id),
  });
  return Buffer.from(payload, "utf8").toString("base64url");
}

function decodeCursor(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    const d = new Date(parsed?.t);
    if (Number.isNaN(d.getTime()) || !mongoose.isValidObjectId(parsed?.id)) {
      return null;
    }
    return { createdAt: d, id: new mongoose.Types.ObjectId(parsed.id) };
  } catch {
    return null;
  }
}

async function loadCallScope(identity) {
  const subjectId = String(identity?.subjectId || "").trim();
  const orgId = String(identity?.orgId || "").trim();
  const isGlobalSuper = identity?.globalRole === "super_admin";

  const actor = await findHrmsUserById(subjectId);
  if (!actor?.username) {
    return { error: { status: 401, msg: "Unauthorized" } };
  }

  const myUsername = String(actor.username).trim();
  const myUsernameLower = myUsername.toLowerCase();

  const [memberChats, orgUsers, clearedMap] = await Promise.all([
    Chat.find({
      isGroupChat: true,
      users: { $elemMatch: { userId: subjectId, status: { $ne: "left" } } },
    })
      .select("_id chatName groupAdmin")
      .lean(),
    listAuthorizedChatUsers({
      excludeId: null,
      orgId,
      isGlobalSuper,
    }),
    getClearedAtMap(subjectId),
  ]);

  const orgUserIdSet = new Set((orgUsers || []).map((u) => String(u._id)));
  const orgUserByLower = new Map(
    (orgUsers || []).map((u) => [
      String(u.username || "").trim().toLowerCase(),
      u,
    ])
  );
  const orgUserById = new Map(
    (orgUsers || []).map((u) => [String(u._id), u])
  );

  const allowedGroups = [];
  const groupNameById = new Map();
  for (const g of memberChats || []) {
    if (!isGlobalSuper && orgId && g.groupAdmin) {
      const adminId = String(g.groupAdmin);
      if (!orgUserIdSet.has(adminId)) {
        const admin = await findHrmsUserById(adminId);
        if (admin?.orgId && String(admin.orgId) !== orgId) continue;
      }
    }
    const gid = String(g._id);
    allowedGroups.push(g._id);
    groupNameById.set(gid, String(g.chatName || "Group"));
  }

  return {
    subjectId,
    orgId,
    isGlobalSuper,
    myUsername,
    myUsernameLower,
    allowedGroups,
    groupNameById,
    orgUserByLower,
    orgUserById,
    clearedMap,
  };
}

function buildBaseCallQuery(scope, { filter = "all", sinceDate = null, cursor = null } = {}) {
  const { subjectId, myUsername, allowedGroups } = scope;

  const dmBranch = {
    users: { $in: [myUsername, subjectId] },
    $and: [
      { $or: [{ chat: { $exists: false } }, { chat: null }] },
      { $or: [{ channels: { $exists: false } }, { channels: null }] },
    ],
  };

  const convOr = [dmBranch];
  if (allowedGroups.length > 0) {
    convOr.push({
      chat: { $in: allowedGroups },
      $or: [{ channels: { $exists: false } }, { channels: null }],
    });
  }

  const andClauses = [
    { messageType: "call" },
    { parentMessageId: null },
    { isDeleted: { $ne: true } },
    { isDeletedForEveryone: { $ne: true } },
    { "deletedFor.userId": { $ne: subjectId } },
    { $or: convOr },
  ];

  if (filter === "missed") {
    andClauses.push({ "call.status": "missed" });
    andClauses.push({ sender: { $nin: [subjectId, myUsername] } });
  }

  if (sinceDate) {
    andClauses.push({ createdAt: { $gt: sinceDate } });
  }

  if (cursor) {
    andClauses.push({
      $or: [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
      ],
    });
  }

  return { $and: andClauses };
}

function extractOtherDmKey(msg, scope) {
  const users = Array.isArray(msg.users) ? msg.users : [];
  for (const u of users) {
    const val = String(u || "").trim();
    if (!val) continue;
    if (val === scope.subjectId) continue;
    if (val.toLowerCase() === scope.myUsernameLower) continue;
    return val;
  }
  return "";
}

function isVisibleCallDoc(msg, scope, filter) {
  const senderStr = String(msg.sender || "").trim();
  const isOutgoing =
    senderStr === scope.subjectId ||
    (scope.myUsernameLower &&
      senderStr.toLowerCase() === scope.myUsernameLower);

  if (filter === "missed") {
    if (isOutgoing || msg.call?.status !== "missed") return { visible: false };
  }

  if (msg.chat) {
    const gid = String(msg.chat);
    const clearedAt = scope.clearedMap.get(`group:${gid}`);
    if (clearedAt && new Date(msg.createdAt) <= clearedAt) {
      return { visible: false };
    }
    return { visible: true, isGroup: true, isOutgoing, peerKey: "" };
  }

  const peerKey = extractOtherDmKey(msg, scope);
  const peerUser =
    scope.orgUserById.get(peerKey) ||
    scope.orgUserByLower.get(peerKey.toLowerCase()) ||
    null;

  if (!scope.isGlobalSuper && scope.orgId && !peerUser && peerKey) {
    return { visible: false };
  }

  const peerId = peerUser?._id ? String(peerUser._id) : "";
  if (peerId) {
    const clearedAt = scope.clearedMap.get(`dm:${peerId}`);
    if (clearedAt && new Date(msg.createdAt) <= clearedAt) {
      return { visible: false };
    }
  }

  return { visible: true, isGroup: false, isOutgoing, peerKey };
}

const getCallHistory = async (req, res) => {
  try {
    const scope = await loadCallScope(req.identity);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: false, msg: scope.error.msg });
    }

    const rawLimit = parseInt(req.query.limit, 10);
    const limit = Math.max(1, Math.min(30, Number.isFinite(rawLimit) ? rawLimit : 30));
    const filter = req.query.filter === "missed" ? "missed" : "all";
    const cursorParam = req.query.cursor ? String(req.query.cursor) : "";
    let cursor = cursorParam ? decodeCursor(cursorParam) : null;
    if (cursorParam && !cursor) {
      return res.status(400).json({ status: false, msg: "Invalid cursor" });
    }

    const batchSize = Math.min(60, limit * 2);
    const collected = [];
    let exhausted = false;
    let safetyRounds = 0;

    while (collected.length < limit + 1 && !exhausted && safetyRounds < 6) {
      safetyRounds += 1;
      const query = buildBaseCallQuery(scope, { filter, cursor });
      const docs = await Messages.find(query)
        .sort({ createdAt: -1, _id: -1 })
        .limit(batchSize)
        .select("_id chat users sender messageType call createdAt")
        .lean();

      if (docs.length < batchSize) {
        exhausted = true;
      }
      if (docs.length === 0) break;

      for (const doc of docs) {
        const check = isVisibleCallDoc(doc, scope, filter);
        if (check.visible) {
          collected.push({ doc, ...check });
          if (collected.length >= limit + 1) break;
        }
      }

      const lastDoc = docs[docs.length - 1];
      cursor = { createdAt: lastDoc.createdAt, id: lastDoc._id };
    }

    const hasMore = collected.length > limit;
    const pageRows = collected.slice(0, limit);

    const dmPeerKeys = pageRows
      .filter((r) => !r.isGroup && r.peerKey)
      .map((r) => r.peerKey);
    const resolvedPeers =
      dmPeerKeys.length > 0
        ? await resolveSenders(dmPeerKeys, { conversationType: "dm" })
        : new Map();

    const items = pageRows.map(({ doc, isGroup, isOutgoing, peerKey }) => {
      const callObj = doc.call || {};
      const callType = callObj.kind === "video" ? "video" : "voice";
      const status = callObj.status || "completed";
      const durationSec = Number(callObj.durationSec || 0);

      if (isGroup) {
        const gid = String(doc.chat);
        return {
          id: String(doc._id),
          conversationId: gid,
          conversationType: "group",
          callType,
          status,
          direction: isOutgoing ? "outgoing" : "incoming",
          createdAt: doc.createdAt,
          startedAt: callObj.startedAt || null,
          endedAt: callObj.endedAt || null,
          durationSec,
          peer: null,
          group: {
            id: gid,
            name: scope.groupNameById.get(gid) || "Group",
          },
        };
      }

      const resolved = peerKey ? resolvedPeers.get(peerKey) : null;
      const orgUser =
        scope.orgUserById.get(peerKey) ||
        scope.orgUserByLower.get(peerKey.toLowerCase()) ||
        null;
      const peerId = String(resolved?.id || orgUser?._id || "");
      const peerName = resolved?.resolved
        ? resolved.name
        : orgUser?.username || UNKNOWN_MEMBER_LABEL;
      const peerAvatar = String(resolved?.avatar || orgUser?.profilePicture || "");

      return {
        id: String(doc._id),
        conversationId: peerId,
        conversationType: "dm",
        callType,
        status,
        direction: isOutgoing ? "outgoing" : "incoming",
        createdAt: doc.createdAt,
        startedAt: callObj.startedAt || null,
        endedAt: callObj.endedAt || null,
        durationSec,
        peer: {
          id: peerId,
          name: peerName || UNKNOWN_MEMBER_LABEL,
          avatar: peerAvatar,
        },
        group: null,
      };
    });

    const lastItem = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && lastItem
        ? encodeCursor(lastItem.doc.createdAt, lastItem.doc._id)
        : null;

    return res.status(200).json({ items, nextCursor });
  } catch (err) {
    console.error("getCallHistory error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to load call history" });
  }
};

const getMissedCallCount = async (req, res) => {
  try {
    const scope = await loadCallScope(req.identity);
    if (scope.error) {
      return res.status(scope.error.status).json({ status: false, msg: scope.error.msg });
    }

    let sinceDate = null;
    if (req.query.since) {
      sinceDate = new Date(String(req.query.since));
      if (Number.isNaN(sinceDate.getTime())) {
        return res.status(400).json({ status: false, msg: "Invalid since parameter" });
      }
    }

    const query = buildBaseCallQuery(scope, { filter: "missed", sinceDate });
    const docs = await Messages.find(query)
      .select("_id chat users sender messageType call createdAt")
      .lean();

    let count = 0;
    for (const doc of docs) {
      if (isVisibleCallDoc(doc, scope, "missed").visible) {
        count += 1;
      }
    }

    return res.status(200).json({ count });
  } catch (err) {
    console.error("getMissedCallCount error:", err.message);
    return res.status(500).json({ status: false, msg: "Failed to count missed calls" });
  }
};

module.exports = {
  getCallHistory,
  getMissedCallCount,
};
