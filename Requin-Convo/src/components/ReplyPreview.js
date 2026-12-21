import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "../theme/theme";

export function ReplyQuoteInBubble({ replyTo, onPress }) {
  const { colors } = useTheme();
  if (!replyTo || !replyTo.messageId) return null;

  const isDeleted = replyTo.type === "deleted";
  const snippet = isDeleted
    ? "Message deleted"
    : String(replyTo.snippet || "Message").split(/\r?\n/)[0];

  return (
    <Pressable
      onPress={() => onPress?.(replyTo.messageId)}
      style={[
        styles.quoteBox,
        {
          backgroundColor: colors.panel,
          borderColor: colors.border,
          borderLeftColor: colors.accent,
        },
      ]}
    >
      <Text numberOfLines={1} style={[styles.quoteSender, { color: colors.accent }]}>
        {replyTo.senderName || "Unknown member"}
      </Text>
      <Text
        numberOfLines={1}
        style={[
          styles.quoteSnippet,
          { color: colors.muted },
          isDeleted ? styles.italic : null,
        ]}
      >
        {snippet}
      </Text>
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
          {String(replyingTo.snippet || "Message").split(/\r?\n/)[0]}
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
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: 3,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 6,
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
