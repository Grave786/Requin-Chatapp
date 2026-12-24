import apiClient from "./client";

export async function fetchCallHistory({
  limit = 30,
  cursor = null,
  filter = "all",
  conversationId = "",
} = {}) {
  const safeLimit = Math.max(1, Math.min(30, Number(limit) || 30));
  const params = {
    limit: safeLimit,
    filter: filter === "missed" ? "missed" : "all",
  };
  if (cursor) {
    params.cursor = String(cursor);
  }
  if (conversationId) {
    params.conversationId = String(conversationId);
  }
  const res = await apiClient.get("/api/calls/history", { params });
  return {
    items: Array.isArray(res.data?.items) ? res.data.items : [],
    nextCursor: res.data?.nextCursor || null,
  };
}

export async function fetchMissedCallCount(since = null) {
  const params = {};
  if (since) {
    params.since = String(since);
  }
  const res = await apiClient.get("/api/calls/missed-count", { params });
  return Number(res.data?.count || 0);
}
