import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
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
import { fetchThreadReplies, postThreadReply } from "../api/threads";
import { getSocket } from "../socket/socket";
import { formatChatTime, formatMessagePreview, toId } from "../utils/format";
import ScreenHeader from "../components/ScreenHeader";
import Avatar from "../components/Avatar";
import RichText from "../components/RichText";
import { SkeletonMessageList } from "../components/Skeleton";

function getMsgId(m) {
  return toId(m?.id || m?.Id || m?._id || "");
}

function mergeReplies(existing, incoming) {
  const map = new Map();
  for (const r of [...existing, ...incoming]) {
    const key = getMsgId(r);
    if (key) map.set(key, r);
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
}

export default function ThreadScreen({ route, navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert } = useAlert();
  const insets = useSafeAreaInsets();

  const {
    parentId: rawParentId = "",
    parentMessage = null,
    conversation = null,
  } = route?.params || {};

  const parentId = toId(rawParentId || getMsgId(parentMessage));
  const myId = toId(user?._id);

  const [parent, setParent] = useState(parentMessage);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);

  const listRef = useRef(null);

  const loadThread = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!parentId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const res = await fetchThreadReplies({ parentId, limit: 30 });
        if (res.parent) setParent(res.parent);
        setReplies(mergeReplies([], res.replies));
      } catch (err) {
        setError(getFriendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [parentId]
  );

  useEffect(() => {
    loadThread();
  }, [loadThread]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !parentId) return;

    const onReplyReceived = (payload) => {
      if (toId(payload?.parentMessageId) !== parentId || !payload?.reply) return;
      setReplies((prev) => mergeReplies(prev, [payload.reply]));
    };

    const onReplyUpdated = (payload) => {
      if (toId(payload?.parentMessageId) !== parentId) return;
      const rid = toId(payload?.replyId);
      setReplies((prev) =>
        prev.map((r) =>
          getMsgId(r) === rid
            ? { ...r, message: payload.message, editedAt: payload.editedAt }
            : r
        )
      );
    };

    const onReplyDeleted = (payload) => {
      if (toId(payload?.parentMessageId) !== parentId) return;
      const rid = toId(payload?.replyId);
      setReplies((prev) =>
        prev.map((r) =>
          getMsgId(r) === rid
            ? { ...r, isDeleted: true, message: "This message was deleted" }
            : r
        )
      );
    };

    sock.on("thread-reply-received", onReplyReceived);
    sock.on("thread-reply-updated", onReplyUpdated);
    sock.on("thread-reply-deleted", onReplyDeleted);

    return () => {
      sock.off("thread-reply-received", onReplyReceived);
      sock.off("thread-reply-updated", onReplyUpdated);
      sock.off("thread-reply-deleted", onReplyDeleted);
    };
  }, [parentId]);

  const handleSendReply = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || sending || !parentId) return;
    setSending(true);
    try {
      const res = await postThreadReply({ parentId, text: trimmed });
      if (res.reply) {
        setReplies((prev) => mergeReplies(prev, [res.reply]));
      }
      setReplyText("");
      setTimeout(() => {
        listRef.current?.scrollToEnd?.({ animated: true });
      }, 60);
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Reply failed",
        message: getFriendlyError(err),
      });
    } finally {
      setSending(false);
    }
  };

  const parentSender =
    String(parent?.sender?.username || parent?.sender?.name || "").trim() ||
    "Unknown member";
  const parentContent = parent?.isDeleted
    ? "This message was deleted"
    : formatMessagePreview(
        parent?.message,
        parent?.messageDetails,
        parent?.messageType
      ) || String(parent?.message || "");

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.chatBg, paddingBottom: insets.bottom },
      ]}
    >
      <ScreenHeader
        title="Thread"
        subtitle={conversation?.name || ""}
        onBack={() => navigation.goBack()}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {loading && replies.length === 0 ? (
          <SkeletonMessageList count={6} />
        ) : error && replies.length === 0 ? (
          <View style={styles.center}>
            <Ionicons name="alert-circle-outline" size={38} color={theme.danger} />
            <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
            <Pressable
              onPress={() => loadThread()}
              style={[styles.retryBtn, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={replies}
            keyExtractor={(item, idx) => getMsgId(item) || String(idx)}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => loadThread({ isRefresh: true })}
                tintColor={theme.primary}
                colors={[theme.primary]}
              />
            }
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={
              parent ? (
                <View
                  style={[
                    styles.parentCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.parentHeader}>
                    <Avatar
                      src={parent?.sender?.profilePicture}
                      name={parentSender}
                      size="sm"
                    />
                    <View style={styles.parentMeta}>
                      <Text
                        numberOfLines={1}
                        style={[styles.parentSender, { color: theme.text }]}
                      >
                        {parentSender}
                      </Text>
                      <Text style={[styles.timeText, { color: theme.textSecondary }]}>
                        {formatChatTime(parent?.date)}
                      </Text>
                    </View>
                  </View>
                  {parent?.isDeleted ? (
                    <Text style={[styles.parentText, { color: theme.textSecondary }]}>
                      {parentContent}
                    </Text>
                  ) : (
                    <RichText
                      text={parentContent}
                      style={[styles.parentText, { color: theme.text }]}
                    />
                  )}
                  <Text style={[styles.repliesDivider, { color: theme.primary }]}>
                    {replies.length} {replies.length === 1 ? "reply" : "replies"}
                  </Text>
                </View>
              ) : null
            }
            ListEmptyComponent={
              <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                No replies yet. Start the thread below.
              </Text>
            }
            renderItem={({ item }) => {
              const senderId = toId(item?.sender?.id || item?.sender?._id || item?.sender);
              const isSelf = Boolean(item?.fromSelf || (myId && senderId === myId));
              const senderName = isSelf
                ? user?.username || "You"
                : String(item?.sender?.username || item?.sender?.name || "").trim() ||
                  "Unknown member";
              const body = item?.isDeleted
                ? "This message was deleted"
                : formatMessagePreview(
                    item?.message,
                    item?.messageDetails,
                    item?.messageType
                  ) || String(item?.message || "");

              return (
                <View
                  style={[
                    styles.replyRow,
                    isSelf ? styles.replyRowRight : styles.replyRowLeft,
                  ]}
                >
                  <View
                    style={[
                      styles.replyBubble,
                      {
                        backgroundColor: isSelf
                          ? theme.bubbleOut
                          : theme.bubbleIn,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    {!isSelf ? (
                      <Text
                        numberOfLines={1}
                        style={[styles.replySender, { color: theme.primary }]}
                      >
                        {senderName}
                      </Text>
                    ) : null}
                    {item?.isDeleted ? (
                      <Text
                        style={[
                          styles.replyText,
                          { color: theme.textSecondary },
                        ]}
                      >
                        {body}
                      </Text>
                    ) : (
                      <RichText
                        text={body}
                        style={[styles.replyText, { color: theme.text }]}
                      />
                    )}
                    <Text style={[styles.replyTime, { color: theme.textSecondary }]}>
                      {formatChatTime(item?.date)}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        )}

        <View
          style={[
            styles.composerWrap,
            { backgroundColor: theme.chatBg, borderTopColor: theme.border },
          ]}
        >
          <View
            style={[
              styles.inputPill,
              {
                backgroundColor: theme.composerInput,
                borderColor: theme.border,
              },
            ]}
          >
            <TextInput
              value={replyText}
              onChangeText={setReplyText}
              placeholder="Reply in thread..."
              placeholderTextColor={theme.textSecondary}
              multiline
              maxLength={4000}
              style={[styles.input, { color: theme.text }]}
            />
          </View>
          <Pressable
            onPress={handleSendReply}
            disabled={sending || !replyText.trim()}
            style={[
              styles.sendBtn,
              {
                backgroundColor: theme.accent,
                opacity: sending || !replyText.trim() ? 0.5 : 1,
              },
            ]}
            accessibilityLabel="Send reply"
          >
            {sending ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="send" size={18} color="#FFFFFF" />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    gap: 10,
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
  listContent: {
    padding: 12,
    gap: 8,
  },
  parentCard: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 8,
    gap: 8,
  },
  parentHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  parentMeta: {
    flex: 1,
    minWidth: 0,
  },
  parentSender: {
    fontSize: 14,
    fontWeight: "700",
  },
  timeText: {
    fontSize: 11,
  },
  parentText: {
    fontSize: 15,
    lineHeight: 21,
  },
  repliesDivider: {
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
  },
  emptyText: {
    textAlign: "center",
    fontSize: 13,
    paddingVertical: 24,
  },
  replyRow: {
    flexDirection: "row",
  },
  replyRowRight: {
    justifyContent: "flex-end",
  },
  replyRowLeft: {
    justifyContent: "flex-start",
  },
  replyBubble: {
    maxWidth: "82%",
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  replySender: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 2,
  },
  replyText: {
    fontSize: 14,
    lineHeight: 20,
  },
  replyTime: {
    fontSize: 10,
    alignSelf: "flex-end",
    marginTop: 3,
  },
  composerWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputPill: {
    flex: 1,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 44,
    maxHeight: 110,
    justifyContent: "center",
  },
  input: {
    fontSize: 15,
    paddingVertical: 0,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
});
