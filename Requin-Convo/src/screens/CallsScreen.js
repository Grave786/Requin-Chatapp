import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { useCall } from "../calls/CallContext";
import { useGroupCall } from "../calls/GroupCallContext";
import { getFriendlyError } from "../api/client";
import { fetchCallHistory } from "../api/callHistory";
import {
  getCallHistoryCache,
  markCallsSeen,
  setCallHistoryCache,
  useCallsBadge,
} from "../state/callsStore";
import { getCache, setCache } from "../utils/cache";
import {
  getSync as getPersistentSync,
  set as setPersistent,
  TTL_CALLS_MS,
} from "../utils/persistentCache";
import { formatCallDayLabel, getCallDayKey, toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import CallLogItem, { getCallDisplayMeta } from "../components/CallLogItem";
import { SkeletonList } from "../components/Skeleton";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "missed", label: "Missed" },
];

function buildCollapsedRows(rawItems = []) {
  const rows = [];
  let currentDayKey = "";
  let currentGroup = null;

  for (const item of rawItems) {
    if (!item) continue;
    const dayKey = getCallDayKey(item.createdAt);
    if (dayKey && dayKey !== currentDayKey) {
      currentDayKey = dayKey;
      currentGroup = null;
      rows.push({
        kind: "header",
        key: `day-${dayKey}-${rows.length}`,
        label: formatCallDayLabel(item.createdAt),
      });
    }

    const convType = item.conversationType === "group" ? "group" : "dm";
    const convId = toId(
      convType === "group"
        ? item.conversationId || item.group?.id
        : item.peer?.id || item.conversationId
    );
    const callType = item.callType === "video" ? "video" : "voice";
    const direction = item.direction === "outgoing" ? "outgoing" : "incoming";
    const status = String(item.status || "").toLowerCase();

    const canCollapse =
      currentGroup &&
      currentGroup.dayKey === dayKey &&
      currentGroup.conversationType === convType &&
      currentGroup.conversationId === convId &&
      convId !== "" &&
      currentGroup.callType === callType &&
      currentGroup.direction === direction &&
      currentGroup.status === status;

    if (canCollapse) {
      currentGroup.count += 1;
      currentGroup.calls.push(item);
    } else {
      currentGroup = {
        kind: "call",
        key: `call-${String(item.id || rows.length)}`,
        dayKey,
        ...item,
        conversationType: convType,
        conversationId: convId,
        callType,
        direction,
        status,
        count: 1,
        calls: [item],
      };
      rows.push(currentGroup);
    }
  }

  return rows;
}

function callsSignature(list = []) {
  if (!Array.isArray(list)) return "";
  return list
    .map(
      (c) =>
        `${String(c?.id || "")}:${String(c?.status || "")}:${Number(
          c?.durationSec || 0
        )}:${String(c?.createdAt || "")}`
    )
    .join("|");
}

function isNetworkFailure(err) {
  return Boolean(err && !err.response);
}

export default function CallsScreen({ isTabActive = true }) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const { startCall, isCallBusy } = useCall();
  const { startGroupCall, groupCall } = useGroupCall();
  const { cacheVersion } = useCallsBadge();

  const uid = toId(user?._id);
  const [filter, setFilter] = useState("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const cacheKey = uid ? `calls:${uid}:${filter}` : "";

  const initialCache = useMemo(() => {
    const storeCached = getCallHistoryCache(filter);
    if (storeCached.items?.length > 0) return storeCached;
    const mem = cacheKey ? getCache(cacheKey) : null;
    if (mem?.items?.length > 0) return mem;
    return getPersistentSync(`calls:${filter}`);
  }, [cacheKey, filter]);

  const [items, setItems] = useState(() =>
    Array.isArray(initialCache?.items) ? initialCache.items : []
  );
  const [nextCursor, setNextCursor] = useState(
    initialCache?.nextCursor || null
  );
  const [loading, setLoading] = useState(!initialCache);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [offlineNotice, setOfflineNotice] = useState(false);

  const loadingMoreRef = useRef(false);
  const filterRef = useRef(filter);
  filterRef.current = filter;

  useEffect(() => {
    const storeCached = getCallHistoryCache(filter);
    if (storeCached.items?.length > 0) {
      setItems((prev) =>
        callsSignature(prev) === callsSignature(storeCached.items)
          ? prev
          : storeCached.items
      );
      setNextCursor(storeCached.nextCursor || null);
      setLoading(false);
      setError("");
      return;
    }
    const cached =
      (cacheKey ? getCache(cacheKey) : null) ||
      getPersistentSync(`calls:${filter}`);
    if (cached && Array.isArray(cached.items)) {
      setItems(cached.items);
      setNextCursor(cached.nextCursor || null);
      setLoading(false);
      setError("");
    } else {
      setItems([]);
      setNextCursor(null);
      setLoading(true);
      setError("");
    }
  }, [cacheKey, filter, cacheVersion]);

  const loadCalls = useCallback(
    async ({ refresh = false, targetFilter = filterRef.current } = {}) => {
      if (!uid) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const key = `calls:${uid}:${targetFilter}`;
      const hasCached = Boolean(
        getCallHistoryCache(targetFilter)?.items?.length ||
          getCache(key)?.items?.length ||
          getPersistentSync(`calls:${targetFilter}`)?.items?.length
      );
      if (refresh) {
        setRefreshing(true);
      } else if (!hasCached) {
        setLoading(true);
      }
      setError("");

      try {
        const res = await fetchCallHistory({
          limit: 30,
          cursor: null,
          filter: targetFilter,
        });
        if (filterRef.current !== targetFilter) return;
        setOfflineNotice(false);
        setItems((prev) =>
          callsSignature(prev) === callsSignature(res.items) ? prev : res.items
        );
        setNextCursor(res.nextCursor);
        setCallHistoryCache(targetFilter, res.items, res.nextCursor);
        setCache(key, { items: res.items, nextCursor: res.nextCursor }, 120000);
        setPersistent(
          `calls:${targetFilter}`,
          { items: res.items, nextCursor: res.nextCursor },
          { ttlMs: TTL_CALLS_MS }
        );
      } catch (err) {
        if (filterRef.current !== targetFilter) return;
        if (hasCached && isNetworkFailure(err)) {
          setOfflineNotice(true);
        } else if (!hasCached) {
          if (err?.response?.status === 404) {
            setItems([]);
            setNextCursor(null);
            setError("Calls endpoint not available yet.");
          } else {
            setError(getFriendlyError(err, "Could not load call history."));
          }
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [uid]
  );

  useEffect(() => {
    if (isTabActive) {
      markCallsSeen();
      loadCalls({ targetFilter: filterRef.current });
    }
  }, [isTabActive, loadCalls]);

  useFocusEffect(
    useCallback(() => {
      if (isTabActive) {
        markCallsSeen();
        loadCalls({ targetFilter: filterRef.current });
      }
    }, [isTabActive, loadCalls])
  );

  useEffect(() => {
    loadCalls({ targetFilter: filter });
  }, [filter, loadCalls]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMoreRef.current || loading || refreshing) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const activeFilter = filterRef.current;

    try {
      const res = await fetchCallHistory({
        limit: 30,
        cursor: nextCursor,
        filter: activeFilter,
      });
      if (filterRef.current !== activeFilter) return;
      setItems((prev) => {
        const seen = new Set(prev.map((p) => String(p.id)));
        const merged = [...prev];
        for (const row of res.items) {
          const rid = String(row.id);
          if (!seen.has(rid)) {
            seen.add(rid);
            merged.push(row);
          }
        }
        setCallHistoryCache(activeFilter, merged, res.nextCursor);
        return merged;
      });
      setNextCursor(res.nextCursor);
    } catch {
      // keep existing items on pagination failure
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [nextCursor, loading, refreshing]);

  const isAnyCallBusy =
    Boolean(isCallBusy) ||
    (groupCall?.status && groupCall.status !== "idle");

  const triggerCall = useCallback(
    (row, callTypeOverride = null) => {
      if (!row) return;
      if (isAnyCallBusy) {
        showAlert({
          type: "info",
          title: "Call in progress",
          message: "You are already in an active call.",
        });
        return;
      }

      const meta = getCallDisplayMeta(row);
      const targetType = callTypeOverride || (row.callType === "video" ? "video" : "voice");

      if (meta.isGroup) {
        if (!meta.conversationId || typeof startGroupCall !== "function") return;
        startGroupCall({
          chatId: meta.conversationId,
          type: targetType,
          groupName: meta.displayName,
        });
        return;
      }

      if (!meta.peerId || meta.displayName === "Unknown member") {
        showAlert({
          type: "warning",
          title: "Unavailable",
          message: "This user is no longer available for calls.",
        });
        return;
      }

      startCall({
        conversationId: meta.conversationId,
        peerUser: {
          id: meta.peerId,
          name: meta.displayName,
          avatar: meta.avatar,
        },
        type: targetType,
      });
    },
    [isAnyCallBusy, showAlert, startCall, startGroupCall]
  );

  const handleOpenCallInfo = useCallback(
    (row) => {
      if (!row) return;
      const meta = getCallDisplayMeta(row);
      navigation.navigate("CallInfo", {
        conversationType: meta.isGroup ? "group" : "dm",
        conversationId: meta.conversationId,
        peer: meta.isGroup
          ? null
          : {
              id: meta.peerId,
              name: meta.displayName,
              avatar: meta.avatar,
            },
        group: meta.isGroup
          ? {
              id: meta.conversationId,
              name: meta.displayName,
            }
          : null,
        items: Array.isArray(row.calls) && row.calls.length > 0 ? row.calls : [row],
      });
    },
    [navigation]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const { displayName } = getCallDisplayMeta(item);
      return displayName.toLowerCase().includes(q);
    });
  }, [items, searchQuery]);

  const rows = useMemo(() => buildCollapsedRows(filteredItems), [filteredItems]);

  const renderItem = useCallback(
    ({ item }) => {
      if (item.kind === "header") {
        return (
          <View
            style={[
              styles.sectionHeader,
              { backgroundColor: theme.background },
            ]}
          >
            <Text style={[styles.sectionHeaderText, { color: theme.textSecondary }]}>
              {item.label}
            </Text>
          </View>
        );
      }

      return (
        <CallLogItem
          item={item}
          onPress={handleOpenCallInfo}
          onActionPress={(row) => triggerCall(row)}
        />
      );
    },
    [theme.background, theme.textSecondary, handleOpenCallInfo, triggerCall]
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {searchOpen ? (
        <View
          style={[
            styles.searchHeader,
            {
              paddingTop: Math.max(insets.top, StatusBar.currentHeight || 0) + 8,
              backgroundColor: theme.header,
              borderBottomColor: theme.border,
            },
          ]}
        >
          <Pressable
            onPress={() => {
              setSearchOpen(false);
              setSearchQuery("");
            }}
            hitSlop={10}
            style={styles.searchBack}
            accessibilityLabel="Close search"
          >
            <Ionicons name="arrow-back" size={22} color={theme.headerText} />
          </Pressable>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search calls..."
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.headerText }]}
            autoFocus
            autoCorrect={false}
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={19}
                color={theme.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>
      ) : (
        <ScreenHeader
          title="Calls"
          largeTitle
          right={[
            {
              key: "search",
              icon: "search-outline",
              label: "Search calls",
              onPress: () => setSearchOpen(true),
            },
          ]}
        />
      )}

      <View
        style={[
          styles.filterBar,
          {
            backgroundColor: theme.background,
            borderBottomColor: theme.border,
          },
        ]}
      >
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setFilter(f.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primary : theme.surfaceAlt,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: active ? "#FFFFFF" : theme.text },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {offlineNotice ? (
        <View
          style={[
            styles.offlineStrip,
            { backgroundColor: theme.surfaceAlt, borderBottomColor: theme.border },
          ]}
        >
          <Ionicons name="cloud-offline-outline" size={14} color={theme.textSecondary} />
          <Text style={[styles.offlineText, { color: theme.textSecondary }]}>
            Offline - showing saved data
          </Text>
        </View>
      ) : null}

      {loading && rows.length === 0 ? (
        <SkeletonList count={8} />
      ) : error && rows.length === 0 ? (
        <View style={styles.centerState}>
          <View
            style={[
              styles.emptyIconWrap,
              { backgroundColor: theme.surfaceAlt },
            ]}
          >
            <Ionicons name="call-outline" size={34} color={theme.textSecondary} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            {filter === "missed" ? "No missed calls" : "No calls yet"}
          </Text>
          <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
            {error}
          </Text>
          <Pressable
            onPress={() => loadCalls({ targetFilter: filter })}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.key}
          renderItem={renderItem}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={50}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadCalls({ refresh: true, targetFilter: filter })}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={theme.primary} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.centerState}>
              <View
                style={[
                  styles.emptyIconWrap,
                  { backgroundColor: theme.surfaceAlt },
                ]}
              >
                <Ionicons
                  name="call-outline"
                  size={34}
                  color={theme.textSecondary}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {filter === "missed" ? "No missed calls" : "No calls yet"}
              </Text>
              <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                {filter === "missed"
                  ? "Missed voice and video calls will appear here."
                  : "Your recent voice and video calls will appear here."}
              </Text>
            </View>
          }
          contentContainerStyle={
            rows.length === 0 ? styles.emptyContainer : styles.listContent
          }
        />
      )}

      {!searchOpen ? (
        <Pressable
          onPress={() => navigation.navigate("NewCall")}
          style={[
            styles.fab,
            {
              backgroundColor: theme.primary,
              bottom: Math.max(insets.bottom, 12) + 12,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="New call"
        >
          <View style={styles.fabIconWrap}>
            <Ionicons name="call" size={22} color="#FFFFFF" />
            <View
              style={[styles.fabPlusBadge, { backgroundColor: theme.primary }]}
            >
              <Ionicons name="add" size={13} color="#FFFFFF" />
            </View>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "700",
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
  },
  sectionHeaderText: {
    fontSize: 13,
    fontWeight: "700",
  },
  searchHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBack: {
    padding: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    padding: 0,
  },
  fab: {
    position: "absolute",
    right: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fabIconWrap: {
    position: "relative",
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  fabPlusBadge: {
    position: "absolute",
    top: -1,
    right: -2,
    borderRadius: 7,
  },
  listContent: {
    paddingBottom: 88,
  },
  emptyContainer: {
    flexGrow: 1,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 10,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  emptySub: {
    fontSize: 13.5,
    textAlign: "center",
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: "center",
  },
  offlineStrip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  offlineText: {
    fontSize: 12,
    fontWeight: "600",
  },
});
