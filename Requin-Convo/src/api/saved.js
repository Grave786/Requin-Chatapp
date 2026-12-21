import apiClient from "./client";
import { toId } from "../utils/format";

export async function fetchSavedItems({
  filter = "all",
  search = "",
  page = 1,
  limit = 20,
  signal,
} = {}) {
  const res = await apiClient.get("/api/saved", {
    params: { filter, search, page, limit },
    signal,
  });
  const list = Array.isArray(res.data?.data) ? res.data.data : [];
  return {
    items: list,
    hasMore: Boolean(res.data?.hasMore),
    total: typeof res.data?.total === "number" ? res.data.total : null,
    page,
  };
}

export async function fetchSavedIds({ signal } = {}) {
  const res = await apiClient.get("/api/saved/ids", { signal });
  const raw = Array.isArray(res.data?.data)
    ? res.data.data
    : Array.isArray(res.data?.ids)
    ? res.data.ids
    : [];
  return raw.map((id) => toId(id)).filter(Boolean);
}

export async function saveMessage(messageId) {
  const mid = toId(messageId);
  if (!mid) throw new Error("Invalid message id");
  const res = await apiClient.post("/api/saved", { messageId: mid });
  return res.data;
}

export async function unsaveMessage(messageId) {
  const mid = toId(messageId);
  if (!mid) throw new Error("Invalid message id");
  const res = await apiClient.delete(`/api/saved/${mid}`);
  return res.data;
}
