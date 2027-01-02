import { toId } from "./format";
import {
  getSync as getPersistentSync,
  listNames as listPersistentNames,
  remove as removePersistent,
  set as setPersistent,
  TTL_MESSAGES_MS,
} from "./persistentCache";

const MAX_CONVERSATIONS = 20;
const MAX_PERSISTED_CONVERSATIONS = 10;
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
  const byId = new Map();
  const noId = [];
  for (const m of messages) {
    if (!m) continue;
    const id = getMsgId(m);
    if (id) {
      const prev = byId.get(id);
      byId.set(id, prev ? { ...prev, ...m } : m);
    } else {
      noId.push(m);
    }
  }
  return [...Array.from(byId.values()), ...noId]
    .sort((a, b) => {
      const ta = new Date(a?.date || a?.createdAt || 0).getTime() || 0;
      const tb = new Date(b?.date || b?.createdAt || 0).getTime() || 0;
      return tb - ta;
    })
    .slice(0, MAX_CACHED_MESSAGES);
}

function persistMessageEntry(conversationId, entry) {
  const cid = toId(conversationId);
  if (!cid || !entry) return;
  setPersistent(`messages:${cid}`, entry, { ttlMs: TTL_MESSAGES_MS });
  const allMsgEntries = listPersistentNames("messages:").sort(
    (a, b) => b.savedAt - a.savedAt
  );
  for (let i = MAX_PERSISTED_CONVERSATIONS; i < allMsgEntries.length; i += 1) {
    removePersistent(allMsgEntries[i].name);
  }
}

export function getNewestCachedMessage(userId, conversationId) {
  const entry = getCached(userId, conversationId);
  if (!entry || !Array.isArray(entry.messages) || entry.messages.length === 0) {
    return null;
  }
  return entry.messages[0] || null;
}

export function getCached(userId, conversationId) {
  const key = makeKey(userId, conversationId);
  if (!key) return null;
  let entry = cache.get(key);
  if (!entry) {
    const cid = toId(conversationId);
    const persisted = cid ? getPersistentSync(`messages:${cid}`) : null;
    if (persisted && Array.isArray(persisted.messages)) {
      entry = {
        messages: normalizeNewestFirst(persisted.messages),
        cursor: persisted.cursor || null,
        hasMore: Boolean(persisted.hasMore),
        updatedAt: Number(persisted.updatedAt) || Date.now(),
      };
      cache.set(key, entry);
    }
  }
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
  persistMessageEntry(conversationId, entry);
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
      removePersistent(`messages:${toId(conversationIdOrFn)}`);
      return;
    }
    const updatedEntry = {
      ...entry,
      ...next,
      messages: normalizeNewestFirst(next.messages ?? entry.messages),
      updatedAt: Date.now(),
    };
    cache.delete(targetKey);
    cache.set(targetKey, updatedEntry);
    persistMessageEntry(conversationIdOrFn, updatedEntry);
    return;
  }

  if (convSuffix && convSuffix !== ":") {
    const cid = toId(userIdOrConvId);
    for (const [k, entry] of Array.from(cache.entries())) {
      if (!k.endsWith(convSuffix)) continue;
      const next = fn(entry);
      if (!next) {
        cache.delete(k);
        if (cid) removePersistent(`messages:${cid}`);
      } else {
        const updatedEntry = {
          ...entry,
          ...next,
          messages: normalizeNewestFirst(next.messages ?? entry.messages),
          updatedAt: Date.now(),
        };
        cache.delete(k);
        cache.set(k, updatedEntry);
        if (cid) persistMessageEntry(cid, updatedEntry);
      }
    }
  }
}

export function invalidate(userIdOrConvId, conversationId) {
  if (conversationId !== undefined) {
    const key = makeKey(userIdOrConvId, conversationId);
    if (key) cache.delete(key);
    const cid = toId(conversationId);
    if (cid) removePersistent(`messages:${cid}`);
    return;
  }
  const cid = toId(userIdOrConvId);
  const suffix = `:${cid}`;
  if (suffix === ":") return;
  for (const k of Array.from(cache.keys())) {
    if (k.endsWith(suffix)) {
      cache.delete(k);
    }
  }
  removePersistent(`messages:${cid}`);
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
