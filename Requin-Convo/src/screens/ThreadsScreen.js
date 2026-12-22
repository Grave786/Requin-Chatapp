import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { getFriendlyError } from "../api/client";
import { fetchMyThreads } from "../api/threads";
import { formatChatTime, formatMessagePreview, toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import Avatar from "../components/Avatar";
import RichText from "../components/RichText";
import { SkeletonList } from "../components/Skeleton";

function getConvIcon(type) {
  if (type === "channel") return "megaphone-outline";
  if (type === "group") return "people-outline";
  return "chatbubble-outline";
}

export default function ThreadsScreen({ navigation }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const loadThreads = useCallback(
    async ({ pageNum = 1, append = false, isRefresh = false } = {}) => {
      if (isRefresh) setRefreshing(true);
      else if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");

      try {
        const res = await fetchMyThreads({ page: pageNum, limit: 20 });
        setThreads((prev) => (append ? [...prev, ...res.items] : res.items));
        setHasMore(res.hasMore);
        setPage(pageNum);
      } catch (err) {
        setError(getFriendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    loadThreads({ pageNum: 1 });
  }, [loadThreads]);

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.background, paddingBottom: insets.bottom },
      ]}
    >
      <ScreenHeader title="Threads" onBack={() => navigation.goBack()} />

      {loading && threads.length === 0 ? (
        <SkeletonList count={6} />
      ) : error && threads.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={38} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          <Pressable
            onPress={() => loadThreads({ pageNum: 1 })}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={threads}
          keyExtractor={(item, idx) =>
            toId(item?.parent?.id || item?.parent?.Id || item?.parent?._id) ||
            String(idx)
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadThreads({ pageNum: 1, isRefresh: true })}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          onEndReached={() => {
            if (hasMore && !loadingMore && !loading) {
              loadThreads({ pageNum: page + 1, append: true });
            }
          }}
          onEndReachedThreshold={0.3}
          contentContainerStyle={[
            styles.listContent,
            threads.length === 0 ? styles.emptyContainer : null,
          ]}
          ListEmptyComponent={
            <View style={styles.center}>
              <View
                style={[
                  styles.emptyIconWrap,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Ionicons
                  name="chatbubbles-outline"
                  size={34}
                  color={theme.primary}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No threads yet
              </Text>
              <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
                Conversations with thread replies will appear here.
              </Text>
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={theme.accent} />
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const parent = item?.parent || {};
            const conversation = item?.conversation || {};
            const parentId = toId(parent?.id || parent?.Id || parent?._id);
            const senderName =
              String(parent?.sender?.username || parent?.sender?.name || "").trim() ||
              "Unknown member";
            const snippet =
              formatMessagePreview(
                parent?.message,
                parent?.messageDetails,
                parent?.messageType
              ) || "Attachment";
            const replyCount = Number(parent?.replyCount || 0);
            const timeText = formatChatTime(parent?.lastReplyAt || parent?.date);

            return (
              <Pressable
                onPress={() =>
                  navigation.navigate("Thread", {
                    parentId,
                    parentMessage: parent,
                    conversation,
                  })
                }
                android_ripple={{ color: theme.surfaceAlt }}
                style={({ pressed }) => [
                  styles.card,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                  pressed ? { opacity: 0.9 } : null,
                ]}
              >
                <View style={styles.cardTop}>
                  <View style={styles.convBadge}>
                    <Ionicons
                      name={getConvIcon(conversation?.type)}
                      size={13}
                      color={theme.primary}
                    />
                    <Text
                      numberOfLines={1}
                      style={[styles.convName, { color: theme.primary }]}
                    >
                      {conversation?.name || "Conversation"}
                    </Text>
                  </View>
                  <Text style={[styles.timeText, { color: theme.textSecondary }]}>
                    {timeText}
                  </Text>
                </View>

                <View style={styles.cardBody}>
                  <Avatar
                    src={parent?.sender?.profilePicture}
                    name={senderName}
                    size="sm"
                  />
                  <View style={styles.bodyContent}>
                    <Text
                      numberOfLines={1}
                      style={[styles.senderName, { color: theme.text }]}
                    >
                      {senderName}
                    </Text>
                    <RichText
                      text={snippet}
                      numberOfLines={2}
                      style={[styles.snippet, { color: theme.textSecondary }]}
                    />
                    <View style={styles.replyMeta}>
                      <Ionicons
                        name="chatbubble-ellipses-outline"
                        size={13}
                        color={theme.primary}
                      />
                      <Text style={[styles.replyCount, { color: theme.primary }]}>
                        {replyCount} {replyCount === 1 ? "reply" : "replies"}
                      </Text>
                      {parent?.lastReplySenderName ? (
                        <Text
                          numberOfLines={1}
                          style={[styles.lastSender, { color: theme.textSecondary }]}
                        >
                          · Last reply by {parent.lastReplySenderName}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  listContent: {
    padding: 12,
    gap: 10,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: "center",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  emptyHint: {
    fontSize: 13,
    textAlign: "center",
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
  footerLoader: {
    paddingVertical: 14,
  },
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 10,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  convBadge: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  convName: {
    fontSize: 12,
    fontWeight: "700",
  },
  timeText: {
    fontSize: 11,
  },
  cardBody: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  bodyContent: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  senderName: {
    fontSize: 14,
    fontWeight: "600",
  },
  snippet: {
    fontSize: 13,
    lineHeight: 18,
  },
  replyMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 2,
  },
  replyCount: {
    fontSize: 12,
    fontWeight: "600",
  },
  lastSender: {
    flex: 1,
    fontSize: 12,
  },
});
