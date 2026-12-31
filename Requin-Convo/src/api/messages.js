import axios from "axios";
import apiClient from "./client";
import { toId } from "../utils/format";
import { getCached, setCached } from "../utils/messageCache";

export const MESSAGE_PAGE_SIZE = 30;

export async function fetchMessages({
  type = "dm",
  conversationId,
  userId,
  username,
  peerUsername,
  before = null,
  after = null,
  around = null,
  limit = MESSAGE_PAGE_SIZE,
  signal,
} = {}) {
  const uid = toId(userId);
  const cid = toId(conversationId);
  if (!uid || !cid) {
    return {
      items: [],
      hasMore: false,
      hasMoreNewer: false,
      nextCursor: null,
      newerCursor: null,
    };
  }

  if (type === "channel") {
    const res = await apiClient.get(
      `/api/messages/channel/${cid}/${uid}`,
      {
        params: {
          limit,
          ...(before ? { before } : {}),
          ...(after ? { after } : {}),
          ...(around ? { around } : {}),
        },
        signal,
      }
    );
    const items = Array.isArray(res.data?.data) ? res.data.data : [];
    return {
      items,
      hasMore:
        typeof res.data?.hasMore === "boolean"
          ? res.data.hasMore
          : items.length === limit,
      hasMoreNewer: Boolean(res.data?.hasMoreNewer),
      nextCursor: res.data?.nextCursor || (items[0] ? toId(items[0]) : null),
      newerCursor: res.data?.newerCursor || null,
    };
  }

  if (type === "group") {
    const res = await apiClient.get(
      `/api/messages/group/${cid}/${uid}`,
      {
        params: {
          limit,
          ...(before ? { before } : {}),
          ...(after ? { after } : {}),
          ...(around ? { around } : {}),
        },
        signal,
      }
    );
    const items = Array.isArray(res.data?.data) ? res.data.data : [];
    return {
      items,
      hasMore:
        typeof res.data?.hasMore === "boolean"
          ? res.data.hasMore
          : items.length === limit,
      hasMoreNewer: Boolean(res.data?.hasMoreNewer),
      nextCursor: res.data?.nextCursor || (items[0] ? toId(items[0]) : null),
      newerCursor: res.data?.newerCursor || null,
    };
  }

  const res = await apiClient.post(
    "/api/messages/getmsg",
    {
      from: username,
      to: peerUsername,
      limit,
      ...(before ? { before } : {}),
      ...(after ? { after } : {}),
      ...(around ? { around } : {}),
    },
    { signal }
  );
  const items = Array.isArray(res.data)
    ? res.data
    : Array.isArray(res.data?.data)
    ? res.data.data
    : [];
  return {
    items,
    hasMore:
      typeof res.data?.hasMore === "boolean"
        ? res.data.hasMore
        : items.length === limit,
    hasMoreNewer: Boolean(res.data?.hasMoreNewer),
    nextCursor: res.data?.nextCursor || (items[0] ? toId(items[0]?.Id || items[0]) : null),
    newerCursor: res.data?.newerCursor || null,
  };
}

export async function prefetchConversationMessages({
  type = "dm",
  conversationId,
  userId,
  username,
  peerUsername,
  signal,
} = {}) {
  const uid = toId(userId);
  const cid = toId(conversationId);
  if (!uid || !cid) return null;
  if (getCached(uid, cid)) return null;

  const res = await fetchMessages({
    type,
    conversationId: cid,
    userId: uid,
    username,
    peerUsername,
    limit: MESSAGE_PAGE_SIZE,
    signal,
  });

  if (signal?.aborted) return null;
  const newestFirst = [...(res.items || [])].reverse();
  return setCached(uid, cid, {
    messages: newestFirst,
    cursor: res.nextCursor,
    hasMore: res.hasMore,
  });
}

export async function sendMessage({
  type = "dm",
  conversationId,
  title = "",
  userId,
  username,
  peerUsername,
  text,
} = {}) {
  const uid = toId(userId);
  const cid = toId(conversationId);

  if (type === "channel") {
    const res = await apiClient.post("/api/messages/addMsg-to-channel", {
      senderId: uid,
      senderName: username,
      channelId: cid,
      messageContent: text,
    });
    const doc = res.data?.data || {};
    return {
      id: toId(doc._id || doc.id),
      date: doc.createdAt || new Date().toISOString(),
    };
  }

  if (type === "group") {
    const res = await apiClient.post("/api/messages/addMsg-to-grp", {
      senderId: uid,
      chatId: cid,
      chatName: title,
      senderName: username,
      messageContent: text,
    });
    const doc = res.data || {};
    return {
      id: toId(doc._id || doc.id),
      date: doc.createdAt || new Date().toISOString(),
    };
  }

  const res = await apiClient.post("/api/messages/addmsg", {
    from: username,
    to: peerUsername,
    message: text,
  });
  const doc = res.data?.data || {};
  return {
    id: toId(doc._id || doc.id),
    date: doc.createdAt || new Date().toISOString(),
  };
}

export async function sendTextMessage({
  baseUrl,
  token,
  conversationId,
  conversationType = "dm",
  conversationName = "",
  peerUsername = "",
  userId = "",
  username = "",
  text,
} = {}) {
  const cid = toId(conversationId);
  const cleanText = String(text || "").trim();
  if (!baseUrl || !token || !cleanText) {
    throw new Error("Missing message parameters");
  }
  const headers = { Authorization: `Bearer ${token}` };
  const client = axios.create({ baseURL: baseUrl, timeout: 10000, headers });

  if (conversationType === "channel") {
    const res = await client.post("/api/messages/addMsg-to-channel", {
      senderId: String(userId || ""),
      senderName: String(username || ""),
      channelId: cid,
      messageContent: cleanText,
    });
    const doc = res.data?.data || {};
    return {
      id: toId(doc._id || doc.id),
      date: doc.createdAt || new Date().toISOString(),
    };
  }

  if (conversationType === "group") {
    const res = await client.post("/api/messages/addMsg-to-grp", {
      senderId: String(userId || ""),
      chatId: cid,
      chatName: String(conversationName || ""),
      senderName: String(username || ""),
      messageContent: cleanText,
    });
    const doc = res.data || {};
    return {
      id: toId(doc._id || doc.id),
      date: doc.createdAt || new Date().toISOString(),
    };
  }

  const res = await client.post("/api/messages/addmsg", {
    from: String(username || ""),
    to: String(peerUsername || conversationName || ""),
    message: cleanText,
  });
  const doc = res.data?.data || {};
  return {
    id: toId(doc._id || doc.id),
    date: doc.createdAt || new Date().toISOString(),
  };
}

export async function markMessagesDeliveredHeadless({
  baseUrl,
  token,
  messageIds,
  fromUsername = "",
} = {}) {
  if (!baseUrl || !token) return;
  const headers = { Authorization: `Bearer ${token}` };
  const body = {};
  if (Array.isArray(messageIds) && messageIds.length > 0) {
    body.messageIds = messageIds.map(String);
  }
  if (fromUsername) {
    body.fromUsername = String(fromUsername);
  }
  await axios
    .post(`${baseUrl}/api/messages/mark-delivered`, body, {
      headers,
      timeout: 8000,
    })
    .catch(() => {});
}

export async function markDelivered({ messageIds, fromUsername = "" } = {}) {
  const body = {};
  if (Array.isArray(messageIds) && messageIds.length > 0) {
    body.messageIds = messageIds.map(String);
  }
  if (fromUsername) {
    body.fromUsername = String(fromUsername);
  }
  await apiClient.post("/api/messages/mark-delivered", body).catch(() => {});
}

export async function markConversationRead({
  baseUrl,
  token,
  conversationId,
  conversationType = "dm",
  peerUsername = "",
} = {}) {
  const cid = toId(conversationId);
  if (!baseUrl || !token) return;
  const headers = { Authorization: `Bearer ${token}` };
  const client = axios.create({ baseURL: baseUrl, timeout: 10000, headers });
  const tasks = [];
  if (conversationType === "dm" && peerUsername) {
    tasks.push(
      client
        .post("/api/messages/mark-read", { fromUsername: peerUsername })
        .catch(() => {})
    );
  }
  if (cid) {
    tasks.push(
      client.put(`/api/notifications/read-conversation/${cid}`).catch(() => {})
    );
  }
  await Promise.all(tasks);
}

export async function markRead({ type = "dm", conversationId, peerUsername } = {}) {
  const cid = toId(conversationId);
  const tasks = [];
  if (type === "dm" && peerUsername) {
    tasks.push(
      apiClient
        .post("/api/messages/mark-read", { fromUsername: peerUsername })
        .catch(() => {})
    );
  }
  if (cid) {
    tasks.push(
      apiClient.put(`/api/notifications/read-conversation/${cid}`).catch(() => {})
    );
  }
  await Promise.all(tasks);
}

export async function searchMessages({
  conversationType,
  conversationId,
  q,
  type = "all",
  limit = 20,
  signal,
} = {}) {
  const cid = toId(conversationId);
  if (!conversationType || !cid) return [];
  const res = await apiClient.get("/api/messages/search", {
    params: {
      conversationType,
      conversationId: cid,
      q: String(q || "").trim(),
      type,
      limit,
    },
    signal,
  });
  return Array.isArray(res.data?.data) ? res.data.data : [];
}

export async function clearChat({ conversationType, conversationId } = {}) {
  const cid = toId(conversationId);
  if (!conversationType || !cid) {
    throw new Error("Missing conversation details");
  }
  const res = await apiClient.post("/api/chat/clear", {
    conversationType,
    conversationId: cid,
  });
  return res.data;
}

export async function getSignedFileUrl(messageId, disposition = "inline") {
  const mid = toId(messageId);
  if (!mid) return "";
  const res = await apiClient.get(`/api/messages/${mid}/download`, {
    params: { disposition },
  });
  return res.data?.url || "";
}

export async function toggleMessageReaction(messageId, emoji) {
  const mid = toId(messageId);
  if (!mid || !emoji) return [];
  const res = await apiClient.post(`/api/messages/${mid}/react`, { emoji });
  return Array.isArray(res.data?.reactions) ? res.data.reactions : [];
}

export async function deleteMessageById(messageId, scope = "me") {
  const mid = toId(messageId);
  if (!mid) throw new Error("Invalid message id");
  const res = await apiClient.delete(`/api/messages/${mid}`, {
    data: { scope },
  });
  return res.data;
}

export async function bulkDeleteMessages({
  conversationType,
  conversationId,
  messageIds = [],
  scope = "me",
} = {}) {
  const cid = toId(conversationId);
  const ids = (messageIds || []).map((id) => toId(id)).filter(Boolean);
  if (!conversationType || !cid || ids.length === 0) {
    throw new Error("Invalid bulk delete request");
  }
  const res = await apiClient.post("/api/messages/bulk-delete", {
    conversationType,
    conversationId: cid,
    messageIds: ids,
    scope,
  });
  return res.data;
}
