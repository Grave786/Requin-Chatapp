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
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { fetchSavedItems, unsaveMessage } from "../api/saved";
import { formatChatTime, toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import Avatar from "../components/Avatar";
import RichText from "../components/RichText";
import { SkeletonList } from "../components/Skeleton";

function getConvIcon(type) {
  if (type === "channel") return "megaphone-outline";
  if (type === "group") return "people-outline";
  return "chatbubble-outline";
}

function getItemPreview(item) {
  if (item?.unavailable) {
    return { isChip: true, icon: "alert-circle-outline", label: item.message || "Message unavailable" };
  }
  if (item?.attachmentUnavailable) {
    return { isChip: true, icon: "alert-circle-outline", label: "Attachment is no longer accessible" };
  }
  if (item?.kind === "image") {
    return { isChip: true, icon: "image-outline", label: "Photo" };
  }
  if (item?.kind === "audio") {
    return { isChip: true, icon: "mic-outline", label: "Voice message" };
  }
  if (item?.kind === "pdf" || item?.kind === "file") {
    return {
      isChip: true,
      icon: "document-text-outline",
      label: item?.messageDetails?.fileName || "Attachment",
    };
  }
  return { isChip: false, label: String(item?.message || "").trim() };
}

export default function SavedScreen({ navigation }) {
  const { theme } = useTheme();
  const { showAlert, confirm } = useAlert();
  const insets = useSafeAreaInsets();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const loadSaved = useCallback(async ({ pageNum = 1, append = false, isRefresh = false } = {}) => {
    if (isRefresh) setRefreshing(true);
    else if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");

    try {
      const res = await fetchSavedItems({ page: pageNum, limit: 20 });
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      setHasMore(res.hasMore);
      setPage(pageNum);
    } catch (err) {
      setError(getFriendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadSaved({ pageNum: 1 });
  }, [loadSaved]);

  const handleOpenChat = (item) => {
    const cid = toId(item?.conversationId);
    if (!cid) return;
    navigation.navigate("Chat", {
      conversationId: cid,
      type: item?.conversationType || "dm",
      title: item?.conversationName || "Chat",
    });
  };

  const handleUnsave = async (item) => {
    const mid = toId(item?.messageId);
    if (!mid) return;
    const ok = await confirm({
      title: "Remove saved message?",
      message: "This will remove the message from your Saved list.",
      confirmText: "Remove",
      destructive: true,
    });
    if (!ok) return;

    const prev = items;
    setItems((curr) => curr.filter((x) => toId(x.messageId) !== mid));
    try {
      await unsaveMessage(mid);
    } catch (err) {
      setItems(prev);
      showAlert({
        type: "danger",
        title: "Remove failed",
        message: getFriendlyError(err),
      });
    }
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.background, paddingBottom: insets.bottom },
      ]}
    >
      <ScreenHeader title="Saved messages" onBack={() => navigation.goBack()} />

      {loading && items.length === 0 ? (
        <SkeletonList count={6} />
      ) : error && items.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={38} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          <Pressable
            onPress={() => loadSaved({ pageNum: 1 })}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, idx) => toId(item?._id || item?.messageId) || String(idx)}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadSaved({ pageNum: 1, isRefresh: true })}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          onEndReached={() => {
            if (hasMore && !loadingMore && !loading) {
              loadSaved({ pageNum: page + 1, append: true });
            }
          }}
          onEndReachedThreshold={0.3}
          contentContainerStyle={[
            styles.listContent,
            items.length === 0 ? styles.emptyContainer : null,
          ]}
          ListEmptyComponent={
            <View style={styles.center}>
              <View
                style={[
                  styles.emptyIconWrap,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Ionicons name="bookmark-outline" size={34} color={theme.primary} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No saved messages
              </Text>
              <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
                Bookmarked messages and files will appear here.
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
            const senderName = String(item?.senderName || "").trim() || "Unknown member";
            const preview = getItemPreview(item);
            const timeText = formatChatTime(item?.savedAt || item?.originalDate);

            return (
              <Pressable
                onPress={() => handleOpenChat(item)}
                onLongPress={() => handleUnsave(item)}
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
                      name={getConvIcon(item?.conversationType)}
                      size={13}
                      color={theme.primary}
                    />
                    <Text
                      numberOfLines={1}
                      style={[styles.convName, { color: theme.primary }]}
                    >
                      {item?.conversationName || "Conversation"}
                    </Text>
                  </View>
                  <View style={styles.topRight}>
                    <Text style={[styles.timeText, { color: theme.textSecondary }]}>
                      {timeText}
                    </Text>
                    <Pressable
                      onPress={() => handleUnsave(item)}
                      hitSlop={8}
                      accessibilityLabel="Remove saved item"
                    >
                      <Ionicons name="bookmark" size={18} color={theme.primary} />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.cardBody}>
                  <Avatar src={item?.senderAvatar} name={senderName} size="sm" />
                  <View style={styles.bodyContent}>
                    <Text
                      numberOfLines={1}
                      style={[styles.senderName, { color: theme.text }]}
                    >
                      {senderName}
                    </Text>
                    {preview.isChip ? (
                      <View
                        style={[
                          styles.fileChip,
                          {
                            backgroundColor: theme.surfaceAlt,
                            borderColor: theme.border,
                          },
                        ]}
                      >
                        <Ionicons
                          name={preview.icon}
                          size={15}
                          color={theme.primary}
                        />
                        <Text
                          numberOfLines={1}
                          style={[styles.fileChipText, { color: theme.text }]}
                        >
                          {preview.label}
                        </Text>
                      </View>
                    ) : (
                      <RichText
                        text={preview.label}
                        numberOfLines={3}
                        style={[styles.snippet, { color: theme.textSecondary }]}
                      />
                    )}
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
  topRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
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
  fileChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: "100%",
  },
  fileChipText: {
    fontSize: 12,
    fontWeight: "500",
  },
});
