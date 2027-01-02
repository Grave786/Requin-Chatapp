import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { formatChatTime, getPreviewMeta } from "../utils/format";
import { stripRichText } from "../utils/richText";
import Avatar from "./Avatar";

function ChatListItem({
  item,
  isSelected = false,
  typingText = "",
  onPress,
  onPressIn,
  onLongPress,
}) {
  const { theme } = useTheme();
  const unread = Number(item?.unreadCount || 0);
  const hasMessage = Boolean(item?.lastMessagePreview);
  const timeText = hasMessage ? formatChatTime(item?.lastMessageAt) : "";

  const rawPreview = String(item?.lastMessagePreview || "");
  const isFeedbackPreview =
    item?.lastMessageType === "feedback" ||
    /^Feedback:\s*/i.test(rawPreview);
  const isCallPreview =
    item?.lastMessageType === "call" ||
    /^(Voice Call|Video Call|Incoming voice call|Incoming video call|Missed call)$/i.test(
      rawPreview.trim()
    );
  const previewMeta = hasMessage
    ? isCallPreview
      ? {
          icon: /video/i.test(rawPreview) ? "videocam-outline" : "call-outline",
          text: /missed/i.test(rawPreview)
            ? "Missed call"
            : /video/i.test(rawPreview)
            ? "Video call"
            : "Voice call",
        }
      : isFeedbackPreview
      ? {
          icon: "chatbox-ellipses-outline",
          text: `Feedback: ${rawPreview
            .replace(/^Feedback:\s*/i, "")
            .trim()
            .slice(0, 40)}`,
        }
      : getPreviewMeta(
          item.lastMessagePreview,
          item.lastMessageDetails,
          item.lastMessageType
        )
    : null;

  const isDeleted =
    Boolean(item?.lastMessageDeleted) ||
    rawPreview === "This message was deleted";
  const isGroupOrChannel =
    item?.type === "group" || item?.type === "channel";
  const senderPrefix = !hasMessage || isDeleted
    ? ""
    : item?.lastMessageFromSelf
    ? "You: "
    : isGroupOrChannel &&
      item?.lastMessageSenderName &&
      item.lastMessageSenderName !== "Unknown member"
    ? `${item.lastMessageSenderName}: `
    : "";

  const peopleSubtitle =
    !hasMessage && item?.type === "dm"
      ? String(
          item?.raw?.roleName ||
            item?.raw?.designation ||
            item?.raw?.hrmsRole ||
            ""
        ).trim()
      : "";

  const titleIcon =
    item?.type === "group"
      ? "people-outline"
      : item?.type === "channel"
      ? "megaphone-outline"
      : null;

  const rowBg = isSelected ? theme.accentSoft : theme.background;

  return (
    <View style={{ backgroundColor: theme.background }}>
      <Pressable
        onPress={() => onPress?.(item)}
        onPressIn={() => onPressIn?.(item)}
        onLongPress={() => onLongPress?.(item)}
        delayLongPress={300}
        android_ripple={{ color: theme.surfaceAlt }}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: pressed ? theme.surfaceAlt : rowBg,
          },
        ]}
      >
        <View style={styles.avatarWrap}>
          <Avatar
            src={item?.avatar}
            name={item?.title || "Unknown member"}
            size={52}
            type={item?.type || "dm"}
          />
          {isSelected ? (
            <View
              style={[
                styles.checkBadge,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.surface,
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle"
                size={20}
                color={theme.primary}
              />
            </View>
          ) : null}
        </View>

        <View style={styles.body}>
          <View style={styles.topLine}>
            <View style={styles.titleWrap}>
              {titleIcon ? (
                <Ionicons
                  name={titleIcon}
                  size={15}
                  color={theme.textSecondary}
                  style={styles.titleIcon}
                />
              ) : null}
              <Text
                numberOfLines={1}
                style={[styles.title, { color: theme.text }]}
              >
                {item?.title || "Unknown member"}
              </Text>
            </View>
            {timeText ? (
              <Text
                style={[
                  styles.time,
                  {
                    color: unread > 0 ? theme.primary : theme.textSecondary,
                    fontWeight: unread > 0 ? "700" : "500",
                  },
                ]}
              >
                {timeText}
              </Text>
            ) : null}
          </View>

          <View style={styles.bottomLine}>
            <View style={styles.previewWrap}>
              {typingText ? (
                <Text
                  numberOfLines={1}
                  style={[
                    styles.preview,
                    { color: theme.primary, fontWeight: "600" },
                  ]}
                >
                  {typingText}
                </Text>
              ) : (
                <>
                  {hasMessage && item?.lastMessageFromSelf ? (
                    <Ionicons
                      name={
                        item?.lastMessageRead || item?.lastMessageDelivered
                          ? "checkmark-done"
                          : "checkmark"
                      }
                      size={15}
                      color={
                        item?.lastMessageRead ? theme.tickSeen : theme.textSecondary
                      }
                      style={styles.tickIcon}
                    />
                  ) : null}
                  {previewMeta?.icon ? (
                    <Ionicons
                      name={previewMeta.icon}
                      size={14}
                      color={unread > 0 ? theme.text : theme.textSecondary}
                      style={styles.mediaIcon}
                    />
                  ) : null}
                  {hasMessage ? (
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.preview,
                        {
                          color: unread > 0 ? theme.text : theme.textSecondary,
                          fontWeight: unread > 0 ? "600" : "400",
                        },
                      ]}
                    >
                      {`${senderPrefix}${stripRichText(previewMeta?.text || "")}`}
                    </Text>
                  ) : peopleSubtitle ? (
                    <Text
                      numberOfLines={1}
                      style={[styles.peopleSub, { color: theme.textSecondary }]}
                    >
                      {peopleSubtitle}
                    </Text>
                  ) : (
                    <View style={styles.emptyPreview} />
                  )}
                </>
              )}
            </View>

            {unread > 0 ? (
              <View style={[styles.badge, { backgroundColor: theme.primary }]}>
                <Text style={styles.badgeText}>
                  {unread > 99 ? "99+" : unread}
                </Text>
              </View>
            ) : null}
            {item?.isMuted ? (
              <Ionicons
                name="volume-mute"
                size={15}
                color={theme.textSecondary}
                style={{ marginLeft: 6 }}
              />
            ) : null}
            {item?.pinned ? (
              <Ionicons
                name="pin"
                size={15}
                color={theme.textSecondary}
                style={{ marginLeft: 5, transform: [{ rotate: "30deg" }] }}
              />
            ) : null}
          </View>
        </View>
      </Pressable>
      <View
        style={[
          styles.divider,
          { backgroundColor: theme.border },
        ]}
      />
    </View>
  );
}

export default React.memo(ChatListItem);

const styles = StyleSheet.create({
  row: {
    minHeight: 78,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  avatarWrap: {
    position: "relative",
  },
  checkBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  topLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  titleWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  titleIcon: {
    marginRight: 5,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: "700",
  },
  time: {
    fontSize: 12,
  },
  bottomLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    minHeight: 22,
  },
  previewWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
  },
  tickIcon: {
    marginRight: 4,
  },
  mediaIcon: {
    marginRight: 4,
  },
  preview: {
    flex: 1,
    fontSize: 14,
  },
  peopleSub: {
    flex: 1,
    fontSize: 13,
  },
  emptyPreview: {
    height: 16,
  },
  badge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  divider: {
    height: Platform.OS === "android" ? 1 : StyleSheet.hairlineWidth,
    marginLeft: 80,
    marginRight: 12,
  },
});
