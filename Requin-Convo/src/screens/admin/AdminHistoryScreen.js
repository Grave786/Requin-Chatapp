import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../theme/theme";
import { useAlert } from "../../components/AppAlert";
import { getFriendlyError } from "../../api/client";
import {
  ADMIN_CONVO_PAGE_SIZE,
  fetchAdminConversations,
} from "../../api/admin";
import { getCache, setCache } from "../../utils/cache";
import { formatChatTime } from "../../utils/format";
import ScreenHeader from "../../components/ScreenHeader";
import Avatar from "../../components/Avatar";
import { SkeletonList } from "../../components/Skeleton";

const ROW_HEIGHT = 72;

const ConversationRow = React.memo(function ConversationRow({
  item,
  theme,
  onSelect,
}) {
  const title = String(item?.title || "").trim() || "Unknown member";
  const sub =
    item?.type === "group"
      ? `${item?.memberCount || 0} members`
      : item?.preview || `${item?.messageCount || 0} messages`;

  return (
    <View style={{ backgroundColor: theme.background }}>
      <Pressable
        onPress={() => onSelect?.(item)}
        android_ripple={{ color: theme.surfaceAlt }}
        style={({ pressed }) => [
          styles.convoRow,
          { backgroundColor: pressed ? theme.surfaceAlt : theme.background },
        ]}
      >
        <Avatar src={item?.avatars?.[0] || ""} name={title} size="md" />
        <View style={styles.convoBody}>
          <View style={styles.convoTop}>
            <Text
              numberOfLines={1}
              style={[styles.convoTitle, { color: theme.text }]}
            >
              {title}
            </Text>
            <Text style={[styles.convoTime, { color: theme.textSecondary }]}>
              {formatChatTime(item?.lastMessageAt)}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[styles.convoSub, { color: theme.textSecondary }]}
          >
            {sub}
          </Text>
        </View>
      </Pressable>
      <View style={[styles.divider, { backgroundColor: theme.border }]} />
    </View>
  );
});

export default function AdminHistoryScreen({ navigation }) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const [chatType, setChatType] = useState("direct");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [conversations, setConversations] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const abortRef = useRef(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed.length === 1) return undefined;
    const t = setTimeout(() => {
      setDebouncedSearch(trimmed);
    }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadConversations = useCallback(
    async ({ pageNum = 1, append = false, isRefresh = false } = {}) => {
      if (!append) abortRef.current?.abort();
      const controller = new AbortController();
      if (!append) abortRef.current = controller;
      const reqId = ++reqIdRef.current;

      const cacheKey = `admin:history:${chatType}:${debouncedSearch}:${pageNum}`;
      const cached = !append && !isRefresh ? getCache(cacheKey) : null;
      if (cached && Array.isArray(cached.data)) {
        setConversations(cached.data);
        setTotalPages(cached.totalPages || 1);
        setPage(pageNum);
        setLoading(false);
      } else if (isRefresh) {
        setRefreshing(true);
      } else if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const res = await fetchAdminConversations({
          type: chatType,
          page: pageNum,
          limit: ADMIN_CONVO_PAGE_SIZE,
          search: debouncedSearch,
          signal: controller.signal,
        });
        if (reqId !== reqIdRef.current) return;
        setCache(cacheKey, res, 60000);
        setConversations((prev) =>
          append ? [...prev, ...res.data] : res.data
        );
        setTotalPages(res.totalPages);
        setPage(pageNum);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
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
        if (!cached) {
          setError(getFriendlyError(err));
        }
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [chatType, debouncedSearch, navigation, showAlert]
  );

  useEffect(() => {
    loadConversations({ pageNum: 1 });
    return () => abortRef.current?.abort();
  }, [loadConversations]);

  const handleSelectConvo = useCallback(
    (item) => {
      navigation.navigate("AdminConversation", { convo: item });
    },
    [navigation]
  );

  const renderItem = useCallback(
    ({ item }) => (
      <ConversationRow item={item} theme={theme} onSelect={handleSelectConvo} />
    ),
    [theme, handleSelectConvo]
  );

  const keyExtractor = useCallback(
    (item, idx) => String(item?.id || idx),
    []
  );

  const getItemLayout = useCallback(
    (_, index) => ({
      length: ROW_HEIGHT,
      offset: ROW_HEIGHT * index,
      index,
    }),
    []
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.background, paddingBottom: insets.bottom },
      ]}
    >
      <ScreenHeader
        title="Chat history"
        subtitle="Read-only"
        onBack={() => navigation.goBack()}
      />

      <View
        style={[
          styles.controls,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
        <View
          style={[
            styles.tabsRow,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          {[
            { id: "direct", label: "Direct" },
            { id: "group", label: "Group" },
          ].map((tab) => {
            const active = chatType === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => {
                  if (chatType !== tab.id) {
                    setConversations([]);
                    setChatType(tab.id);
                  }
                }}
                style={[
                  styles.tabBtn,
                  active ? { backgroundColor: theme.surface } : null,
                ]}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? theme.primary : theme.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View
          style={[
            styles.searchPill,
            { backgroundColor: theme.composerInput, borderColor: theme.border },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={theme.textSecondary} />
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder={`Search ${chatType === "direct" ? "direct" : "group"} chats...`}
            placeholderTextColor={theme.textSecondary}
            autoCorrect={false}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {searchInput.length > 0 ? (
            <Pressable onPress={() => setSearchInput("")} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {loading && conversations.length === 0 ? (
        <SkeletonList count={8} />
      ) : error && conversations.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={38} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          <Pressable
            onPress={() => loadConversations({ pageNum: 1 })}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          getItemLayout={getItemLayout}
          initialNumToRender={10}
          windowSize={7}
          removeClippedSubviews
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadConversations({ pageNum: 1, isRefresh: true })}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          onEndReached={() => {
            if (page < totalPages && !loadingMore && !loading) {
              loadConversations({ pageNum: page + 1, append: true });
            }
          }}
          onEndReachedThreshold={0.5}
          contentContainerStyle={
            conversations.length === 0 ? styles.emptyContainer : null
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons
                name={
                  chatType === "direct"
                    ? "chatbubbles-outline"
                    : "people-outline"
                }
                size={40}
                color={theme.textSecondary}
              />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No {chatType} conversations
              </Text>
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={theme.primary} />
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  controls: {
    padding: 12,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabsRow: {
    flexDirection: "row",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: "center",
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  searchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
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
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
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
  convoRow: {
    height: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
  },
  convoBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  convoTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  convoTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
  },
  convoTime: {
    fontSize: 11,
  },
  convoSub: {
    fontSize: 12.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 72,
  },
});
