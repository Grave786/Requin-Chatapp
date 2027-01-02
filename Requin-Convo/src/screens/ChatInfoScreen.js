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
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useAlert } from "../components/AppAlert";
import { getFriendlyError } from "../api/client";
import { fetchConversationDetails, fetchConversationFiles } from "../api/chatInfo";
import { clearChat, getSignedFileUrl } from "../api/messages";
import {
  addGroupMember,
  canManageGroupMembers,
  canRenameGroup,
  deleteGroup,
  exitGroup,
  removeGroupParticipant,
  renameGroup,
} from "../api/groups";
import { invalidateConversationsCache } from "../utils/cache";
import { formatChatTime, toId } from "../utils/format";
import { downloadToCache, openOrShare } from "../utils/fileOpen";
import ScreenHeader from "../components/ScreenHeader";
import Avatar from "../components/Avatar";
import MemberPicker from "../components/MemberPicker";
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
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editName, setEditName] = useState("");
  const [editImage, setEditImage] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [addMembersVisible, setAddMembersVisible] = useState(false);
  const [pendingMemberIds, setPendingMemberIds] = useState([]);
  const [addingMembers, setAddingMembers] = useState(false);
  const [removingMemberId, setRemovingMemberId] = useState("");
  const [leavingOrDeleting, setLeavingOrDeleting] = useState(false);

  const filesReqIdRef = useRef(0);
  const filesAbortRef = useRef(null);

  const reloadDetails = useCallback(
    (signal) => {
      setDetailsLoading(true);
      return fetchConversationDetails({
        type,
        conversationId: cid,
        userId: user?._id,
        role: user?.role || "user",
        signal,
      })
        .then((res) => {
          if (!signal?.aborted) {
            setDetails(res);
          }
        })
        .catch(() => {
          // non-fatal, fallback to route params
        })
        .finally(() => {
          if (!signal?.aborted) {
            setDetailsLoading(false);
          }
        });
    },
    [type, cid, user?._id, user?.role]
  );

  useEffect(() => {
    const controller = new AbortController();
    reloadDetails(controller.signal);
    return () => controller.abort();
  }, [reloadDetails]);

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
      const dl = await downloadToCache(url, item?.fileName || "file");
      if (dl.ok && dl.uri) {
        const shared = await openOrShare(dl.uri, item?.mimeType);
        if (typeof __DEV__ !== "undefined" && __DEV__) {
          console.log(`[viewer] open kind=file ${shared.ok ? "ok" : "failed"}`);
        }
        if (shared.ok) return;
      }
      if (typeof __DEV__ !== "undefined" && __DEV__) {
        console.log("[viewer] open kind=file failed");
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
  const adminMember = members.find((m) => m.isAdmin);
  const groupAdminId = toId(adminMember?.id);
  const isGroup = type === "group";
  const allowRename = isGroup && canRenameGroup(user);
  const allowManageMembers = isGroup && canManageGroupMembers(user, groupAdminId);

  const handleOpenEdit = () => {
    setEditName(displayName);
    setEditImage(null);
    setEditModalVisible(true);
  };

  const handlePickGroupIcon = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert({
        type: "warning",
        title: "Permission needed",
        message: "Please allow photo access in Settings to change the group icon.",
      });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!res.canceled && Array.isArray(res.assets) && res.assets[0]) {
      const a = res.assets[0];
      setEditImage({
        uri: a.uri,
        name: a.fileName || `group-${Date.now()}.jpg`,
        type: a.mimeType || "image/jpeg",
      });
    }
  };

  const handleSaveEdit = async () => {
    const clean = editName.trim();
    if (!clean || savingEdit) return;
    setSavingEdit(true);
    try {
      const updated = await renameGroup({
        chatId: cid,
        chatName: clean,
        imageFile: editImage,
      });
      const nextName = updated?.chatName || clean;
      const nextAvatar = updated?.profilePic || displayAvatar;
      setDetails((prev) => ({ ...(prev || {}), name: nextName, avatar: nextAvatar }));
      invalidateConversationsCache(user?.orgId, user?._id);
      DeviceEventEmitter.emit("rq-conversations-changed");
      DeviceEventEmitter.emit("rq-group-renamed", {
        conversationId: cid,
        title: nextName,
        avatar: nextAvatar,
      });
      setEditModalVisible(false);
    } catch (err) {
      const status = err?.response?.status;
      showAlert({
        type: "danger",
        title: status === 403 ? "Permission denied" : "Update failed",
        message:
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          getFriendlyError(err),
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmAddMembers = async () => {
    if (addingMembers || pendingMemberIds.length === 0) return;
    setAddingMembers(true);
    try {
      for (const uidToAdd of pendingMemberIds) {
        await addGroupMember({ chatId: cid, userIdToAdd: uidToAdd });
      }
      setAddMembersVisible(false);
      setPendingMemberIds([]);
      await reloadDetails();
      invalidateConversationsCache(user?.orgId, user?._id);
      DeviceEventEmitter.emit("rq-conversations-changed");
    } catch (err) {
      const status = err?.response?.status;
      showAlert({
        type: "danger",
        title: status === 403 ? "Permission denied" : "Could not add members",
        message:
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          getFriendlyError(err),
      });
    } finally {
      setAddingMembers(false);
    }
  };

  const handleRemoveMember = async (member) => {
    if (!member?.id || removingMemberId) return;
    const ok = await confirm({
      title: "Remove member?",
      message: `Remove ${member.name} from this group?`,
      confirmText: "Remove",
      destructive: true,
    });
    if (!ok) return;
    setRemovingMemberId(member.id);
    try {
      await removeGroupParticipant({ chatId: cid, participantId: member.id });
      await reloadDetails();
      invalidateConversationsCache(user?.orgId, user?._id);
      DeviceEventEmitter.emit("rq-conversations-changed");
    } catch (err) {
      const status = err?.response?.status;
      showAlert({
        type: "danger",
        title: status === 403 ? "Permission denied" : "Remove failed",
        message:
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          getFriendlyError(err),
      });
    } finally {
      setRemovingMemberId("");
    }
  };

  const handleLeaveGroup = async () => {
    if (leavingOrDeleting) return;
    const ok = await confirm({
      title: "Leave group?",
      message: `You will no longer receive messages from "${displayName}".`,
      confirmText: "Leave",
      destructive: true,
    });
    if (!ok) return;
    setLeavingOrDeleting(true);
    try {
      await exitGroup({ chatId: cid });
      invalidateConversationsCache(user?.orgId, user?._id);
      DeviceEventEmitter.emit("rq-conversations-changed");
      DeviceEventEmitter.emit("rq-chat-removed", {
        conversationType: "group",
        conversationId: cid,
        silent: true,
      });
      navigation.navigate("MainTabs");
    } catch (err) {
      const status = err?.response?.status;
      showAlert({
        type: "danger",
        title: status === 403 ? "Permission denied" : "Could not leave group",
        message:
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          getFriendlyError(err),
      });
    } finally {
      setLeavingOrDeleting(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (leavingOrDeleting) return;
    const ok = await confirm({
      title: "Delete group?",
      message: `Remove "${displayName}" from your workspace view?`,
      confirmText: "Delete",
      destructive: true,
    });
    if (!ok) return;
    setLeavingOrDeleting(true);
    try {
      await deleteGroup({ chatId: cid, userId: user?._id });
      invalidateConversationsCache(user?.orgId, user?._id);
      DeviceEventEmitter.emit("rq-conversations-changed");
      DeviceEventEmitter.emit("rq-chat-removed", {
        conversationType: "group",
        conversationId: cid,
        silent: true,
      });
      navigation.navigate("MainTabs");
    } catch (err) {
      const status = err?.response?.status;
      showAlert({
        type: "danger",
        title: status === 403 ? "Permission denied" : "Could not delete group",
        message:
          err?.response?.data?.message ||
          err?.response?.data?.msg ||
          getFriendlyError(err),
      });
    } finally {
      setLeavingOrDeleting(false);
    }
  };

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
              type={type}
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

          {isGroup && (allowRename || allowManageMembers) ? (
            <View style={styles.groupActionsRow}>
              {allowRename ? (
                <Pressable
                  onPress={handleOpenEdit}
                  style={[
                    styles.groupActionPill,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Ionicons name="create-outline" size={16} color={theme.primary} />
                  <Text style={[styles.groupActionText, { color: theme.text }]}>
                    Edit group
                  </Text>
                </Pressable>
              ) : null}
              {allowManageMembers ? (
                <Pressable
                  onPress={() => {
                    setPendingMemberIds([]);
                    setAddMembersVisible(true);
                  }}
                  style={[
                    styles.groupActionPill,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Ionicons name="person-add-outline" size={16} color={theme.primary} />
                  <Text style={[styles.groupActionText, { color: theme.text }]}>
                    Add members
                  </Text>
                </Pressable>
              ) : null}
            </View>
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
                  <Avatar
                    src={m.avatar}
                    name={m.name}
                    size="sm"
                    onPress={
                      m.id &&
                      m.name &&
                      String(m.name).toLowerCase() !== "unknown member"
                        ? () =>
                            navigation.navigate("UserProfile", {
                              userId: String(m.id),
                              name: m.name,
                              avatar: m.avatar || "",
                            })
                        : undefined
                    }
                  />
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
                  {allowManageMembers &&
                  toId(m.id) !== toId(user?._id) &&
                  !m.isAdmin ? (
                    <Pressable
                      onPress={() => handleRemoveMember(m)}
                      disabled={removingMemberId === m.id}
                      hitSlop={8}
                      style={styles.removeBtn}
                      accessibilityLabel="Remove member"
                    >
                      {removingMemberId === m.id ? (
                        <ActivityIndicator size="small" color={theme.danger} />
                      ) : (
                        <Ionicons
                          name="person-remove-outline"
                          size={18}
                          color={theme.danger}
                        />
                      )}
                    </Pressable>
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

        {isGroup ? (
          <Pressable
            onPress={handleLeaveGroup}
            disabled={leavingOrDeleting}
            android_ripple={{ color: theme.surfaceAlt }}
            style={({ pressed }) => [
              styles.clearRow,
              { backgroundColor: theme.surface, borderColor: theme.border },
              pressed ? { backgroundColor: theme.surfaceAlt } : null,
            ]}
          >
            <Ionicons name="exit-outline" size={20} color={theme.danger} />
            <Text style={[styles.clearText, { color: theme.danger }]}>
              Leave group
            </Text>
          </Pressable>
        ) : null}

        {isGroup && allowManageMembers ? (
          <Pressable
            onPress={handleDeleteGroup}
            disabled={leavingOrDeleting}
            android_ripple={{ color: theme.surfaceAlt }}
            style={({ pressed }) => [
              styles.clearRow,
              { backgroundColor: theme.surface, borderColor: theme.border },
              pressed ? { backgroundColor: theme.surfaceAlt } : null,
            ]}
          >
            <Ionicons name="close-circle-outline" size={20} color={theme.danger} />
            <Text style={[styles.clearText, { color: theme.danger }]}>
              Delete group
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <Modal
        visible={avatarModalVisible}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={() => setAvatarModalVisible(false)}
      >
        <View style={styles.avatarBackdrop}>
          <View
            style={[
              styles.avatarTopBar,
              {
                paddingTop:
                  Math.max(insets.top, StatusBar.currentHeight || 0) + 8,
              },
            ]}
          >
            <Pressable
              onPress={() => setAvatarModalVisible(false)}
              hitSlop={12}
              style={styles.avatarTopBtn}
              accessibilityLabel="Close photo"
            >
              <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
            </Pressable>
            <Text numberOfLines={1} style={styles.avatarTopTitle}>
              {displayName}
            </Text>
            <Pressable
              onPress={() => setAvatarModalVisible(false)}
              hitSlop={12}
              style={styles.avatarTopBtn}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </Pressable>
          </View>

          <Pressable
            style={styles.avatarCenterArea}
            onPress={() => setAvatarModalVisible(false)}
          >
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
                type={type}
              />
            )}
          </Pressable>
        </View>
      </Modal>

      <Modal
        visible={editModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !savingEdit && setEditModalVisible(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <View
            style={[
              styles.editCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.editTitle, { color: theme.text }]}>
              Edit group
            </Text>

            <Pressable onPress={handlePickGroupIcon} style={styles.editIconBtn}>
              <Avatar
                src={editImage?.uri || displayAvatar}
                name={editName || displayName}
                size="lg"
                type="group"
              />
              <Text style={[styles.changeIconText, { color: theme.primary }]}>
                Change icon
              </Text>
            </Pressable>

            <TextInput
              value={editName}
              onChangeText={setEditName}
              placeholder="Group name"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.editInput,
                {
                  color: theme.text,
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
              maxLength={80}
              editable={!savingEdit}
            />

            <View style={styles.editBtns}>
              <Pressable
                onPress={() => setEditModalVisible(false)}
                disabled={savingEdit}
                style={[styles.editBtn, { borderColor: theme.border }]}
              >
                <Text style={{ color: theme.textSecondary, fontWeight: "600" }}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveEdit}
                disabled={savingEdit || !editName.trim()}
                style={[
                  styles.editBtn,
                  {
                    backgroundColor:
                      editName.trim() ? theme.primary : theme.surfaceAlt,
                    borderColor: "transparent",
                  },
                ]}
              >
                {savingEdit ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                    Save
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={addMembersVisible}
        animationType="slide"
        onRequestClose={() => !addingMembers && setAddMembersVisible(false)}
      >
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          <ScreenHeader
            title="Add members"
            subtitle={`${pendingMemberIds.length} selected`}
            onBack={() => !addingMembers && setAddMembersVisible(false)}
          />
          <MemberPicker
            userId={user?._id}
            selectedIds={pendingMemberIds}
            excludeIds={members.map((m) => toId(m.id)).filter(Boolean)}
            onChangeSelected={setPendingMemberIds}
          />
          <View
            style={[
              styles.addFooter,
              {
                backgroundColor: theme.surface,
                borderTopColor: theme.border,
                paddingBottom: Math.max(insets.bottom, 12),
              },
            ]}
          >
            <Pressable
              onPress={handleConfirmAddMembers}
              disabled={addingMembers || pendingMemberIds.length === 0}
              style={[
                styles.addConfirmBtn,
                {
                  backgroundColor:
                    pendingMemberIds.length > 0
                      ? theme.primary
                      : theme.surfaceAlt,
                },
              ]}
            >
              {addingMembers ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text
                  style={{
                    color:
                      pendingMemberIds.length > 0
                        ? "#FFFFFF"
                        : theme.textSecondary,
                    fontWeight: "700",
                    fontSize: 15,
                  }}
                >
                  Add {pendingMemberIds.length > 0 ? `(${pendingMemberIds.length})` : ""}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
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
  groupActionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 10,
    marginTop: 14,
  },
  groupActionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  groupActionText: {
    fontSize: 13,
    fontWeight: "600",
  },
  removeBtn: {
    padding: 6,
  },
  modalBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  editCard: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    gap: 14,
  },
  editTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  editIconBtn: {
    alignItems: "center",
    gap: 6,
  },
  changeIconText: {
    fontSize: 13,
    fontWeight: "600",
  },
  editInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  editBtns: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  editBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  addFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addConfirmBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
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
    backgroundColor: "#000000",
  },
  avatarTopBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 12,
    gap: 10,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  avatarTopBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarTopTitle: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
  },
  avatarCenterArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  fullAvatar: {
    width: "100%",
    height: "100%",
  },
});
