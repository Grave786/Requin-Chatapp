import React from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { formatFullDateTime, formatMessagePreview } from "../utils/format";
import { stripRichText } from "../utils/richText";
import Avatar from "./Avatar";

export default function MessageInfoSheet({
  visible = false,
  message = null,
  isDm = true,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();

  if (!visible || !message) return null;

  const previewText = stripRichText(
    formatMessagePreview(
      message?.message,
      message?.messageDetails,
      message?.messageType
    ) || String(message?.message || "")
  );

  const sentTime = message?.date || message?.createdAt || null;
  const deliveredTime = message?.deliveredAt || null;
  const readTime = message?.readAt || null;

  const deliveredList = Array.isArray(message?.deliveredTo)
    ? message.deliveredTo
    : null;
  const readList = Array.isArray(message?.readBy) ? message.readBy : null;
  const hasGroupReceipts = Boolean(
    !isDm && ((deliveredList && deliveredList.length > 0) || (readList && readList.length > 0))
  );

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0);

  return (
    <Modal
      visible={visible}
      transparent={false}
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.screen,
          {
            backgroundColor: theme.background,
            paddingBottom: Math.max(insets.bottom, 12),
          },
        ]}
      >
        <View
          style={[
            styles.header,
            {
              paddingTop: topPad + 6,
              backgroundColor: theme.surface,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <Pressable
            onPress={onClose}
            hitSlop={10}
            style={styles.backBtn}
            accessibilityLabel="Back to chat"
          >
            <Ionicons name="arrow-back" size={24} color={theme.text} />
          </Pressable>
          <Text style={[styles.heading, { color: theme.text }]}>
            Message info
          </Text>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          bounces={false}
        >
          {previewText ? (
            <View
              style={[
                styles.previewBox,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text
                numberOfLines={4}
                style={[styles.previewText, { color: theme.text }]}
              >
                {previewText}
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View
              style={[
                styles.row,
                { borderBottomColor: theme.border },
              ]}
            >
              <Ionicons
                name="checkmark"
                size={18}
                color={theme.textSecondary}
              />
              <Text style={[styles.rowLabel, { color: theme.text }]}>Sent</Text>
              <Text style={[styles.rowValue, { color: theme.textSecondary }]}>
                {sentTime ? formatFullDateTime(sentTime) : "-"}
              </Text>
            </View>

            {isDm ? (
              <>
                <View
                  style={[
                    styles.row,
                    { borderBottomColor: theme.border },
                  ]}
                >
                  <Ionicons
                    name="checkmark-done"
                    size={18}
                    color={theme.textSecondary}
                  />
                  <Text style={[styles.rowLabel, { color: theme.text }]}>
                    Delivered
                  </Text>
                  <Text
                    style={[styles.rowValue, { color: theme.textSecondary }]}
                  >
                    {deliveredTime
                      ? formatFullDateTime(deliveredTime)
                      : "Not delivered yet"}
                  </Text>
                </View>

                <View style={[styles.row, { borderBottomWidth: 0 }]}>
                  <Ionicons
                    name="checkmark-done"
                    size={18}
                    color={readTime ? theme.tickSeen : theme.textSecondary}
                  />
                  <Text style={[styles.rowLabel, { color: theme.text }]}>
                    Seen
                  </Text>
                  <Text
                    style={[styles.rowValue, { color: theme.textSecondary }]}
                  >
                    {readTime
                      ? formatFullDateTime(readTime)
                      : "Not seen yet"}
                  </Text>
                </View>
              </>
            ) : hasGroupReceipts ? (
              <>
                {readList && readList.length > 0 ? (
                  <View style={styles.groupSection}>
                    <Text
                      style={[
                        styles.groupHeading,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Seen by
                    </Text>
                    {readList.map((r, idx) => (
                      <View key={`read-${idx}`} style={styles.memberRow}>
                        <Avatar
                          src={r?.avatar || r?.profilePicture || ""}
                          name={r?.name || r?.username || "Member"}
                          size="sm"
                        />
                        <Text
                          numberOfLines={1}
                          style={[styles.memberName, { color: theme.text }]}
                        >
                          {r?.name || r?.username || "Member"}
                        </Text>
                        <Text
                          style={[
                            styles.memberTime,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {r?.at ? formatFullDateTime(r.at) : "-"}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {deliveredList && deliveredList.length > 0 ? (
                  <View style={styles.groupSection}>
                    <Text
                      style={[
                        styles.groupHeading,
                        { color: theme.textSecondary },
                      ]}
                    >
                      Delivered to
                    </Text>
                    {deliveredList.map((r, idx) => (
                      <View key={`del-${idx}`} style={styles.memberRow}>
                        <Avatar
                          src={r?.avatar || r?.profilePicture || ""}
                          name={r?.name || r?.username || "Member"}
                          size="sm"
                        />
                        <Text
                          numberOfLines={1}
                          style={[styles.memberName, { color: theme.text }]}
                        >
                          {r?.name || r?.username || "Member"}
                        </Text>
                        <Text
                          style={[
                            styles.memberTime,
                            { color: theme.textSecondary },
                          ]}
                        >
                          {r?.at ? formatFullDateTime(r.at) : "-"}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </>
            ) : (
              <Text style={[styles.groupNote, { color: theme.textSecondary }]}>
                Receipts are available in direct chats
              </Text>
            )}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  heading: {
    fontSize: 18,
    fontWeight: "700",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  previewBox: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  previewText: {
    fontSize: 14,
    lineHeight: 20,
  },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: {
    fontSize: 14.5,
    fontWeight: "600",
    flex: 1,
  },
  rowValue: {
    fontSize: 13,
    fontVariant: ["tabular-nums"],
  },
  groupSection: {
    marginTop: 10,
    gap: 8,
  },
  groupHeading: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
  },
  memberName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "500",
  },
  memberTime: {
    fontSize: 12,
  },
  groupNote: {
    fontSize: 13,
    paddingVertical: 14,
    textAlign: "center",
  },
});
