import React, { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import {
  formatCallDuration,
  formatCallTime,
  resolveSenderName,
  toId,
} from "../utils/format";
import Avatar from "./Avatar";

export function getCallStatusMeta(item) {
  const status = String(item?.status || "").toLowerCase();
  const direction = item?.direction === "outgoing" ? "outgoing" : "incoming";
  const isMissedIncoming = direction === "incoming" && status === "missed";
  const isRed =
    status === "missed" || status === "declined" || status === "failed";

  let label = "";
  if (status === "completed") {
    label = formatCallDuration(item?.durationSec || 0);
  } else if (status === "missed") {
    label = direction === "incoming" ? "Missed" : "No answer";
  } else if (status === "declined") {
    label = "Declined";
  } else if (status === "cancelled") {
    label = "Cancelled";
  } else if (status === "failed") {
    label = "Failed";
  } else if (status === "ringing") {
    label = "Calling";
  } else if (status) {
    label = status.charAt(0).toUpperCase() + status.slice(1);
  } else {
    label = "Call";
  }

  return {
    arrowIcon: direction === "outgoing" ? "arrow-up-outline" : "arrow-down-outline",
    isMissedIncoming,
    isRed,
    label,
  };
}

export function getCallDisplayMeta(item) {
  const isGroup = item?.conversationType === "group";
  if (isGroup) {
    return {
      isGroup: true,
      conversationId: toId(item?.conversationId || item?.group?.id),
      displayName: String(item?.group?.name || "").trim() || "Group",
      avatar: "",
      peerId: "",
    };
  }
  const peer = item?.peer || {};
  const peerId = toId(peer.id || item?.conversationId);
  return {
    isGroup: false,
    conversationId: peerId,
    displayName: resolveSenderName(peer.name),
    avatar: String(peer.avatar || ""),
    peerId,
  };
}

function CallLogItem({ item, onPress, onActionPress }) {
  const { theme } = useTheme();
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  const { isGroup, displayName, avatar } = getCallDisplayMeta(item);
  const { arrowIcon, isMissedIncoming, isRed, label } = getCallStatusMeta(item);
  const count = Number(item?.count || 1);
  const timeText = formatCallTime(item?.createdAt);
  const isVideo = item?.callType === "video";
  const arrowColor = isRed
    ? theme.danger
    : item?.status === "completed"
    ? theme.success
    : theme.textSecondary;

  return (
    <Animated.View style={{ backgroundColor: theme.surface, opacity: fadeAnim }}>
      <Pressable
        onPress={() => onPress?.(item)}
        android_ripple={{ color: theme.ripple }}
        style={({ pressed }) => [
          styles.row,
          pressed ? { backgroundColor: theme.surfaceAlt } : null,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${displayName}, ${label}`}
      >
        <Avatar
          src={avatar}
          name={displayName}
          size="lg"
          type={isGroup ? "group" : "dm"}
        />

        <View style={styles.body}>
          <View style={styles.nameRow}>
            <Text
              numberOfLines={1}
              style={[
                styles.name,
                { color: isMissedIncoming ? theme.danger : theme.text },
              ]}
            >
              {displayName}
              {count > 1 ? ` (${count})` : ""}
            </Text>
          </View>

          <View style={styles.metaRow}>
            <Ionicons name={arrowIcon} size={14} color={arrowColor} />
            <Text
              numberOfLines={1}
              style={[styles.metaText, { color: theme.textSecondary }]}
            >
              {timeText ? `${timeText} · ${label}` : label}
            </Text>
          </View>
        </View>

        <Pressable
          onPress={() => onActionPress?.(item)}
          hitSlop={8}
          android_ripple={{ color: theme.ripple, borderless: true }}
          style={({ pressed }) => [
            styles.actionBtn,
            { opacity: pressed ? 0.6 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            isVideo ? `Video call ${displayName}` : `Voice call ${displayName}`
          }
        >
          <Ionicons
            name={isVideo ? "videocam-outline" : "call-outline"}
            size={22}
            color={theme.primary}
          />
        </Pressable>
      </Pressable>

      <View style={[styles.divider, { backgroundColor: theme.border }]} />
    </Animated.View>
  );
}

export default React.memo(CallLogItem);

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 76,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  body: {
    flex: 1,
    minWidth: 0,
    justifyContent: "center",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  name: {
    fontSize: 16,
    fontWeight: "700",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },
  metaText: {
    fontSize: 13.5,
    flexShrink: 1,
  },
  actionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 92,
  },
});
