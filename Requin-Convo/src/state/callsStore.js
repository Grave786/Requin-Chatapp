import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetchCallHistory, fetchMissedCallCount } from "../api/callHistory";
import { getSocket, onSocketChange } from "../socket/socket";
import { toId } from "../utils/format";

const STORAGE_KEY = "@requin/calls_last_seen_at";

let state = {
  missedCount: 0,
  lastSeenAt: null,
  initialized: false,
  allItems: [],
  allNextCursor: null,
  missedItems: [],
  missedNextCursor: null,
  cacheVersion: 0,
};

const listeners = new Set();
let socketUnsub = null;
let boundSocket = null;

function notify() {
  for (const listener of listeners) {
    try {
      listener(state);
    } catch {
      // ignore
    }
  }
}

function sortNewestFirst(list = []) {
  return [...list].sort((a, b) => {
    const ta = new Date(a?.createdAt || 0).getTime() || 0;
    const tb = new Date(b?.createdAt || 0).getTime() || 0;
    if (tb !== ta) return tb - ta;
    return String(b?.id || "").localeCompare(String(a?.id || ""));
  });
}

function upsertIntoList(list = [], item) {
  if (!item?.id) return list;
  const targetId = String(item.id);
  const idx = list.findIndex((x) => String(x?.id || "") === targetId);
  const next = idx >= 0
    ? list.map((x, i) => (i === idx ? { ...x, ...item } : x))
    : [item, ...list];
  return sortNewestFirst(next);
}

export function setCallHistoryCache(filter = "all", items = [], nextCursor = null) {
  const safe = Array.isArray(items) ? items : [];
  if (filter === "missed") {
    state = {
      ...state,
      missedItems: safe,
      missedNextCursor: nextCursor || null,
      cacheVersion: state.cacheVersion + 1,
    };
  } else {
    state = {
      ...state,
      allItems: safe,
      allNextCursor: nextCursor || null,
      cacheVersion: state.cacheVersion + 1,
    };
  }
  notify();
}

export function getCallHistoryCache(filter = "all") {
  if (filter === "missed") {
    return {
      items: state.missedItems,
      nextCursor: state.missedNextCursor,
    };
  }
  return {
    items: state.allItems,
    nextCursor: state.allNextCursor,
  };
}

export function upsertCallItem(item) {
  if (!item?.id) return;
  const prevExisting = state.allItems.find(
    (x) => String(x?.id || "") === String(item.id)
  );
  const isIncomingMissed =
    item.direction === "incoming" &&
    String(item.status || "").toLowerCase() === "missed";

  const nextAll = upsertIntoList(state.allItems, item);
  const nextMissed = isIncomingMissed
    ? upsertIntoList(state.missedItems, item)
    : state.missedItems.filter((x) => String(x?.id || "") !== String(item.id));

  let nextMissedCount = state.missedCount;
  const wasIncomingMissed =
    prevExisting &&
    prevExisting.direction === "incoming" &&
    String(prevExisting.status || "").toLowerCase() === "missed";

  if (isIncomingMissed && !wasIncomingMissed) {
    const itemMs = new Date(item.createdAt || Date.now()).getTime() || Date.now();
    const seenMs = state.lastSeenAt ? new Date(state.lastSeenAt).getTime() : 0;
    if (!seenMs || itemMs > seenMs) {
      nextMissedCount += 1;
    }
  }

  state = {
    ...state,
    allItems: nextAll,
    missedItems: nextMissed,
    missedCount: nextMissedCount,
    cacheVersion: state.cacheVersion + 1,
  };
  notify();
}

function applyCallMessageUpdated(payload) {
  const targetId = toId(payload?.id || payload?.messageId);
  if (!targetId || !payload?.call) return;
  const callObj = payload.call;
  const existing = state.allItems.find((x) => String(x?.id || "") === targetId);
  if (!existing) return;

  upsertCallItem({
    ...existing,
    status: callObj.status || existing.status,
    startedAt: callObj.startedAt ?? existing.startedAt,
    endedAt: callObj.endedAt ?? existing.endedAt,
    durationSec:
      callObj.durationSec !== undefined
        ? Number(callObj.durationSec) || 0
        : existing.durationSec,
  });
}

function bindSocket(sock) {
  if (boundSocket === sock) return;
  if (boundSocket) {
    boundSocket.off("calls:log-updated", onLogUpdated);
    boundSocket.off("messages:call-updated", applyCallMessageUpdated);
  }
  boundSocket = sock || null;
  if (boundSocket) {
    boundSocket.on("calls:log-updated", onLogUpdated);
    boundSocket.on("messages:call-updated", applyCallMessageUpdated);
  }
}

function onLogUpdated(payload) {
  const item = payload?.item || payload;
  if (item?.id) {
    upsertCallItem(item);
  }
}

export function attachCallsSocket() {
  if (socketUnsub) return socketUnsub;
  bindSocket(getSocket());
  socketUnsub = onSocketChange((sock) => {
    bindSocket(sock);
  });
  return () => {
    detachCallsSocket();
  };
}

export function detachCallsSocket() {
  if (socketUnsub) {
    socketUnsub();
    socketUnsub = null;
  }
  bindSocket(null);
}

export async function initCallsStore() {
  if (state.initialized) return state;
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    state = {
      ...state,
      lastSeenAt: saved || null,
      initialized: true,
    };
  } catch {
    state = { ...state, initialized: true };
  }
  notify();
  return state;
}

export async function refreshCallsCache() {
  try {
    const res = await fetchCallHistory({ limit: 30, filter: "all" });
    setCallHistoryCache("all", res.items, res.nextCursor);
  } catch {
    // keep existing cache on silent refresh failure
  }
}

export async function refreshMissedCallCount() {
  try {
    if (!state.initialized) {
      await initCallsStore();
    }
    const count = await fetchMissedCallCount(state.lastSeenAt);
    const safe = Math.max(0, Number(count) || 0);
    if (safe !== state.missedCount) {
      state = { ...state, missedCount: safe };
      notify();
    }
    return safe;
  } catch {
    if (state.missedCount !== 0) {
      state = { ...state, missedCount: 0 };
      notify();
    }
    return 0;
  }
}

export async function markCallsSeen() {
  const nowIso = new Date().toISOString();
  state = {
    ...state,
    lastSeenAt: nowIso,
    missedCount: 0,
    initialized: true,
  };
  notify();
  try {
    await AsyncStorage.setItem(STORAGE_KEY, nowIso);
  } catch {
    // ignore storage write failures
  }
}

export function resetCallsStore() {
  detachCallsSocket();
  state = {
    missedCount: 0,
    lastSeenAt: null,
    initialized: false,
    allItems: [],
    allNextCursor: null,
    missedItems: [],
    missedNextCursor: null,
    cacheVersion: 0,
  };
  notify();
}

export function subscribeCallsStore(listener) {
  if (typeof listener !== "function") return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCallsBadge() {
  const [snap, setSnap] = useState(state);

  useEffect(() => {
    setSnap(state);
    return subscribeCallsStore(setSnap);
  }, []);

  return snap;
}
