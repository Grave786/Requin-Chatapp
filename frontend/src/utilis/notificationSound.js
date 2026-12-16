const SOUND_PREF_KEY = "rq-sound-enabled";

let sharedAudioCtx = null;
let audioUnlocked = false;
let unlockListenersAttached = false;

function getAudioContextClass() {
  if (typeof window === "undefined") return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function getOrCreateAudioContext() {
  if (sharedAudioCtx) return sharedAudioCtx;
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function isSoundEnabled() {
  try {
    return localStorage.getItem(SOUND_PREF_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled) {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? "true" : "false");
  } catch {
    // ignore storage failures
  }
  return Boolean(enabled);
}

export function isNotificationAudioUnlocked() {
  return audioUnlocked;
}

export async function unlockNotificationAudio() {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  if (ctx.state === "running") {
    audioUnlocked = true;
    return true;
  }
  try {
    await ctx.resume();
    audioUnlocked = ctx.state === "running";
    return audioUnlocked;
  } catch {
    return false;
  }
}

export function initNotificationAudioUnlock() {
  if (typeof window === "undefined" || unlockListenersAttached) {
    return () => {};
  }
  unlockListenersAttached = true;

  const handleUserGesture = () => {
    unlockNotificationAudio().then((unlocked) => {
      if (unlocked) {
        window.removeEventListener("pointerdown", handleUserGesture, true);
        window.removeEventListener("keydown", handleUserGesture, true);
        window.removeEventListener("touchstart", handleUserGesture, true);
        unlockListenersAttached = false;
      }
    });
  };

  window.addEventListener("pointerdown", handleUserGesture, true);
  window.addEventListener("keydown", handleUserGesture, true);
  window.addEventListener("touchstart", handleUserGesture, true);

  return () => {
    window.removeEventListener("pointerdown", handleUserGesture, true);
    window.removeEventListener("keydown", handleUserGesture, true);
    window.removeEventListener("touchstart", handleUserGesture, true);
    unlockListenersAttached = false;
  };
}

export async function playNotificationSound() {
  if (!isSoundEnabled()) {
    return { played: false, reason: "muted" };
  }

  const ctx = getOrCreateAudioContext();
  if (!ctx) {
    return { played: false, reason: "unsupported" };
  }

  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return { played: false, reason: "autoplay_blocked" };
    }
  }

  if (ctx.state !== "running") {
    return { played: false, reason: "autoplay_blocked" };
  }

  audioUnlocked = true;

  try {
    const now = ctx.currentTime;
    const notes = [
      { freq: 587.33, start: 0, dur: 0.11 }, // D5
      { freq: 880.0, start: 0.09, dur: 0.16 }, // A5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.14, now + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.02);
    }

    return { played: true };
  } catch {
    return { played: false, reason: "playback_error" };
  }
}
