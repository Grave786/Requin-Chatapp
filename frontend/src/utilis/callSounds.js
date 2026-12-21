let audioCtx = null;
let unlocked = false;
let activeTimer = null;
let activeMode = null; // "ringtone" | "ringback" | null
let titleTimer = null;
let originalTitle = typeof document !== "undefined" ? document.title : "Requin Chat";
let activeCallNotification = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function initCallAudioUnlock() {
  if (typeof window === "undefined" || unlocked) return;
  const unlock = () => {
    unlocked = true;
    getAudioContext();
    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {});
    }
    window.removeEventListener("click", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("click", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
}

function playTone(freq, durationSec, gainValue = 0.08, delaySec = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(gainValue, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.02);
  } catch {
    // ignore Web Audio errors before gesture
  }
}

export function stopCallSounds() {
  if (activeTimer) {
    clearInterval(activeTimer);
    activeTimer = null;
  }
  activeMode = null;
  stopIncomingCallAlert();
}

export function startRingtone() {
  if (activeMode === "ringtone") return;
  stopCallSounds();
  activeMode = "ringtone";
  const ringBurst = () => {
    playTone(659.25, 0.25, 0.1, 0);
    playTone(783.99, 0.25, 0.1, 0.28);
    playTone(659.25, 0.25, 0.1, 0.6);
    playTone(783.99, 0.35, 0.1, 0.88);
  };
  ringBurst();
  activeTimer = setInterval(ringBurst, 2600);
}

export function startRingback() {
  if (activeMode === "ringback") return;
  stopCallSounds();
  activeMode = "ringback";
  const ringbackBurst = () => {
    playTone(440, 0.6, 0.04, 0);
    playTone(480, 0.6, 0.04, 0);
  };
  ringbackBurst();
  activeTimer = setInterval(ringbackBurst, 3200);
}

export function playEndCallTone() {
  stopCallSounds();
  playTone(480, 0.14, 0.07, 0);
  playTone(360, 0.18, 0.07, 0.15);
}

export function showIncomingCallAlert({ callerName, callType }) {
  if (typeof document === "undefined") return;
  const isHidden = document.visibilityState !== "visible" || !document.hasFocus();
  if (!isHidden) return;

  originalTitle = document.title || "Requin Chat";
  if (!titleTimer) {
    let toggle = false;
    titleTimer = setInterval(() => {
      toggle = !toggle;
      document.title = toggle
        ? `Incoming ${callType} call from ${callerName}`
        : originalTitle;
    }, 1000);
  }

  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    try {
      activeCallNotification = new Notification(
        `Incoming ${callType} call from ${callerName}`,
        {
          body: "Click to answer",
          requireInteraction: true,
          tag: "rq-incoming-call",
        }
      );
      activeCallNotification.onclick = () => {
        window.focus();
        activeCallNotification?.close();
      };
    } catch {
      // ignore Notification errors
    }
  }
}

export function stopIncomingCallAlert() {
  if (titleTimer) {
    clearInterval(titleTimer);
    titleTimer = null;
    if (typeof document !== "undefined") {
      document.title = originalTitle || "Requin Chat";
    }
  }
  if (activeCallNotification) {
    try {
      activeCallNotification.close();
    } catch {
      // ignore
    }
    activeCallNotification = null;
  }
}
