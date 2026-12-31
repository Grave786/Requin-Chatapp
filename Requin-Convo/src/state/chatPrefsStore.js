import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  fetchConversationPreferencesApi,
  updateConversationPreferenceApi,
} from "../api/chats";
import { toId } from "../utils/format";

const PREFS_STORAGE_KEY = "rq:chatPrefs:v1";

let prefsMap = {}; // `${type}:${cid}` -> pref
const listeners = new Set();

function prefKey(type, cid) {
  return `${String(type || "dm").toLowerCase()}:${toId(cid)}`;
}

function notify() {
  for (const fn of listeners) {
    try {
      fn(prefsMap);
    } catch {
      // ignore
    }
  }
}

async function persistPrefs() {
  try {
    await AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefsMap));
  } catch {
    // ignore
  }
}

export function subscribeConversationPrefs(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getConversationPref(type, cid) {
  const k = prefKey(type, cid);
  return prefsMap[k] || null;
}

export function getAllConversationPrefs() {
  return prefsMap;
}

export function isConversationMuted(type, cid) {
  const pref = getConversationPref(type, cid);
  if (!pref?.mutedUntil) return false;
  const ts = new Date(pref.mutedUntil).getTime();
  return Number.isFinite(ts) && ts > Date.now();
}

export function applyPreferenceUpdate(pref) {
  if (!pref?.conversationId || !pref?.conversationType) return;
  const k = prefKey(pref.conversationType, pref.conversationId);
  prefsMap = { ...prefsMap, [k]: pref };
  persistPrefs();
  notify();
}

export async function loadConversationPreferences() {
  try {
    const raw = await AsyncStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && Object.keys(prefsMap).length === 0) {
        prefsMap = parsed;
        notify();
      }
    }
  } catch {
    // ignore
  }

  try {
    const list = await fetchConversationPreferencesApi();
    const next = {};
    for (const item of list) {
      if (item?.conversationId && item?.conversationType) {
        next[prefKey(item.conversationType, item.conversationId)] = item;
      }
    }
    prefsMap = next;
    await persistPrefs();
    notify();
    return prefsMap;
  } catch {
    return prefsMap;
  }
}

export async function saveConversationPreference(params) {
  const updated = await updateConversationPreferenceApi(params);
  if (updated) {
    applyPreferenceUpdate(updated);
  }
  return updated;
}

export function bindConversationPrefsSocket(sock) {
  if (!sock) return () => {};
  const handler = (pref) => applyPreferenceUpdate(pref);
  sock.on("conversation:prefs-updated", handler);
  return () => {
    sock.off("conversation:prefs-updated", handler);
  };
}
