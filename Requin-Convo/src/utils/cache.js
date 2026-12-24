import { remove as removePersistent } from "./persistentCache";

const store = new Map();

export function getCache(key) {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

export function setCache(key, value, ttlMs = 60000) {
  if (!key) return;
  store.set(key, {
    value,
    expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
  });
}

export function deleteCache(key) {
  store.delete(key);
}

export function invalidateConversationsCache(orgId, userId) {
  const uid = userId ? String(userId).trim() : "";
  if (!uid) return;
  const oid = orgId ? String(orgId).trim() : "org";
  store.delete(`chats:list:${oid}:${uid}`);
  removePersistent("conversations");
}

export function clearCache() {
  store.clear();
}
