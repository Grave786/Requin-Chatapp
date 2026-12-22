import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { ReplyQuoteInBubble } from "./ReplyPreview";
import RichText from "./RichText";

function getCategoryStyle(category, isDark) {
  const key = String(category || "comments").toLowerCase();
  if (key === "bug") {
    return {
      label: "Bug",
      bg: isDark ? "rgba(239, 68, 68, 0.22)" : "rgba(220, 38, 38, 0.12)",
      text: isDark ? "#FCA5A5" : "#B91C1C",
      border: isDark ? "rgba(248, 113, 113, 0.35)" : "rgba(220, 38, 38, 0.28)",
    };
  }
  if (key === "question") {
    return {
      label: "Question",
      bg: isDark ? "rgba(245, 158, 11, 0.22)" : "rgba(217, 119, 6, 0.13)",
      text: isDark ? "#FCD34D" : "#B45309",
      border: isDark ? "rgba(251, 191, 36, 0.35)" : "rgba(217, 119, 6, 0.28)",
    };
  }
  return {
    label: "Comments",
    bg: isDark ? "rgba(59, 130, 246, 0.22)" : "rgba(37, 99, 235, 0.12)",
    text: isDark ? "#93C5FD" : "#1D4ED8",
    border: isDark ? "rgba(96, 165, 250, 0.35)" : "rgba(37, 99, 235, 0.28)",
  };
}

export default function FeedbackMessage({
  message,
  isSelf = false,
  isGroupOrChannel = false,
  showSenderHeader = false,
  senderName = "Unknown member",
  timeText = "",
  ticksSlot = null,
  selectionMode = false,
  onPressSelect,
  onLongPress,
  onPressQuote,
  onOpenMedia,
}) {
  const { theme } = useTheme();
  const isDark = theme.mode === "dark";
  const chip = getCategoryStyle(message?.feedback?.category, isDark);
  const text = String(message?.message || "");
  const attachments = Array.isArray(message?.attachments)
    ? message.attachments.filter((a) => a && a.url)
    : [];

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
          backgroundColor: theme.accentSoft,
          borderColor: theme.border,
          borderLeftColor: theme.accent,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Ionicons
            name="chatbox-ellipses-outline"
            size={15}
            color={theme.accent}
          />
          <Text style={[styles.headerTitle, { color: theme.accent }]}>
            Feedback
          </Text>
        </View>

        <View
          style={[
            styles.chip,
            { backgroundColor: chip.bg, borderColor: chip.border },
          ]}
        >
          <Text style={[styles.chipText, { color: chip.text }]}>
            {chip.label}
          </Text>
        </View>
      </View>

      {isGroupOrChannel && !isSelf && showSenderHeader ? (
        <Text
          numberOfLines={1}
          style={[styles.senderName, { color: theme.accent }]}
        >
          {senderName || "Unknown member"}
        </Text>
      ) : null}

      {message?.replyTo ? (
        <ReplyQuoteInBubble
          replyTo={message.replyTo}
          onPress={onPressQuote}
        />
      ) : null}

      {text ? (
        <RichText text={text} style={[styles.bodyText, { color: theme.text }]} />
      ) : null}

      {attachments.length > 0 ? (
        <View style={styles.thumbGrid}>
          {attachments.map((att, idx) => (
            <Pressable
              key={`${att.url}-${idx}`}
              onPress={() => {
                if (selectionMode) {
                  onPressSelect?.(message);
                  return;
                }
                onOpenMedia?.({
                  kind: "image",
                  uri: att.url,
                  title: att.fileName || `Feedback attachment ${idx + 1}`,
                });
              }}
              onLongPress={() => onLongPress?.(message)}
              delayLongPress={300}
              style={[
                styles.thumbWrap,
                {
                  borderColor: theme.border,
                  backgroundColor: theme.surfaceAlt,
                },
              ]}
            >
              <Image
                source={{ uri: att.url }}
                style={styles.thumbImg}
                resizeMode="cover"
              />
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.metaRow}>
        <Text style={[styles.timeText, { color: theme.textSecondary }]}>
          {timeText}
        </Text>
        {ticksSlot}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minWidth: 220,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerTitle: {
    fontSize: 12.5,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  senderName: {
    fontSize: 12,
    fontWeight: "700",
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 20,
  },
  thumbGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  thumbWrap: {
    width: 76,
    height: 76,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
  },
  thumbImg: {
    width: "100%",
    height: "100%",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 2,
  },
  timeText: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
});
