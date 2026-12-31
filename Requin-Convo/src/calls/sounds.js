import { Vibration } from "react-native";
import { createAudioPlayer, setAudioModeAsync } from "expo-audio";

let activePlayer = null;
let activeKind = null; // "ringtone" | "ringback" | null

export function stopAll() {
  activeKind = null;
  try {
    Vibration.cancel();
  } catch {
    // ignore
  }
  if (activePlayer) {
    try {
      activePlayer.pause();
    } catch {
      // ignore
    }
    try {
      activePlayer.remove();
    } catch {
      // ignore
    }
    activePlayer = null;
  }
}

export async function startRingtone() {
  if (activeKind === "ringtone") return;
  stopAll();
  activeKind = "ringtone";

  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      interruptionMode: "mixWithOthers",
      shouldRouteThroughEarpiece: false,
    });
  } catch {
    // ignore audio mode errors
  }

  if (activeKind !== "ringtone") return;

  try {
    const player = createAudioPlayer(require("../../assets/sounds/ringtone.mp3"));
    player.loop = true;
    activePlayer = player;
    player.play();
  } catch {
    // ignore missing/playback errors
  }

  try {
    Vibration.vibrate([0, 800, 1200], true);
  } catch {
    // ignore
  }
}

export async function startRingback() {
  if (activeKind === "ringback") return;
  stopAll();
  activeKind = "ringback";

  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      interruptionMode: "mixWithOthers",
      shouldRouteThroughEarpiece: true,
    });
  } catch {
    // ignore audio mode errors
  }

  if (activeKind !== "ringback") return;

  try {
    const player = createAudioPlayer(require("../../assets/sounds/caller_tune.mp3"));
    player.loop = true;
    activePlayer = player;
    player.play();
  } catch {
    // ignore missing/playback errors
  }
}
