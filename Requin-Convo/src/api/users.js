import apiClient from "./client";
import { toId } from "../utils/format";

const PROFILE_TTL_MS = 10 * 60 * 1000;
const profileCache = new Map(); // userId -> { data, expiresAt }

export function getCachedUserProfile(userId) {
  const uid = toId(userId);
  if (!uid) return null;
  const entry = profileCache.get(uid);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    profileCache.delete(uid);
    return null;
  }
  return entry.data;
}

export async function getUserProfile(userId) {
  const uid = toId(userId);
  if (!uid) return null;

  const cached = getCachedUserProfile(uid);
  if (cached) return cached;

  try {
    const res = await apiClient.get(
      `/api/chat-users/${encodeURIComponent(uid)}/profile`
    );
    if (!res.data?.id) return null;
    const normalized = {
      id: String(res.data.id),
      name: String(res.data.name || ""),
      avatar: res.data.avatar ? String(res.data.avatar) : "",
      role: res.data.role ? String(res.data.role) : "",
      department: res.data.department ? String(res.data.department) : "",
      designation: res.data.designation ? String(res.data.designation) : "",
      email: res.data.email ? String(res.data.email) : "",
      isActive: res.data.isActive !== false,
    };
    profileCache.set(uid, {
      data: normalized,
      expiresAt: Date.now() + PROFILE_TTL_MS,
    });
    return normalized;
  } catch {
    return null;
  }
}
