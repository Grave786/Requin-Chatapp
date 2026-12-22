import React, { useState } from "react";
import { Modal, Pressable, StatusBar, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";

export default function SelectionBar({
  selectedCount = 0,
  singleMessage = null,
  isSaved = false,
  canCopy = false,
  canDelete = false,
  canForward = false,
  onClose,
  onReply,
  onCopy,
  onDelete,
  onForward,
  onToggleSave,
  onOpenThread,
  onInfo,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const [overflowOpen, setOverflowOpen] = useState(false);

  const paddingTop = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;
  const topOffset = paddingTop + 46;
  const isSingle = selectedCount === 1 && Boolean(singleMessage);
  const isDeleted = Boolean(
    singleMessage?.isDeletedForEveryone || singleMessage?.isDeleted
  );

  const overflowItems = isSingle && !isDeleted
    ? [
        ...(singleMessage?.fromSelf && onInfo
          ? [
              {
                key: "info",
                label: "Info",
                icon: "information-circle-outline",
                onPress: onInfo,
              },
            ]
          : []),
        {
          key: "save",
          label: isSaved ? "Unsave" : "Save",
          icon: isSaved ? "bookmark" : "bookmark-outline",
          onPress: onToggleSave,
        },
        {
          key: "thread",
          label: "Reply in thread",
          icon: "chatbubbles-outline",
          onPress: onOpenThread,
        },
      ]
    : [];

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop,
          backgroundColor: theme.header,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <View style={styles.row}>
        <View style={styles.left}>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            android_ripple={{ color: theme.surfaceAlt, borderless: true }}
            style={styles.iconBtn}
            accessibilityLabel="Exit selection"
          >
            <Ionicons name="close" size={24} color={theme.headerText} />
          </Pressable>
          <Text style={[styles.count, { color: theme.headerText }]}>
            {selectedCount}
          </Text>
        </View>

        <View style={styles.actions}>
          {isSingle && !isDeleted ? (
            <Pressable
              onPress={onReply}
              hitSlop={8}
              android_ripple={{ color: theme.surfaceAlt, borderless: true }}
              style={styles.iconBtn}
              accessibilityLabel="Reply"
            >
              <Ionicons
                name="arrow-undo-outline"
                size={21}
                color={theme.headerText}
              />
            </Pressable>
          ) : null}

          {canCopy ? (
            <Pressable
              onPress={onCopy}
              hitSlop={8}
              android_ripple={{ color: theme.surfaceAlt, borderless: true }}
              style={styles.iconBtn}
              accessibilityLabel="Copy"
            >
              <Ionicons
                name="copy-outline"
                size={20}
                color={theme.headerText}
              />
            </Pressable>
          ) : null}

          {canForward ? (
            <Pressable
              onPress={onForward}
              hitSlop={8}
              android_ripple={{ color: theme.surfaceAlt, borderless: true }}
              style={styles.iconBtn}
              accessibilityLabel="Forward"
            >
              <Ionicons
                name="arrow-redo-outline"
                size={21}
                color={theme.headerText}
              />
            </Pressable>
          ) : null}

          {canDelete ? (
            <Pressable
              onPress={onDelete}
              hitSlop={8}
              android_ripple={{ color: theme.surfaceAlt, borderless: true }}
              style={styles.iconBtn}
              accessibilityLabel="Delete"
            >
              <Ionicons
                name="trash-outline"
                size={21}
                color={theme.headerText}
              />
            </Pressable>
          ) : null}

          {overflowItems.length > 0 ? (
            <Pressable
              onPress={() => setOverflowOpen(true)}
              hitSlop={8}
              android_ripple={{ color: theme.surfaceAlt, borderless: true }}
              style={styles.iconBtn}
              accessibilityLabel="More actions"
            >
              <Ionicons
                name="ellipsis-vertical"
                size={20}
                color={theme.headerText}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      <Modal
        visible={overflowOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setOverflowOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setOverflowOpen(false)}
        >
          <Pressable
            onPress={() => {}}
            style={[
              styles.menuCard,
              {
                top: topOffset,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            {overflowItems.map((item, idx) => (
              <Pressable
                key={item.key}
                onPress={() => {
                  setOverflowOpen(false);
                  setTimeout(() => item.onPress?.(), 60);
                }}
                android_ripple={{ color: theme.surfaceAlt }}
                style={({ pressed }) => [
                  styles.menuItem,
                  idx < overflowItems.length - 1
                    ? {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.border,
                      }
                    : null,
                  pressed ? { backgroundColor: theme.surfaceAlt } : null,
                ]}
              >
                <Ionicons name={item.icon} size={18} color={theme.text} />
                <Text style={[styles.menuLabel, { color: theme.text }]}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  left: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  count: {
    fontSize: 19,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: {
    flex: 1,
  },
  menuCard: {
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
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  menuLabel: {
    fontSize: 15,
    fontWeight: "500",
  },
});
