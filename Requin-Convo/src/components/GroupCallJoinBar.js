import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

export default function GroupCallJoinBar({
  visible = false,
  type = "voice",
  participantCount = 0,
  onJoin,
}) {
  const { theme } = useTheme();
  if (!visible) return null;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.accentSoft,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <View style={styles.left}>
        <Ionicons
          name={type === "video" ? "videocam-outline" : "call-outline"}
          size={17}
          color={theme.primary}
        />
        <Text numberOfLines={1} style={[styles.text, { color: theme.text }]}>
          Call in progress{participantCount > 0 ? ` · ${participantCount}` : ""}
        </Text>
      </View>
      <Pressable
        onPress={onJoin}
        style={({ pressed }) => [
          styles.joinBtn,
          { backgroundColor: theme.success, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Text style={styles.joinText}>Join</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  left: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  text: {
    fontSize: 13,
    fontWeight: "600",
  },
  joinBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
  },
  joinText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
});
