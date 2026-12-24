import axios from "axios";
import { host } from "../utilis/APIRoutes";

const PROFILE_CACHE_TTL_MS = 10 * 60 * 1000;
const profileCache = new Map(); // userId -> { data, expiresAt }

export function isResolvableProfile(id, name) {
  const cleanId = String(id || "").trim();
  const cleanName = String(name || "").trim();
  if (!cleanId || !cleanName) return false;
  if (cleanName.toLowerCase() === "unknown member") return false;
  return true;
}

export function openUserProfile({
  id,
  name,
  avatar = "",
  role = "",
  department = "",
  designation = "",
  email = "",
} = {}) {
  const cleanId = String(id || "").trim();
  const cleanName = String(name || "").trim();
  if (!cleanId || cleanName.toLowerCase() === "unknown member") return;
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("rq-open-user-profile", {
      detail: {
        id: cleanId,
        name: cleanName || "User",
        avatar: String(avatar || ""),
        role: String(role || ""),
        department: String(department || ""),
        designation: String(designation || ""),
        email: String(email || ""),
      },
    })
  );
}

export function getCachedChatUserProfile(userId) {
  const uid = String(userId || "").trim();
  if (!uid) return null;
  const entry = profileCache.get(uid);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    profileCache.delete(uid);
    return null;
  }
  return entry.data;
}

export async function fetchChatUserProfile(userId) {
  const uid = String(userId || "").trim();
  if (!uid) return null;

  const cached = getCachedChatUserProfile(uid);
  if (cached) return cached;

  try {
    const res = await axios.get(
      `${host}/api/chat-users/${encodeURIComponent(uid)}/profile`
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
      expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
    });
    return normalized;
  } catch {
    return null;
  }
}
