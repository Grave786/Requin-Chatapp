import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import ScreenErrorBoundary from "../components/ScreenErrorBoundary";
import { getFriendlyError } from "../api/client";
import { fetchSharedFiles, FILES_PAGE_LIMIT } from "../api/files";
import { getSignedFileUrl } from "../api/messages";
import { downloadToCache, openOrShare } from "../utils/fileOpen";
import { getCache, setCache } from "../utils/cache";
import {
  getSync as getPersistentSync,
  set as setPersistent,
  TTL_FILES_MS,
} from "../utils/persistentCache";
import { formatMonthYear, toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import FileRowItem, { FILE_ROW_HEIGHT } from "../components/FileRowItem";
import MediaGridItem from "../components/MediaGridItem";
import { SkeletonList, SkeletonMediaGrid } from "../components/Skeleton";

const TABS = [
  { id: "all", label: "All" },
  { id: "media", label: "Media" },
  { id: "docs", label: "Docs" },
];

const SCREEN_WIDTH = Dimensions.get("window").width;
const GRID_PAD = 12;
const GRID_GAP = 4;
const GRID_COLS = 3;
const THUMB_SIZE = Math.floor(
  (SCREEN_WIDTH - GRID_PAD * 2 - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS
);
const HEADER_HEIGHT = 36;
const MEDIA_ROW_HEIGHT = THUMB_SIZE + GRID_GAP;
const CACHE_TTL_MS = 60 * 1000;

function getCacheKey(tab) {
  return `files:${tab}`;
}

function filesSignature(list = []) {
  if (!Array.isArray(list)) return "";
  return list
    .map(
      (f) =>
        `${String(f?.id || "")}:${String(f?.fileName || "")}:${String(
          f?.createdAt || ""
        )}`
    )
    .join("|");
}

function isNetworkFailure(err) {
  return Boolean(err && !err.response);
}

function buildGroupedRows(items, tab) {
  const sorted = [...items].sort((a, b) => {
    const ta = new Date(a?.createdAt || 0).getTime() || 0;
    const tb = new Date(b?.createdAt || 0).getTime() || 0;
    return tb - ta;
  });

  const groups = [];
  const groupMap = new Map();
  for (const item of sorted) {
    const label = formatMonthYear(item?.createdAt);
    let grp = groupMap.get(label);
    if (!grp) {
      grp = { label, media: [], docs: [] };
      groupMap.set(label, grp);
      groups.push(grp);
    }
    if (tab === "media" || (tab === "all" && item?.isMedia)) {
      grp.media.push(item);
    } else {
      grp.docs.push(item);
    }
  }

  const rows = [];
  let offset = 0;
  for (const grp of groups) {
    if (grp.media.length === 0 && grp.docs.length === 0) continue;

    rows.push({
      rowKey: `hdr:${grp.label}`,
      rowType: "header",
      title: grp.label,
      offset,
      length: HEADER_HEIGHT,
    });
    offset += HEADER_HEIGHT;

    if (grp.media.length > 0) {
      for (let i = 0; i < grp.media.length; i += GRID_COLS) {
        const slice = grp.media.slice(i, i + GRID_COLS);
        rows.push({
          rowKey: `m:${grp.label}:${slice[0]?.id || i}`,
          rowType: "media-row",
          items: slice,
          offset,
          length: MEDIA_ROW_HEIGHT,
        });
        offset += MEDIA_ROW_HEIGHT;
      }
    }

    for (const doc of grp.docs) {
      rows.push({
        rowKey: `d:${doc.id}`,
        rowType: "doc-row",
        item: doc,
        offset,
        length: FILE_ROW_HEIGHT,
      });
      offset += FILE_ROW_HEIGHT;
    }
  }
  return rows;
}

export default function FilesScreen() {
  const navigation = useNavigation();
  const { theme } = useTheme();
  const { showAlert } = useAlert();

  const initialFilesCache = useMemo(
    () => getCache(getCacheKey("all")) || getPersistentSync(getCacheKey("all")),
    []
  );

  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState(() => initialFilesCache?.items || []);
  const [counts, setCounts] = useState(
    () => initialFilesCache?.counts || { all: 0, media: 0, docs: 0 }
  );
  const [loading, setLoading] = useState(() => !initialFilesCache);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [offlineNotice, setOfflineNotice] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [openingId, setOpeningId] = useState("");
  const [downloadingId, setDownloadingId] = useState("");
  const [downloadProgress, setDownloadProgress] = useState(0);

  const reqIdRef = useRef(0);
  const abortRef = useRef(null);

  const loadFiles = useCallback(
    async ({ targetTab = tab, pageNum = 1, append = false, isRefresh = false } = {}) => {
      const reqId = ++reqIdRef.current;
      if (!append) {
        abortRef.current?.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      const cached =
        !append && !isRefresh
          ? getCache(getCacheKey(targetTab)) ||
            getPersistentSync(getCacheKey(targetTab))
          : null;
      if (cached && pageNum === 1) {
        setItems((prev) =>
          filesSignature(prev) === filesSignature(cached.items || [])
            ? prev
            : cached.items || []
        );
        if (cached.counts) setCounts(cached.counts);
        setHasMore(Boolean(cached.hasMore));
        setLoading(false);
      } else if (append) {
        setLoadingMore(true);
      } else if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      if (!append) setError("");

      try {
        const res = await fetchSharedFiles({
          tab: targetTab,
          page: pageNum,
          limit: FILES_PAGE_LIMIT,
          signal: controller.signal,
        });
        if (reqId !== reqIdRef.current) return;
        setOfflineNotice(false);

        setItems((prev) => {
          const next = append ? [...prev, ...res.items] : res.items;
          if (!append && pageNum === 1) {
            const payload = {
              items: next,
              counts: res.counts,
              hasMore: res.hasMore,
            };
            setCache(getCacheKey(targetTab), payload, CACHE_TTL_MS);
            setPersistent(getCacheKey(targetTab), payload, {
              ttlMs: TTL_FILES_MS,
            });
          }
          if (!append && filesSignature(prev) === filesSignature(next)) {
            return prev;
          }
          return next;
        });
        if (res.counts) setCounts(res.counts);
        setHasMore(res.hasMore);
        setPage(pageNum);
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        if (!append && cached && isNetworkFailure(err)) {
          setOfflineNotice(true);
        } else if (!append && !cached) {
          setError(getFriendlyError(err));
        } else if (append || isRefresh) {
          showAlert({
            type: "danger",
            title: "Could not load files",
            message: getFriendlyError(err),
          });
        }
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [tab, showAlert]
  );

  useEffect(() => {
    loadFiles({ targetTab: tab, pageNum: 1, append: false });
    return () => abortRef.current?.abort();
  }, [tab, loadFiles]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) =>
        String(it?.fileName || "").toLowerCase().includes(q) ||
        String(it?.senderName || "").toLowerCase().includes(q)
    );
  }, [items, search]);

  const flatRows = useMemo(
    () => buildGroupedRows(filteredItems, tab),
    [filteredItems, tab]
  );

  const handleOpenMedia = useCallback(
    async (item) => {
      if (!item || openingId) return;
      const msgId = toId(item.messageId || item.id);
      setOpeningId(item.id);
      try {
        let url = "";
        if (msgId) {
          url = await getSignedFileUrl(msgId, "inline");
        }
        const finalUrl = url || item.url;
        if (!finalUrl) throw new Error("Media link unavailable");

        const mediaItems = filteredItems
          .filter((f) => f?.isMedia)
          .map((f) => ({
            id: toId(f.messageId || f.id),
            kind: f.mediaKind === "video" ? "video" : "image",
            uri: toId(f.messageId || f.id) === msgId ? finalUrl : f.url,
            thumbnailUri: f.thumbnailUrl || f.url || "",
            title: f.fileName || "Media",
            senderName: f.senderName || "",
            createdAt: f.createdAt || "",
          }));
        const initialIndex = Math.max(
          0,
          mediaItems.findIndex((m) => m.id === msgId)
        );

        navigation.navigate("MediaViewer", {
          kind: item.mediaKind === "video" ? "video" : "image",
          uri: finalUrl,
          thumbnailUri: item.thumbnailUrl || item.url || "",
          title: item.fileName || "Media",
          senderName: item.senderName || "",
          createdAt: item.createdAt || "",
          items: mediaItems,
          initialIndex,
        });
      } catch (err) {
        showAlert({
          type: "danger",
          title: "Could not open media",
          message: getFriendlyError(err),
        });
      } finally {
        setOpeningId("");
      }
    },
    [openingId, filteredItems, navigation, showAlert]
  );

  const handleOpenDoc = useCallback(
    async (item) => {
      if (!item || downloadingId) return;
      const msgId = toId(item.messageId || item.id);
      setDownloadingId(item.id);
      setDownloadProgress(0);

      try {
        let url = "";
        if (msgId) {
          url = await getSignedFileUrl(msgId, "attachment");
        }
        const targetUrl = url || item.url;
        if (!targetUrl) throw new Error("Download link unavailable");

        const dl = await downloadToCache(targetUrl, item.fileName, (pct) => {
          setDownloadProgress(pct);
        });
        if (!dl.ok || !dl.uri) {
          if (typeof __DEV__ !== "undefined" && __DEV__) {
            console.log("[viewer] open kind=file failed");
          }
          throw new Error(dl.error || "Could not open this file");
        }

        const shared = await openOrShare(dl.uri, item.mimeType);
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(`[viewer] open kind=file ${shared.ok ? "ok" : "failed"}`);
        }
        if (!shared.ok) {
          showAlert({
            type: "info",
            title: "Downloaded",
            message: shared.error || "Saved to app cache.",
          });
        }
      } catch (err) {
        showAlert({
          type: "danger",
          title: "Download failed",
          message: getFriendlyError(err),
        });
      } finally {
        setDownloadingId("");
        setDownloadProgress(0);
      }
    },
    [downloadingId, showAlert]
  );

  const handleOpenConversation = useCallback(
    (item) => {
      const cid = toId(item?.conversationId);
      if (!cid) return;
      navigation.navigate("Chat", {
        conversationId: cid,
        type: item.conversationType || "dm",
        title: item.conversationName || item.senderName || "Chat",
      });
    },
    [navigation]
  );

  const renderRow = useCallback(
    ({ item: row }) => {
      if (row.rowType === "header") {
        return (
          <View
            style={[
              styles.sectionHeader,
              { backgroundColor: theme.background, borderBottomColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>
              {row.title}
            </Text>
          </View>
        );
      }

      if (row.rowType === "media-row") {
        return (
          <View style={styles.mediaRow}>
            {row.items.map((m) => (
              <MediaGridItem
                key={m.id}
                item={m}
                size={THUMB_SIZE}
                opening={openingId === m.id}
                onPress={handleOpenMedia}
              />
            ))}
          </View>
        );
      }

      return (
        <FileRowItem
          item={row.item}
          downloading={downloadingId === row.item.id}
          progress={downloadingId === row.item.id ? downloadProgress : 0}
          onPress={handleOpenDoc}
          onPressConversation={handleOpenConversation}
        />
      );
    },
    [
      theme,
      openingId,
      downloadingId,
      downloadProgress,
      handleOpenMedia,
      handleOpenDoc,
      handleOpenConversation,
    ]
  );

  const getItemLayout = useCallback(
    (data, index) => {
      const row = data?.[index];
      if (!row) return { length: FILE_ROW_HEIGHT, offset: FILE_ROW_HEIGHT * index, index };
      return { length: row.length, offset: row.offset, index };
    },
    []
  );

  const emptyText =
    tab === "media"
      ? "No media shared yet"
      : tab === "docs"
        ? "No documents shared yet"
        : "No files shared yet";

  return (
    <ScreenErrorBoundary title="Could not open this file">
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScreenHeader title="Files" />

      <View
        style={[
          styles.controlsWrap,
          { backgroundColor: theme.background, borderBottomColor: theme.border },
        ]}
      >
        <View style={[styles.tabBar, { backgroundColor: theme.surfaceAlt }]}>
          {TABS.map((t) => {
            const active = tab === t.id;
            const countVal = Number(counts?.[t.id] || 0);
            const label = countVal > 0 ? `${t.label} (${countVal})` : t.label;
            return (
              <Pressable
                key={t.id}
                onPress={() => setTab(t.id)}
                style={[
                  styles.tabPill,
                  active ? { backgroundColor: theme.primary } : null,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabText,
                    { color: active ? "#FFFFFF" : theme.textSecondary },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={theme.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by file or sender"
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.text }]}
            returnKeyType="search"
            autoCorrect={false}
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch("")} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.textSecondary}
              />
            </Pressable>
          ) : null}
        </View>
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

      {loading ? (
        tab === "media" ? (
          <View style={styles.skeletonPad}>
            <SkeletonMediaGrid count={9} tileSize={THUMB_SIZE} />
          </View>
        ) : (
          <SkeletonList count={8} />
        )
      ) : error && flatRows.length === 0 ? (
        <View style={styles.centerState}>
          <Ionicons name="cloud-offline-outline" size={38} color={theme.danger} />
          <Text style={[styles.stateTitle, { color: theme.text }]}>
            Could not load files
          </Text>
          <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
            {error}
          </Text>
          <Pressable
            onPress={() => loadFiles({ targetTab: tab, pageNum: 1, append: false })}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={flatRows}
          keyExtractor={(row) => row.rowKey}
          renderItem={renderRow}
          getItemLayout={getItemLayout}
          windowSize={7}
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() =>
                loadFiles({ targetTab: tab, pageNum: 1, append: false, isRefresh: true })
              }
              tintColor={theme.accent}
              colors={[theme.accent]}
            />
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (hasMore && !loadingMore && !loading && !search.trim()) {
              loadFiles({ targetTab: tab, pageNum: page + 1, append: true });
            }
          }}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={theme.accent} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.centerState}>
              <View
                style={[
                  styles.emptyCircle,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Ionicons
                  name="folder-open-outline"
                  size={34}
                  color={theme.primary}
                />
              </View>
              <Text style={[styles.stateTitle, { color: theme.text }]}>
                {search.trim() ? "No matching files" : emptyText}
              </Text>
              <Text style={[styles.stateSub, { color: theme.textSecondary }]}>
                {search.trim()
                  ? "Try a different file name or sender."
                  : "Shared attachments across your conversations will appear here."}
              </Text>
            </View>
          }
          contentContainerStyle={
            flatRows.length === 0 ? styles.emptyContainer : styles.listContent
          }
        />
      )}
    </View>
    </ScreenErrorBoundary>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  controlsWrap: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabBar: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tabPill: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  tabText: {
    fontSize: 13,
    fontWeight: "600",
  },
  searchBox: {
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  skeletonPad: {
    padding: 12,
  },
  sectionHeader: {
    height: HEADER_HEIGHT,
    paddingHorizontal: 16,
    justifyContent: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  mediaRow: {
    flexDirection: "row",
    paddingHorizontal: GRID_PAD,
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  listContent: {
    paddingBottom: 24,
  },
  emptyContainer: {
    flexGrow: 1,
  },
  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 48,
    gap: 10,
  },
  emptyCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  stateTitle: {
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  stateSub: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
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
