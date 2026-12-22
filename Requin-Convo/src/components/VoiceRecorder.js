import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { File } from "expo-file-system";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "./AppAlert";

function formatTimer(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function VoiceRecorder({ onSend, onCancel }) {
  const { theme } = useTheme();
  const { showAlert, confirm } = useAlert();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const [elapsedSec, setElapsedSec] = useState(0);
  const [isRecording, setIsRecording] = useState(false);

  const pulse = useRef(new Animated.Value(1)).current;
  const elapsedRef = useRef(0);
  const stoppedForBgRef = useRef(false);
  const pendingUriRef = useRef("");
  const mountedRef = useRef(true);

  useEffect(() => {
    elapsedRef.current = elapsedSec;
  }, [elapsedSec]);

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.3,
          duration: 600,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 600,
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [pulse]);

  const restoreAudioMode = useCallback(async () => {
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
      });
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    let timer = null;

    (async () => {
      try {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!mountedRef.current) return;
        if (!perm?.granted) {
          showAlert({
            type: "warning",
            title: "Microphone permission needed",
            message:
              "Please allow microphone access in your phone Settings to record voice messages.",
          });
          onCancel?.();
          return;
        }

        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });

        await recorder.prepareToRecordAsync();
        recorder.record();
        if (!mountedRef.current) return;
        setIsRecording(true);
        timer = setInterval(() => {
          setElapsedSec((s) => s + 1);
        }, 1000);
      } catch {
        if (mountedRef.current) {
          showAlert({
            type: "danger",
            title: "Recording failed",
            message: "Could not start microphone recording.",
          });
          restoreAudioMode();
          onCancel?.();
        }
      }
    })();

    return () => {
      mountedRef.current = false;
      if (timer) clearInterval(timer);
      try {
        if (recorder?.isRecording) {
          recorder.stop();
        }
      } catch {
        // ignore
      }
      restoreAudioMode();
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", async (nextState) => {
      if (nextState === "background" && isRecording && !stoppedForBgRef.current) {
        stoppedForBgRef.current = true;
        setIsRecording(false);
        try {
          await recorder.stop();
          pendingUriRef.current = recorder.uri || "";
        } catch {
          pendingUriRef.current = "";
        }
        await restoreAudioMode();
      } else if (nextState === "active" && stoppedForBgRef.current) {
        stoppedForBgRef.current = false;
        const uri = pendingUriRef.current;
        const dur = elapsedRef.current;
        if (!uri || dur < 1) {
          onCancel?.();
          return;
        }
        const keep = await confirm({
          title: "Voice recording paused",
          message: "The app went to the background. Send this voice message?",
          confirmText: "Send",
          cancelText: "Discard",
        });
        if (keep) {
          let recordedSize = 0;
          try {
            const f = new File(uri);
            if (f.exists) {
              recordedSize = Number(f.size || 0);
            }
          } catch {
            recordedSize = 0;
          }
          if (recordedSize <= 0) {
            showAlert({
              type: "danger",
              title: "Recording failed",
              message: "Voice recording could not be saved. Please try again.",
            });
            onCancel?.();
            return;
          }
          onSend?.({
            uri,
            name: `voice-${Date.now()}.m4a`,
            size: recordedSize,
            type: "audio/mp4",
            durationSec: dur,
          });
        } else {
          onCancel?.();
        }
      }
    });
    return () => sub?.remove?.();
  }, [isRecording, recorder, restoreAudioMode, confirm, onSend, onCancel]);

  const handleTrash = async () => {
    if (elapsedSec > 3) {
      const ok = await confirm({
        title: "Discard recording?",
        message: "This voice recording will be deleted.",
        confirmText: "Discard",
        destructive: true,
      });
      if (!ok) return;
    }
    try {
      if (recorder?.isRecording) {
        await recorder.stop();
      }
    } catch {
      // ignore
    }
    await restoreAudioMode();
    onCancel?.();
  };

  const handleSend = async () => {
    const dur = elapsedRef.current;
    try {
      if (recorder?.isRecording) {
        await recorder.stop();
      }
    } catch {
      // ignore
    }
    await restoreAudioMode();

    const uri = recorder?.uri || pendingUriRef.current;
    if (!uri || dur < 1) {
      onCancel?.();
      return;
    }

    let recordedSize = 0;
    try {
      const f = new File(uri);
      if (f.exists) {
        recordedSize = Number(f.size || 0);
      }
    } catch {
      recordedSize = 0;
    }

    if (recordedSize <= 0) {
      showAlert({
        type: "danger",
        title: "Recording failed",
        message: "Voice recording could not be saved. Please try again.",
      });
      onCancel?.();
      return;
    }

    onSend?.({
      uri,
      name: `voice-${Date.now()}.m4a`,
      size: recordedSize,
      type: "audio/mp4",
      durationSec: dur,
    });
  };

  return (
    <View style={[styles.bar, { backgroundColor: theme.chatBg }]}>
      <View
        style={[
          styles.pill,
          { backgroundColor: theme.composerInput, borderColor: theme.border },
        ]}
      >
        <Pressable
          onPress={handleTrash}
          hitSlop={8}
          style={styles.trashBtn}
          accessibilityLabel="Discard recording"
        >
          <Ionicons name="trash-outline" size={22} color={theme.danger} />
        </Pressable>

        <View style={styles.timerWrap}>
          <Animated.View
            style={[
              styles.redDot,
              { backgroundColor: theme.danger, opacity: pulse },
            ]}
          />
          <Text style={[styles.timerText, { color: theme.text }]}>
            {formatTimer(elapsedSec)}
          </Text>
        </View>
      </View>

      <Pressable
        onPress={handleSend}
        style={[styles.sendBtn, { backgroundColor: theme.primary }]}
        accessibilityLabel="Send voice message"
      >
        <Ionicons name="send" size={19} color="#FFFFFF" style={{ marginLeft: 2 }} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  pill: {
    flex: 1,
    height: 46,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
  },
  trashBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  timerWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  redDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  timerText: {
    fontSize: 16,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
});
