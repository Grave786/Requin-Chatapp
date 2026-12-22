import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { formatMessageTime } from "../utils/format";

function formatCallDuration(seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return "";
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function CallMessage({
  message,
  timeText = "",
  ticksSlot = null,
  selectionMode = false,
  onPressSelect,
  onLongPress,
  onCallAgain,
}) {
  const { theme } = useTheme();
  const call = message?.call || null;
  const text = String(message?.message || "");
  const kind = call?.kind || (/video/i.test(text) ? "video" : "voice");
  const isVideo = kind === "video";
  const fromSelf = Boolean(message?.fromSelf);
  const status = String(call?.status || "").toLowerCase();

  const isCompleted = status === "completed";
  const isMissed = status === "missed";
  const isDeclined = status === "declined";
  const isCancelled = status === "cancelled";
  const isFailed = status === "failed";
  const displayTime = timeText || formatMessageTime(message?.date);

  let statusText = "";
  let isRed = false;

  if (isCompleted) {
    statusText = formatCallDuration(call?.durationSec) || "Answered";
  } else if (isMissed) {
    statusText = fromSelf ? "No answer" : "Missed";
    isRed = !fromSelf;
  } else if (isCancelled) {
    statusText = fromSelf ? "Cancelled" : "Missed";
    isRed = !fromSelf;
  } else if (isDeclined) {
    statusText = "Declined";
    isRed = true;
  } else if (isFailed) {
    statusText = "Failed";
    isRed = true;
  }

  const badgeBg = isCompleted
    ? "rgba(16, 185, 129, 0.16)"
    : isRed
    ? "rgba(239, 68, 68, 0.14)"
    : theme.surfaceAlt;
  const iconColor = isCompleted
    ? "#10B981"
    : isRed
    ? theme.danger
    : theme.textSecondary;
  const titleColor = isRed ? theme.danger : theme.text;

  return (
    <Pressable
      onPress={() => {
        if (selectionMode) onPressSelect?.(message);
      }}
      onLongPress={() => onLongPress?.(message)}
      delayLongPress={300}
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconBadge, { backgroundColor: badgeBg }]}>
          <Ionicons
            name={isVideo ? "videocam" : "call"}
            size={18}
            color={iconColor}
          />
        </View>

        <View style={styles.infoCol}>
          <View style={styles.titleRow}>
            <Text numberOfLines={1} style={[styles.title, { color: titleColor }]}>
              {isVideo ? "Video call" : "Voice call"}
            </Text>
            <Ionicons
              name={fromSelf ? "arrow-up" : "arrow-down"}
              size={12}
              color={isRed ? theme.danger : theme.textSecondary}
              style={{ transform: [{ rotate: "45deg" }] }}
            />
          </View>

          {statusText ? (
            <Text
              numberOfLines={1}
              style={[
                styles.statusText,
                { color: isRed ? theme.danger : theme.textSecondary },
              ]}
            >
              {statusText}
            </Text>
          ) : null}
        </View>

        <View style={styles.metaCol}>
          <View style={styles.timeRow}>
            <Text style={[styles.timeText, { color: theme.textSecondary }]}>
              {displayTime}
            </Text>
            {ticksSlot}
          </View>
        </View>
      </View>

      {onCallAgain && !selectionMode ? (
        <View style={[styles.callAgainWrap, { borderTopColor: theme.border }]}>
          <Pressable
            onPress={() => onCallAgain(kind)}
            style={({ pressed }) => [
              styles.callAgainBtn,
              {
                backgroundColor: pressed ? theme.accentSoft : theme.surfaceAlt,
                borderColor: theme.border,
              },
            ]}
          >
            <Ionicons
              name={isVideo ? "videocam-outline" : "call-outline"}
              size={14}
              color={theme.primary}
            />
            <Text style={[styles.callAgainText, { color: theme.primary }]}>
              Call again
            </Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 230,
    maxWidth: 280,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  callAgainWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  callAgainBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  title: {
    fontSize: 14,
    fontWeight: "700",
  },
  statusText: {
    fontSize: 12,
    fontWeight: "500",
  },
  metaCol: {
    alignItems: "flex-end",
    justifyContent: "flex-end",
    alignSelf: "flex-end",
  },
  timeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  timeText: {
    fontSize: 10.5,
    fontVariant: ["tabular-nums"],
  },
  callAgainBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  callAgainText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
});
