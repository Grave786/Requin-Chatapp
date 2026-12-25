export const CALL_RING_TIMEOUT_MS = 60000;

const MAX_TERMINATED_CALL_IDS = 100;
const terminatedCallIds = new Set();

export function markCallTerminated(callId) {
  const clean = String(callId || "").trim();
  if (!clean) return;
  if (terminatedCallIds.has(clean)) {
    terminatedCallIds.delete(clean);
  } else if (terminatedCallIds.size >= MAX_TERMINATED_CALL_IDS) {
    const oldest = terminatedCallIds.values().next().value;
    if (oldest) terminatedCallIds.delete(oldest);
  }
  terminatedCallIds.add(clean);
}

export function isCallTerminated(callId) {
  const clean = String(callId || "").trim();
  return Boolean(clean && terminatedCallIds.has(clean));
}
