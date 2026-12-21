import apiClient from "./client";
import { toId } from "../utils/format";

const UNKNOWN_MEMBER = "Unknown member";

function resolveMemberName(obj) {
  if (!obj || typeof obj !== "object") return UNKNOWN_MEMBER;
  const full = [obj.firstName, obj.lastName].filter(Boolean).join(" ").trim();
  return (
    String(obj.username || obj.name || full || "").trim() || UNKNOWN_MEMBER
  );
}

export async function fetchConversationDetails({
  type = "dm",
  conversationId,
  userId,
  role = "user",
  signal,
} = {}) {
  const uid = toId(userId);
  const cid = toId(conversationId);
  if (!uid || !cid) return null;

  if (type === "dm") {
    const res = await apiClient.get(`/api/auth/allusers/${uid}`, {
      params: { page: 1, limit: 100 },
      signal,
    });
    const users = Array.isArray(res.data?.users) ? res.data.users : [];
    const peer = users.find((u) => toId(u) === cid);
    if (!peer) return null;
    return {
      id: cid,
      name: resolveMemberName(peer),
      avatar: peer.profilePicture || "",
      email: String(peer.email || "").trim(),
      roleLabel: String(
        peer.roleName || peer.designation || peer.hrmsRole || peer.role || ""
      ).trim(),
      department: String(peer.department || "").trim(),
      employeeId: String(peer.employeeId || "").trim(),
      members: [],
    };
  }

  if (type === "group") {
    const res = await apiClient.get(`/api/chat/allChats/${uid}`, {
      params: { page: 1, limit: 50 },
      signal,
    });
    const groups = Array.isArray(res.data?.chat) ? res.data.chat : [];
    const group = groups.find((g) => toId(g) === cid);
    if (!group) return null;

    const adminId = toId(group.groupAdmin);
    const seen = new Set();
    const members = [];
    for (const entry of group.users || []) {
      if (entry?.status === "left") continue;
      const u = entry?.userId && typeof entry.userId === "object" ? entry.userId : entry;
      const mid = toId(u);
      if (!mid || seen.has(mid)) continue;
      seen.add(mid);
      members.push({
        id: mid,
        name: resolveMemberName(u),
        avatar: u?.profilePicture || "",
        isAdmin: Boolean(adminId && mid === adminId),
      });
    }

    return {
      id: cid,
      name: group.chatName || "Group",
      avatar: group.profilePic || "",
      members,
    };
  }

  if (type === "channel") {
    const res = await apiClient.get("/api/channel/getChannels", {
      params: { userId: uid, role },
      signal,
    });
    const channels = Array.isArray(res.data?.data) ? res.data.data : [];
    const channel = channels.find((c) => toId(c) === cid);
    if (!channel) return null;

    const seen = new Set();
    const members = [];
    for (const p of channel.participants || []) {
      const u = p?.user && typeof p.user === "object" ? p.user : p;
      const mid = toId(u);
      if (!mid || seen.has(mid)) continue;
      seen.add(mid);
      members.push({
        id: mid,
        name: resolveMemberName(u),
        avatar: u?.profilePicture || "",
        isAdmin: p?.role === "admin",
      });
    }

    return {
      id: cid,
      name: channel.name || "Channel",
      avatar: "",
      description: String(channel.description || "").trim(),
      privacy: String(channel.privacy || "").trim(),
      members,
    };
  }

  return null;
}

export async function fetchConversationFiles({
  type = "dm",
  conversationId,
  tab = "all",
  page = 1,
  limit = 24,
  signal,
} = {}) {
  const cid = toId(conversationId);
  if (!cid) {
    return { items: [], hasMore: false, page: 1 };
  }

  const res = await apiClient.get("/api/messages/getallmsgHistory", {
    params: {
      tab,
      sharedBy: "all",
      page,
      limit,
    },
    timeout: 20000,
    signal,
  });

  const raw = Array.isArray(res.data?.data) ? res.data.data : [];
  const filtered = raw.filter((item) => {
    if (!item) return false;
    const itemCid = toId(item.conversationId);
    if (!itemCid || itemCid !== cid) return false;
    if (item.conversationType && type && item.conversationType !== type) {
      return false;
    }
    return true;
  });

  return {
    items: filtered,
    hasMore: Boolean(res.data?.hasMore),
    page,
  };
}
