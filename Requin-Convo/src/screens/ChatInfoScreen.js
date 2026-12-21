import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  DeviceEventEmitter,
  Dimensions,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { fetchConversationDetails, fetchConversationFiles } from "../api/chatInfo";
import { clearChat, getSignedFileUrl } from "../api/messages";
import { formatChatTime, toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import Avatar from "../components/Avatar";
import { SkeletonList, SkeletonMediaGrid } from "../components/Skeleton";

const TABS = [
  { id: "all", label: "All" },
  { id: "media", label: "Media" },
  { id: "docs", label: "Docs" },
];

const SCREEN_WIDTH = Dimensions.get("window").width;
const GRID_GAP = 4;
const GRID_COLS = 3;
const THUMB_SIZE = Math.floor(
  (SCREEN_WIDTH - 32 - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS
);

function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function getFileIcon(mediaKind) {
  switch (mediaKind) {
    case "image":
      return "image-outline";
    case "video":
      return "videocam-outline";
    case "audio":
      return "musical-notes-outline";
    case "pdf":
      return "document-text-outline";
    default:
      return "attach-outline";
  }
}

export default function ChatInfoScreen({ route, navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert, confirm } = useAlert();
  const insets = useSafeAreaInsets();

  const {
    conversationId = "",
    type = "dm",
    title = "Chat",
    avatar = "",
  } = route?.params || {};

  const cid = toId(conversationId);
  const isDm = type === "dm";
  const isGroupOrChannel = type === "group" || type === "channel";

  const [details, setDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(true);

  const [tab, setTab] = useState("all");
  const [files, setFiles] = useState([]);
  const [filesLoading, setFilesLoading] = useState(true);
  const [filesLoadingMore, setFilesLoadingMore] = useState(false);
  const [filesError, setFilesError] = useState("");
  const [filesPage, setFilesPage] = useState(1);
  const [filesHasMore, setFilesHasMore] = useState(false);
  const [openingFileId, setOpeningFileId] = useState("");
  const [clearing, setClearing] = useState(false);
  const [avatarModalVisible, setAvatarModalVisible] = useState(false);

  const filesReqIdRef = useRef(0);
  const filesAbortRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setDetailsLoading(true);
    fetchConversationDetails({
      type,
      conversationId: cid,
      userId: user?._id,
      role: user?.role || "user",
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setDetails(res);
        }
      })
      .catch(() => {
        // non-fatal, fallback to route params
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDetailsLoading(false);
        }
      });
    return () => controller.abort();
  }, [type, cid, user?._id, user?.role]);

  const loadFiles = useCallback(
    async (pageNum = 1, append = false) => {
      if (!cid) {
        setFiles([]);
        setFilesLoading(false);
        setFilesLoadingMore(false);
        return;
      }

      filesAbortRef.current?.abort();
      const controller = new AbortController();
      filesAbortRef.current = controller;
      const reqId = ++filesReqIdRef.current;

      if (append) setFilesLoadingMore(true);
      else setFilesLoading(true);
      setFilesError("");

      try {
        const res = await fetchConversationFiles({
          type,
          conversationId: cid,
          tab,
          page: pageNum,
          limit: 24,
          signal: controller.signal,
        });
        if (reqId !== filesReqIdRef.current) return;
        setFiles((prev) => (append ? [...prev, ...res.items] : res.items));
        setFilesHasMore(res.hasMore);
        setFilesPage(pageNum);
      } catch (err) {
        if (reqId !== filesReqIdRef.current) return;
        if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        setFilesError(getFriendlyError(err));
      } finally {
        if (reqId === filesReqIdRef.current) {
          setFilesLoading(false);
          setFilesLoadingMore(false);
        }
      }
    },
    [type, cid, tab]
  );

  useEffect(() => {
    loadFiles(1, false);
    return () => filesAbortRef.current?.abort();
  }, [loadFiles]);

  const handleOpenFile = async (item) => {
    const id = toId(item?._id);
    if (openingFileId) return;
    setOpeningFileId(id || "opening");
    try {
      let url = "";
      if (id) {
        url = await getSignedFileUrl(id, "inline");
      }
      if (!url) url = item?.url || "";
      if (!url) {
        throw new Error("File link is unavailable");
      }
      await Linking.openURL(url);
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Could not open file",
        message: getFriendlyError(err),
      });
    } finally {
      setOpeningFileId("");
    }
  };

  const handleClearChat = async () => {
    if (clearing || !cid) return;
    const ok = await confirm({
      title: "Clear this chat?",
      message: "Messages will be removed only for you. Others keep their copy.",
      confirmText: "Clear chat",
      destructive: true,
    });
    if (!ok) return;

    setClearing(true);
    try {
      await clearChat({ conversationType: type, conversationId: cid });
      DeviceEventEmitter.emit("rq-chat-cleared", {
        conversationType: type,
        conversationId: cid,
      });
      setFiles([]);
      setFilesHasMore(false);
      showAlert({
        type: "success",
        title: "Chat cleared",
        message: "Messages were removed from your view.",
      });
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Clear failed",
        message: getFriendlyError(err),
      });
    } finally {
      setClearing(false);
    }
  };

  const displayName = String(details?.name || title || "").trim() || "Unknown member";
  const displayAvatar = details?.avatar || avatar || "";
  const members = Array.isArray(details?.members) ? details.members : [];

  const dmDetailRows = isDm
    ? [
        details?.email
          ? { key: "email", icon: "mail-outline", label: "Email", value: details.email }
          : null,
        details?.department
          ? {
              key: "dept",
              icon: "business-outline",
              label: "Department",
              value: details.department,
            }
          : null,
        details?.employeeId
          ? {
              key: "empId",
              icon: "id-card-outline",
              label: "Employee ID",
              value: details.employeeId,
            }
          : null,
      ].filter(Boolean)
    : [];

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.background, paddingBottom: insets.bottom },
      ]}
    >
      <ScreenHeader title="Chat info" onBack={() => navigation.goBack()} />

      <ScrollView
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.scrollContent}
      >
        <View
          style={[
            styles.profileCard,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}
        >
          <Pressable
            onPress={() => setAvatarModalVisible(true)}
            style={({ pressed }) => [pressed ? { opacity: 0.85 } : null]}
            accessibilityLabel="View full size avatar"
          >
            <Avatar
              src={displayAvatar}
              name={displayName}
              size="xl"
              iconText={type === "channel" ? "#" : ""}
            />
          </Pressable>

          <Text style={[styles.name, { color: theme.text }]}>
            {displayName}
          </Text>

          {isDm && details?.roleLabel ? (
            <View style={[styles.roleChip, { backgroundColor: theme.accentSoft }]}>
              <Text style={[styles.roleChipText, { color: theme.primary }]}>
                {details.roleLabel}
              </Text>
            </View>
          ) : null}

          {isGroupOrChannel && !detailsLoading ? (
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {members.length} {members.length === 1 ? "member" : "members"}
            </Text>
          ) : null}

          {type === "channel" && details?.description ? (
            <Text style={[styles.metaLine, { color: theme.textSecondary }]}>
              {details.description}
            </Text>
          ) : null}
        </View>

        {isDm && dmDetailRows.length > 0 ? (
          <View
            style={[
              styles.section,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 8 }]}>
              Contact details
            </Text>
            {dmDetailRows.map((row, idx) => (
              <View
                key={row.key}
                style={[
                  styles.detailRow,
                  idx < dmDetailRows.length - 1
                    ? {
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: theme.border,
                      }
                    : null,
                ]}
              >
                <Ionicons name={row.icon} size={18} color={theme.textSecondary} />
                <View style={styles.detailBody}>
                  <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>
                    {row.label}
                  </Text>
                  <Text style={[styles.detailValue, { color: theme.text }]}>
                    {row.value}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <View
          style={[
            styles.section,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Media, links and docs
            </Text>
            <Text style={[styles.countText, { color: theme.textSecondary }]}>
              {files.length}
            </Text>
          </View>

          <View
            style={[
              styles.tabsRow,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setTab(t.id)}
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
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {filesLoading ? (
            tab === "media" ? (
              <SkeletonMediaGrid count={6} tileSize={THUMB_SIZE} />
            ) : (
              <SkeletonList count={4} />
            )
          ) : filesError ? (
            <View style={styles.errorBox}>
              <Text style={[styles.errorText, { color: theme.danger }]}>
                {filesError}
              </Text>
              <Pressable
                onPress={() => loadFiles(1, false)}
                style={[styles.retryBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          ) : files.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons
                name="folder-open-outline"
                size={28}
                color={theme.textSecondary}
              />
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No media, links or docs shared yet
              </Text>
            </View>
          ) : tab === "media" ? (
            <View style={styles.grid}>
              {files.map((item) => {
                const id = toId(item._id);
                const isOpening = openingFileId === id;
                return (
                  <Pressable
                    key={id || item.url}
                    onPress={() => handleOpenFile(item)}
                    style={[
                      styles.gridTile,
                      {
                        width: THUMB_SIZE,
                        height: THUMB_SIZE,
                        backgroundColor: theme.surfaceAlt,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    {item.mediaKind === "image" && item.url ? (
                      <Image
                        source={{ uri: item.url }}
                        style={styles.gridImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <Ionicons
                        name={getFileIcon(item.mediaKind)}
                        size={28}
                        color={theme.primary}
                      />
                    )}
                    {isOpening ? (
                      <View
                        style={[
                          styles.tileOverlay,
                          { backgroundColor: theme.overlay },
                        ]}
                      >
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View>
              {files.map((item, idx) => {
                const id = toId(item._id);
                const isOpening = openingFileId === id;
                const sizeText = formatBytes(item.fileSize);
                const dateText = formatChatTime(item.createdAt);
                return (
                  <Pressable
                    key={id || `${item.fileName}-${idx}`}
                    onPress={() => handleOpenFile(item)}
                    android_ripple={{ color: theme.surfaceAlt }}
                    style={({ pressed }) => [
                      styles.fileRow,
                      idx < files.length - 1
                        ? {
                            borderBottomWidth: StyleSheet.hairlineWidth,
                            borderBottomColor: theme.border,
                          }
                        : null,
                      pressed ? { backgroundColor: theme.surfaceAlt } : null,
                    ]}
                  >
                    <View
                      style={[
                        styles.fileIconBox,
                        { backgroundColor: theme.accentSoft },
                      ]}
                    >
                      {isOpening ? (
                        <ActivityIndicator size="small" color={theme.primary} />
                      ) : (
                        <Ionicons
                          name={getFileIcon(item.mediaKind)}
                          size={20}
                          color={theme.primary}
                        />
                      )}
                    </View>
                    <View style={styles.fileInfo}>
                      <Text
                        numberOfLines={1}
                        style={[styles.fileName, { color: theme.text }]}
                      >
                        {item.fileName || "Attachment"}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.fileMeta, { color: theme.textSecondary }]}
                      >
                        {[sizeText, dateText].filter(Boolean).join(" · ")}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {filesHasMore && !filesLoading && !filesError ? (
            <Pressable
              onPress={() => loadFiles(filesPage + 1, true)}
              disabled={filesLoadingMore}
              style={[styles.loadMoreBtn, { borderColor: theme.border }]}
            >
              {filesLoadingMore ? (
                <ActivityIndicator size="small" color={theme.accent} />
              ) : (
                <Text style={[styles.loadMoreText, { color: theme.primary }]}>
                  Load more
                </Text>
              )}
            </Pressable>
          ) : null}
        </View>

        {isGroupOrChannel ? (
          <View
            style={[
              styles.section,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Members
              </Text>
              <Text style={[styles.countText, { color: theme.textSecondary }]}>
                {members.length}
              </Text>
            </View>

            {detailsLoading ? (
              <View style={styles.centerBox}>
                <ActivityIndicator size="small" color={theme.accent} />
              </View>
            ) : members.length === 0 ? (
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No members found
              </Text>
            ) : (
              members.map((m, idx) => (
                <View
                  key={m.id || idx}
                  style={[
                    styles.memberRow,
                    idx < members.length - 1
                      ? {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: theme.border,
                        }
                      : null,
                  ]}
                >
                  <Avatar src={m.avatar} name={m.name} size="sm" />
                  <Text
                    numberOfLines={1}
                    style={[styles.memberName, { color: theme.text }]}
                  >
                    {m.name}
                  </Text>
                  {m.isAdmin ? (
                    <View
                      style={[
                        styles.adminPill,
                        { backgroundColor: theme.accentSoft },
                      ]}
                    >
                      <Text style={[styles.adminText, { color: theme.primary }]}>
                        Admin
                      </Text>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}

        <Pressable
          onPress={handleClearChat}
          disabled={clearing}
          android_ripple={{ color: theme.surfaceAlt }}
          style={({ pressed }) => [
            styles.clearRow,
            { backgroundColor: theme.surface, borderColor: theme.border },
            pressed ? { backgroundColor: theme.surfaceAlt } : null,
          ]}
        >
          <Ionicons name="trash-outline" size={20} color={theme.danger} />
          <Text style={[styles.clearText, { color: theme.danger }]}>
            {clearing ? "Clearing chat..." : "Clear chat"}
          </Text>
        </Pressable>
      </ScrollView>

      <Modal
        visible={avatarModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAvatarModalVisible(false)}
      >
        <Pressable
          style={[styles.avatarBackdrop, { backgroundColor: theme.overlay }]}
          onPress={() => setAvatarModalVisible(false)}
        >
          <Pressable
            onPress={() => setAvatarModalVisible(false)}
            style={styles.closeAvatarBtn}
            hitSlop={12}
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
          {displayAvatar ? (
            <Image
              source={{ uri: displayAvatar }}
              style={styles.fullAvatar}
              resizeMode="contain"
            />
          ) : (
            <Avatar
              src=""
              name={displayName}
              size={180}
              iconText={type === "channel" ? "#" : ""}
            />
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingBottom: 28,
    gap: 12,
  },
  profileCard: {
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: {
    fontSize: 20,
    fontWeight: "700",
    marginTop: 14,
    textAlign: "center",
  },
  roleChip: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  roleChipText: {
    fontSize: 12,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
    textAlign: "center",
  },
  metaLine: {
    fontSize: 12,
    marginTop: 6,
    textAlign: "center",
  },
  section: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  detailBody: {
    flex: 1,
    minWidth: 0,
  },
  detailLabel: {
    fontSize: 11,
    fontWeight: "600",
  },
  detailValue: {
    fontSize: 14,
    fontWeight: "500",
    marginTop: 1,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  countText: {
    fontSize: 13,
    fontWeight: "600",
  },
  tabsRow: {
    flexDirection: "row",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    marginBottom: 12,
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
  centerBox: {
    paddingVertical: 20,
    alignItems: "center",
  },
  errorBox: {
    paddingVertical: 16,
    alignItems: "center",
    gap: 10,
  },
  errorText: {
    fontSize: 13,
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 8,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  emptyBox: {
    paddingVertical: 18,
    alignItems: "center",
    gap: 8,
  },
  emptyText: {
    fontSize: 13,
    textAlign: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
  },
  gridTile: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  gridImage: {
    width: "100%",
    height: "100%",
  },
  tileOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  fileIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  fileInfo: {
    flex: 1,
    minWidth: 0,
  },
  fileName: {
    fontSize: 14,
    fontWeight: "600",
  },
  fileMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  loadMoreBtn: {
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
  },
  loadMoreText: {
    fontSize: 13,
    fontWeight: "600",
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
  },
  memberName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
  },
  adminPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  adminText: {
    fontSize: 11,
    fontWeight: "700",
  },
  clearRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  clearText: {
    fontSize: 15,
    fontWeight: "600",
  },
  avatarBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  closeAvatarBtn: {
    position: "absolute",
    top: 48,
    right: 20,
    padding: 8,
  },
  fullAvatar: {
    width: "90%",
    height: "60%",
    borderRadius: 16,
  },
});
