import React, { useEffect } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import Avatar from "./Avatar";

export default function IncomingGroupCallModal({
  visible = false,
  groupName = "Group",
  starterName = "Someone",
  callType = "voice",
  timeoutMs = 45000,
  onJoin,
  onDecline,
  onTimeout,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();

  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => {
      onTimeout?.();
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [visible, timeoutMs, onTimeout]);

  if (!visible) return null;

  const isVideo = callType === "video";
  const subtitle = `${starterName} is calling the group (${isVideo ? "video" : "voice"})`;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDecline}
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.background,
            paddingTop: Math.max(insets.top, 24) + 24,
            paddingBottom: Math.max(insets.bottom, 24) + 28,
          },
        ]}
      >
        <View style={styles.topInfo}>
          <View
            style={[
              styles.avatarRing,
              {
                borderColor: theme.accentSoft,
                backgroundColor: theme.surfaceAlt,
              },
            ]}
          >
            <Avatar src="" name={groupName} size={112} type="group" />
          </View>

          <Text numberOfLines={2} style={[styles.groupName, { color: theme.text }]}>
            {groupName}
          </Text>
          <View style={styles.subtitleRow}>
            <Ionicons
              name={isVideo ? "videocam" : "call-outline"}
              size={16}
              color={theme.textSecondary}
            />
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {subtitle}
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <View style={styles.actionCol}>
            <Pressable
              onPress={onDecline}
              style={({ pressed }) => [
                styles.roundBtn,
                { backgroundColor: theme.danger, opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityLabel="Decline group call"
            >
              <Ionicons
                name="call-outline"
                size={30}
                color="#FFFFFF"
                style={{ transform: [{ rotate: "135deg" }] }}
              />
            </Pressable>
            <Text style={[styles.actionLabel, { color: theme.textSecondary }]}>
              Decline
            </Text>
          </View>

          <View style={styles.actionCol}>
            <Pressable
              onPress={onJoin}
              style={({ pressed }) => [
                styles.roundBtn,
                { backgroundColor: theme.success, opacity: pressed ? 0.85 : 1 },
              ]}
              accessibilityLabel="Join group call"
            >
              <Ionicons
                name={isVideo ? "videocam" : "call"}
                size={28}
                color="#FFFFFF"
              />
            </Pressable>
            <Text style={[styles.actionLabel, { color: theme.textSecondary }]}>
              Join
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  topInfo: {
    alignItems: "center",
    gap: 12,
    marginTop: 24,
  },
  avatarRing: {
    padding: 6,
    borderRadius: 64,
    borderWidth: 3,
    marginBottom: 8,
  },
  groupName: {
    fontSize: 24,
    fontWeight: "700",
    textAlign: "center",
  },
  subtitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  subtitle: {
    fontSize: 15,
    fontWeight: "500",
    textAlign: "center",
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 64,
  },
  actionCol: {
    alignItems: "center",
    gap: 8,
  },
  roundBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
});
