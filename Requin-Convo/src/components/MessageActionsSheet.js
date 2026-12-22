import React from "react";
import { Modal, Pressable, StyleSheet, Text } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTheme } from "../theme/theme";
import { useAlert } from "./AppAlert";

export const DELETE_FOR_EVERYONE_WINDOW_MS = 48 * 60 * 60 * 1000;

export default function MessageActionsSheet({
  visible,
  message,
  onClose,
  onReply,
  onDelete,
  onCopied,
}) {
  const { theme } = useTheme();
  const { showAlert, confirm } = useAlert();
  if (!visible || !message) return null;

  const isDeleted = Boolean(message.isDeletedForEveryone || message.isDeleted);
  const isSelf = Boolean(message.fromSelf);
  const rawDate = message.date || message.createdAt;
  const ageMs = rawDate
    ? Date.now() - new Date(rawDate).getTime()
    : Infinity;
  const canDeleteForEveryone =
    isSelf && !isDeleted && Number.isFinite(ageMs) && ageMs <= DELETE_FOR_EVERYONE_WINDOW_MS;
  const canCopy = !isDeleted && Boolean(String(message.message || "").trim());

  const handleCopy = async () => {
    try {
      await Clipboard.setStringAsync(String(message.message || ""));
      onCopied?.();
    } catch {
      showAlert({
        type: "danger",
        title: "Copy failed",
        message: "Could not copy text to clipboard.",
      });
    } finally {
      onClose?.();
    }
  };

  const confirmDelete = async (scope) => {
    const title =
      scope === "everyone" ? "Delete for everyone?" : "Delete for me?";
    const body =
      scope === "everyone"
        ? "This message will be deleted for all participants in this conversation."
        : "This message will be removed from your view only.";

    const ok = await confirm({
      title,
      message: body,
      confirmText: "Delete",
      destructive: true,
    });
    if (ok) {
      onClose?.();
      onDelete?.(message, scope);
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
            styles.sheet,
            { backgroundColor: theme.surface, borderColor: theme.border },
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
                { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
              ]}
            >
              <Text style={[styles.actionText, { color: theme.text }]}>
                Reply
              </Text>
            </Pressable>
          ) : null}

          {canCopy ? (
            <Pressable
              onPress={handleCopy}
              style={({ pressed }) => [
                styles.actionRow,
                { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
              ]}
            >
              <Text style={[styles.actionText, { color: theme.text }]}>
                Copy
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => confirmDelete("me")}
            style={({ pressed }) => [
              styles.actionRow,
              { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
            ]}
          >
            <Text style={[styles.actionText, { color: theme.danger }]}>
              Delete for me
            </Text>
          </Pressable>

          {canDeleteForEveryone ? (
            <Pressable
              onPress={() => confirmDelete("everyone")}
              style={({ pressed }) => [
                styles.actionRow,
                { backgroundColor: pressed ? theme.surfaceAlt : "transparent" },
              ]}
            >
              <Text style={[styles.actionText, { color: theme.danger }]}>
                Delete for everyone
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onClose}
            style={[styles.cancelRow, { borderTopColor: theme.border }]}
          >
            <Text style={[styles.cancelText, { color: theme.textSecondary }]}>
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
