import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { formatMessagePreview, toId } from "../utils/format";
import Avatar from "./Avatar";
import FileMessage from "./FileMessage";
import VoiceMessage from "./VoiceMessage";
import { ReplyQuoteInBubble } from "./ReplyPreview";

const SENDER_COLORS = [
  "#0F766E",
  "#2563EB",
  "#9333EA",
  "#D97706",
  "#DB2777",
  "#059669",
  "#4F46E5",
  "#DC2626",
];

function getSenderColor(key = "") {
  const str = String(key || "");
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return SENDER_COLORS[Math.abs(hash) % SENDER_COLORS.length];
}

function formatShortTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export default function MessageBubble({
  message,
  isGroupOrChannel = false,
  isDm = true,
  showSenderHeader = false,
  showAvatar = false,
  senderKey = "",
  senderName = "Unknown member",
  senderAvatar = "",
  currentUserId = "",
  selectionMode = false,
  isSelected = false,
  onPress,
  onRetry,
  onCancelUpload,
  onOpenMedia,
  onLongPress,
  onPressQuote,
  onReact,
}) {
  const { theme } = useTheme();
  const isSelf = Boolean(message?.fromSelf);
  const isDeleted = Boolean(message?.isDeletedForEveryone || message?.isDeleted);
  const timeText = formatShortTime(message?.date);
  const rawUri = String(message?.localUri || message?.message || "").trim();
  const mimeLower = String(
    message?.messageDetails?.mimeType ||
      message?.messageDetails?.files?.type ||
      ""
  ).toLowerCase();
  const explicitKind = message?.messageDetails?.kind;
  const isVoiceMessage =
    !isDeleted &&
    (explicitKind === "voice" ||
      explicitKind === "audio" ||
      mimeLower.startsWith("audio/") ||
      /\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)(\?|$)/i.test(rawUri));
  const isFileMessage =
    !isDeleted &&
    !isVoiceMessage &&
    (Boolean(message?.localUri) || /^https?:\/\//i.test(rawUri));

  const groupedReactions = useMemo(() => {
    const raw = Array.isArray(message?.reactions) ? message.reactions : [];
    if (raw.length === 0) return [];
    const map = new Map();
    const myId = toId(currentUserId);
    for (const r of raw) {
      if (!r?.emoji) continue;
      let entry = map.get(r.emoji);
      if (!entry) {
        entry = { emoji: r.emoji, count: 0, reactedByMe: false };
        map.set(r.emoji, entry);
      }
      entry.count += 1;
      if (myId && toId(r.userId) === myId) {
        entry.reactedByMe = true;
      }
    }
    return Array.from(map.values());
  }, [message?.reactions, currentUserId]);

  const displayText = isDeleted
    ? isSelf
      ? "You deleted this message"
      : "This message was deleted"
    : formatMessagePreview(
        message?.message,
        message?.messageDetails,
        message?.messageType
      ) || String(message?.message || "");

  const renderTicks = () => {
    if (!isSelf || isDeleted) return null;
    if (message?.status === "sending") {
      return (
        <Ionicons
          name="time-outline"
          size={13}
          color={theme.textSecondary}
        />
      );
    }
    if (message?.status === "failed") {
      return (
        <Ionicons name="alert-circle" size={14} color={theme.danger} />
      );
    }
    if (!isDm) {
      return (
        <Ionicons name="checkmark" size={14} color={theme.textSecondary} />
      );
    }
    if (message?.readAt) {
      return (
        <Ionicons name="checkmark-done" size={15} color={theme.tickSeen} />
      );
    }
    if (message?.deliveredAt) {
      return (
        <Ionicons
          name="checkmark-done"
          size={15}
          color={theme.textSecondary}
        />
      );
    }
    return (
      <Ionicons name="checkmark" size={14} color={theme.textSecondary} />
    );
  };

  const bubbleRadiusStyle = isSelf
    ? {
        borderTopRightRadius: showSenderHeader ? 4 : 18,
        borderBottomRightRadius: showAvatar ? 4 : 18,
      }
    : {
        borderTopLeftRadius: showSenderHeader ? 4 : 18,
        borderBottomLeftRadius: showAvatar ? 4 : 18,
      };

  const lightElevation =
    theme.mode === "light" ? styles.lightShadow : null;

  return (
    <Pressable
      onPress={() => {
        if (selectionMode) onPress?.(message);
      }}
      onLongPress={() => onLongPress?.(message)}
      delayLongPress={300}
      style={[
        styles.row,
        isSelf ? styles.rowSelf : styles.rowOther,
        showSenderHeader ? styles.clusterGap : styles.tightGap,
        isSelected ? { backgroundColor: theme.accentSoft } : null,
      ]}
    >
      {!isSelf && isGroupOrChannel ? (
        <View style={styles.avatarCol}>
          {showAvatar ? (
            <Avatar src={senderAvatar} name={senderName} size="sm" />
          ) : null}
        </View>
      ) : null}

      <View style={styles.bubbleCol}>
        <Pressable
          onPress={() => {
            if (selectionMode) onPress?.(message);
          }}
          onLongPress={() => onLongPress?.(message)}
          delayLongPress={300}
          style={[
            styles.bubble,
            bubbleRadiusStyle,
            lightElevation,
            {
              backgroundColor: isSelf ? theme.bubbleOut : theme.bubbleIn,
            },
          ]}
        >
          {isGroupOrChannel && !isSelf && showSenderHeader ? (
            <Text
              numberOfLines={1}
              style={[
                styles.senderName,
                { color: getSenderColor(senderKey || senderName) },
              ]}
            >
              {senderName || "Unknown member"}
            </Text>
          ) : null}

          {!isDeleted && message?.replyTo ? (
            <ReplyQuoteInBubble
              replyTo={message.replyTo}
              onPress={onPressQuote}
            />
          ) : null}

          {isVoiceMessage ? (
            <VoiceMessage
              message={message}
              isSelf={isSelf}
              selectionMode={selectionMode}
              onPressSelect={onPress}
              onCancelUpload={onCancelUpload}
              onRetry={onRetry}
            />
          ) : isFileMessage ? (
            <FileMessage
              message={message}
              isSelf={isSelf}
              selectionMode={selectionMode}
              onPressSelect={onPress}
              onLongPress={onLongPress}
              onCancelUpload={onCancelUpload}
              onRetry={onRetry}
              onOpenMedia={onOpenMedia}
            />
          ) : (
            <Text
              style={[
                styles.msgText,
                {
                  color: isDeleted
                    ? theme.textSecondary
                    : isSelf
                    ? theme.bubbleOutText
                    : theme.bubbleInText,
                },
                isDeleted ? styles.deletedText : null,
              ]}
            >
              {displayText}
            </Text>
          )}

          <View style={styles.metaRow}>
            {message?.status === "failed" ? (
              <Pressable onPress={() => onRetry?.(message)}>
                <Text style={[styles.retryText, { color: theme.danger }]}>
                  Tap to retry
                </Text>
              </Pressable>
            ) : null}
            <Text style={[styles.timeText, { color: theme.textSecondary }]}>
              {timeText}
            </Text>
            {renderTicks()}
          </View>
        </Pressable>

        {!isDeleted && groupedReactions.length > 0 ? (
          <View
            style={[
              styles.reactionsRow,
              isSelf ? styles.reactionsRight : styles.reactionsLeft,
            ]}
          >
            {groupedReactions.map((r) => (
              <Pressable
                key={r.emoji}
                onPress={() => {
                  if (selectionMode) {
                    onPress?.(message);
                  } else {
                    onReact?.(message, r.emoji);
                  }
                }}
                style={[
                  styles.reactionChip,
                  {
                    backgroundColor: r.reactedByMe
                      ? theme.accentSoft
                      : theme.surface,
                    borderColor: r.reactedByMe ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={styles.reactionEmoji}>{r.emoji}</Text>
                <Text
                  style={[
                    styles.reactionCount,
                    { color: r.reactedByMe ? theme.primary : theme.text },
                  ]}
                >
                  {r.count}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
  },
  rowSelf: {
    justifyContent: "flex-end",
  },
  rowOther: {
    justifyContent: "flex-start",
  },
  clusterGap: {
    marginTop: 10,
  },
  tightGap: {
    marginTop: 2,
  },
  avatarCol: {
    width: 36,
    alignItems: "center",
    marginRight: 4,
  },
  bubbleCol: {
    maxWidth: "78%",
  },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reactionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 4,
  },
  reactionsRight: {
    justifyContent: "flex-end",
  },
  reactionsLeft: {
    justifyContent: "flex-start",
  },
  reactionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
  },
  reactionEmoji: {
    fontSize: 13,
  },
  reactionCount: {
    fontSize: 11,
    fontWeight: "600",
  },
  lightShadow: {
    elevation: 1,
    shadowColor: "#000000",
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  senderName: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 2,
  },
  msgText: {
    fontSize: 15,
    lineHeight: 21,
  },
  deletedText: {
    fontStyle: "italic",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 3,
  },
  timeText: {
    fontSize: 11,
  },
  retryText: {
    fontSize: 11,
    fontWeight: "600",
    marginRight: 2,
  },
});
