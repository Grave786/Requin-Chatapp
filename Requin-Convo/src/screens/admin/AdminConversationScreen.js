import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../theme/theme";
import { useAlert } from "../../components/AppAlert";
import { getFriendlyError } from "../../api/client";
import { fetchAdminConversationMessages } from "../../api/admin";
import { formatChatTime, formatMessagePreview, toId } from "../../utils/format";
import ScreenHeader from "../../components/ScreenHeader";
import Avatar from "../../components/Avatar";
import { SkeletonMessageList } from "../../components/Skeleton";

function formatMsgBody(m) {
  if (m?.isDeletedForEveryone || m?.isDeleted) {
    return "Message deleted by sender";
  }
  if (m?.messageType === "call" || m?.call?.kind) {
    const kind = m.call?.kind === "video" ? "Video call" : "Voice call";
    const status = m.call?.status ? ` · ${m.call.status}` : "";
    const sec = Number(m.call?.durationSec || 0);
    const dur =
      sec > 0
        ? ` (${sec >= 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${sec}s`})`
        : "";
    return `${kind}${status}${dur}`;
  }
  return (
    formatMessagePreview(m?.message, m?.messageDetails, m?.messageType) ||
    String(m?.message || "")
  );
}

export default function AdminConversationScreen({ route, navigation }) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const convo = route?.params?.convo || null;

  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [error, setError] = useState("");

  const olderInFlightRef = useRef(false);
  const abortRef = useRef(null);

  const loadInitial = useCallback(async () => {
    if (!convo) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");

    try {
      const res = await fetchAdminConversationMessages({
        convo,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setMessages(res.items);
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
    } catch (err) {
      if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
      if (err?.response?.status === 403) {
        showAlert({
          type: "danger",
          title: "Access denied",
          message: "SuperAdmin access is required.",
        });
        navigation.navigate("MainTabs");
        return;
      }
      setError(getFriendlyError(err));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [convo, navigation, showAlert]);

  useEffect(() => {
    loadInitial();
    return () => abortRef.current?.abort();
  }, [loadInitial]);

  const loadOlder = useCallback(async () => {
    if (!convo || !hasMore || olderInFlightRef.current || loading || messages.length === 0) {
      return;
    }
    const cursor = nextCursor || toId(messages[0]?.id || messages[0]);
    if (!cursor) return;

    olderInFlightRef.current = true;
    setLoadingOlder(true);
    try {
      const res = await fetchAdminConversationMessages({
        convo,
        before: cursor,
      });
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => toId(m?.id || m)));
        const older = res.items.filter((m) => !seen.has(toId(m?.id || m)));
        return [...older, ...prev];
      });
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
    } catch (err) {
      if (err?.response?.status === 403) {
        showAlert({
          type: "danger",
          title: "Access denied",
          message: "SuperAdmin access is required.",
        });
        navigation.navigate("MainTabs");
      }
    } finally {
      olderInFlightRef.current = false;
      setLoadingOlder(false);
    }
  }, [convo, hasMore, loading, messages, nextCursor, navigation, showAlert]);

  const invertedMessages = useMemo(() => [...messages].reverse(), [messages]);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.chatBg, paddingBottom: insets.bottom },
      ]}
    >
      <ScreenHeader
        title={convo?.title || "Conversation"}
        subtitle={
          convo?.type === "group"
            ? `${convo?.memberCount || 0} members`
            : "Direct conversation"
        }
        onBack={() => navigation.goBack()}
      />

      <View
        style={[
          styles.banner,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
        <Ionicons name="lock-closed-outline" size={14} color={theme.primary} />
        <Text style={[styles.bannerText, { color: theme.textSecondary }]}>
          Read-only view. Messages are not marked as read.
        </Text>
      </View>

      {loading && messages.length === 0 ? (
        <SkeletonMessageList count={7} />
      ) : error && messages.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={38} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          <Pressable
            onPress={loadInitial}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          inverted
          data={invertedMessages}
          keyExtractor={(item, idx) => toId(item?.id || item) || String(idx)}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.25}
          contentContainerStyle={styles.listContent}
          ListFooterComponent={
            loadingOlder ? (
              <View style={styles.olderLoader}>
                <ActivityIndicator size="small" color={theme.accent} />
              </View>
            ) : !hasMore && messages.length > 0 ? (
              <Text style={[styles.beginning, { color: theme.textSecondary }]}>
                Beginning of conversation
              </Text>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No messages in this conversation.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const senderName =
              String(item?.senderName || "").trim() || "Unknown member";
            const isDeleted = Boolean(
              item?.isDeletedForEveryone || item?.isDeleted
            );

            return (
              <View style={styles.msgRow}>
                <Avatar src={item?.senderAvatar} name={senderName} size="sm" />
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: theme.bubbleIn,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.bubbleHeader}>
                    <Text
                      numberOfLines={1}
                      style={[styles.senderName, { color: theme.primary }]}
                    >
                      {senderName}
                    </Text>
                    <Text style={[styles.timeText, { color: theme.textSecondary }]}>
                      {formatChatTime(item?.date)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.bodyText,
                      {
                        color: isDeleted
                          ? theme.textSecondary
                          : theme.text,
                        fontStyle: isDeleted ? "italic" : "normal",
                      },
                    ]}
                  >
                    {formatMsgBody(item)}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bannerText: {
    fontSize: 12,
    fontWeight: "500",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
  },
  errorText: {
    fontSize: 14,
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  listContent: {
    padding: 12,
    gap: 8,
  },
  olderLoader: {
    paddingVertical: 12,
  },
  beginning: {
    textAlign: "center",
    fontSize: 12,
    paddingVertical: 14,
  },
  emptyText: {
    fontSize: 14,
  },
  msgRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  bubble: {
    flex: 1,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 3,
  },
  bubbleHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  senderName: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
  },
  timeText: {
    fontSize: 10,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 20,
  },
});
