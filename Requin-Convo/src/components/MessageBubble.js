import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { formatMessagePreview, formatMessageTime, toId } from "../utils/format";
import Avatar from "./Avatar";
import FileMessage from "./FileMessage";
import VoiceMessage from "./VoiceMessage";
import FeedbackMessage from "./FeedbackMessage";
import CallMessage from "./CallMessage";
import RichText from "./RichText";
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
  bubbleOutColor = "",
  bubbleOutTextColor = "",
  onReact,
  onCallAgain,
  onPressInfo,
  onPressSender,
}) {
  const { theme } = useTheme();
  const [expanded, setExpanded] = useState(false);

  const isRecentRealtime = useRef(
    Boolean(
      message?.date &&
        Date.now() - new Date(message.date).getTime() < 5000 &&
        !message?.fromHistory
    )
  ).current;
  const enterAnim = useRef(new Animated.Value(isRecentRealtime ? 0 : 1)).current;

  useEffect(() => {
    if (!isRecentRealtime) return;
    Animated.timing(enterAnim, {
      toValue: 1,
      duration: 150,
      useNativeDriver: true,
    }).start();
  }, [isRecentRealtime, enterAnim]);

  const enterTranslateY = enterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [8, 0],
  });

  const isSelf = Boolean(message?.fromSelf);
  const rawSenderId = toId(
    message?.sender?.id ||
      message?.sender?._id ||
      (typeof message?.sender === "string" &&
      /^[0-9a-fA-F]{24}$/.test(message.sender)
        ? message.sender
        : "") ||
      (isDm && !isSelf && /^[0-9a-fA-F]{24}$/.test(String(senderKey || ""))
        ? senderKey
        : "")
  );
  const canOpenSenderProfile = Boolean(
    !isSelf &&
      onPressSender &&
      rawSenderId &&
      senderName &&
      String(senderName).trim().toLowerCase() !== "unknown member"
  );
  const handleSenderPress = () => {
    if (selectionMode) {
      onPress?.(message);
      return;
    }
    if (!canOpenSenderProfile) return;
    onPressSender({
      userId: rawSenderId,
      name: senderName,
      avatar: senderAvatar,
    });
  };
  const isDeleted = Boolean(message?.isDeletedForEveryone || message?.isDeleted);
  const timeText = formatMessageTime(message?.date);
  const rawUri = String(message?.localUri || message?.message || "").trim();
  const mimeLower = String(
    message?.messageDetails?.mimeType ||
      message?.messageDetails?.files?.type ||
      ""
  ).toLowerCase();
  const explicitKind = message?.messageDetails?.kind;
  const isFeedbackMessage =
    !isDeleted &&
    (message?.messageType === "feedback" ||
      Boolean(message?.feedback?.category));
  const isCallMessage =
    !isDeleted &&
    !isFeedbackMessage &&
    (message?.messageType === "call" ||
      Boolean(message?.call?.kind) ||
      (!message?.messageType &&
        (rawUri === "Voice Call" || rawUri === "Video Call")));
  const isVoiceMessage =
    !isDeleted &&
    !isFeedbackMessage &&
    !isCallMessage &&
    (explicitKind === "voice" ||
      explicitKind === "audio" ||
      mimeLower.startsWith("audio/") ||
      /\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)(\?|$)/i.test(rawUri));
  const isFileMessage =
    !isDeleted &&
    !isFeedbackMessage &&
    !isCallMessage &&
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
    const tickIcon = !isDm ? (
      <Ionicons name="checkmark" size={14} color={theme.textSecondary} />
    ) : message?.readAt ? (
      <Ionicons name="checkmark-done" size={15} color={theme.tickSeen} />
    ) : message?.deliveredAt ? (
      <Ionicons name="checkmark-done" size={15} color={theme.textSecondary} />
    ) : (
      <Ionicons name="checkmark" size={14} color={theme.textSecondary} />
    );

    if (!onPressInfo || selectionMode) return tickIcon;
    return (
      <Pressable
        onPress={() => onPressInfo(message)}
        hitSlop={8}
        accessibilityLabel="Message info"
      >
        {tickIcon}
      </Pressable>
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

  const isVisualMedia =
    isFileMessage &&
    (explicitKind === "image" ||
      explicitKind === "video" ||
      mimeLower.startsWith("image/") ||
      mimeLower.startsWith("video/") ||
      /\.(jpe?g|png|webp|gif|mp4|mov)(\?|$)/i.test(rawUri));
  const hasMediaCaption =
    isVisualMedia && Boolean(String(message?.messageDetails?.caption || "").trim());
  const isLongText =
    !isDeleted &&
    !isVoiceMessage &&
    !isFileMessage &&
    !isCallMessage &&
    !isFeedbackMessage &&
    displayText.length > 600;

  return (
    <Animated.View
      style={{
        opacity: enterAnim,
        transform: [{ translateY: enterTranslateY }],
      }}
    >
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
            <Avatar
              src={senderAvatar}
              name={senderName}
              size="sm"
              onPress={
                selectionMode || canOpenSenderProfile
                  ? handleSenderPress
                  : undefined
              }
            />
          ) : null}
        </View>
      ) : null}

      <View style={styles.bubbleCol}>
        {isCallMessage ? (
          <CallMessage
            message={message}
            timeText={timeText}
            ticksSlot={renderTicks()}
            selectionMode={selectionMode}
            onPressSelect={onPress}
            onLongPress={onLongPress}
            onCallAgain={onCallAgain}
          />
        ) : isFeedbackMessage ? (
          <FeedbackMessage
            message={message}
            isSelf={isSelf}
            isGroupOrChannel={isGroupOrChannel}
            showSenderHeader={showSenderHeader}
            senderName={senderName}
            timeText={timeText}
            ticksSlot={renderTicks()}
            selectionMode={selectionMode}
            onPressSelect={onPress}
            onLongPress={onLongPress}
            onPressQuote={onPressQuote}
            onOpenMedia={onOpenMedia}
          />
        ) : (
        <Pressable
          onPress={() => {
            if (selectionMode) onPress?.(message);
          }}
          onLongPress={() => onLongPress?.(message)}
          delayLongPress={300}
          style={({ pressed }) => [
            styles.bubble,
            isVisualMedia ? styles.mediaBubble : null,
            bubbleRadiusStyle,
            lightElevation,
            {
              backgroundColor: isSelf
                ? bubbleOutColor || theme.bubbleOut
                : theme.bubbleIn,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          {isGroupOrChannel && !isSelf && showSenderHeader ? (
            canOpenSenderProfile || selectionMode ? (
              <Pressable
                onPress={handleSenderPress}
                hitSlop={6}
                style={({ pressed }) => (pressed ? { opacity: 0.72 } : null)}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.senderName,
                    { color: getSenderColor(senderKey || senderName) },
                  ]}
                >
                  {senderName || "Unknown member"}
                </Text>
              </Pressable>
            ) : (
              <Text
                numberOfLines={1}
                style={[
                  styles.senderName,
                  { color: getSenderColor(senderKey || senderName) },
                ]}
              >
                {senderName || "Unknown member"}
              </Text>
            )
          ) : null}

          {!isDeleted && message?.forwarded ? (
            <View style={styles.forwardedRow}>
              <Ionicons
                name="arrow-redo"
                size={12}
                color={theme.textSecondary}
              />
              <Text
                style={[
                  styles.forwardedText,
                  { color: theme.textSecondary },
                ]}
              >
                Forwarded
              </Text>
            </View>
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
              senderName={senderName}
              senderAvatar={senderAvatar}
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
          ) : isDeleted ? (
            <Text
              style={[
                styles.msgText,
                styles.deletedText,
                { color: theme.textSecondary },
              ]}
            >
              {displayText}
            </Text>
          ) : (
            <View>
              <RichText
                text={displayText}
                numberOfLines={isLongText && !expanded ? 8 : undefined}
                style={[
                  styles.msgText,
                  {
                    color: isSelf
                      ? bubbleOutTextColor || theme.bubbleOutText
                      : theme.bubbleInText,
                  },
                ]}
              />
              {isLongText ? (
                <Pressable
                  onPress={() => setExpanded((v) => !v)}
                  hitSlop={6}
                  style={styles.readMoreBtn}
                >
                  <Text
                    style={[
                      styles.readMoreText,
                      { color: theme.tickSeen || theme.accent },
                    ]}
                  >
                    {expanded ? "Show less" : "Read more"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}

          <View
            style={[
              styles.metaRow,
              isVisualMedia && !hasMediaCaption
                ? styles.mediaMetaOverlay
                : hasMediaCaption
                ? styles.mediaCaptionMeta
                : null,
            ]}
          >
            {message?.status === "failed" ? (
              <Pressable onPress={() => onRetry?.(message)}>
                <Text style={[styles.retryText, { color: theme.danger }]}>
                  Tap to retry
                </Text>
              </Pressable>
            ) : null}
            <Text
              style={[
                styles.timeText,
                {
                  color:
                    isVisualMedia && !hasMediaCaption
                      ? "#FFFFFF"
                      : theme.textSecondary,
                },
              ]}
            >
              {timeText}
            </Text>
            {renderTicks()}
          </View>
        </Pressable>
        )}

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
                    borderColor: theme.chatBg,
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
    </Animated.View>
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
  mediaBubble: {
    paddingHorizontal: 3,
    paddingVertical: 3,
  },
  reactionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginTop: -6,
    paddingHorizontal: 4,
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
  forwardedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 2,
  },
  forwardedText: {
    fontSize: 11.5,
    fontStyle: "italic",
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
  mediaMetaOverlay: {
    position: "absolute",
    right: 10,
    bottom: 10,
    backgroundColor: "rgba(0,0,0,0.58)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    marginTop: 0,
  },
  mediaCaptionMeta: {
    paddingHorizontal: 8,
    paddingBottom: 4,
    marginTop: 0,
  },
  readMoreBtn: {
    marginTop: 4,
    alignSelf: "flex-start",
  },
  readMoreText: {
    fontSize: 13,
    fontWeight: "600",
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
