const PREFIX = "requin:sidebar:v1:";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 300 * 1024;
const DEBOUNCE_MS = 500;

let writeTimer = null;
let pendingPayload = null;

function cleanPart(val, fallback = "") {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  if (!s || s === "undefined" || s === "null") return fallback;
  return s;
}

export function buildSidebarCacheKey(orgId, userId) {
  const uid = cleanPart(userId, "");
  if (!uid) return "";
  const oid = cleanPart(orgId, "org");
  return `${PREFIX}${oid}:${uid}`;
}

function stripSignedUrl(url) {
  if (typeof url !== "string") return "";
  return /X-Amz-/i.test(url) ? "" : url;
}

function sanitizeContact(u) {
  if (!u || typeof u !== "object") return null;
  return {
    _id: String(u._id || ""),
    username: String(u.username || ""),
    profilePicture: stripSignedUrl(u.profilePicture || ""),
    roleName: u.roleName || "",
    designation: u.designation || "",
    presence: u.presence || "",
    customStatus: u.customStatus || null,
  };
}

function sanitizeGroup(g) {
  if (!g || typeof g !== "object") return null;
  return {
    _id: String(g._id || ""),
    chatName: String(g.chatName || ""),
    isGroupChat: true,
    updatedAt: g.updatedAt || g.createdAt || null,
    createdAt: g.createdAt || null,
    users: Array.isArray(g.users)
      ? g.users.slice(0, 50).map((u) => ({
          userId: String(u?.userId?._id || u?.userId || ""),
          status: u?.status || "active",
        }))
      : [],
  };
}

function sanitizeChannel(c) {
  if (!c || typeof c !== "object") return null;
  return {
    _id: String(c._id || ""),
    name: String(c.name || ""),
    isChannel: true,
    privacy: c.privacy || "public",
    status: c.status || "approved",
    updatedAt: c.updatedAt || c.createdAt || null,
    participants: Array.isArray(c.participants)
      ? c.participants.slice(0, 50).map((p) => ({
          user: String(p?.user?._id || p?.user || ""),
        }))
      : [],
  };
}

function sanitizeNotification(n) {
  if (!n || typeof n !== "object") return null;
  return {
    _id: String(n._id || ""),
    senderId: String(n.senderId || ""),
    senderName: String(n.senderName || ""),
    conversationId: String(n.conversationId || ""),
    type: String(n.type || "dm"),
    preview: String(n.preview || "").slice(0, 120),
    isRead: Boolean(n.isRead),
    date: n.date || n.createdAt || null,
  };
}

function findBestKey(orgId, userId) {
  const explicit = buildSidebarCacheKey(orgId, userId);
  if (explicit) return explicit;
  const uid = cleanPart(userId, "");
  if (!uid || typeof sessionStorage === "undefined") return "";
  try {
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIX) && k.endsWith(`:${uid}`)) {
        return k;
      }
    }
  } catch {
    // ignore
  }
  return "";
}

export function readSidebarCache(orgId, userId) {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const key = findBestKey(orgId, userId);
    if (!key) return null;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const savedAt = Number(parsed?.savedAt || 0);
    if (!savedAt || Date.now() - savedAt > MAX_AGE_MS) {
      sessionStorage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeSidebarCache(data = {}, orgId, userId) {
  try {
    if (typeof sessionStorage === "undefined") return;
    const key = buildSidebarCacheKey(orgId, userId);
    if (!key) return;

    const existing = readSidebarCache(orgId, userId) || {};
    const nextPayload = {
      v: 1,
      savedAt: Date.now(),
      contacts: Array.isArray(data.contacts)
        ? data.contacts.map(sanitizeContact).filter(Boolean)
        : existing.contacts || [],
      groups: Array.isArray(data.groups)
        ? data.groups.map(sanitizeGroup).filter(Boolean)
        : existing.groups || [],
      channels: Array.isArray(data.channels)
        ? data.channels.map(sanitizeChannel).filter(Boolean)
        : existing.channels || [],
      notifications: Array.isArray(data.notifications)
        ? data.notifications.map(sanitizeNotification).filter(Boolean)
        : existing.notifications || [],
    };

    pendingPayload = { key, payload: nextPayload };
    if (writeTimer) clearTimeout(writeTimer);
    writeTimer = setTimeout(() => {
      writeTimer = null;
      const target = pendingPayload;
      pendingPayload = null;
      if (!target) return;
      try {
        const json = JSON.stringify(target.payload);
        if (json.length <= MAX_BYTES) {
          sessionStorage.setItem(target.key, json);
        }
      } catch {
        // ignore quota/storage errors
      }
    }, DEBOUNCE_MS);
  } catch {
    // ignore
  }
}

export function clearSidebarCache(orgId, userId) {
  try {
    if (writeTimer) {
      clearTimeout(writeTimer);
      writeTimer = null;
    }
    pendingPayload = null;
    if (typeof sessionStorage === "undefined") return;
    const explicit = buildSidebarCacheKey(orgId, userId);
    if (explicit) {
      sessionStorage.removeItem(explicit);
      return;
    }
    const keysToRemove = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      sessionStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}
