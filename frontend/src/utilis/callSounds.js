let audioCtx = null;
let unlocked = false;
let activeAudio = null;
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
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio.src = "";
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  activeMode = null;
  stopIncomingCallAlert();
}

function playLoopingSound(src, mode) {
  if (activeMode === mode && activeAudio) return;
  stopCallSounds();
  activeMode = mode;
  if (typeof Audio === "undefined") return;
  try {
    const audio = new Audio(src);
    audio.loop = true;
    audio.preload = "auto";
    activeAudio = audio;
    const p = audio.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        // Ignore browser autoplay rejection without breaking the call
      });
    }
  } catch {
    // Ignore audio errors
  }
}

export function startRingtone() {
  playLoopingSound("/sounds/ringtone.mp3", "ringtone");
}

export function startRingback() {
  playLoopingSound("/sounds/caller_tune.mp3", "ringback");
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
