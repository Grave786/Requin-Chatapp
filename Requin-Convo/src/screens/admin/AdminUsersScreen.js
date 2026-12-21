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
import { ADMIN_USERS_PAGE_SIZE, fetchAdminUsers } from "../../api/admin";
import { getCache, setCache } from "../../utils/cache";
import ScreenHeader from "../../components/ScreenHeader";
import Avatar from "../../components/Avatar";
import { SkeletonList } from "../../components/Skeleton";

const ROW_HEIGHT = 76;

const UserRow = React.memo(function UserRow({ item, theme }) {
  const name = String(item?.username || "").trim() || "Unknown member";
  const roleLabel = item?.hrmsRole || item?.chatRole || "user";
  const isActive = String(item?.status || "").toLowerCase() === "active";

  return (
    <View style={{ backgroundColor: theme.background }}>
      <View style={styles.userRow}>
        <Avatar src={item?.profilePicture} name={name} size="md" />
        <View style={styles.userInfo}>
          <View style={styles.nameRow}>
            <View style={styles.nameWithDot}>
              <Text
                numberOfLines={1}
                style={[styles.userName, { color: theme.text }]}
              >
                {name}
              </Text>
              {item?.status ? (
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: isActive
                        ? theme.success
                        : theme.textSecondary,
                    },
                  ]}
                />
              ) : null}
            </View>
            <View style={[styles.chip, { backgroundColor: theme.accentSoft }]}>
              <Text style={[styles.chipText, { color: theme.primary }]}>
                {roleLabel}
              </Text>
            </View>
          </View>
          {item?.email ? (
            <Text
              numberOfLines={1}
              style={[styles.userEmail, { color: theme.textSecondary }]}
            >
              {item.email}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={[styles.divider, { backgroundColor: theme.border }]} />
    </View>
  );
});

export default function AdminUsersScreen({ navigation }) {
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const [users, setUsers] = useState([]);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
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

  const loadUsers = useCallback(
    async ({ pageNum = 1, append = false, isRefresh = false } = {}) => {
      if (!append) abortRef.current?.abort();
      const controller = new AbortController();
      if (!append) abortRef.current = controller;
      const reqId = ++reqIdRef.current;

      const cacheKey = `admin:users:${debouncedSearch}:${pageNum}`;
      const cached = !append && !isRefresh ? getCache(cacheKey) : null;
      if (cached && Array.isArray(cached.users)) {
        setUsers(cached.users);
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
        const res = await fetchAdminUsers({
          page: pageNum,
          limit: ADMIN_USERS_PAGE_SIZE,
          search: debouncedSearch,
          signal: controller.signal,
        });
        if (reqId !== reqIdRef.current) return;
        setCache(cacheKey, res, 60000);
        setUsers((prev) => (append ? [...prev, ...res.users] : res.users));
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
    [debouncedSearch, navigation, showAlert]
  );

  useEffect(() => {
    loadUsers({ pageNum: 1 });
    return () => abortRef.current?.abort();
  }, [loadUsers]);

  const renderUser = useCallback(
    ({ item }) => <UserRow item={item} theme={theme} />,
    [theme]
  );

  const keyExtractor = useCallback(
    (item, idx) => String(item?._id || item?.id || idx),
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
        title="Users"
        subtitle="Users are managed in HRMS"
        onBack={() => navigation.goBack()}
      />

      <View
        style={[
          styles.searchBar,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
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
            placeholder="Search users (min 2 chars)..."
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

      {loading && users.length === 0 ? (
        <SkeletonList count={8} />
      ) : error && users.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={38} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
          <Pressable
            onPress={() => loadUsers({ pageNum: 1 })}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={keyExtractor}
          renderItem={renderUser}
          getItemLayout={getItemLayout}
          initialNumToRender={10}
          windowSize={7}
          removeClippedSubviews
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadUsers({ pageNum: 1, isRefresh: true })}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          onEndReached={() => {
            if (page < totalPages && !loadingMore && !loading) {
              loadUsers({ pageNum: page + 1, append: true });
            }
          }}
          onEndReachedThreshold={0.5}
          contentContainerStyle={users.length === 0 ? styles.emptyContainer : null}
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons
                name="people-outline"
                size={40}
                color={theme.textSecondary}
              />
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                No users found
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
  searchBar: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
  userRow: {
    height: ROW_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 12,
  },
  userInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  nameWithDot: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  userName: {
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  chip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chipText: {
    fontSize: 11,
    fontWeight: "700",
  },
  userEmail: {
    fontSize: 12.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 72,
  },
});
