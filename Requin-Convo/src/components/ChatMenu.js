import React from "react";
import { Modal, Pressable, StatusBar, StyleSheet, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

export default function ChatMenu({
  visible = false,
  onClose,
  onSearch,
  onChatInfo,
  onClearChat,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const topOffset = Math.max(insets.top, StatusBar.currentHeight || 0) + 56;

  const items = [
    {
      key: "search",
      label: "Search",
      icon: "search-outline",
      onPress: onSearch,
      danger: false,
    },
    {
      key: "info",
      label: "Chat info",
      icon: "information-circle-outline",
      onPress: onChatInfo,
      danger: false,
    },
    {
      key: "clear",
      label: "Clear chat",
      icon: "trash-outline",
      onPress: onClearChat,
      danger: true,
    },
  ];

  const handleSelect = (action) => {
    onClose?.();
    if (typeof action === "function") {
      setTimeout(() => {
        action();
      }, 80);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          onPress={() => {}}
          style={[
            styles.card,
            {
              top: topOffset,
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {items.map((item, idx) => {
            const color = item.danger ? theme.danger : theme.text;
            return (
              <Pressable
                key={item.key}
                onPress={() => handleSelect(item.onPress)}
                android_ripple={{ color: theme.surfaceAlt }}
                style={({ pressed }) => [
                  styles.item,
                  idx < items.length - 1
                    ? {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.border,
                      }
                    : null,
                  pressed ? { backgroundColor: theme.surfaceAlt } : null,
                ]}
              >
                <Ionicons name={item.icon} size={18} color={color} />
                <Text style={[styles.label, { color }]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
  },
  card: {
    position: "absolute",
    right: 12,
    width: 196,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    elevation: 8,
    shadowColor: "#000000",
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  label: {
    fontSize: 15,
    fontWeight: "500",
  },
});
