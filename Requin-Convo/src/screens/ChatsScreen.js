import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import {
  clearMultipleConversations,
  fetchConversations,
} from "../api/chats";
import { getSocket } from "../socket/socket";
import { getCache, setCache } from "../utils/cache";
import { formatMessagePreview, toId } from "../utils/format";
import ChatListItem from "../components/ChatListItem";
import ChatsMenu from "../components/ChatsMenu";
import ScreenHeader from "../components/ScreenHeader";
import { SkeletonList } from "../components/Skeleton";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "dm", label: "Direct" },
  { id: "group", label: "Groups" },
  { id: "channel", label: "Channels" },
];

export default function ChatsScreen({ navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert, confirm } = useAlert();
  const insets = useSafeAreaInsets();

  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [clearing, setClearing] = useState(false);

  const activeConvRef = useRef(null);
  const searchInputRef = useRef(null);

  const cacheKey = user?._id
    ? `chats:list:${toId(user?.orgId) || "org"}:${toId(user._id)}`
    : "";

  const loadChats = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!user?._id) return;
      const cached = !isRefresh && cacheKey ? getCache(cacheKey) : null;
      if (cached && Array.isArray(cached)) {
        setConversations(cached);
        setLoading(false);
      } else if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const list = await fetchConversations({
          userId: user._id,
          role: user.role || "user",
        });
        setConversations(list);
        if (cacheKey) setCache(cacheKey, list, 60000);
      } catch (err) {
        if (!cached) {
          setError(getFriendlyError(err));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?._id, user?.role, cacheKey]
  );

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  useEffect(() => {
    const unsub = navigation?.addListener?.("focus", () => {
      activeConvRef.current = null;
    });
    return unsub;
  }, [navigation]);

  const showFilterChips = searchFocused || search.length > 0;

  const dismissSearch = useCallback(() => {
    setSearch("");
    setActiveFilter("all");
    setSearchFocused(false);
    searchInputRef.current?.blur?.();
  }, []);

  const exitSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedKeys(new Set());
  }, []);

  useEffect(() => {
    if (!selectionMode && !showFilterChips) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (selectionMode) {
        exitSelection();
        return true;
      }
      if (showFilterChips) {
        dismissSearch();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [selectionMode, showFilterChips, exitSelection, dismissSearch]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;

    const bumpConversation = ({
      type,
      conversationId,
      senderName,
      preview,
      date,
      fromSelf = false,
    }) => {
      const cid = toId(conversationId);
      const sNameLower = String(senderName || "").trim().toLowerCase();
      setConversations((prev) => {
        const idx = prev.findIndex((item) => {
          if (type && item.type !== type) return false;
          if (cid && toId(item.conversationId) === cid) return true;
          if (type === "dm" && sNameLower) {
            return String(item.title || "").trim().toLowerCase() === sNameLower;
          }
          return false;
        });

        if (idx === -1) return prev;
        const target = prev[idx];
        const isCurrentlyOpen =
          activeConvRef.current &&
          activeConvRef.current.type === target.type &&
          toId(activeConvRef.current.conversationId) ===
            toId(target.conversationId);

        const updated = {
          ...target,
          lastMessagePreview: preview || target.lastMessagePreview,
          lastMessageFromSelf: fromSelf,
          lastMessageAt: date || new Date().toISOString(),
          unreadCount:
            fromSelf || isCurrentlyOpen ? 0 : (target.unreadCount || 0) + 1,
        };
        const next = [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
        if (cacheKey) setCache(cacheKey, next, 60000);
        return next;
      });
    };

    const onDmMsg = (p) =>
      bumpConversation({
        type: "dm",
        senderName: p?.sender,
        preview: formatMessagePreview(p?.message, p?.messageDetails),
        date: p?.date,
      });

    const onGroupMsg = (p) =>
      bumpConversation({
        type: "group",
        conversationId: p?.chatId,
        preview: formatMessagePreview(p?.message, p?.messageDetails),
        date: p?.date,
        fromSelf: user?._id && toId(p?.sender) === toId(user._id),
      });

    const onChannelMsg = (p) =>
      bumpConversation({
        type: "channel",
        conversationId: p?.channelId,
        preview: formatMessagePreview(p?.message, p?.messageDetails),
        date: p?.date,
      });

    const onNotif = (notif) => {
      if (!notif || (user?._id && toId(notif.senderId) === toId(user._id)))
        return;
      const nType =
        notif.type === "group" ||
        notif.type === "group_voice_call" ||
        notif.type === "group_video_call"
          ? "group"
          : notif.type === "channel"
          ? "channel"
          : "dm";
      bumpConversation({
        type: nType,
        conversationId: notif.conversationId,
        senderName: notif.senderName,
        preview: notif.preview || "New message",
        date: notif.createdAt,
      });
    };

    const onChatCleared = ({ conversationType, conversationId }) => {
      const cid = toId(conversationId);
      setConversations((prev) => {
        const next = prev.map((item) =>
          item.type === conversationType && toId(item.conversationId) === cid
            ? { ...item, lastMessagePreview: "", unreadCount: 0 }
            : item
        );
        if (cacheKey) setCache(cacheKey, next, 60000);
        return next;
      });
    };

    sock.on("msg-recieve", onDmMsg);
    sock.on("file-upload", onDmMsg);
    sock.on("group-msg-receive", onGroupMsg);
    sock.on("group-file-receive", onGroupMsg);
    sock.on("channel-msg-receive", onChannelMsg);
    sock.on("channel-file-receive", onChannelMsg);
    sock.on("notification:new", onNotif);
    sock.on("chat-cleared", onChatCleared);

    const localClearSub = DeviceEventEmitter.addListener(
      "rq-chat-cleared",
      onChatCleared
    );

    return () => {
      localClearSub?.remove?.();
      sock.off("msg-recieve", onDmMsg);
      sock.off("file-upload", onDmMsg);
      sock.off("group-msg-receive", onGroupMsg);
      sock.off("group-file-receive", onGroupMsg);
      sock.off("channel-msg-receive", onChannelMsg);
      sock.off("channel-file-receive", onChannelMsg);
      sock.off("notification:new", onNotif);
      sock.off("chat-cleared", onChatCleared);
    };
  }, [user?._id, cacheKey]);

  const listData = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = conversations.filter((item) => {
      if (activeFilter !== "all" && item.type !== activeFilter) return false;
      if (q && !String(item.title || "").toLowerCase().includes(q)) return false;
      return true;
    });

    if (q.length > 0) {
      return filtered;
    }

    const withActivity = [];
    const withoutActivity = [];
    for (const item of filtered) {
      if (item.lastMessagePreview || (item.unreadCount || 0) > 0) {
        withActivity.push(item);
      } else {
        withoutActivity.push(item);
      }
    }

    withActivity.sort((a, b) => {
      const rawA = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const rawB = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      const ta = Number.isFinite(rawA) ? rawA : 0;
      const tb = Number.isFinite(rawB) ? rawB : 0;
      return tb - ta;
    });

    withoutActivity.sort((a, b) =>
      String(a.title || "").localeCompare(String(b.title || ""))
    );

    if (withoutActivity.length === 0) {
      return withActivity;
    }

    return [
      ...withActivity,
      { key: "__people_header__", isSectionHeader: true, title: "PEOPLE" },
      ...withoutActivity,
    ];
  }, [conversations, activeFilter, search]);

  const toggleSelectItem = useCallback((item) => {
    if (!item?.key) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(item.key)) next.delete(item.key);
      else next.add(item.key);
      return next;
    });
  }, []);

  const handleOpenChat = useCallback(
    (item) => {
      if (selectionMode) {
        toggleSelectItem(item);
        return;
      }
      activeConvRef.current = {
        type: item.type,
        conversationId: item.conversationId,
      };
      setConversations((prev) =>
        prev.map((c) => (c.key === item.key ? { ...c, unreadCount: 0 } : c))
      );
      navigation?.navigate("Chat", {
        conversationId: item.conversationId,
        type: item.type,
        title: item.title,
        avatar: item.avatar || "",
      });
    },
    [selectionMode, toggleSelectItem, navigation]
  );

  const handleLongPressChat = useCallback((item) => {
    if (!item?.key) return;
    setSelectionMode(true);
    setSelectedKeys(new Set([item.key]));
  }, []);

  const runBulkClear = useCallback(
    async (targets) => {
      if (clearing || targets.length === 0) return;
      setClearing(true);
      try {
        const { succeededKeys, failures } = await clearMultipleConversations(
          targets,
          3
        );
        if (succeededKeys.length > 0) {
          const okSet = new Set(succeededKeys);
          setConversations((prev) => {
            const next = prev.map((c) =>
              okSet.has(c.key)
                ? { ...c, lastMessagePreview: "", unreadCount: 0 }
                : c
            );
            if (cacheKey) setCache(cacheKey, next, 60000);
            return next;
          });
        }
        exitSelection();

        if (failures.length > 0) {
          showAlert({
            type: "danger",
            title: "Some chats could not be cleared",
            message: `${failures.length} of ${targets.length} failed. ${getFriendlyError(
              failures[0].error
            )}`,
          });
        } else {
          showAlert({
            type: "success",
            title: "Chats cleared",
            message: `${succeededKeys.length} ${
              succeededKeys.length === 1 ? "chat" : "chats"
            } cleared from your view.`,
          });
        }
      } finally {
        setClearing(false);
      }
    },
    [clearing, cacheKey, exitSelection, showAlert]
  );

  const handleClearSelected = useCallback(async () => {
    const targets = conversations.filter((c) => selectedKeys.has(c.key));
    if (targets.length === 0) return;
    const count = targets.length;
    const ok = await confirm({
      title: `Clear ${count} ${count === 1 ? "chat" : "chats"}?`,
      message: "Messages will be removed only for you. Others keep their copy.",
      confirmText: "Clear",
      destructive: true,
    });
    if (ok) {
      await runBulkClear(targets);
    }
  }, [conversations, selectedKeys, confirm, runBulkClear]);

  const handleClearAllChats = useCallback(async () => {
    const targets = conversations.filter(
      (c) => Boolean(c.lastMessagePreview) || (c.unreadCount || 0) > 0
    );
    if (targets.length === 0) {
      showAlert({
        type: "info",
        title: "Nothing to clear",
        message: "You have no active chat history to clear.",
      });
      return;
    }
    const ok = await confirm({
      title: "Clear all chats?",
      message:
        "All your chat history will be removed only for you. Others keep their copy. This cannot be undone.",
      confirmText: "Clear all",
      destructive: true,
    });
    if (ok) {
      await runBulkClear(targets);
    }
  }, [conversations, confirm, showAlert, runBulkClear]);

  const selPaddingTop = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {selectionMode ? (
        <View
          style={[
            styles.selectionHeader,
            {
              paddingTop: selPaddingTop,
              backgroundColor: theme.header,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <View style={styles.selLeft}>
            <Pressable
              onPress={exitSelection}
              disabled={clearing}
              hitSlop={8}
              style={styles.selIconBtn}
              accessibilityLabel="Exit selection"
            >
              <Ionicons name="close" size={24} color={theme.headerText} />
            </Pressable>
            <Text style={[styles.selTitle, { color: theme.headerText }]}>
              {selectedKeys.size > 0
                ? `${selectedKeys.size} selected`
                : "Select chats"}
            </Text>
          </View>

          {clearing ? (
            <ActivityIndicator size="small" color={theme.headerText} />
          ) : selectedKeys.size > 0 ? (
            <Pressable
              onPress={handleClearSelected}
              hitSlop={8}
              style={styles.selClearBtn}
              accessibilityLabel="Clear selected chats"
            >
              <Ionicons
                name="trash-outline"
                size={20}
                color={theme.headerText}
              />
              <Text style={[styles.selClearText, { color: theme.headerText }]}>
                Clear
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <ScreenHeader
          title="Requin Convo"
          largeTitle
          right={[
            {
              key: "menu",
              icon: "ellipsis-vertical",
              label: "Chats menu",
              onPress: () => setMenuOpen(true),
            },
          ]}
        />
      )}

      {!selectionMode ? (
        <View
          style={[
            styles.searchSection,
            { backgroundColor: theme.background },
          ]}
        >
          <View
            style={[
              styles.searchBox,
              { backgroundColor: theme.surfaceAlt },
            ]}
          >
            {searchFocused ? (
              <Pressable
                onPress={dismissSearch}
                hitSlop={8}
                accessibilityLabel="Cancel search"
              >
                <Ionicons
                  name="arrow-back"
                  size={20}
                  color={theme.textSecondary}
                />
              </Pressable>
            ) : (
              <Ionicons
                name="search-outline"
                size={18}
                color={theme.textSecondary}
              />
            )}
            <TextInput
              ref={searchInputRef}
              value={search}
              onChangeText={setSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              placeholder="Search conversations"
              placeholderTextColor={theme.textSecondary}
              autoCorrect={false}
              style={[styles.searchInput, { color: theme.text }]}
            />
            {search.length > 0 ? (
              <Pressable
                onPress={() => setSearch("")}
                hitSlop={8}
                accessibilityLabel="Clear search"
              >
                <Ionicons
                  name="close-circle"
                  size={18}
                  color={theme.textSecondary}
                />
              </Pressable>
            ) : null}
          </View>

          {showFilterChips ? (
            <View style={styles.chipsRow}>
              {FILTERS.map((f) => {
                const active = activeFilter === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => setActiveFilter(f.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active
                          ? theme.primary
                          : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? "#FFFFFF" : theme.textSecondary },
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {loading && conversations.length === 0 ? (
        <SkeletonList count={8} />
      ) : error && conversations.length === 0 ? (
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {error}
          </Text>
          <Pressable
            onPress={() => loadChats()}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={listData}
          keyExtractor={(item) => item.key}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) =>
            item.isSectionHeader ? (
              <Text
                style={[styles.sectionHeader, { color: theme.textSecondary }]}
              >
                {item.title}
              </Text>
            ) : (
              <ChatListItem
                item={item}
                isSelected={selectionMode && selectedKeys.has(item.key)}
                onPress={handleOpenChat}
                onLongPress={handleLongPressChat}
              />
            )
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadChats({ isRefresh: true })}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View
                style={[
                  styles.emptyIconCircle,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                ]}
              >
                <Ionicons
                  name={
                    search.trim() || activeFilter !== "all"
                      ? "search-outline"
                      : "chatbubbles-outline"
                  }
                  size={34}
                  color={theme.primary}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {search.trim() || activeFilter !== "all"
                  ? "No chats found"
                  : "No conversations found"}
              </Text>
              <Text style={[styles.helperText, { color: theme.textSecondary }]}>
                {search.trim() || activeFilter !== "all"
                  ? "Try a different search term or filter"
                  : "Your direct messages, groups and channels will appear here"}
              </Text>
            </View>
          }
        />
      )}

      <ChatsMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onSelectChats={() => {
          setSelectionMode(true);
          setSelectedKeys(new Set());
        }}
        onClearAllChats={handleClearAllChats}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  selectionHeader: {
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  selIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  selTitle: {
    fontSize: 19,
    fontWeight: "700",
  },
  selClearBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 40,
  },
  selClearText: {
    fontSize: 14,
    fontWeight: "700",
  },
  searchSection: {
    paddingTop: 10,
    paddingBottom: 6,
    gap: 10,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 22,
    marginHorizontal: 12,
    paddingHorizontal: 14,
    height: 44,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  chipsRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 10,
  },
  emptyWrap: {
    paddingVertical: 60,
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 8,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "600",
  },
  helperText: {
    fontSize: 13,
    textAlign: "center",
  },
  errorText: {
    fontSize: 14,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
});
