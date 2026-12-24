import apiClient from "./client";

const ICE_CACHE_TTL_MS = 10 * 60 * 1000;
const FALLBACK_STUN_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

let cachedIceServers = null;
let cachedAt = 0;
let inflightIcePromise = null;

async function refreshIceServers() {
  if (inflightIcePromise) return inflightIcePromise;
  inflightIcePromise = (async () => {
    try {
      const res = await apiClient.get("/api/calls/ice-servers");
      const list = res.data?.iceServers;
      if (Array.isArray(list) && list.length > 0) {
        cachedIceServers = list;
        cachedAt = Date.now();
        return list;
      }
    } catch {
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.warn("[calls] Failed to fetch ICE servers, using STUN fallback");
      }
    } finally {
      inflightIcePromise = null;
    }
    return cachedIceServers || FALLBACK_STUN_SERVERS;
  })();
  return inflightIcePromise;
}

export async function fetchIceServers() {
  const now = Date.now();
  if (cachedIceServers) {
    if (now - cachedAt >= ICE_CACHE_TTL_MS) {
      refreshIceServers().catch(() => {});
    }
    return cachedIceServers;
  }
  return refreshIceServers();
}

export function prefetchIceServers() {
  const now = Date.now();
  if (cachedIceServers && now - cachedAt < ICE_CACHE_TTL_MS) {
    return Promise.resolve(cachedIceServers);
  }
  return refreshIceServers().catch(() => cachedIceServers || FALLBACK_STUN_SERVERS);
}

export function clearIceServersCache() {
  cachedIceServers = null;
  cachedAt = 0;
  inflightIcePromise = null;
}

export async function startCallRecord({ from, to, type = "voice" } = {}) {
  if (!from || !to) return null;
  const endpoint =
    type === "video"
      ? "/api/messages/start-video-call"
      : "/api/messages/start-voice-call";
  const res = await apiClient.post(endpoint, {
    from,
    to,
    message: type === "video" ? "Video Call" : "Voice Call",
  });
  return res.data?.data || null;
}

export async function finalizeCallRecord(
  callMessageId,
  { status, startedAt = null, endedAt = null, durationSec = 0 } = {}
) {
  if (!callMessageId || !status) return null;
  const res = await apiClient.put(`/api/messages/call/${callMessageId}/finalize`, {
    status,
    startedAt,
    endedAt,
    durationSec,
  });
  return res.data?.data || null;
}
