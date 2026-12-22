import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  PanResponder,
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
import Avatar from "./Avatar";

const SPEEDS = [1, 1.5, 2];
const BAR_COUNT = 32;
const KNOB_SIZE = 10;
let activePauseOther = null;

function formatSecs(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function generateWaveform(seedStr) {
  const str = String(seedStr || "voice-msg");
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    hash ^= i + 1;
    hash = Math.imul(hash, 16777619);
    const norm = ((hash >>> 0) % 1000) / 1000;
    const h = Math.round(6 + norm * 18); // 6..24
    bars.push(h);
  }
  return bars;
}

export default function VoiceMessage({
  message,
  isSelf = false,
  senderName = "",
  senderAvatar = "",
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
  const seedKey =
    message?.id || message?.Id || message?._id || message?.tempId || uri;

  const bars = useMemo(() => generateWaveform(seedKey), [seedKey]);

  const player = useAudioPlayer(uri ? { uri } : null);
  const status = useAudioPlayerStatus(player);

  const [speedIdx, setSpeedIdx] = useState(0);
  const [waveWidth, setWaveWidth] = useState(140);
  const [loadError, setLoadError] = useState(false);
  const [unplayableFormat, setUnplayableFormat] = useState(false);
  const [dragRatio, setDragRatio] = useState(null);
  const pauseSelfRef = useRef(null);
  const waveWidthRef = useRef(140);
  const durationRef = useRef(0);
  const selectionModeRef = useRef(selectionMode);

  const isPlaying = Boolean(status?.playing);
  const isBuffering = Boolean(status?.isBuffering);
  const currentTime = Number(status?.currentTime || 0);
  const duration = Number(status?.duration || fallbackDuration || 0);

  waveWidthRef.current = waveWidth;
  durationRef.current = duration;
  selectionModeRef.current = selectionMode;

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

  const seekByLocationX = async (locX) => {
    const w = waveWidthRef.current;
    const dur = durationRef.current;
    if (!dur || w <= 0) return;
    const ratio = Math.max(0, Math.min(1, locX / w));
    try {
      await player.seekTo(ratio * dur);
    } catch {
      // ignore
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !selectionModeRef.current && durationRef.current > 0,
      onMoveShouldSetPanResponder: (_, gs) =>
        !selectionModeRef.current &&
        durationRef.current > 0 &&
        Math.abs(gs.dx) > Math.abs(gs.dy),
      onPanResponderGrant: (evt) => {
        const w = waveWidthRef.current;
        if (w <= 0) return;
        const x = Math.max(0, Math.min(w, evt.nativeEvent.locationX || 0));
        setDragRatio(x / w);
      },
      onPanResponderMove: (evt) => {
        const w = waveWidthRef.current;
        if (w <= 0) return;
        const x = Math.max(0, Math.min(w, evt.nativeEvent.locationX || 0));
        setDragRatio(x / w);
      },
      onPanResponderRelease: async (evt) => {
        const x = Math.max(
          0,
          Math.min(waveWidthRef.current, evt.nativeEvent.locationX || 0)
        );
        setDragRatio(null);
        await seekByLocationX(x);
      },
      onPanResponderTerminate: () => {
        setDragRatio(null);
      },
    })
  ).current;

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
      setUnplayableFormat(true);
      setLoadError(true);
      return;
    }

    try {
      setLoadError(false);
      setUnplayableFormat(false);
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
    } catch (err) {
      const msgStr = String(err?.message || "").toLowerCase();
      if (msgStr.includes("format") || msgStr.includes("unsupported")) {
        setUnplayableFormat(true);
      }
      setLoadError(true);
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

  const liveRatio =
    duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const ratio = dragRatio !== null ? dragRatio : liveRatio;
  const isMidWay =
    duration > 0 && currentTime > 0.05 && currentTime < duration - 0.15;
  const showSpeedChip = isPlaying || isMidWay;
  const displaySecs =
    isPlaying || isMidWay
      ? Math.max(0, duration - currentTime)
      : duration;

  const textColor = isSelf ? theme.bubbleOutText : theme.bubbleInText;
  const playedColor = isSelf ? theme.tickSeen : theme.accent;
  const playedBarCount = Math.round(ratio * BAR_COUNT);
  const knobLeft = Math.max(
    0,
    Math.min(Math.max(0, waveWidth - KNOB_SIZE), ratio * waveWidth - KNOB_SIZE / 2)
  );

  if (loadError) {
    return (
      <Pressable onPress={handleTogglePlay} style={styles.errorRow}>
        <Ionicons name="warning-outline" size={18} color={theme.danger} />
        <Text style={[styles.errorText, { color: textColor }]}>
          {unplayableFormat
            ? "Cannot play this voice message"
            : "Tap to retry"}
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.wrap}>
      {!isSelf ? (
        <View style={styles.avatarWrap}>
          <Avatar src={senderAvatar} name={senderName || "User"} size="sm" />
          <View
            style={[
              styles.micBadge,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Ionicons name="mic" size={10} color={theme.accent} />
          </View>
        </View>
      ) : null}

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
          <Ionicons name="warning-outline" size={20} color="#FFFFFF" />
        </Pressable>
      ) : (
        <Pressable
          onPress={handleTogglePlay}
          style={[
            styles.playBtn,
            { backgroundColor: isSelf ? theme.primary : theme.accent },
          ]}
          hitSlop={6}
          accessibilityLabel={
            isPlaying ? "Pause voice message" : "Play voice message"
          }
        >
          {isBuffering ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons
              name={isPlaying ? "pause" : "play"}
              size={19}
              color="#FFFFFF"
              style={isPlaying ? null : { marginLeft: 2 }}
            />
          )}
        </Pressable>
      )}

      <View style={styles.centerCol}>
        <View
          onLayout={(e) => setWaveWidth(e.nativeEvent.layout.width)}
          style={styles.waveTouchArea}
          {...panResponder.panHandlers}
        >
          <View style={styles.barsRow}>
            {bars.map((h, idx) => {
              const isPlayed = idx < playedBarCount;
              return (
                <View
                  key={idx}
                  style={[
                    styles.bar,
                    {
                      height: h,
                      backgroundColor: isPlayed
                        ? playedColor
                        : theme.textSecondary,
                      opacity: isPlayed ? 1 : 0.45,
                    },
                  ]}
                />
              );
            })}
          </View>
          <View
            pointerEvents="none"
            style={[
              styles.knob,
              {
                left: knobLeft,
                backgroundColor: playedColor,
              },
            ]}
          />
        </View>

        <View style={styles.bottomMeta}>
          <Text style={[styles.durText, { color: textColor }]}>
            {isUploading
              ? `Uploading ${progress}%`
              : isFailed
              ? "Tap to retry"
              : formatSecs(displaySecs)}
          </Text>
          {showSpeedChip ? (
            <Pressable
              onPress={handleCycleSpeed}
              style={[styles.speedPill, { backgroundColor: theme.surfaceAlt }]}
              hitSlop={6}
            >
              <Text style={[styles.speedText, { color: theme.text }]}>
                {SPEEDS[speedIdx]}x
              </Text>
            </Pressable>
          ) : null}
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
    minWidth: 240,
    paddingVertical: 2,
  },
  avatarWrap: {
    position: "relative",
    flexShrink: 0,
  },
  micBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  centerCol: {
    flex: 1,
    gap: 4,
  },
  waveTouchArea: {
    height: 28,
    justifyContent: "center",
    position: "relative",
  },
  barsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 2,
  },
  bar: {
    width: 3,
    borderRadius: 1.5,
  },
  knob: {
    position: "absolute",
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
  },
  bottomMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 18,
  },
  durText: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  speedPill: {
    paddingHorizontal: 7,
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
    minWidth: 220,
    paddingVertical: 6,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: "500",
  },
});
