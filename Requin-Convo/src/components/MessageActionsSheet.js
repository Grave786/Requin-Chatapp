import React from "react";
import { Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTheme } from "../theme/theme";

export const DELETE_FOR_EVERYONE_WINDOW_MS = 48 * 60 * 60 * 1000;

export default function MessageActionsSheet({
  visible,
  message,
  onClose,
  onReply,
  onDelete,
  onCopied,
}) {
  const { colors } = useTheme();
  if (!visible || !message) return null;

  const isDeleted = Boolean(message.isDeletedForEveryone || message.isDeleted);
  const isSelf = Boolean(message.fromSelf);
  const ageMs = message.date
    ? Date.now() - new Date(message.date).getTime()
    : Infinity;
  const canDeleteForEveryone =
    isSelf && !isDeleted && ageMs <= DELETE_FOR_EVERYONE_WINDOW_MS;
  const canCopy = !isDeleted && Boolean(String(message.message || "").trim());

  const handleCopy = async () => {
    try {
      await Clipboard.setStringAsync(String(message.message || ""));
      onCopied?.();
    } catch {
      Alert.alert("Copy failed", "Could not copy text to clipboard.");
    } finally {
      onClose?.();
    }
  };

  const confirmDelete = (scope) => {
    const title =
      scope === "everyone" ? "Delete for everyone?" : "Delete for me?";
    const body =
      scope === "everyone"
        ? "This message will be deleted for all participants in this conversation."
        : "This message will be removed from your view only.";

    Alert.alert(title, body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          onClose?.();
          onDelete?.(message, scope);
        },
      },
    ]);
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
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {!isDeleted ? (
            <Pressable
              onPress={() => {
                onClose?.();
                onReply?.(message);
              }}
              style={({ pressed }) => [
                styles.actionRow,
                { backgroundColor: pressed ? colors.panel : "transparent" },
              ]}
            >
              <Text style={[styles.actionText, { color: colors.text }]}>
                Reply
              </Text>
            </Pressable>
          ) : null}

          {canCopy ? (
            <Pressable
              onPress={handleCopy}
              style={({ pressed }) => [
                styles.actionRow,
                { backgroundColor: pressed ? colors.panel : "transparent" },
              ]}
            >
              <Text style={[styles.actionText, { color: colors.text }]}>
                Copy
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => confirmDelete("me")}
            style={({ pressed }) => [
              styles.actionRow,
              { backgroundColor: pressed ? colors.panel : "transparent" },
            ]}
          >
            <Text style={[styles.actionText, { color: colors.danger }]}>
              Delete for me
            </Text>
          </Pressable>

          {canDeleteForEveryone ? (
            <Pressable
              onPress={() => confirmDelete("everyone")}
              style={({ pressed }) => [
                styles.actionRow,
                { backgroundColor: pressed ? colors.panel : "transparent" },
              ]}
            >
              <Text style={[styles.actionText, { color: colors.danger }]}>
                Delete for everyone
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onClose}
            style={[styles.cancelRow, { borderTopColor: colors.border }]}
          >
            <Text style={[styles.cancelText, { color: colors.muted }]}>
              Cancel
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
    padding: 12,
  },
  sheet: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  actionRow: {
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  actionText: {
    fontSize: 16,
    fontWeight: "600",
  },
  cancelRow: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  cancelText: {
    fontSize: 15,
    fontWeight: "600",
  },
});
