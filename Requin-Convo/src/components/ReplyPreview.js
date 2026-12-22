import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/theme";
import { stripRichText } from "../utils/richText";

const QUOTE_COLORS = [
  "#0F766E",
  "#2563EB",
  "#9333EA",
  "#D97706",
  "#DB2777",
  "#059669",
  "#4F46E5",
  "#DC2626",
];

function getQuoteSenderColor(key = "") {
  const str = String(key || "");
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return QUOTE_COLORS[Math.abs(hash) % QUOTE_COLORS.length];
}

export function ReplyQuoteInBubble({ replyTo, onPress }) {
  const { theme } = useTheme();
  if (!replyTo || !replyTo.messageId) return null;

  const isDeleted = replyTo.type === "deleted";
  const snippet = isDeleted
    ? "Message deleted"
    : stripRichText(String(replyTo.snippet || "Message"));
  const senderColor = getQuoteSenderColor(
    replyTo.senderId || replyTo.senderName || "Unknown"
  );
  const thumbUri =
    !isDeleted &&
    (replyTo.type === "image" || replyTo.type === "video") &&
    replyTo.thumbnailUrl
      ? String(replyTo.thumbnailUrl)
      : "";

  return (
    <Pressable
      onPress={() => onPress?.(replyTo.messageId)}
      style={[
        styles.quoteBox,
        {
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
          borderLeftColor: senderColor,
        },
      ]}
    >
      <View style={styles.quoteContent}>
        <Text
          numberOfLines={1}
          style={[styles.quoteSender, { color: senderColor }]}
        >
          {replyTo.senderName || "Unknown member"}
        </Text>
        <Text
          numberOfLines={2}
          style={[
            styles.quoteSnippet,
            { color: theme.textSecondary },
            isDeleted ? styles.italic : null,
          ]}
        >
          {snippet}
        </Text>
      </View>
      {thumbUri ? (
        <Image
          source={{ uri: thumbUri }}
          style={[styles.thumb, { backgroundColor: theme.border }]}
          resizeMode="cover"
        />
      ) : null}
    </Pressable>
  );
}

export function ComposerReplyBar({ replyingTo, onCancel }) {
  const { colors } = useTheme();
  if (!replyingTo) return null;

  return (
    <View
      style={[
        styles.composerBar,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderLeftColor: colors.accent,
        },
      ]}
    >
      <View style={styles.composerBody}>
        <Text numberOfLines={1} style={[styles.quoteSender, { color: colors.accent }]}>
          Replying to {replyingTo.senderName || "Unknown member"}
        </Text>
        <Text numberOfLines={1} style={[styles.quoteSnippet, { color: colors.muted }]}>
          {stripRichText(String(replyingTo.snippet || "Message").split(/\r?\n/)[0])}
        </Text>
      </View>
      <Pressable onPress={onCancel} style={styles.closeBtn}>
        <Text style={[styles.closeText, { color: colors.muted }]}>✕</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  quoteBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 6,
  },
  quoteContent: {
    flex: 1,
    minWidth: 0,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 6,
  },
  quoteSender: {
    fontSize: 11.5,
    fontWeight: "700",
    marginBottom: 1,
  },
  quoteSnippet: {
    fontSize: 12,
  },
  italic: {
    fontStyle: "italic",
  },
  composerBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 4,
    gap: 8,
  },
  composerBody: {
    flex: 1,
    minWidth: 0,
  },
  closeBtn: {
    padding: 6,
  },
  closeText: {
    fontSize: 15,
    fontWeight: "700",
  },
});
