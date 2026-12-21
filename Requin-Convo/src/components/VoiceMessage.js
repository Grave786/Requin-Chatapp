import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

const SPEEDS = [1, 1.5, 2];
let activePauseOther = null;

function formatSecs(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function VoiceMessage({
  message,
  isSelf = false,
  selectionMode = false,
  onPressSelect,
  onCancelUpload,
  onRetry,
}) {
  const { theme } = useTheme();
  const uri = String(message?.localUri || message?.message || "").trim();
  const isUploading = message?.status === "uploading";
  const isFailed = message?.status === "failed";
  const progress = Math.max(
    0,
    Math.min(100, Number(message?.uploadProgress || 0))
  );
  const fallbackDuration = Number(message?.messageDetails?.durationSec || 0);

  const player = useAudioPlayer(uri ? { uri } : null);
  const status = useAudioPlayerStatus(player);

  const [speedIdx, setSpeedIdx] = useState(0);
  const [barWidth, setBarWidth] = useState(140);
  const [loadError, setLoadError] = useState(false);
  const pauseSelfRef = useRef(null);

  const isPlaying = Boolean(status?.playing);
  const currentTime = Number(status?.currentTime || 0);
  const duration = Number(status?.duration || fallbackDuration || 0);

  useEffect(() => {
    pauseSelfRef.current = () => {
      try {
        player.pause();
      } catch {
        // ignore
      }
    };
  }, [player]);

  useEffect(() => {
    return () => {
      if (activePauseOther === pauseSelfRef.current) {
        activePauseOther = null;
      }
      try {
        player.pause();
      } catch {
        // ignore
      }
    };
  }, [player]);

  const handleTogglePlay = async () => {
    if (selectionMode) {
      onPressSelect?.(message);
      return;
    }
    if (isUploading) return;
    if (isFailed) {
      onRetry?.(message);
      return;
    }
    if (!uri) {
      setLoadError(true);
      return;
    }

    try {
      setLoadError(false);
      if (isPlaying) {
        player.pause();
        return;
      }
      if (activePauseOther && activePauseOther !== pauseSelfRef.current) {
        activePauseOther();
      }
      activePauseOther = pauseSelfRef.current;

      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldRouteThroughEarpiece: false,
      });

      if (duration > 0 && currentTime >= duration - 0.15) {
        await player.seekTo(0);
      }
      player.play();
    } catch {
      setLoadError(true);
    }
  };

  const handleSeek = async (evt) => {
    if (selectionMode || !duration || barWidth <= 0) return;
    const x = Math.max(0, Math.min(barWidth, evt?.nativeEvent?.locationX || 0));
    const target = (x / barWidth) * duration;
    try {
      await player.seekTo(target);
    } catch {
      // ignore
    }
  };

  const handleCycleSpeed = () => {
    if (selectionMode) return;
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    try {
      player.setPlaybackRate(SPEEDS[nextIdx]);
    } catch {
      // ignore
    }
  };

  const ratio =
    duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const displaySecs = isPlaying
    ? Math.max(0, duration - currentTime)
    : duration;
  const textColor = isSelf ? theme.bubbleOutText : theme.bubbleInText;

  if (loadError) {
    return (
      <View style={styles.errorRow}>
        <Ionicons name="alert-circle-outline" size={18} color={theme.danger} />
        <Text style={[styles.errorText, { color: theme.textSecondary }]}>
          Cannot play this voice message
        </Text>
        <Pressable onPress={handleTogglePlay} hitSlop={6}>
          <Text style={[styles.retryLink, { color: theme.primary }]}>
            Retry
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {isUploading ? (
        <Pressable
          onPress={() => onCancelUpload?.(message)}
          style={[styles.playBtn, { backgroundColor: theme.primary }]}
          hitSlop={6}
          accessibilityLabel="Cancel upload"
        >
          <ActivityIndicator size="small" color="#FFFFFF" />
        </Pressable>
      ) : isFailed ? (
        <Pressable
          onPress={() => onRetry?.(message)}
          style={[styles.playBtn, { backgroundColor: theme.danger }]}
          hitSlop={6}
          accessibilityLabel="Retry upload"
        >
          <Ionicons name="refresh" size={18} color="#FFFFFF" />
        </Pressable>
      ) : (
        <Pressable
          onPress={handleTogglePlay}
          style={[styles.playBtn, { backgroundColor: theme.primary }]}
          hitSlop={6}
          accessibilityLabel={isPlaying ? "Pause voice message" : "Play voice message"}
        >
          <Ionicons
            name={isPlaying ? "pause" : "play"}
            size={18}
            color="#FFFFFF"
            style={isPlaying ? null : { marginLeft: 2 }}
          />
        </Pressable>
      )}

      <View style={styles.centerCol}>
        <Pressable
          onPress={handleSeek}
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
          style={styles.trackWrap}
          hitSlop={8}
        >
          <View style={[styles.track, { backgroundColor: theme.border }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.round(ratio * 100)}%`,
                  backgroundColor: theme.primary,
                },
              ]}
            />
          </View>
        </Pressable>

        <View style={styles.bottomMeta}>
          <Text style={[styles.durText, { color: textColor }]}>
            {isUploading
              ? `Uploading ${progress}%`
              : isFailed
              ? "Failed · Tap to retry"
              : isPlaying
              ? `-${formatSecs(displaySecs)}`
              : formatSecs(displaySecs)}
          </Text>
          <Pressable
            onPress={handleCycleSpeed}
            style={[styles.speedPill, { backgroundColor: theme.surfaceAlt }]}
            hitSlop={6}
          >
            <Text style={[styles.speedText, { color: theme.text }]}>
              {SPEEDS[speedIdx]}x
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 205,
    paddingVertical: 2,
  },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  centerCol: {
    flex: 1,
    gap: 4,
  },
  trackWrap: {
    paddingVertical: 6,
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 2,
  },
  bottomMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  durText: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  speedPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  speedText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  errorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  errorText: {
    fontSize: 12,
  },
  retryLink: {
    fontSize: 12,
    fontWeight: "700",
  },
});
