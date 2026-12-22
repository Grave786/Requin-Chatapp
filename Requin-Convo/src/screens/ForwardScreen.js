import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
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
import { fetchConversations } from "../api/chats";
import { sendMessage } from "../api/messages";
import { getSocket } from "../socket/socket";
import { toId } from "../utils/format";
import Avatar from "../components/Avatar";
import { SkeletonList } from "../components/Skeleton";

const MAX_TARGETS = 5;

function isForwardableTextMessage(m) {
  if (!m || m.isDeletedForEveryone || m.isDeleted) return false;
  if (m.messageType === "call" || m.call?.kind) return false;
  const raw = String(m.message || "").trim();
  if (!raw) return false;
  // File/image/video/voice URLs cannot be re-referenced across conversations without backend support
  if (/^https?:\/\//i.test(raw) && m.messageType !== "feedback") return false;
  return true;
}

export default function ForwardScreen({ route, navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const rawMessages = Array.isArray(route?.params?.messages)
    ? route.params.messages
    : [];

  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [sending, setSending] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [sentSuccess, setSentSuccess] = useState(false);

  const loadTargets = useCallback(async () => {
    if (!user?._id) return;
    setLoading(true);
    try {
      const list = await fetchConversations({
        userId: user._id,
        role: user.role || "user",
      });
      setConversations(
        (list || []).filter(
          (c) =>
            c &&
            c.conversationId &&
            ["dm", "group", "channel"].includes(c.type)
        )
      );
    } catch {
      showAlert({
        type: "danger",
        title: "Could not load chats",
        message: "Failed to load conversations for forwarding.",
      });
    } finally {
      setLoading(false);
    }
  }, [user?._id, user?.role, showAlert]);

  useEffect(() => {
    loadTargets();
  }, [loadTargets]);

  const sortedList = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = conversations.filter((c) =>
      q ? String(c.title || "").toLowerCase().includes(q) : true
    );
    return [...filtered].sort((a, b) => {
      const aHas = a.lastMessagePreview || a.lastMessageAt ? 1 : 0;
      const bHas = b.lastMessagePreview || b.lastMessageAt ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      if (ta !== tb) return tb - ta;
      return String(a.title || "").localeCompare(String(b.title || ""));
    });
  }, [conversations, search]);

  const selectedTargets = useMemo(
    () => conversations.filter((c) => selectedKeys.has(c.key)),
    [conversations, selectedKeys]
  );

  const toggleTarget = (item) => {
    if (sending) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(item.key)) {
        next.delete(item.key);
        return next;
      }
      if (next.size >= MAX_TARGETS) {
        showAlert({
          type: "info",
          title: "Selection limit",
          message: `You can forward to at most ${MAX_TARGETS} chats at a time.`,
        });
        return prev;
      }
      next.add(item.key);
      return next;
    });
  };

  const handleSendForward = async () => {
    if (sending || selectedTargets.length === 0 || !user?._id) return;

    const chronological = [...rawMessages].sort(
      (a, b) =>
        new Date(a?.date || a?.createdAt || 0).getTime() -
        new Date(b?.date || b?.createdAt || 0).getTime()
    );
    const forwardable = chronological.filter(isForwardableTextMessage);
    const skippedCount = chronological.length - forwardable.length;

    if (forwardable.length === 0) {
      showAlert({
        type: "info",
        title: "Cannot forward attachments",
        message:
          "Forwarding files, images, voice messages, or call cards is not supported yet.",
      });
      return;
    }

    if (skippedCount > 0) {
      showAlert({
        type: "info",
        title: "Some items skipped",
        message: `${skippedCount} attachment/call ${
          skippedCount === 1 ? "item was" : "items were"
        } skipped; forwarding text messages.`,
      });
    }

    setSending(true);
    const totalOps = selectedTargets.length * forwardable.length;
    let doneOps = 0;
    let failedOps = 0;
    const sock = getSocket();

    for (const target of selectedTargets) {
      for (const msg of forwardable) {
        const text = String(msg.message || "").trim();
        doneOps += 1;
        setProgressText(`Forwarding ${doneOps} / ${totalOps}...`);
        try {
          const saved = await sendMessage({
            type: target.type,
            conversationId: toId(target.conversationId),
            title: target.title || "",
            userId: toId(user._id),
            username: user.username,
            peerUsername: target.title || "",
            text,
          });
          if (sock) {
            if (target.type === "dm") {
              sock.emit("send-msg", {
                id: saved?.id,
                to: target.title,
                from: user.username,
                message: text,
                date: saved?.date || new Date().toISOString(),
              });
            } else if (target.type === "group") {
              sock.emit("send-group-msg", {
                id: saved?.id,
                chatId: toId(target.conversationId),
                chatName: target.title,
                from: user.username,
                message: text,
                date: saved?.date || new Date().toISOString(),
              });
            } else if (target.type === "channel") {
              sock.emit("send-channel-msg", {
                id: saved?.id,
                channelId: toId(target.conversationId),
                from: user.username,
                message: text,
                date: saved?.date || new Date().toISOString(),
              });
            }
          }
        } catch {
          failedOps += 1;
        }
      }
    }

    setSending(false);
    setProgressText("");

    if (failedOps > 0) {
      showAlert({
        type: "danger",
        title: "Forward partially failed",
        message: `${failedOps} of ${totalOps} message sends failed.`,
      });
      return;
    }

    setSentSuccess(true);
    setTimeout(() => {
      navigation.goBack();
    }, 600);
  };

  const topPad = Math.max(insets.top, StatusBar.currentHeight || 0) + 8;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: topPad,
            backgroundColor: theme.header,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={8}
          style={styles.backBtn}
          accessibilityLabel="Close forward"
        >
          <Ionicons name="arrow-back" size={23} color={theme.headerText} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.headerText }]}>
          Forward to...
        </Text>
      </View>

      <View
        style={[
          styles.searchWrap,
          {
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
          },
        ]}
      >
        <Ionicons name="search-outline" size={18} color={theme.textSecondary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search conversations"
          placeholderTextColor={theme.textSecondary}
          style={[styles.searchInput, { color: theme.text }]}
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

      {loading ? (
        <SkeletonList count={8} />
      ) : (
        <FlatList
          data={sortedList}
          keyExtractor={(item) => item.key}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const checked = selectedKeys.has(item.key);
            return (
              <Pressable
                onPress={() => toggleTarget(item)}
                android_ripple={{ color: theme.surfaceAlt }}
                style={[
                  styles.row,
                  {
                    backgroundColor: checked
                      ? theme.accentSoft
                      : theme.background,
                    borderBottomColor: theme.border,
                  },
                ]}
              >
                <Avatar
                  src={item.avatar}
                  name={item.title || "Chat"}
                  size="sm"
                  iconText={item.type === "channel" ? "#" : ""}
                />
                <View style={styles.rowText}>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowTitle, { color: theme.text }]}
                  >
                    {item.title}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.rowSub, { color: theme.textSecondary }]}
                  >
                    {item.type === "group"
                      ? "Group"
                      : item.type === "channel"
                      ? "Channel"
                      : "Direct message"}
                  </Text>
                </View>
                <View
                  style={[
                    styles.checkCircle,
                    {
                      borderColor: checked ? theme.primary : theme.border,
                      backgroundColor: checked ? theme.primary : "transparent",
                    },
                  ]}
                >
                  {checked ? (
                    <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {selectedTargets.length > 0 || sentSuccess ? (
        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: theme.surface,
              borderTopColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 10) + 6,
            },
          ]}
        >
          <Text
            numberOfLines={1}
            style={[styles.selectedNames, { color: theme.text }]}
          >
            {sentSuccess
              ? "Forwarded"
              : progressText || selectedTargets.map((t) => t.title).join(", ")}
          </Text>
          <Pressable
            onPress={handleSendForward}
            disabled={sending || sentSuccess}
            style={[
              styles.sendBtn,
              { backgroundColor: sentSuccess ? theme.success : theme.primary },
            ]}
            accessibilityLabel="Forward selected messages"
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons
                name={sentSuccess ? "checkmark" : "send"}
                size={19}
                color="#FFFFFF"
              />
            )}
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginVertical: 10,
    paddingHorizontal: 14,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: "600",
  },
  rowSub: {
    fontSize: 12,
    marginTop: 1,
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  selectedNames: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "600",
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
  },
});
