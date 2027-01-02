import apiClient from "./client";
import { formatMessagePreview, resolveSenderName, toId } from "../utils/format";
import { getNewestCachedMessage } from "../utils/messageCache";
import { set as setPersistent, TTL_PEOPLE_MS } from "../utils/persistentCache";

const UNKNOWN_MEMBER = "Unknown member";

export function toTimestamp(dateValue) {
  if (!dateValue) return 0;
  const t = new Date(dateValue).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function buildLastMessageFromMessage(msg, currentUserId = "") {
  if (!msg || typeof msg !== "object") return null;
  const uid = toId(currentUserId);
  const id = toId(msg.id || msg.Id || msg._id || msg.tempId || "");
  const createdAt = msg.date || msg.createdAt || null;
  const isDeleted = Boolean(msg.isDeletedForEveryone || msg.isDeleted);
  const senderId = toId(msg.sender?.id || msg.sender?._id || msg.sender);
  const fromSelf = Boolean(msg.fromSelf) || Boolean(uid && senderId && senderId === uid);
  const senderName = !fromSelf
    ? resolveSenderName(msg.sender || msg.senderName)
    : "";
  const messageType = msg.messageType || (msg.call?.kind ? "call" : "");
  const messageDetails = msg.messageDetails || null;
  const rawText =
    typeof msg.message === "string"
      ? msg.message
      : msg.message?.text || "";
  const preview = isDeleted
    ? "This message was deleted"
    : formatMessagePreview(rawText, messageDetails, messageType);

  return {
    lastMessageId: id,
    lastMessagePreview: preview,
    lastMessageType: isDeleted ? "text" : messageType,
    lastMessageDetails: isDeleted ? null : messageDetails,
    lastMessageAt: createdAt,
    lastMessageFromSelf: fromSelf,
    lastMessageSenderName:
      senderName && senderName !== UNKNOWN_MEMBER ? senderName : "",
    lastMessageDelivered: Boolean(msg.deliveredAt || msg.readAt),
    lastMessageRead: Boolean(msg.readAt),
    lastMessageDeleted: isDeleted,
  };
}

function applyLastMessageFields(base, source) {
  if (!source) return base;
  return {
    ...base,
    lastMessageId: source.lastMessageId ?? base.lastMessageId ?? "",
    lastMessagePreview: source.lastMessagePreview ?? "",
    lastMessageType: source.lastMessageType ?? "",
    lastMessageDetails: source.lastMessageDetails ?? null,
    lastMessageAt: source.lastMessageAt ?? null,
    lastMessageFromSelf: Boolean(source.lastMessageFromSelf),
    lastMessageSenderName: source.lastMessageSenderName ?? "",
    lastMessageDelivered: Boolean(source.lastMessageDelivered),
    lastMessageRead: Boolean(source.lastMessageRead),
    lastMessageDeleted: Boolean(source.lastMessageDeleted),
  };
}

export function pickNewestLastMessage(currentItem, candidate, { forceReplace = false } = {}) {
  if (!candidate) return currentItem;
  if (!currentItem) return candidate;
  if (forceReplace) {
    return applyLastMessageFields(currentItem, candidate);
  }

  const curId = String(currentItem.lastMessageId || "");
  const candId = String(candidate.lastMessageId || "");
  const curHasPreview = Boolean(currentItem.lastMessagePreview);
  const candHasPreview = Boolean(candidate.lastMessagePreview);

  const curTs = toTimestamp(currentItem.lastMessageAt);
  const candTs = toTimestamp(candidate.lastMessageAt);

  if (!curHasPreview && candHasPreview) {
    return applyLastMessageFields(currentItem, candidate);
  }
  if (curHasPreview && !candHasPreview && candTs <= curTs) {
    return currentItem;
  }

  if (candTs > curTs) {
    return applyLastMessageFields(currentItem, candidate);
  }
  if (candTs < curTs) {
    return currentItem;
  }

  // Equal timestamps: never let an older id replace a newer id
  if (curId && candId && curId === candId) {
    return applyLastMessageFields(currentItem, {
      ...currentItem,
      ...candidate,
      lastMessageDelivered: Boolean(
        currentItem.lastMessageDelivered || candidate.lastMessageDelivered
      ),
      lastMessageRead: Boolean(
        currentItem.lastMessageRead || candidate.lastMessageRead
      ),
      lastMessageDeleted: Boolean(
        currentItem.lastMessageDeleted || candidate.lastMessageDeleted
      ),
    });
  }
  if (curId.startsWith("temp-") && candId && !candId.startsWith("temp-")) {
    return applyLastMessageFields(currentItem, candidate);
  }
  if (
    /^[0-9a-fA-F]{24}$/.test(curId) &&
    /^[0-9a-fA-F]{24}$/.test(candId)
  ) {
    return candId > curId
      ? applyLastMessageFields(currentItem, candidate)
      : currentItem;
  }

  return curHasPreview ? currentItem : applyLastMessageFields(currentItem, candidate);
}

export function mergeConversationLists(prevList = [], nextList = [], sessionMap = null) {
  const prevByKey = new Map();
  for (const item of prevList || []) {
    if (item?.key) prevByKey.set(item.key, item);
  }
  return (nextList || []).map((item) => {
    let merged = item;
    const prev = prevByKey.get(item.key);
    if (prev) {
      merged = pickNewestLastMessage(prev, merged);
      merged = {
        ...item,
        lastMessageId: merged.lastMessageId,
        lastMessagePreview: merged.lastMessagePreview,
        lastMessageType: merged.lastMessageType,
        lastMessageDetails: merged.lastMessageDetails,
        lastMessageAt: merged.lastMessageAt,
        lastMessageFromSelf: merged.lastMessageFromSelf,
        lastMessageSenderName: merged.lastMessageSenderName,
        lastMessageDelivered: merged.lastMessageDelivered,
        lastMessageRead: merged.lastMessageRead,
        lastMessageDeleted: merged.lastMessageDeleted,
      };
    }
    const sess = sessionMap?.get(item.key);
    if (sess) {
      merged = pickNewestLastMessage(merged, sess);
    }
    return merged;
  });
}

async function fetchAllPagesUsers(uid) {
  const all = [];
  let page = 1;
  while (page <= 20) {
    const res = await apiClient.get(`/api/auth/allusers/${uid}`, {
      params: { page, limit: 50 },
    });
    const batch = Array.isArray(res.data?.users) ? res.data.users : [];
    all.push(...batch);
    const hasMore =
      typeof res.data?.hasMore === "boolean"
        ? res.data.hasMore
        : typeof res.data?.totalPages === "number"
        ? page < res.data.totalPages
        : batch.length === 50;
    if (!hasMore || batch.length === 0) break;
    page += 1;
  }
  return all;
}

async function fetchAllPagesGroups(uid) {
  const all = [];
  let page = 1;
  while (page <= 20) {
    const res = await apiClient.get(`/api/chat/allChats/${uid}`, {
      params: { page, limit: 50 },
    });
    const batch = Array.isArray(res.data?.chat) ? res.data.chat : [];
    all.push(...batch);
    const hasMore =
      typeof res.data?.hasMore === "boolean"
        ? res.data.hasMore
        : typeof res.data?.totalPages === "number"
        ? page < res.data.totalPages
        : batch.length === 50;
    if (!hasMore || batch.length === 0) break;
    page += 1;
  }
  return all;
}

export async function fetchConversations({ userId, role = "user" } = {}) {
  const uid = toId(userId);
  if (!uid) return [];

  const [usersRes, groupsRes, channelsRes, recentRes, notifRes] = await Promise.allSettled([
    fetchAllPagesUsers(uid),
    fetchAllPagesGroups(uid),
    apiClient.get("/api/channel/getChannels", { params: { userId: uid, role } }),
    apiClient.get("/api/messages/recent"),
    apiClient.get("/api/notifications"),
  ]);

  if (
    usersRes.status === "rejected" &&
    groupsRes.status === "rejected" &&
    channelsRes.status === "rejected"
  ) {
    throw usersRes.reason || groupsRes.reason || channelsRes.reason;
  }

  const dmUsers =
    usersRes.status === "fulfilled" && Array.isArray(usersRes.value)
      ? usersRes.value
      : [];
  if (usersRes.status === "fulfilled" && dmUsers.length > 0) {
    setPersistent("people", dmUsers, { ttlMs: TTL_PEOPLE_MS });
  }

  const rawGroups =
    groupsRes.status === "fulfilled" && Array.isArray(groupsRes.value)
      ? groupsRes.value
      : [];

  const rawChannels =
    channelsRes.status === "fulfilled" && Array.isArray(channelsRes.value?.data?.data)
      ? channelsRes.value.data.data
      : [];

  const recentList =
    recentRes.status === "fulfilled" && Array.isArray(recentRes.value?.data?.data)
      ? recentRes.value.data.data
      : [];

  const notifications =
    notifRes.status === "fulfilled" && Array.isArray(notifRes.value?.data?.data)
      ? notifRes.value.data.data
      : [];

  const unreadByConv = new Map();
  const latestNotifByConv = new Map();
  for (const n of notifications) {
    if (!n) continue;
    const convId = toId(n.conversationId);
    const senderNameKey = String(n.senderName || "").trim().toLowerCase();
    if (!n.isRead) {
      if (convId) unreadByConv.set(convId, (unreadByConv.get(convId) || 0) + 1);
      if (senderNameKey) {
        unreadByConv.set(`name:${senderNameKey}`, (unreadByConv.get(`name:${senderNameKey}`) || 0) + 1);
      }
    }
    if (convId && !latestNotifByConv.has(convId)) {
      latestNotifByConv.set(convId, n);
    }
  }

  const recentByDmUsername = new Map();
  const recentByGroupId = new Map();
  const recentByChannelId = new Map();
  for (const r of recentList) {
    if (r?.type === "dm" && r.username) {
      recentByDmUsername.set(String(r.username).trim().toLowerCase(), r);
    } else if (r?.type === "group" && r.chatId) {
      recentByGroupId.set(toId(r.chatId), r);
    } else if (r?.type === "channel" && r.channelId) {
      recentByChannelId.set(toId(r.channelId), r);
    }
  }

  const items = [];
  const seenDmIds = new Set();
  const seenGroupIds = new Set();
  const seenChannelIds = new Set();
  let mergedDms = 0;
  let groupCount = 0;
  let channelCount = 0;

  for (const u of dmUsers) {
    const id = toId(u);
    if (!id || id === uid || seenDmIds.has(id)) continue;
    seenDmIds.add(id);
    mergedDms += 1;

    const full = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
    const title = String(u.username || u.name || full || "").trim() || UNKNOWN_MEMBER;
    const unameLower = title.toLowerCase();
    const recentDm = recentByDmUsername.get(unameLower);
    const lastNotif = latestNotifByConv.get(id);
    const lastActivity =
      recentDm?.lastMessageAt ||
      lastNotif?.createdAt ||
      u.updatedAt ||
      null;
    const unreadCount =
      unreadByConv.get(id) || unreadByConv.get(`name:${unameLower}`) || 0;

    let dmItem = {
      key: `dm:${id}`,
      conversationId: id,
      type: "dm",
      title,
      avatar: u.profilePicture || "",
      lastMessageId: toId(lastNotif?.messageId || lastNotif?._id || ""),
      lastMessagePreview: lastNotif?.preview || "",
      lastMessageType: lastNotif?.type || "",
      lastMessageDetails: null,
      lastMessageFromSelf: false,
      lastMessageSenderName: "",
      lastMessageDelivered: false,
      lastMessageRead: false,
      lastMessageDeleted: false,
      lastMessageAt: lastActivity,
      unreadCount,
      raw: u,
    };
    if (recentDm?.lastMessage) {
      dmItem = pickNewestLastMessage(
        dmItem,
        buildLastMessageFromMessage(recentDm.lastMessage, uid)
      );
    }
    const cachedMsg = getNewestCachedMessage(uid, id);
    const cachedCandidate = buildLastMessageFromMessage(cachedMsg, uid);
    items.push(pickNewestLastMessage(dmItem, cachedCandidate));
  }

  for (const g of rawGroups) {
    const id = toId(g);
    if (!id || !g.chatName || seenGroupIds.has(id)) continue;
    const isMember = (g.users || []).some((m) => toId(m?.userId || m) === uid);
    if (!isMember) continue;
    seenGroupIds.add(id);
    groupCount += 1;

    const latest = g.latestMessage;
    const latestIsObj = latest && typeof latest === "object";
    const latestDeleted = Boolean(
      latestIsObj && (latest.isDeletedForEveryone || latest.isDeleted)
    );
    const latestText = latestIsObj
      ? latestDeleted
        ? "This message was deleted"
        : formatMessagePreview(latest?.message?.text, latest?.messageDetails, latest?.messageType)
      : "";
    const latestSenderId = latestIsObj ? toId(latest?.sender) : "";
    const latestFromSelf = Boolean(latestSenderId && latestSenderId === uid);
    const latestSenderName =
      latestIsObj && !latestFromSelf
        ? resolveSenderName(latest?.senderName || latest?.sender)
        : "";
    const lastNotif = latestNotifByConv.get(id);

    const recentGroup = recentByGroupId.get(id);
    let groupItem = {
      key: `group:${id}`,
      conversationId: id,
      type: "group",
      title: g.chatName || "Unnamed Group",
      avatar: "",
      lastMessageId: latestIsObj
        ? toId(latest._id || latest.id)
        : toId(lastNotif?.messageId || lastNotif?._id || ""),
      lastMessagePreview: latestText || lastNotif?.preview || "",
      lastMessageType: latestIsObj ? latest?.messageType || "" : "",
      lastMessageDetails: latestIsObj ? latest?.messageDetails || null : null,
      lastMessageFromSelf: latestFromSelf,
      lastMessageSenderName:
        latestSenderName && latestSenderName !== UNKNOWN_MEMBER
          ? latestSenderName
          : !latestFromSelf && !latestText && lastNotif?.senderName
          ? lastNotif.senderName
          : "",
      lastMessageDelivered: Boolean(latestIsObj && (latest?.deliveredAt || latest?.readAt)),
      lastMessageRead: Boolean(latestIsObj && latest?.readAt),
      lastMessageDeleted: latestDeleted,
      lastMessageAt:
        (latestIsObj ? latest?.createdAt : null) ||
        recentGroup?.lastMessageAt ||
        lastNotif?.createdAt ||
        g.updatedAt ||
        g.createdAt ||
        null,
      unreadCount: unreadByConv.get(id) || 0,
      raw: g,
    };
    if (recentGroup?.lastMessage) {
      groupItem = pickNewestLastMessage(
        groupItem,
        buildLastMessageFromMessage(recentGroup.lastMessage, uid)
      );
    }
    const cachedMsg = getNewestCachedMessage(uid, id);
    const cachedCandidate = buildLastMessageFromMessage(cachedMsg, uid);
    items.push(pickNewestLastMessage(groupItem, cachedCandidate));
  }

  for (const ch of rawChannels) {
    if (!ch || ch.status === "rejected") continue;
    const id = toId(ch);
    if (!id || seenChannelIds.has(id)) continue;
    seenChannelIds.add(id);
    channelCount += 1;
    const lastNotif = latestNotifByConv.get(id);

    const recentCh = recentByChannelId.get(id);
    let channelItem = {
      key: `channel:${id}`,
      conversationId: id,
      type: "channel",
      title: ch.name || "Unnamed Channel",
      avatar: "",
      lastMessageId: toId(lastNotif?.messageId || lastNotif?._id || ""),
      lastMessagePreview: lastNotif?.preview || ch.description || "",
      lastMessageType: "",
      lastMessageDetails: null,
      lastMessageFromSelf: false,
      lastMessageSenderName: lastNotif?.senderName || "",
      lastMessageDelivered: false,
      lastMessageRead: false,
      lastMessageDeleted: false,
      lastMessageAt:
        recentCh?.lastMessageAt ||
        lastNotif?.createdAt ||
        ch.updatedAt ||
        ch.createdAt ||
        null,
      unreadCount: unreadByConv.get(id) || 0,
      raw: ch,
    };
    if (recentCh?.lastMessage) {
      channelItem = pickNewestLastMessage(
        channelItem,
        buildLastMessageFromMessage(recentCh.lastMessage, uid)
      );
    }
    const cachedMsg = getNewestCachedMessage(uid, id);
    const cachedCandidate = buildLastMessageFromMessage(cachedMsg, uid);
    items.push(pickNewestLastMessage(channelItem, cachedCandidate));
  }

  items.sort((a, b) => {
    const rawA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
    const rawB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
    const tA = Number.isFinite(rawA) ? rawA : 0;
    const tB = Number.isFinite(rawB) ? rawB : 0;
    if (tB !== tA) return tB - tA;
    return String(a.title || "").localeCompare(String(b.title || ""));
  });

  if (typeof __DEV__ !== "undefined" && __DEV__) {
    console.log("[Chats] loaded", {
      conversationsFromApi: recentList.length,
      peopleFromApi: dmUsers.length,
      mergedDms,
      groups: groupCount,
      channels: channelCount,
    });
  }

  return items;
}

export async function clearConversation({ conversationType, conversationId } = {}) {
  const cid = toId(conversationId);
  if (!conversationType || !cid) {
    throw new Error("Invalid conversation");
  }
  const res = await apiClient.post("/api/chat/clear", {
    conversationType,
    conversationId: cid,
  });
  return res.data;
}

export async function clearMultipleConversations(items = [], concurrency = 3) {
  const queue = [...items];
  const succeededKeys = [];
  const failures = [];

  const workers = Array.from({ length: Math.min(concurrency, queue.length) }).map(
    async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) continue;
        try {
          await clearConversation({
            conversationType: item.type,
            conversationId: item.conversationId,
          });
          succeededKeys.push(item.key);
        } catch (err) {
          failures.push({ item, error: err });
        }
      }
    }
  );

  await Promise.all(workers);
  return { succeededKeys, failures };
}

export async function fetchConversationPreferencesApi() {
  const res = await apiClient.get("/api/chat/preferences");
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function updateConversationPreferenceApi({
  conversationType,
  conversationId,
  pinned,
  muteDuration,
  mutedUntil,
  theme,
} = {}) {
  const type = String(conversationType || "dm").trim().toLowerCase();
  const cid = toId(conversationId);
  if (!cid) throw new Error("Missing conversationId");
  const body = {};
  if (pinned !== undefined) body.pinned = Boolean(pinned);
  if (muteDuration !== undefined) body.muteDuration = muteDuration;
  if (mutedUntil !== undefined) body.mutedUntil = mutedUntil;
  if (theme !== undefined) body.theme = theme;
  const res = await apiClient.put(`/api/chat/preferences/${type}/${cid}`, body);
  return res.data?.data || null;
}

export async function uploadConversationWallpaperApi({
  conversationType,
  conversationId,
  file,
} = {}) {
  const type = String(conversationType || "dm").trim().toLowerCase();
  const cid = toId(conversationId);
  if (!cid || !file?.uri) throw new Error("Missing wallpaper file");
  const form = new FormData();
  form.append("wallpaper", {
    uri: file.uri,
    name: file.name || "wallpaper.jpg",
    type: file.type || "image/jpeg",
  });
  const res = await apiClient.post(
    `/api/chat/preferences/${type}/${cid}/wallpaper`,
    form,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 30000,
    }
  );
  return res.data?.data || null;
}

export async function removeConversationWallpaperApi({
  conversationType,
  conversationId,
} = {}) {
  const type = String(conversationType || "dm").trim().toLowerCase();
  const cid = toId(conversationId);
  if (!cid) throw new Error("Missing conversationId");
  const res = await apiClient.delete(
    `/api/chat/preferences/${type}/${cid}/wallpaper`
  );
  return res.data?.data || null;
}
