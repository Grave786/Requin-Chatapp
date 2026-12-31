import AsyncStorage from "@react-native-async-storage/async-storage";
import Peer from "peerjs";
import { getPeerConfig } from "../config/env";
import { fetchIceServers } from "../api/calls";

const PEER_DEVICE_KEY_STORAGE = "requin:peer:deviceKey";

let peerInstance = null;
let currentPeerUid = "";
let currentDeviceKey = "";
let peerStatus = "idle"; // "idle" | "connecting" | "open" | "disconnected" | "error"
let shouldReconnect = false;
let reconnectAttempt = 0;
let reconnectTimer = null;
let unavailableRetryTimer = null;
let createEpoch = 0;

function randomDeviceSuffix() {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let key = "";
  for (let i = 0; i < 8; i += 1) {
    key += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return key;
}

function getDeviceKey() {
  if (!currentDeviceKey) {
    currentDeviceKey = randomDeviceSuffix();
  }
  return currentDeviceKey;
}

async function ensurePersistedDeviceKey() {
  if (currentDeviceKey && /^[a-z0-9]{8}$/.test(currentDeviceKey)) {
    return currentDeviceKey;
  }
  try {
    const stored = await AsyncStorage.getItem(PEER_DEVICE_KEY_STORAGE);
    if (stored && /^[a-z0-9]{8}$/.test(stored)) {
      currentDeviceKey = stored;
      return currentDeviceKey;
    }
  } catch {
    // ignore
  }
  currentDeviceKey = randomDeviceSuffix();
  try {
    await AsyncStorage.setItem(PEER_DEVICE_KEY_STORAGE, currentDeviceKey);
  } catch {
    // ignore
  }
  return currentDeviceKey;
}

async function regenerateDeviceKey() {
  currentDeviceKey = randomDeviceSuffix();
  try {
    await AsyncStorage.setItem(PEER_DEVICE_KEY_STORAGE, currentDeviceKey);
  } catch {
    // ignore
  }
  return currentDeviceKey;
}

export function getMyPeerId() {
  if (!currentPeerUid) return "";
  return `rq-${currentPeerUid}-${getDeviceKey()}`;
}

const incomingCallListeners = new Set();
const openWaiters = new Set();

function resolveOpenWaiters(ok, err) {
  for (const waiter of Array.from(openWaiters)) {
    openWaiters.delete(waiter);
    if (ok) waiter.resolve(peerInstance);
    else waiter.reject(err || new Error("Peer failed to open"));
  }
}

export function getPeer() {
  return peerInstance;
}

export function getPeerStatus() {
  return peerStatus;
}

export function onIncomingMediaCall(handler) {
  if (typeof handler !== "function") return () => {};
  incomingCallListeners.add(handler);
  return () => {
    incomingCallListeners.delete(handler);
  };
}

export function destroyPeer() {
  createEpoch += 1;
  currentPeerUid = "";
  shouldReconnect = false;
  reconnectAttempt = 0;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (unavailableRetryTimer) {
    clearTimeout(unavailableRetryTimer);
    unavailableRetryTimer = null;
  }
  resolveOpenWaiters(false, new Error("Peer destroyed"));
  if (peerInstance) {
    try {
      peerInstance.destroy();
    } catch {
      // ignore
    }
    peerInstance = null;
  }
  peerStatus = "idle";
}

export function ensurePeerOpen(timeoutMs = 8000) {
  if (peerInstance && peerStatus === "open" && !peerInstance.destroyed) {
    return Promise.resolve(peerInstance);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      openWaiters.delete(waiter);
      reject(new Error("Peer open timeout"));
    }, timeoutMs);

    const waiter = {
      resolve: (p) => {
        clearTimeout(timer);
        resolve(p);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    };
    openWaiters.add(waiter);
  });
}

export async function ensureCallReady(userId, timeoutMs = 12000) {
  const uid = String(userId || currentPeerUid || "").trim();
  if (!uid) {
    const err = new Error("Missing user for call");
    err.callStage = "peer";
    throw err;
  }
  if (peerStatus === "open" && peerInstance && !peerInstance.destroyed) {
    fetchIceServers().catch(() => {});
    return peerInstance;
  }

  const startedAt = Date.now();
  try {
    await fetchIceServers();
  } catch (e) {
    if (e) e.callStage = "ice";
  }

  if (
    !peerInstance ||
    peerInstance.destroyed ||
    currentPeerUid !== uid ||
    peerStatus === "error" ||
    peerStatus === "idle"
  ) {
    await createPeer(uid);
  }

  const remaining = Math.max(2000, timeoutMs - (Date.now() - startedAt));
  try {
    return await ensurePeerOpen(remaining);
  } catch (firstErr) {
    const left = timeoutMs - (Date.now() - startedAt);
    if (left > 2500) {
      await createPeer(uid);
      return await ensurePeerOpen(Math.max(2000, timeoutMs - (Date.now() - startedAt)));
    }
    firstErr.callStage = "peer";
    throw firstErr;
  }
}

export async function createPeer(userId, { onStatusChange, unavailableRetry = 0 } = {}) {
  const uid = String(userId || "").trim();
  if (!uid) return null;

  if (
    peerInstance &&
    !peerInstance.destroyed &&
    currentPeerUid === uid &&
    (peerStatus === "open" || peerStatus === "connecting")
  ) {
    return peerInstance;
  }

  destroyPeer();
  const epoch = createEpoch;
  currentPeerUid = uid;
  shouldReconnect = true;
  peerStatus = "connecting";

  const [, iceServers] = await Promise.all([
    ensurePersistedDeviceKey(),
    fetchIceServers(),
  ]);
  if (epoch !== createEpoch || !shouldReconnect) {
    return null;
  }

  const { host, port, path, secure } = getPeerConfig();
  if (!host) {
    peerStatus = "error";
    onStatusChange?.("error", "missing-host");
    return null;
  }

  const peer = new Peer(`rq-${uid}-${getDeviceKey()}`, {
    host,
    port,
    path,
    secure,
    config: { iceServers },
    debug: 0,
  });
  peerInstance = peer;

  const scheduleReconnect = () => {
    if (!shouldReconnect || epoch !== createEpoch || reconnectTimer) return;
    const delay = Math.min(1000 * Math.pow(2, reconnectAttempt), 15000);
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!shouldReconnect || epoch !== createEpoch || !peerInstance) return;
      try {
        if (!peerInstance.destroyed) {
          peerInstance.reconnect();
        }
      } catch {
        // ignore
      }
    }, delay);
  };

  peer.on("open", () => {
    if (epoch !== createEpoch) return;
    reconnectAttempt = 0;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    peerStatus = "open";
    if (typeof __DEV__ !== "undefined" && __DEV__) {
      console.log("[call] peer id ready");
    }
    onStatusChange?.("open");
    resolveOpenWaiters(true);
  });

  peer.on("call", (mediaCall) => {
    if (epoch !== createEpoch) return;
    for (const listener of Array.from(incomingCallListeners)) {
      try {
        listener(mediaCall);
      } catch {
        // ignore listener errors
      }
    }
  });

  peer.on("disconnected", () => {
    if (epoch !== createEpoch) return;
    peerStatus = "disconnected";
    onStatusChange?.("disconnected");
    scheduleReconnect();
  });

  peer.on("error", (err) => {
    if (epoch !== createEpoch) return;
    const errType = String(err?.type || "unknown");
    if (errType === "unavailable-id") {
      if (unavailableRetry < 3) {
        const nextRetry = unavailableRetry + 1;
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(`[call] unavailable-id retry=${nextRetry}`);
        }
        regenerateDeviceKey()
          .then(() => {
            if (epoch !== createEpoch) return;
            try {
              peer.destroy();
            } catch {
              // ignore
            }
            unavailableRetryTimer = setTimeout(() => {
              unavailableRetryTimer = null;
              if (epoch !== createEpoch) return;
              createPeer(uid, { onStatusChange, unavailableRetry: nextRetry });
            }, 500);
          })
          .catch(() => {});
        return;
      }
      peerStatus = "error";
      onStatusChange?.("error", errType);
      resolveOpenWaiters(false, err);
      return;
    }
    if (errType === "peer-unavailable") {
      onStatusChange?.("error", errType);
      return;
    }
    peerStatus = "error";
    onStatusChange?.("error", errType);
    if (peer.destroyed && shouldReconnect) {
      scheduleReconnect();
    }
  });

  return peer;
}
