import apiClient from "./client";

export const ADMIN_USERS_PAGE_SIZE = 20;
export const ADMIN_CONVO_PAGE_SIZE = 20;
export const ADMIN_MSG_PAGE_SIZE = 30;

export async function fetchAdminUsers({
  page = 1,
  limit = ADMIN_USERS_PAGE_SIZE,
  search = "",
  signal,
} = {}) {
  const res = await apiClient.get("/api/auth/admin/users", {
    params: {
      page,
      limit,
      ...(search ? { search } : {}),
    },
    timeout: 20000,
    signal,
  });
  return {
    users: Array.isArray(res.data?.users) ? res.data.users : [],
    total: Number(res.data?.total || 0),
    totalPages: Number(res.data?.totalPages || 1),
    page,
  };
}

export async function fetchAdminConversations({
  type = "direct",
  page = 1,
  limit = ADMIN_CONVO_PAGE_SIZE,
  search = "",
  signal,
} = {}) {
  const res = await apiClient.get("/api/messages/admin/conversations", {
    params: {
      type,
      page,
      limit,
      ...(search ? { search } : {}),
    },
    timeout: 20000,
    signal,
  });
  return {
    data: Array.isArray(res.data?.data) ? res.data.data : [],
    total: Number(res.data?.total || 0),
    totalPages: Number(res.data?.totalPages || 1),
    page,
  };
}

export async function fetchAdminConversationMessages({
  convo,
  before = null,
  limit = ADMIN_MSG_PAGE_SIZE,
  signal,
} = {}) {
  if (!convo) {
    return { items: [], hasMore: false, nextCursor: null };
  }
  const targetId = convo.type === "group" ? convo.id : "pair";
  const res = await apiClient.get(
    `/api/messages/admin/conversations/${convo.type}/${encodeURIComponent(targetId)}`,
    {
      params: {
        limit,
        ...(before ? { before } : {}),
        ...(convo.type === "direct"
          ? { userA: convo.userA, userB: convo.userB }
          : {}),
      },
      timeout: 20000,
      signal,
    }
  );
  return {
    items: Array.isArray(res.data?.data) ? res.data.data : [],
    hasMore: Boolean(res.data?.hasMore),
    nextCursor: res.data?.nextCursor || null,
  };
}
