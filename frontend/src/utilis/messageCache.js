const MAX_CONVERSATIONS = 20;
const PREFETCH_COOLDOWN_MS = 60 * 1000;

const lruCache = new Map();
const lastPrefetchedAt = new Map();

function normalizePart(val) {
  if (val === null || val === undefined) return "";
  const s = String(val).trim();
  if (!s || s === "undefined" || s === "null") return "";
  return s;
}

export function buildMessageCacheKey(orgId, userId, conversationId) {
  const uid = normalizePart(userId);
  const cid = normalizePart(conversationId);
  if (!uid || !cid) return "";
  const oid = normalizePart(orgId) || "org";
  return `${oid}:${uid}:${cid}`;
}

function getMsgId(msg) {
  return normalizePart(msg?.id || msg?.Id || msg?._id);
}

export function getCached(orgId, userId, conversationId) {
  const key = buildMessageCacheKey(orgId, userId, conversationId);
  if (!key) return null;
  const entry = lruCache.get(key);
  if (!entry) return null;
  // Refresh LRU recency
  lruCache.delete(key);
  lruCache.set(key, entry);
  return entry;
}

export function setCached(orgId, userId, conversationId, entry) {
  const key = buildMessageCacheKey(orgId, userId, conversationId);
  if (!key || !entry) return;
  const msgs = Array.isArray(entry.messages) ? entry.messages.slice(-30) : [];
  const nextEntry = {
    messages: msgs,
    cursor: entry.cursor || null,
    hasMore: Boolean(entry.hasMore),
    updatedAt: Date.now(),
  };
  if (lruCache.has(key)) {
    lruCache.delete(key);
  } else if (lruCache.size >= MAX_CONVERSATIONS) {
    const oldestKey = lruCache.keys().next().value;
    if (oldestKey) lruCache.delete(oldestKey);
  }
  lruCache.set(key, nextEntry);
}

export function patchCached(orgId, userId, conversationId, fn) {
  const key = buildMessageCacheKey(orgId, userId, conversationId);
  if (!key || typeof fn !== "function") return;
  const existing = lruCache.get(key);
  if (!existing) return;
  try {
    const patch = fn(existing);
    if (!patch || typeof patch !== "object") return;
    setCached(orgId, userId, conversationId, {
      ...existing,
      ...patch,
    });
  } catch {
    // ignore patch errors
  }
}

export function invalidate(orgId, userId, conversationId) {
  const key = buildMessageCacheKey(orgId, userId, conversationId);
  if (key) {
    lruCache.delete(key);
    return;
  }
  const cid = normalizePart(conversationId);
  if (!cid) return;
  for (const k of Array.from(lruCache.keys())) {
    if (k.endsWith(`:${cid}`)) {
      lruCache.delete(k);
    }
  }
}

export function clearAll() {
  lruCache.clear();
  lastPrefetchedAt.clear();
}

export function shouldPrefetch(orgId, userId, conversationId) {
  const key = buildMessageCacheKey(orgId, userId, conversationId);
  if (!key) return false;
  const prev = lastPrefetchedAt.get(key) || 0;
  return Date.now() - prev >= PREFETCH_COOLDOWN_MS;
}

export function markPrefetched(orgId, userId, conversationId) {
  const key = buildMessageCacheKey(orgId, userId, conversationId);
  if (!key) return;
  lastPrefetchedAt.set(key, Date.now());
}

export function reconcileFreshWindow(cachedMessages = [], freshMessages = []) {
  const fresh = Array.isArray(freshMessages) ? freshMessages : [];
  const cached = Array.isArray(cachedMessages) ? cachedMessages : [];
  if (cached.length === 0) return fresh;
  if (fresh.length === 0) return [];

  let oldestFreshMs = Infinity;
  for (const m of fresh) {
    const ts = m?.date ? new Date(m.date).getTime() : NaN;
    if (Number.isFinite(ts) && ts < oldestFreshMs) {
      oldestFreshMs = ts;
    }
  }

  const freshIds = new Set(fresh.map(getMsgId).filter(Boolean));
  const olderKept = [];
  for (const m of cached) {
    const id = getMsgId(m);
    if (id && freshIds.has(id)) continue;
    const ts = m?.date ? new Date(m.date).getTime() : NaN;
    if (Number.isFinite(oldestFreshMs) && Number.isFinite(ts) && ts < oldestFreshMs) {
      olderKept.push(m);
    }
  }

  return [...olderKept, ...fresh];
}
