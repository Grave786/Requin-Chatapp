import { toId } from "./format";

const MAX_CONVERSATIONS = 20;
const MAX_CACHED_MESSAGES = 30;

// In-memory LRU Map: key = `${userId}:${conversationId}`
const cache = new Map();

function makeKey(userId, conversationId) {
  const uid = toId(userId);
  const cid = toId(conversationId);
  if (!uid || !cid) return "";
  return `${uid}:${cid}`;
}

function getMsgId(m) {
  return toId(m?.id || m?.Id || m?._id || m?.tempId || "");
}

function normalizeNewestFirst(messages) {
  if (!Array.isArray(messages)) return [];
  const seen = new Set();
  const out = [];
  for (const m of messages) {
    if (!m) continue;
    const id = getMsgId(m);
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    out.push(m);
    if (out.length >= MAX_CACHED_MESSAGES) break;
  }
  return out;
}

export function getCached(userId, conversationId) {
  const key = makeKey(userId, conversationId);
  if (!key) return null;
  const entry = cache.get(key);
  if (!entry) return null;
  // Refresh LRU recency
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

export function setCached(
  userId,
  conversationId,
  { messages = [], cursor = null, hasMore = false, updatedAt = Date.now() } = {}
) {
  const key = makeKey(userId, conversationId);
  if (!key) return null;
  const entry = {
    messages: normalizeNewestFirst(messages),
    cursor: cursor || null,
    hasMore: Boolean(hasMore),
    updatedAt: Number(updatedAt) || Date.now(),
  };
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, entry);
  while (cache.size > MAX_CONVERSATIONS) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  return entry;
}

export function patchCached(userIdOrConvId, conversationIdOrFn, maybeFn) {
  let targetKey = "";
  let fn = null;
  let convSuffix = "";

  if (typeof conversationIdOrFn === "function") {
    convSuffix = `:${toId(userIdOrConvId)}`;
    fn = conversationIdOrFn;
  } else {
    targetKey = makeKey(userIdOrConvId, conversationIdOrFn);
    fn = maybeFn;
  }

  if (typeof fn !== "function") return;

  if (targetKey) {
    const entry = cache.get(targetKey);
    if (!entry) return;
    const next = fn(entry);
    if (!next) {
      cache.delete(targetKey);
      return;
    }
    cache.delete(targetKey);
    cache.set(targetKey, {
      ...entry,
      ...next,
      messages: normalizeNewestFirst(next.messages ?? entry.messages),
      updatedAt: Date.now(),
    });
    return;
  }

  if (convSuffix && convSuffix !== ":") {
    for (const [k, entry] of Array.from(cache.entries())) {
      if (!k.endsWith(convSuffix)) continue;
      const next = fn(entry);
      if (!next) {
        cache.delete(k);
      } else {
        cache.delete(k);
        cache.set(k, {
          ...entry,
          ...next,
          messages: normalizeNewestFirst(next.messages ?? entry.messages),
          updatedAt: Date.now(),
        });
      }
    }
  }
}

export function invalidate(userIdOrConvId, conversationId) {
  if (conversationId !== undefined) {
    const key = makeKey(userIdOrConvId, conversationId);
    if (key) cache.delete(key);
    return;
  }
  const suffix = `:${toId(userIdOrConvId)}`;
  if (suffix === ":") return;
  for (const k of Array.from(cache.keys())) {
    if (k.endsWith(suffix)) {
      cache.delete(k);
    }
  }
}

export function clearMessageCache() {
  cache.clear();
}

/**
 * Reconciles existing chronological messages [oldest..newest] with a fresh
 * newest-page fetch [oldestFresh..newestFresh].
 * - Keeps older pages already loaded (strictly older than fresh's oldest item)
 * - Replaces the newest-page window with fresh items (so deleted messages vanish)
 * - Preserves in-flight/failed optimistic local messages
 */
export function reconcileFreshWindow(existing = [], fresh = []) {
  const existingList = Array.isArray(existing) ? existing : [];
  const freshList = Array.isArray(fresh) ? fresh : [];
  if (freshList.length === 0) return existingList;

  const freshById = new Map();
  let oldestFreshTs = Infinity;
  for (const m of freshList) {
    const id = getMsgId(m);
    if (id) freshById.set(id, m);
    const ts = new Date(m?.date).getTime();
    if (Number.isFinite(ts) && ts < oldestFreshTs) {
      oldestFreshTs = ts;
    }
  }

  const kept = new Map();
  for (const m of existingList) {
    const id = getMsgId(m);
    if (!id) continue;
    const isOptimistic =
      m?.status === "sending" ||
      m?.status === "failed" ||
      m?.status === "uploading" ||
      id.startsWith("temp-");
    if (isOptimistic) {
      kept.set(id, m);
      continue;
    }
    const ts = new Date(m?.date).getTime();
    if (freshById.has(id)) {
      kept.set(id, { ...m, ...freshById.get(id) });
    } else if (Number.isFinite(ts) && ts < oldestFreshTs) {
      // Strictly older than the fresh window -> keep previously loaded older page
      kept.set(id, m);
    }
    // Otherwise it's in the newest window and missing from fresh -> deleted, drop it
  }

  for (const [id, m] of freshById.entries()) {
    if (!kept.has(id)) {
      kept.set(id, m);
    }
  }

  return Array.from(kept.values()).sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
}
