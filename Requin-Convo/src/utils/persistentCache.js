import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const PREFIX = "rq:cache:v1:";
const MAX_ENTRY_BYTES = 400 * 1024;
const MAX_TOTAL_BYTES = 3 * 1024 * 1024;
const HYDRATE_TIMEOUT_MS = 800;
const WRITE_DEBOUNCE_MS = 800;

export const TTL_CONVERSATIONS_MS = 7 * 24 * 60 * 60 * 1000;
export const TTL_PEOPLE_MS = 7 * 24 * 60 * 60 * 1000;
export const TTL_CALLS_MS = 7 * 24 * 60 * 60 * 1000;
export const TTL_FILES_MS = 3 * 24 * 60 * 60 * 1000;
export const TTL_MESSAGES_MS = 3 * 24 * 60 * 60 * 1000;

let activeUserId = "";
let activeOrgId = "org";
const memoryMap = new Map(); // name -> { v: 1, savedAt, ttlMs, data, size }
const pendingWrites = new Map(); // storageKey -> serialized string
let flushTimer = null;
let appStateSub = null;

function cleanPart(val, fallback = "") {
  if (val === null || val === undefined) return fallback;
  const s = String(val).trim();
  if (!s || s === "undefined" || s === "null") return fallback;
  return s;
}

export function makeStorageKey(name, userId = activeUserId, orgId = activeOrgId) {
  const uid = cleanPart(userId, "");
  const cleanName = cleanPart(name, "");
  if (!uid || !cleanName) return "";
  const oid = cleanPart(orgId, "org");
  return `${PREFIX}${oid}:${uid}:${cleanName}`;
}

function getUserPrefix(userId = activeUserId, orgId = activeOrgId) {
  const uid = cleanPart(userId, "");
  if (!uid) return "";
  const oid = cleanPart(orgId, "org");
  return `${PREFIX}${oid}:${uid}:`;
}

function hasPresignedQuery(str) {
  return typeof str === "string" && /X-Amz-/i.test(str);
}

function sanitizeForStorage(val, depth = 0) {
  if (depth > 8 || val === null || val === undefined) return val;
  if (typeof val === "string") {
    return hasPresignedQuery(val) ? "" : val;
  }
  if (typeof val !== "object") return val;
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeForStorage(item, depth + 1));
  }
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (typeof v === "string" && hasPresignedQuery(v)) {
      out[k] = "";
    } else {
      out[k] = sanitizeForStorage(v, depth + 1);
    }
  }
  return out;
}

function getDefaultTtl(name = "") {
  if (name === "conversations" || name === "people" || name.startsWith("calls:")) {
    return TTL_CONVERSATIONS_MS;
  }
  return TTL_FILES_MS;
}

function isExpired(entry) {
  if (!entry || typeof entry !== "object") return true;
  const savedAt = Number(entry.savedAt || 0);
  const ttlMs = Number(entry.ttlMs || 0);
  if (!savedAt) return true;
  if (ttlMs > 0 && Date.now() - savedAt > ttlMs) return true;
  return false;
}

function ensureAppStateListener() {
  if (appStateSub) return;
  try {
    appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        flushPendingWrites();
      }
    });
  } catch {
    // ignore
  }
}

export async function flushPendingWrites() {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (pendingWrites.size === 0) return;
  const pairs = Array.from(pendingWrites.entries());
  pendingWrites.clear();
  try {
    await AsyncStorage.multiSet(pairs);
  } catch {
    // ignore persistence errors
  }
}

function scheduleFlush() {
  ensureAppStateListener();
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushPendingWrites();
  }, WRITE_DEBOUNCE_MS);
}

function enforceTotalBudget() {
  let total = 0;
  for (const entry of memoryMap.values()) {
    total += Number(entry?.size || 0);
  }
  if (total <= MAX_TOTAL_BYTES) return;

  const entries = Array.from(memoryMap.entries()).sort(
    (a, b) => Number(a[1]?.savedAt || 0) - Number(b[1]?.savedAt || 0)
  );
  for (const [name, entry] of entries) {
    if (total <= MAX_TOTAL_BYTES) break;
    memoryMap.delete(name);
    total -= Number(entry?.size || 0);
    const key = makeStorageKey(name);
    if (key) {
      pendingWrites.delete(key);
      AsyncStorage.removeItem(key).catch(() => {});
    }
  }
}

export async function hydrate(userId, orgId) {
  const uid = cleanPart(userId, "");
  const oid = cleanPart(orgId, "org");
  if (!uid) return;

  activeUserId = uid;
  activeOrgId = oid;
  memoryMap.clear();

  const userPrefix = getUserPrefix(uid, oid);
  const work = (async () => {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const userKeys = (allKeys || []).filter((k) => k.startsWith(userPrefix));
      if (userKeys.length === 0) return;
      const rows = await AsyncStorage.multiGet(userKeys);
      const expiredKeys = [];
      for (const [fullKey, raw] of rows || []) {
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          const name = fullKey.slice(userPrefix.length);
          if (!name || isExpired(parsed)) {
            expiredKeys.push(fullKey);
            continue;
          }
          memoryMap.set(name, {
            ...parsed,
            size: raw.length,
          });
        } catch {
          expiredKeys.push(fullKey);
        }
      }
      if (expiredKeys.length > 0) {
        AsyncStorage.multiRemove(expiredKeys).catch(() => {});
      }
    } catch {
      // ignore hydration errors
    }
  })();

  await Promise.race([
    work,
    new Promise((resolve) => setTimeout(resolve, HYDRATE_TIMEOUT_MS)),
  ]);
}

export function getSync(name) {
  try {
    const cleanName = cleanPart(name, "");
    if (!cleanName || !activeUserId) return null;
    const entry = memoryMap.get(cleanName);
    if (!entry) return null;
    if (isExpired(entry)) {
      memoryMap.delete(cleanName);
      const key = makeStorageKey(cleanName);
      if (key) AsyncStorage.removeItem(key).catch(() => {});
      return null;
    }
    return entry.data ?? null;
  } catch {
    return null;
  }
}

export function set(name, data, { ttlMs } = {}) {
  try {
    const cleanName = cleanPart(name, "");
    const key = makeStorageKey(cleanName);
    if (!cleanName || !key) return;

    const sanitized = sanitizeForStorage(data);
    const payload = {
      v: 1,
      savedAt: Date.now(),
      ttlMs: typeof ttlMs === "number" && ttlMs > 0 ? ttlMs : getDefaultTtl(cleanName),
      data: sanitized,
    };
    const serialized = JSON.stringify(payload);
    if (!serialized || serialized.length > MAX_ENTRY_BYTES) {
      return;
    }

    memoryMap.set(cleanName, {
      ...payload,
      size: serialized.length,
    });
    pendingWrites.set(key, serialized);
    enforceTotalBudget();
    scheduleFlush();
  } catch {
    // ignore cache write failure
  }
}

export function remove(name) {
  try {
    const cleanName = cleanPart(name, "");
    if (!cleanName) return;
    memoryMap.delete(cleanName);
    const key = makeStorageKey(cleanName);
    if (key) {
      pendingWrites.delete(key);
      AsyncStorage.removeItem(key).catch(() => {});
    }
  } catch {
    // ignore
  }
}

export function listNames(prefix = "") {
  try {
    const out = [];
    for (const [name, entry] of memoryMap.entries()) {
      if (!prefix || name.startsWith(prefix)) {
        out.push({ name, savedAt: Number(entry?.savedAt || 0) });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function clearAllForUser(userId = activeUserId, orgId = activeOrgId) {
  try {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    const userPrefix = getUserPrefix(userId, orgId);
    if (userId === activeUserId) {
      memoryMap.clear();
    }
    if (!userPrefix) return;
    for (const k of Array.from(pendingWrites.keys())) {
      if (k.startsWith(userPrefix)) pendingWrites.delete(k);
    }
    const allKeys = await AsyncStorage.getAllKeys();
    const targets = (allKeys || []).filter((k) => k.startsWith(userPrefix));
    if (targets.length > 0) {
      await AsyncStorage.multiRemove(targets);
    }
  } catch {
    // ignore
  }
}

export async function clearEverything() {
  try {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    memoryMap.clear();
    pendingWrites.clear();
    const allKeys = await AsyncStorage.getAllKeys();
    const targets = (allKeys || []).filter((k) => k.startsWith(PREFIX));
    if (targets.length > 0) {
      await AsyncStorage.multiRemove(targets);
    }
  } catch {
    // ignore
  }
}

export function getApproximateSizeBytes() {
  let total = 0;
  for (const entry of memoryMap.values()) {
    total += Number(entry?.size || 0);
  }
  return total;
}
