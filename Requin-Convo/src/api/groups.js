import apiClient from "./client";
import { resolveSenderName, toId } from "../utils/format";

export const MIN_GROUP_MEMBERS_WITH_CREATOR = 3; // creator + at least 2 members
export const MIN_GROUP_OTHER_MEMBERS = 2;
export const MAX_GROUP_MEMBERS = 200;

export function hasChatPermission(user, requiredPerms = []) {
  if (!user || typeof user !== "object") return false;
  if (user.globalRole === "super_admin" || user.appRole === "super_admin") {
    return true;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.includes("*")) return true;
  if (!Array.isArray(requiredPerms) || requiredPerms.length === 0) return true;
  return requiredPerms.some((p) => perms.includes(p));
}

export function canCreateGroup(user) {
  if (!user || typeof user !== "object") return false;
  if (user.appRole === "admin") return true;
  return hasChatPermission(user, ["chat:group:create"]);
}

export function canCreateChannel(user) {
  return hasChatPermission(user, ["chat:channel:create", "chat:channel"]);
}

export function canRenameGroup(user) {
  return hasChatPermission(user, ["chat:group", "chat:group:manage"]);
}

export function canManageGroupMembers(user, groupAdminId) {
  if (!hasChatPermission(user, ["chat:group:manage", "chat:group"])) {
    return false;
  }
  if (user?.globalRole === "super_admin" || user?.appRole === "super_admin") {
    return true;
  }
  const uid = toId(user?._id || user?.id);
  const adminId = toId(groupAdminId);
  return Boolean(uid && adminId && uid === adminId);
}

export async function renameGroup({ chatId, chatName, imageFile = null } = {}) {
  const cid = toId(chatId);
  const cleanName = String(chatName || "").trim();
  if (imageFile?.uri) {
    const form = new FormData();
    if (cleanName) form.append("chatName", cleanName);
    form.append("profilePic", {
      uri: imageFile.uri,
      name: imageFile.name || `group-${Date.now()}.jpg`,
      type: imageFile.type || "image/jpeg",
    });
    const res = await apiClient.put(`/api/chat/rename/${cid}`, form, {
      timeout: 30000,
    });
    return res.data?.chat || null;
  }
  const res = await apiClient.put(
    `/api/chat/rename/${cid}`,
    { chatName: cleanName },
    { timeout: 20000 }
  );
  return res.data?.chat || null;
}

export async function addGroupMember({ chatId, userIdToAdd } = {}) {
  const res = await apiClient.put(
    "/api/chat/addMemberToGroup",
    { chatId: toId(chatId), userIdToAdd: toId(userIdToAdd) },
    { timeout: 20000 }
  );
  return res.data?.data || null;
}

export async function removeGroupParticipant({ chatId, participantId } = {}) {
  const res = await apiClient.post(
    "/api/chat/removeParticipant",
    { chatId: toId(chatId), participantId: toId(participantId) },
    { timeout: 20000 }
  );
  return res.data?.data || null;
}

export async function exitGroup({ chatId } = {}) {
  const res = await apiClient.put(
    "/api/chat/exitGroup",
    { chatId: toId(chatId) },
    { timeout: 20000 }
  );
  return res.data?.chat || null;
}

export async function deleteGroup({ chatId, userId } = {}) {
  const res = await apiClient.put(
    "/api/chat/removeGroup",
    { chatId: toId(chatId), userId: toId(userId) },
    { timeout: 20000 }
  );
  return res.data?.chat || null;
}

export async function fetchOrgDirectory({ userId, signal } = {}) {
  const uid = toId(userId);
  if (!uid) return [];

  const all = [];
  let page = 1;
  while (page <= 20) {
    const res = await apiClient.get(`/api/auth/allusers/${uid}`, {
      params: { page, limit: 50 },
      timeout: 20000,
      signal,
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

  const seen = new Set();
  const list = [];
  for (const u of all) {
    const id = toId(u);
    if (!id || id === uid || seen.has(id)) continue;
    seen.add(id);
    list.push({
      id,
      name: resolveSenderName(u),
      avatar: String(u?.profilePicture || "").trim(),
      roleLabel: String(
        u?.roleName || u?.designation || u?.hrmsRole || u?.department || u?.role || ""
      ).trim(),
    });
  }

  list.sort((a, b) => a.name.localeCompare(b.name));
  return list;
}

export async function createGroup({ chatName, memberIds = [], groupAdmin } = {}) {
  const cleanName = String(chatName || "").trim();
  const adminId = toId(groupAdmin);
  const uniqueIds = Array.from(
    new Set([adminId, ...(memberIds || []).map(toId)].filter(Boolean))
  );

  const res = await apiClient.post(
    "/api/chat/create",
    {
      chatName: cleanName,
      users: uniqueIds,
      groupAdmin: adminId,
    },
    { timeout: 20000 }
  );

  return {
    group: res.data?.data || null,
    message: res.data?.message || "Group chat created successfully",
  };
}

export async function createChannel({
  userId,
  name,
  description = "",
  privacy = "public",
  participantIds = [],
} = {}) {
  const uid = toId(userId);
  const cleanName = String(name || "").trim();
  const cleanDesc = String(description || "").trim();
  const uniqueParticipants = Array.from(
    new Set((participantIds || []).map(toId).filter((id) => id && id !== uid))
  );

  const res = await apiClient.post(
    `/api/channel/add-channel/${uid}`,
    {
      name: cleanName,
      description: cleanDesc,
      privacy: privacy === "private" ? "private" : "public",
      participants: uniqueParticipants,
    },
    { timeout: 20000 }
  );

  return {
    channel: res.data?.data || null,
    message: res.data?.message || "Channel created successfully",
  };
}
