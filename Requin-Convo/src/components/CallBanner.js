import React, { useEffect, useRef } from "react";
import { Animated, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

function formatTimer(seconds = 0) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function CallBanner({
  visible = false,
  callType = "voice",
  peerName = "Call",
  state = "connected",
  durationSec = 0,
  isGroup = false,
  participantCount = 0,
  onPress,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.35,
          duration: 700,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 700,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible, pulseAnim]);

  if (!visible) return null;

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 6;
  const statusLabel =
    state === "connected"
      ? formatTimer(durationSec)
      : state === "outgoing"
      ? "Calling..."
      : state === "ringing"
      ? "Ringing..."
      : state === "connecting"
      ? "Connecting..."
      : state === "ended"
      ? "Call ended"
      : "";

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.bar,
        {
          backgroundColor: theme.success,
          paddingTop: topPad,
        },
      ]}
      accessibilityLabel="Return to active call"
    >
      <View style={styles.left}>
        <Animated.View style={[styles.pulseDot, { opacity: pulseAnim }]} />
        <Ionicons
          name={callType === "video" ? "videocam" : "call"}
          size={16}
          color="#FFFFFF"
        />
        <Text numberOfLines={1} style={styles.name}>
          {isGroup
            ? `Group call - ${participantCount} ${participantCount === 1 ? "person" : "people"}`
            : peerName}
        </Text>
        {statusLabel ? (
          <Text style={styles.timer}>{statusLabel}</Text>
        ) : null}
      </View>
      <Text style={styles.returnText}>Tap to return</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  left: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FFFFFF",
  },
  name: {
    color: "#FFFFFF",
    fontSize: 13.5,
    fontWeight: "700",
    flexShrink: 1,
  },
  timer: {
    color: "rgba(255, 255, 255, 0.92)",
    fontSize: 12.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  returnText: {
    color: "rgba(255, 255, 255, 0.92)",
    fontSize: 12,
    fontWeight: "600",
    marginLeft: 8,
  },
});
