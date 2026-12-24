import React from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { formatMessageTime } from "../utils/format";
import Avatar from "./Avatar";
import { getCallDisplayMeta, getCallStatusMeta } from "./CallLogItem";

export default function CallInfoSheet({
  visible = false,
  item = null,
  onClose,
  onMessage,
  onVoiceCall,
  onVideoCall,
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  if (!visible || !item) return null;

  const { isGroup, displayName, avatar } = getCallDisplayMeta(item);
  const calls = Array.isArray(item.calls) && item.calls.length > 0 ? item.calls : [item];
  const canOpenChat = Boolean(
    isGroup ? item?.conversationId || item?.group?.id : item?.peer?.id || item?.conversationId
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdropWrap}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: theme.border }]} />

          <View style={styles.header}>
            <Avatar
              src={avatar}
              name={displayName}
              size="lg"
              type={isGroup ? "group" : "dm"}
            />
            <View style={styles.headerText}>
              <Text
                numberOfLines={1}
                style={[styles.title, { color: theme.text }]}
              >
                {displayName}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                {isGroup ? "Group call" : "Direct call"}
                {calls.length > 1 ? ` · ${calls.length} calls` : ""}
              </Text>
            </View>
          </View>

          <View style={styles.actionsRow}>
            {canOpenChat ? (
              <Pressable
                onPress={() => onMessage?.(item)}
                style={styles.actionCol}
                accessibilityRole="button"
                accessibilityLabel="Message"
              >
                <View
                  style={[
                    styles.roundBtn,
                    {
                      backgroundColor: theme.accentSoft || theme.surfaceAlt,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="chatbubble-outline"
                    size={21}
                    color={theme.primary}
                  />
                </View>
                <Text style={[styles.actionLabel, { color: theme.text }]}>
                  Message
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => onVoiceCall?.(item)}
              style={styles.actionCol}
              accessibilityRole="button"
              accessibilityLabel="Voice call"
            >
              <View
                style={[
                  styles.roundBtn,
                  {
                    backgroundColor: theme.accentSoft || theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Ionicons name="call-outline" size={21} color={theme.primary} />
              </View>
              <Text style={[styles.actionLabel, { color: theme.text }]}>
                Voice call
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onVideoCall?.(item)}
              style={styles.actionCol}
              accessibilityRole="button"
              accessibilityLabel="Video call"
            >
              <View
                style={[
                  styles.roundBtn,
                  {
                    backgroundColor: theme.accentSoft || theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Ionicons
                  name="videocam-outline"
                  size={21}
                  color={theme.primary}
                />
              </View>
              <Text style={[styles.actionLabel, { color: theme.text }]}>
                Video call
              </Text>
            </Pressable>
          </View>

          <View
            style={[styles.sectionDivider, { backgroundColor: theme.border }]}
          />

          <ScrollView
            style={styles.list}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          >
            {calls.map((c, idx) => {
              const meta = getCallStatusMeta(c);
              const isVideo = c?.callType === "video";
              const timeStr = formatMessageTime(c?.createdAt);
              const arrowColor = meta.isRed
                ? theme.danger
                : c?.status === "completed"
                ? theme.success
                : theme.textSecondary;

              return (
                <View
                  key={String(c?.id || idx)}
                  style={[
                    styles.callEntry,
                    idx > 0
                      ? {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: theme.border,
                        }
                      : null,
                  ]}
                >
                  <Ionicons
                    name={isVideo ? "videocam-outline" : "call-outline"}
                    size={18}
                    color={theme.textSecondary}
                  />
                  <Ionicons
                    name={meta.arrowIcon}
                    size={15}
                    color={arrowColor}
                  />
                  <Text
                    style={[styles.entryTime, { color: theme.text }]}
                  >
                    {timeStr}
                  </Text>
                  <Text
                    style={[
                      styles.entryStatus,
                      {
                        color: meta.isMissedIncoming
                          ? theme.danger
                          : theme.textSecondary,
                      },
                    ]}
                  >
                    {meta.label}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdropWrap: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 10,
    maxHeight: "72%",
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 16,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 13.5,
    marginTop: 3,
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    gap: 10,
    marginBottom: 16,
  },
  actionCol: {
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minWidth: 76,
  },
  roundBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  actionLabel: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  sectionDivider: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    paddingVertical: 4,
  },
  callEntry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 11,
  },
  entryTime: {
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
  },
  entryStatus: {
    fontSize: 13.5,
    fontWeight: "600",
  },
});
