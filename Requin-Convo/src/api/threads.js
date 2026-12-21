import apiClient from "./client";
import { toId } from "../utils/format";

export async function fetchMyThreads({ page = 1, limit = 20, signal } = {}) {
  const res = await apiClient.get("/api/messages/threads/list", {
    params: { page, limit },
    signal,
  });
  const list = Array.isArray(res.data?.data) ? res.data.data : [];
  return {
    items: list,
    hasMore: Boolean(res.data?.hasMore),
    page,
  };
}

export async function fetchThreadReplies({
  parentId,
  before = null,
  limit = 30,
  signal,
} = {}) {
  const pid = toId(parentId);
  if (!pid) {
    return { parent: null, replies: [], hasMore: false, nextCursor: null };
  }
  const res = await apiClient.get(`/api/messages/threads/${pid}`, {
    params: {
      limit,
      ...(before ? { before } : {}),
    },
    signal,
  });
  return {
    parent: res.data?.parent || null,
    replies: Array.isArray(res.data?.replies) ? res.data.replies : [],
    hasMore: Boolean(res.data?.hasMore),
    nextCursor: res.data?.nextCursor || null,
  };
}

export async function postThreadReply({ parentId, text } = {}) {
  const pid = toId(parentId);
  const trimmed = String(text || "").trim();
  if (!pid || !trimmed) {
    throw new Error("Reply text is required");
  }
  const res = await apiClient.post(`/api/messages/threads/${pid}/reply`, {
    text: trimmed,
  });
  return {
    reply: res.data?.reply || null,
    parentUpdate: res.data?.parentUpdate || null,
  };
}
