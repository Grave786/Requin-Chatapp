import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import { useIsFocused } from "@react-navigation/native";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../theme/theme";
import { useCall } from "../calls/CallContext";
import { useGroupCall } from "../calls/GroupCallContext";
import { useAlert } from "../components/AppAlert";
import GroupCallJoinBar from "../components/GroupCallJoinBar";
import apiClient, { getFriendlyError } from "../api/client";
import {
  bulkDeleteMessages,
  clearChat,
  deleteMessageById,
  fetchMessages,
  markRead,
  MESSAGE_PAGE_SIZE,
  searchMessages,
  toggleMessageReaction,
} from "../api/messages";
import { fetchSavedIds, saveMessage, unsaveMessage } from "../api/saved";
import { sendFileMessage, uploadFileToSpaces } from "../api/upload";
import { getSocket, onSocketChange } from "../socket/socket";
import { formatMessagePreview, toId } from "../utils/format";
import { runAfterTransition } from "../utils/idle";
import useKeyboardInset from "../hooks/useKeyboardInset";
import {
  getCached,
  invalidate as invalidateMessageCache,
  reconcileFreshWindow,
  setCached,
} from "../utils/messageCache";
import ChatHeader from "../components/ChatHeader";
import ChatMenu from "../components/ChatMenu";
import ChatThemeModal from "../components/ChatThemeModal";
import {
  getConversationPref,
  loadConversationPreferences,
  saveConversationPreference,
  subscribeConversationPrefs,
} from "../state/chatPrefsStore";
import { resolveChatTheme } from "../theme/chatThemes";
import ChatSearchBar from "../components/ChatSearchBar";
import ChatSkeleton from "../components/ChatSkeleton";
import SelectionBar from "../components/SelectionBar";
import MessageInfoSheet from "../components/MessageInfoSheet";
import ReactionPicker from "../components/ReactionPicker";
import SwipeableMessage from "../components/SwipeableMessage";
import HighlightableRow from "../components/HighlightableRow";
import AttachmentSheet from "../components/AttachmentSheet";
import AttachmentPreview from "../components/AttachmentPreview";
import MessageBubble from "../components/MessageBubble";
import DateSeparator from "../components/DateSeparator";
import Composer from "../components/Composer";
import { DELETE_FOR_EVERYONE_WINDOW_MS } from "../components/MessageActionsSheet";

function getMsgId(m) {
  return toId(m?.id || m?.Id || m?._id || m?.tempId || "");
}

function isDifferentDay(a, b) {
  if (!a || !b) return true;
  const da = new Date(a);
  const db = new Date(b);

  return (
    da.getFullYear() !== db.getFullYear() ||
    da.getMonth() !== db.getMonth() ||
    da.getDate() !== db.getDate()
  );
}

function mergeUniqueMessages(existing, incoming, { prepend = false } = {}) {
  const map = new Map();
  const list = prepend ? [...incoming, ...existing] : [...existing, ...incoming];
  for (const m of list) {
    const key = getMsgId(m);
    if (!key) continue;
    const prev = map.get(key);
    map.set(key, prev ? { ...prev, ...m } : m);
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
}

function TypingDotsBanner({ label, theme }) {
  const dots = useRef([
    new Animated.Value(0.35),
    new Animated.Value(0.35),
    new Animated.Value(0.35),
  ]).current;

  useEffect(() => {
    const anims = dots.map((val, idx) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(idx * 160),
          Animated.timing(val, {
            toValue: 1,
            duration: 320,
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0.35,
            duration: 320,
            useNativeDriver: true,
          }),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [dots]);

  return (
    <View style={styles.typingBanner}>
      <View
        style={[
          styles.typingPill,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.typingDotsRow}>
          {dots.map((opacity, idx) => (
            <Animated.View
              key={idx}
              style={[
                styles.typingDot,
                { backgroundColor: theme.primary, opacity },
              ]}
            />
          ))}
        </View>
        {label ? (
          <Text
            numberOfLines={1}
            style={[styles.typingBannerText, { color: theme.textSecondary }]}
          >
            {label}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export default function ChatScreen({ route, navigation }) {
  const { user } = useAuth();
  const { theme, colors } = useTheme();
  const { startCall } = useCall();
  const {
    startGroupCall,
    joinGroupCall,
    checkGroupCallStatus,
    groupCall,
  } = useGroupCall();
  const [groupCallStatus, setGroupCallStatus] = useState(null);
  const { showAlert, confirm } = useAlert();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardInset();
  const isFocused = useIsFocused();

  const {
    conversationId = "",
    type = "dm",
    title = "Chat",
    avatar = "",
  } = route?.params || {};

  const cid = toId(conversationId);
  const isDm = type === "dm";
  const isGroupOrChannel = type === "group" || type === "channel";
  const roomJoinedRef = useRef(isDm);
  const roomJoinWaitersRef = useRef([]);

  const initialCacheEntry = useMemo(
    () => getCached(user?._id, cid),
    [user?._id, cid]
  );

  const [messages, setMessages] = useState(() =>
    initialCacheEntry ? [...initialCacheEntry.messages].reverse() : []
  );
  const [loadingInitial, setLoadingInitial] = useState(!initialCacheEntry);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(Boolean(initialCacheEntry?.hasMore));
  const [hasMoreNewer, setHasMoreNewer] = useState(false);
  const [nextCursor, setNextCursor] = useState(initialCacheEntry?.cursor || null);
  const [error, setError] = useState("");
  const [offlineNotice, setOfflineNotice] = useState(false);
  const [typingUsers, setTypingUsers] = useState([]);
  const typingTimersRef = useRef(new Map());
  const [appState, setAppState] = useState(AppState.currentState);
  const [replyingTo, setReplyingTo] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [savedIds, setSavedIds] = useState(() => new Set());
  const [snackbarMsg, setSnackbarMsg] = useState("");
  const [attachmentSheetOpen, setAttachmentSheetOpen] = useState(false);
  const [previewFiles, setPreviewFiles] = useState([]);
  const [showScrollToLatest, setShowScrollToLatest] = useState(false);
  const [scrolledUnreadCount, setScrolledUnreadCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [convPref, setConvPref] = useState(() => getConversationPref(type, cid));
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [searchRetryTick, setSearchRetryTick] = useState(0);
  const [highlightedMessageId, setHighlightedMessageId] = useState("");
  const [infoMessage, setInfoMessage] = useState(null);
  const [composerFocusTick, setComposerFocusTick] = useState(0);

  const olderInFlightRef = useRef(false);
  const olderLoadedRef = useRef(false);
  const abortRef = useRef(null);
  const cancelIdleRefreshRef = useRef(null);
  const searchAbortRef = useRef(null);
  const listRef = useRef(null);
  const isScrolledUpRef = useRef(false);
  const scrollOffsetRef = useRef(0);
  const prevKeyboardHeightRef = useRef(0);

  useEffect(() => {
    const prevH = prevKeyboardHeightRef.current;
    prevKeyboardHeightRef.current = keyboardHeight;
    if (prevH === 0 && keyboardHeight > 0 && scrollOffsetRef.current <= 300) {
      requestAnimationFrame(() => {
        listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
      });
    }
  }, [keyboardHeight]);

  const snackbarTimerRef = useRef(null);
  const uploadControllersRef = useRef(new Map());

  const showSnackbar = useCallback((text) => {
    setSnackbarMsg(text);
    if (snackbarTimerRef.current) clearTimeout(snackbarTimerRef.current);
    snackbarTimerRef.current = setTimeout(() => {
      setSnackbarMsg("");
    }, 1500);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchSavedIds({ signal: controller.signal })
      .then((ids) => {
        if (!controller.signal.aborted) {
          setSavedIds(new Set(ids));
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const markConversationReadNow = useCallback(() => {
    if (!isFocused || appState !== "active" || !cid || searchOpen) return;
    markRead({
      type,
      conversationId: cid,
      peerUsername: isDm ? title : "",
    });
  }, [isFocused, appState, cid, type, isDm, title, searchOpen]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppState(next);
    });
    return () => sub?.remove?.();
  }, []);

  useEffect(() => {
    markConversationReadNow();
  }, [markConversationReadNow, messages.length]);

  const loadInitial = useCallback(async () => {
    if (!user?._id || !cid) return;
    if (abortRef.current) abortRef.current.abort();
    if (cancelIdleRefreshRef.current) {
      cancelIdleRefreshRef.current();
      cancelIdleRefreshRef.current = null;
    }
    const controller = new AbortController();
    abortRef.current = controller;

    const cached = getCached(user._id, cid);
    if (cached) {
      setMessages([...cached.messages].reverse());
      setHasMore(Boolean(cached.hasMore));
      setNextCursor(cached.cursor || null);
      setLoadingInitial(false);
      setError("");

      cancelIdleRefreshRef.current = runAfterTransition(async () => {
        if (controller.signal.aborted) return;
        try {
          const res = await fetchMessages({
            type,
            conversationId: cid,
            userId: user._id,
            username: user.username,
            peerUsername: title,
            limit: MESSAGE_PAGE_SIZE,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          setOfflineNotice(false);
          setMessages((prev) => {
            const next = reconcileFreshWindow(prev, res.items);
            if (
              prev.length === next.length &&
              prev.every(
                (m, i) =>
                  getMsgId(m) === getMsgId(next[i]) &&
                  m?.editedAt === next[i]?.editedAt &&
                  m?.isDeletedForEveryone === next[i]?.isDeletedForEveryone &&
                  m?.readAt === next[i]?.readAt &&
                  m?.deliveredAt === next[i]?.deliveredAt
              )
            ) {
              return prev;
            }
            return next;
          });
          if (!olderLoadedRef.current) {
            setHasMore(res.hasMore);
            setNextCursor(res.nextCursor);
          }
          setHasMoreNewer(Boolean(res.hasMoreNewer));
          setCached(user._id, cid, {
            messages: [...(res.items || [])].reverse(),
            cursor: res.nextCursor,
            hasMore: res.hasMore,
          });
        } catch (err) {
          if (err && !err.response && err?.name !== "CanceledError" && err?.code !== "ERR_CANCELED") {
            setOfflineNotice(true);
          }
        }
      });
      return;
    }

    setLoadingInitial(true);
    setError("");

    try {
      const res = await fetchMessages({
        type,
        conversationId: cid,
        userId: user._id,
        username: user.username,
        peerUsername: title,
        limit: MESSAGE_PAGE_SIZE,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setMessages(res.items);
      setHasMore(res.hasMore);
      setHasMoreNewer(Boolean(res.hasMoreNewer));
      setNextCursor(res.nextCursor);
      setCached(user._id, cid, {
        messages: [...(res.items || [])].reverse(),
        cursor: res.nextCursor,
        hasMore: res.hasMore,
      });
    } catch (err) {
      if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
      setError(
        err?.response?.data?.msg ||
          err?.response?.data?.message ||
          "Could not load messages."
      );
    } finally {
      if (!controller.signal.aborted) setLoadingInitial(false);
    }
  }, [user?._id, user?.username, cid, type, title]);

  // Keep in-memory cache and chat list preview synchronized after send, receive, delete, or reaction
  useEffect(() => {
    if (loadingInitial || !user?._id || !cid) return;
    if (messages.length === 0) {
      DeviceEventEmitter.emit("rq-chat-last-message", {
        type,
        conversationId: cid,
        message: null,
        forceReplace: true,
      });
      return;
    }
    const newest30 = messages.slice(-MESSAGE_PAGE_SIZE).reverse();
    setCached(user._id, cid, {
      messages: newest30,
      cursor: nextCursor || getMsgId(newest30[newest30.length - 1]) || null,
      hasMore,
    });
    DeviceEventEmitter.emit("rq-chat-last-message", {
      type,
      conversationId: cid,
      message: messages[messages.length - 1],
      forceReplace: true,
    });
  }, [messages, loadingInitial, type, user?._id, cid, nextCursor, hasMore]);

  useEffect(() => {
    loadInitial();
    return () => {
      abortRef.current?.abort();
      cancelIdleRefreshRef.current?.();
      cancelIdleRefreshRef.current = null;
    };
  }, [loadInitial]);

  const loadOlder = useCallback(async () => {
    if (
      !hasMore ||
      olderInFlightRef.current ||
      loadingInitial ||
      messages.length === 0
    ) {
      return;
    }
    const oldest = messages[0];
    const cursor = nextCursor || getMsgId(oldest);
    if (!cursor) return;

    olderInFlightRef.current = true;
    olderLoadedRef.current = true;
    setLoadingOlder(true);
    try {
      const res = await fetchMessages({
        type,
        conversationId: cid,
        userId: user?._id,
        username: user?.username,
        peerUsername: title,
        before: cursor,
        limit: MESSAGE_PAGE_SIZE,
      });
      setMessages((prev) =>
        mergeUniqueMessages(prev, res.items, { prepend: true })
      );
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
    } catch {
      // keep loaded messages intact
    } finally {
      olderInFlightRef.current = false;
      setLoadingOlder(false);
    }
  }, [
    hasMore,
    loadingInitial,
    messages,
    nextCursor,
    type,
    cid,
    user?._id,
    user?.username,
    title,
  ]);

  const [socketRev, setSocketRev] = useState(0);

  useEffect(() => {
    return onSocketChange(() => {
      setSocketRev((r) => r + 1);
    });
  }, []);

  useEffect(() => {
    const sock = getSocket();
    if (!sock || !cid || !user?._id) return;

    const joinRoom = () => {
      if (type === "channel") {
        roomJoinedRef.current = false;
        sock.emit("join-channel", cid, user._id);
      } else if (type === "group") {
        roomJoinedRef.current = false;
        sock.emit("join chat", cid, user._id);
      } else {
        roomJoinedRef.current = true;
      }
    };
    const onRoomJoined = (joinedPayload) => {
      const joinedId = toId(joinedPayload?.chatId || joinedPayload?.channelId);
      if (joinedId && joinedId !== cid) return;
      roomJoinedRef.current = true;
      const waiters = roomJoinWaitersRef.current.splice(0);
      waiters.forEach((fn) => fn());
    };
    joinRoom();

    const onReconnect = () => {
      joinRoom();
      fetchMessages({
        type,
        conversationId: cid,
        userId: user._id,
        username: user.username,
        peerUsername: title,
        limit: MESSAGE_PAGE_SIZE,
      })
        .then((res) => {
          setMessages((prev) =>
            mergeUniqueMessages(prev, res.items, { prepend: false })
          );
        })
        .catch(() => {});
    };

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        onReconnect();
      }
    });

    const onDmReceive = (payload) => {
      if (!isDm) return;
      if (
        String(payload?.sender || "").trim().toLowerCase() !==
        String(title || "").trim().toLowerCase()
      ) {
        return;
      }
      if (payload?.id && payload?.sender) {
        sock.emit("dm:ack-delivered", {
          messageId: payload.id,
          fromUsername: payload.sender,
        });
      }
      setMessages((prev) =>
        mergeUniqueMessages(prev, [
          {
            id: payload?.id,
            fromSelf: false,
            message: payload?.message,
            messageType: payload?.messageType || undefined,
            call: payload?.call || null,
            messageDetails: payload?.messageDetails,
            replyTo: payload?.replyTo || null,
            date: payload?.date || payload?.createdAt || new Date().toISOString(),
          },
        ])
      );
      if (isScrolledUpRef.current) {
        setScrolledUnreadCount((c) => c + 1);
      }
    };

    const onGroupReceive = (payload) => {
      if (type !== "group" || toId(payload?.chatId) !== cid) return;
      if (toId(payload?.sender) === toId(user._id)) return;
      setMessages((prev) =>
        mergeUniqueMessages(prev, [
          {
            id: payload?.id,
            fromSelf: false,
            sender: {
              id: payload?.sender,
              username: payload?.senderName || "Unknown member",
            },
            message: payload?.message,
            messageType: payload?.messageType || undefined,
            call: payload?.call || null,
            messageDetails: payload?.messageDetails,
            replyTo: payload?.replyTo || null,
            date: payload?.date || payload?.createdAt || new Date().toISOString(),
          },
        ])
      );
      if (isScrolledUpRef.current) {
        setScrolledUnreadCount((c) => c + 1);
      }
    };

    const onChannelReceive = (payload) => {
      if (type !== "channel" || toId(payload?.channelId) !== cid) return;
      if (toId(payload?.sender) === toId(user._id)) return;
      setMessages((prev) =>
        mergeUniqueMessages(prev, [
          {
            id: payload?.id,
            fromSelf: false,
            sender: {
              id: payload?.sender,
              username: payload?.senderName || "Unknown member",
            },
            message: payload?.message,
            messageType: payload?.messageType || undefined,
            call: payload?.call || null,
            messageDetails: payload?.messageDetails,
            replyTo: payload?.replyTo || null,
            date: payload?.date || payload?.createdAt || new Date().toISOString(),
          },
        ])
      );
      if (isScrolledUpRef.current) {
        setScrolledUnreadCount((c) => c + 1);
      }
    };

    const onStatus = ({ ids, deliveredAt, readAt }) => {
      if (!Array.isArray(ids) || ids.length === 0) return;
      const idSet = new Set(ids.map(String));
      setMessages((prev) =>
        prev.map((m) =>
          idSet.has(getMsgId(m))
            ? {
                ...m,
                deliveredAt: m.deliveredAt || deliveredAt || readAt || null,
                readAt: m.readAt || readAt || null,
              }
            : m
        )
      );
    };

    const clearTypingUser = (uid) => {
      const existingTimer = typingTimersRef.current.get(uid);
      if (existingTimer) {
        clearTimeout(existingTimer);
        typingTimersRef.current.delete(uid);
      }
      setTypingUsers((prev) => prev.filter((u) => u.id !== uid));
    };

    const onTypingStart = (p) => {
      if (p?.conversationType !== type || toId(p?.conversationId) !== cid) return;
      const uid = toId(p?.user?.id);
      if (!uid || uid === toId(user._id)) return;
      const uname = p?.user?.name || "Someone";
      setTypingUsers((prev) =>
        prev.some((u) => u.id === uid)
          ? prev
          : [...prev, { id: uid, name: uname }]
      );
      const oldTimer = typingTimersRef.current.get(uid);
      if (oldTimer) clearTimeout(oldTimer);
      typingTimersRef.current.set(
        uid,
        setTimeout(() => {
          typingTimersRef.current.delete(uid);
          setTypingUsers((prev) => prev.filter((u) => u.id !== uid));
        }, 5000)
      );
    };

    const onTypingStop = (p) => {
      if (p?.conversationType !== type || toId(p?.conversationId) !== cid) return;
      const uid = toId(p?.user?.id);
      if (uid) clearTypingUser(uid);
    };

    const onReactionUpdated = ({ messageId, reactions }) => {
      const targetId = toId(messageId);
      if (!targetId) return;
      setMessages((prev) =>
        prev.map((m) =>
          getMsgId(m) === targetId
            ? { ...m, reactions: Array.isArray(reactions) ? reactions : [] }
            : m
        )
      );
    };

    const onMessageDeleted = ({ messageId, scope }) => {
      const targetId = toId(messageId);
      if (!targetId) return;
      setMessages((prev) =>
        scope === "me"
          ? prev.filter((m) => getMsgId(m) !== targetId)
          : prev.map((m) => {
              if (getMsgId(m) === targetId) {
                return { ...m, isDeletedForEveryone: true, message: "" };
              }
              if (m.replyTo && toId(m.replyTo.messageId) === targetId) {
                return {
                  ...m,
                  replyTo: { ...m.replyTo, type: "deleted", snippet: "Message deleted" },
                };
              }
              return m;
            })
      );
    };

    const onMessagesDeleted = ({ messageIds, scope }) => {
      if (!Array.isArray(messageIds)) return;
      const idSet = new Set(messageIds.map(String));
      setMessages((prev) =>
        scope === "me"
          ? prev.filter((m) => !idSet.has(getMsgId(m)))
          : prev.map((m) => {
              if (idSet.has(getMsgId(m))) {
                return { ...m, isDeletedForEveryone: true, message: "" };
              }
              if (m.replyTo && idSet.has(toId(m.replyTo.messageId))) {
                return {
                  ...m,
                  replyTo: { ...m.replyTo, type: "deleted", snippet: "Message deleted" },
                };
              }
              return m;
            })
      );
    };

    const onChatCleared = ({ conversationType, conversationId: clearedCid }) => {
      if (conversationType === type && toId(clearedCid) === cid) {
        invalidateMessageCache(user?._id, cid);
        setMessages([]);
        setHasMore(false);
        setNextCursor(null);
      }
    };

    const onCallUpdated = (payload = {}) => {
      const targetId = toId(payload?.messageId || payload?.id || payload?._id || "");
      const call = payload?.call;
      if (!targetId || !call) return;
      const belongsHere = (() => {
        if (type === "group") {
          return payload?.chatId ? toId(payload.chatId) === cid : true;
        }
        if (type !== "dm") return false;
        if (payload?.chatId) return false;
        const peerLower = String(title || "").trim().toLowerCase();
        const sLower = String(payload?.sender || "").trim().toLowerCase();
        const tLower = String(payload?.to || "").trim().toLowerCase();
        if (!sLower && !tLower) return true;
        return peerLower === sLower || peerLower === tLower;
      })();

      setMessages((prev) => {
        const exists = prev.some((m) => getMsgId(m) === targetId);
        if (!exists && !belongsHere) return prev;
        const myLower = String(user?.username || "").trim().toLowerCase();
        const sLower = String(payload?.sender || "").trim().toLowerCase();
        if (!exists) {
          return mergeUniqueMessages(prev, [
            {
              id: targetId,
              fromSelf: Boolean(myLower && sLower && myLower === sLower),
              message:
                payload?.message ||
                (call?.kind === "video" ? "Video Call" : "Voice Call"),
              messageType: "call",
              call,
              date:
                payload?.createdAt || payload?.date || new Date().toISOString(),
            },
          ]);
        }
        return prev.map((m) =>
          getMsgId(m) === targetId
            ? {
                ...m,
                messageType: "call",
                call,
                ...(payload?.message ? { message: payload.message } : {}),
              }
            : m
        );
      });
    };

    sock.on("connect", onReconnect);
    sock.on("joined-chat", onRoomJoined);
    sock.on("joined-channel", onRoomJoined);
    sock.on("msg-recieve", onDmReceive);
    sock.on("file-upload", onDmReceive);
    sock.on("group-msg-receive", onGroupReceive);
    sock.on("group-file-receive", onGroupReceive);
    sock.on("channel-msg-receive", onChannelReceive);
    sock.on("channel-file-receive", onChannelReceive);
    sock.on("messages:status", onStatus);
    sock.on("typing:start", onTypingStart);
    sock.on("typing:stop", onTypingStop);
    sock.on("message-reaction-updated", onReactionUpdated);
    sock.on("message-deleted", onMessageDeleted);
    sock.on("messages-deleted", onMessagesDeleted);
    sock.on("chat-cleared", onChatCleared);
    sock.on("messages:call-updated", onCallUpdated);

    const callCreatedSub = DeviceEventEmitter.addListener(
      "rq-call-created",
      (doc) => {
        if (!isDm || !doc?._id) return;
        setMessages((prev) =>
          mergeUniqueMessages(prev, [
            {
              id: toId(doc._id),
              fromSelf: true,
              message:
                doc?.message?.text ||
                doc?.message ||
                (doc?.call?.kind === "video" ? "Video Call" : "Voice Call"),
              messageType: "call",
              call: doc?.call || null,
              date: doc?.createdAt || new Date().toISOString(),
            },
          ])
        );
      }
    );
    const callUpdatedSub = DeviceEventEmitter.addListener(
      "rq-call-updated",
      onCallUpdated
    );

    const onChatRemoved = ({ conversationId: removedCid, silent } = {}) => {
      if (toId(removedCid) !== cid) return;
      if (!silent) {
        showAlert({
          type: "info",
          title: "Conversation unavailable",
          message: "You are no longer a member of this group.",
        });
      }
      navigation.navigate("MainTabs");
    };

    const onGroupRenamed = ({ conversationId: renamedCid, title: nextTitle, avatar: nextAvatar } = {}) => {
      if (toId(renamedCid) !== cid) return;
      navigation.setParams({
        ...(nextTitle ? { title: nextTitle } : {}),
        ...(nextAvatar !== undefined ? { avatar: nextAvatar } : {}),
      });
    };

    const chatRemovedSub = DeviceEventEmitter.addListener(
      "rq-chat-removed",
      onChatRemoved
    );
    const groupRenamedSub = DeviceEventEmitter.addListener(
      "rq-group-renamed",
      onGroupRenamed
    );
    sock.on("group-removed", onChatRemoved);
    sock.on("participant-removed", onChatRemoved);

    return () => {
      for (const timer of typingTimersRef.current.values()) {
        clearTimeout(timer);
      }
      typingTimersRef.current.clear();
      if (cid) {
        sock.emit("typing:stop", {
          conversationType: type,
          conversationId: cid,
          ...(isDm ? { toUsername: title } : {}),
        });
      }
      appStateSub?.remove?.();
      callCreatedSub?.remove?.();
      callUpdatedSub?.remove?.();
      chatRemovedSub?.remove?.();
      groupRenamedSub?.remove?.();
      sock.off("group-removed", onChatRemoved);
      sock.off("participant-removed", onChatRemoved);
      sock.off("connect", onReconnect);
      sock.off("joined-chat", onRoomJoined);
      sock.off("joined-channel", onRoomJoined);
      sock.off("msg-recieve", onDmReceive);
      sock.off("file-upload", onDmReceive);
      sock.off("group-msg-receive", onGroupReceive);
      sock.off("group-file-receive", onGroupReceive);
      sock.off("channel-msg-receive", onChannelReceive);
      sock.off("channel-file-receive", onChannelReceive);
      sock.off("messages:status", onStatus);
      sock.off("typing:start", onTypingStart);
      sock.off("typing:stop", onTypingStop);
      sock.off("message-reaction-updated", onReactionUpdated);
      sock.off("message-deleted", onMessageDeleted);
      sock.off("messages-deleted", onMessagesDeleted);
      sock.off("chat-cleared", onChatCleared);
      sock.off("messages:call-updated", onCallUpdated);
    };
  }, [cid, type, isDm, title, user?._id, user?.username, socketRev]);

  const handleReplySelect = useCallback(
    (msg) => {
      if (!msg || msg.isDeletedForEveryone || msg.isDeleted) return;
      const mid = getMsgId(msg);
      if (!mid || mid.startsWith("temp-")) return;
      const senderName = msg.fromSelf
        ? user?.username || "You"
        : msg?.sender?.username || (isDm ? title : "Unknown member");
      const snippet =
        formatMessagePreview(msg.message, msg.messageDetails, msg.messageType) ||
        String(msg.message || "");
      setReplyingTo({
        messageId: mid,
        senderName,
        snippet,
        type: "text",
      });
      setComposerFocusTick((t) => t + 1);
    },
    [user?.username, isDm, title]
  );

  const handleDeleteMessage = useCallback(async (msg, scope) => {
    const mid = getMsgId(msg);
    if (!mid || mid.startsWith("temp-")) return;
    try {
      await apiClient.delete(`/api/messages/${mid}`, { data: { scope } });
      setMessages((prev) =>
        scope === "me"
          ? prev.filter((m) => getMsgId(m) !== mid)
          : prev.map((m) => {
              if (getMsgId(m) === mid) {
                return { ...m, isDeletedForEveryone: true, message: "" };
              }
              if (m.replyTo && toId(m.replyTo.messageId) === mid) {
                return {
                  ...m,
                  replyTo: { ...m.replyTo, type: "deleted", snippet: "Message deleted" },
                };
              }
              return m;
            })
      );
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Delete failed",
        message: getFriendlyError(err),
      });
    }
  }, [showAlert]);

  const handleSend = useCallback(
    async (text, retryTempId = null) => {
      if (!user?._id || !cid) return;
      const activeReply = replyingTo;
      const tempId =
        retryTempId ||
        `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();

      setMessages((prev) => {
        if (retryTempId) {
          return prev.map((m) =>
            m.tempId === retryTempId ? { ...m, status: "sending" } : m
          );
        }
        return [
          ...prev,
          {
            tempId,
            fromSelf: true,
            message: text,
            messageType: "text",
            replyTo: activeReply || null,
            date: nowIso,
            status: "sending",
          },
        ];
      });
      if (activeReply && !retryTempId) setReplyingTo(null);

      try {
        let persistedId = "";
        let persistedDate = nowIso;
        let persistedReplyTo = activeReply || null;

        if (type === "group") {
          const res = await apiClient.post("/api/messages/addMsg-to-grp", {
            senderId: user._id,
            chatId: cid,
            chatName: title,
            senderName: user.username,
            messageContent: text,
            ...(activeReply?.messageId
              ? { replyToMessageId: activeReply.messageId }
              : {}),
          });
          persistedId = toId(res.data?._id || res.data?.id);
          persistedDate = res.data?.createdAt || nowIso;
          persistedReplyTo = res.data?.replyTo || activeReply || null;
        } else if (type === "channel") {
          const res = await apiClient.post("/api/messages/addMsg-to-channel", {
            senderId: user._id,
            senderName: user.username,
            channelId: cid,
            messageContent: text,
            ...(activeReply?.messageId
              ? { replyToMessageId: activeReply.messageId }
              : {}),
          });
          persistedId = toId(res.data?.data?._id || res.data?.data?.id);
          persistedDate = res.data?.data?.createdAt || nowIso;
          persistedReplyTo = res.data?.data?.replyTo || activeReply || null;
        } else {
          const res = await apiClient.post("/api/messages/addmsg", {
            from: user.username,
            to: title,
            message: text,
            ...(activeReply?.messageId
              ? { replyToMessageId: activeReply.messageId }
              : {}),
          });
          persistedId = toId(res.data?.data?._id || res.data?.data?.id);
          persistedDate = res.data?.data?.createdAt || nowIso;
          persistedReplyTo = res.data?.data?.replyTo || activeReply || null;
        }

        const sock = getSocket();
        if (sock && persistedId) {
          const emitWithRoom = (event, payload) => {
            if (!isDm && !roomJoinedRef.current) {
              const joined = new Promise((resolve) => {
                const timer = setTimeout(resolve, 1500);
                roomJoinWaitersRef.current.push(() => {
                  clearTimeout(timer);
                  resolve();
                });
              });
              sock.emit(type === "channel" ? "join-channel" : "join chat", cid, user._id);
              joined.then(() => sock.emit(event, payload));
              return;
            }
            sock.emit(event, payload, (ack) => {
              if (ack && ack.ok === false && !isDm) {
                sock.emit(type === "channel" ? "join-channel" : "join chat", cid, user._id);
                setTimeout(() => sock.emit(event, payload), 400);
              }
            });
          };
          if (type === "group") {
            emitWithRoom("send-group-msg", {
              id: persistedId,
              chatId: cid,
              from: user.username,
              chatName: title,
              message: text,
              replyTo: persistedReplyTo,
              date: persistedDate,
            });
          } else if (type === "channel") {
            emitWithRoom("send-channel-msg", {
              id: persistedId,
              channelId: cid,
              from: user.username,
              message: text,
              replyTo: persistedReplyTo,
              date: persistedDate,
            });
          } else {
            sock.emit("send-msg", {
              id: persistedId,
              to: title,
              from: user.username,
              message: text,
              replyTo: persistedReplyTo,
              date: persistedDate,
            });
          }
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.tempId === tempId
              ? {
                  id: persistedId || tempId,
                  fromSelf: true,
                  message: text,
                  messageType: "text",
                  replyTo: persistedReplyTo,
                  date: persistedDate,
                  status: "sent",
                  deliveredAt: null,
                  readAt: null,
                }
              : m
          )
        );
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.tempId === tempId ? { ...m, status: "failed" } : m
          )
        );
      }
    },
    [user?._id, user?.username, cid, type, title, replyingTo]
  );

  const emitTyping = useCallback(
    (event) => {
      const sock = getSocket();
      if (!sock || !cid) return;
      sock.emit(event, {
        conversationType: type,
        conversationId: cid,
        ...(isDm ? { toUsername: title } : {}),
      });
    },
    [cid, type, isDm, title]
  );

  const invertedMessages = useMemo(() => [...messages].reverse(), [messages]);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener("rq-chat-cleared", (evt) => {
      if (evt?.conversationType === type && toId(evt?.conversationId) === cid) {
        setMessages([]);
        setHasMore(false);
        setHasMoreNewer(false);
        setNextCursor(null);
      }
    });
    return () => sub?.remove?.();
  }, [type, cid]);

  const selectionMode = selectedIds.size > 0;

  const selectedMessages = useMemo(() => {
    if (selectedIds.size === 0) return [];
    return messages.filter((m) => selectedIds.has(getMsgId(m)));
  }, [messages, selectedIds]);

  const singleSelected =
    selectedMessages.length === 1 ? selectedMessages[0] : null;

  const listAreaRef = useRef(null);
  const messageRowRefs = useRef(new Map());
  const [reactionAnchor, setReactionAnchor] = useState(null);

  const exitSelection = useCallback(() => {
    setSelectedIds(new Set());
    setReactionAnchor(null);
  }, []);

  const measureReactionAnchor = useCallback((msg) => {
    const mid = getMsgId(msg);
    const rowEl = mid ? messageRowRefs.current.get(mid) : null;
    const areaEl = listAreaRef.current;
    if (!rowEl?.measureInWindow || !areaEl?.measureInWindow) {
      setReactionAnchor(null);
      return;
    }
    areaEl.measureInWindow((ax, ay, aw, ah) => {
      rowEl.measureInWindow((rx, ry, rw, rh) => {
        if (!aw || !ah || !rh) return;
        setReactionAnchor({
          top: ry - ay,
          left: rx - ax,
          width: rw,
          height: rh,
          areaWidth: aw,
          areaHeight: ah,
          fromSelf: Boolean(msg?.fromSelf),
        });
      });
    });
  }, []);

  const handleToggleSelect = useCallback((msg) => {
    const mid = getMsgId(msg);
    if (!mid || mid.startsWith("temp-")) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(mid)) next.delete(mid);
      else next.add(mid);
      if (next.size !== 1) setReactionAnchor(null);
      return next;
    });
  }, []);

  const handleEnterSelection = useCallback(
    (msg) => {
      const mid = getMsgId(msg);
      if (!mid || mid.startsWith("temp-")) return;
      setMenuOpen(false);
      setSelectedIds(new Set([mid]));
      requestAnimationFrame(() => {
        measureReactionAnchor(msg);
      });
    },
    [measureReactionAnchor]
  );

  const isCopyableTextMsg = useCallback((m) => {
    if (!m || m.isDeletedForEveryone || m.isDeleted) return false;
    const raw = String(m.message || "").trim();
    if (!raw || /^https?:\/\//i.test(raw)) return false;
    return true;
  }, []);

  const canCopySelected = useMemo(
    () => selectedMessages.some((m) => isCopyableTextMsg(m)),
    [selectedMessages, isCopyableTextMsg]
  );

  const canDeleteSelected = selectedMessages.length > 0;

  const canForwardSelected = useMemo(
    () =>
      selectedMessages.some(
        (m) =>
          m &&
          !m.isDeletedForEveryone &&
          !m.isDeleted &&
          m.messageType !== "call" &&
          !m.call?.kind
      ),
    [selectedMessages]
  );

  const canDeleteForEveryone = useMemo(() => {
    if (selectedMessages.length === 0) return false;
    const now = Date.now();
    const myId = toId(user?._id);
    const myUsernameLower = String(user?.username || "").trim().toLowerCase();
    return selectedMessages.every((m) => {
      if (!m || m.isDeletedForEveryone || m.isDeleted) return false;
      const senderId = toId(m?.sender?.id || m?.sender?._id || m?.sender);
      const senderNameLower = String(
        m?.sender?.username || (typeof m?.sender === "string" ? m.sender : "")
      )
        .trim()
        .toLowerCase();
      const isMine =
        Boolean(m.fromSelf) ||
        Boolean(myId && senderId && senderId === myId) ||
        Boolean(myUsernameLower && senderNameLower && senderNameLower === myUsernameLower);
      if (!isMine) return false;
      const rawDate = m.date || m.createdAt;
      if (!rawDate) return false;
      const ts = new Date(rawDate).getTime();
      return Number.isFinite(ts) && now - ts <= DELETE_FOR_EVERYONE_WINDOW_MS;
    });
  }, [selectedMessages, user?._id, user?.username]);

  const activeSingleReaction = useMemo(() => {
    if (!singleSelected) return "";
    const myId = toId(user?._id);
    const list = Array.isArray(singleSelected.reactions)
      ? singleSelected.reactions
      : [];
    const found = list.find((r) => myId && toId(r?.userId) === myId);
    return found?.emoji || "";
  }, [singleSelected, user?._id]);

  const handleReact = useCallback(
    async (msg, emoji) => {
      const mid = getMsgId(msg);
      const myId = toId(user?._id);
      if (!mid || mid.startsWith("temp-") || !myId || !emoji) return;

      exitSelection();

      const prevReactions = Array.isArray(msg?.reactions) ? msg.reactions : [];
      const hadSame = prevReactions.some(
        (r) => toId(r?.userId) === myId && r?.emoji === emoji
      );
      const optimistic = prevReactions.filter((r) => toId(r?.userId) !== myId);
      if (!hadSame) {
        optimistic.push({
          emoji,
          userId: myId,
          userName: user?.username || "You",
        });
      }

      setMessages((prev) =>
        prev.map((m) =>
          getMsgId(m) === mid ? { ...m, reactions: optimistic } : m
        )
      );

      try {
        const serverReactions = await toggleMessageReaction(mid, emoji);
        setMessages((prev) =>
          prev.map((m) =>
            getMsgId(m) === mid ? { ...m, reactions: serverReactions } : m
          )
        );
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            getMsgId(m) === mid ? { ...m, reactions: prevReactions } : m
          )
        );
        showAlert({
          type: "danger",
          title: "Reaction failed",
          message: getFriendlyError(err),
        });
      }
    },
    [user?._id, user?.username, exitSelection, showAlert]
  );

  const handleCopySelected = useCallback(async () => {
    const text = selectedMessages
      .filter((m) => isCopyableTextMsg(m))
      .map((m) => String(m.message || "").trim())
      .join("\n");
    if (!text) return;
    try {
      await Clipboard.setStringAsync(text);
      exitSelection();
      showSnackbar("Copied to clipboard");
    } catch (err) {
      showAlert({
        type: "danger",
        title: "Copy failed",
        message: getFriendlyError(err),
      });
    }
  }, [selectedMessages, isCopyableTextMsg, exitSelection, showSnackbar, showAlert]);

  const handleToggleSaveSelected = useCallback(async () => {
    if (!singleSelected) return;
    const mid = getMsgId(singleSelected);
    if (!mid || mid.startsWith("temp-")) return;
    const wasSaved = savedIds.has(mid);
    exitSelection();
    try {
      if (wasSaved) {
        await unsaveMessage(mid);
        setSavedIds((prev) => {
          const next = new Set(prev);
          next.delete(mid);
          return next;
        });
        showSnackbar("Removed from Saved");
      } else {
        await saveMessage(mid);
        setSavedIds((prev) => {
          const next = new Set(prev);
          next.add(mid);
          return next;
        });
        showSnackbar("Message saved");
      }
    } catch (err) {
      showAlert({
        type: "danger",
        title: wasSaved ? "Unsave failed" : "Save failed",
        message: getFriendlyError(err),
      });
    }
  }, [singleSelected, savedIds, exitSelection, showSnackbar, showAlert]);

  const handleOpenThreadSelected = useCallback(() => {
    if (!singleSelected) return;
    const mid = getMsgId(singleSelected);
    if (!mid || mid.startsWith("temp-")) return;
    exitSelection();
    navigation.navigate("Thread", {
      parentId: mid,
      parentMessage: singleSelected,
      conversation: { id: cid, type, name: title },
    });
  }, [singleSelected, exitSelection, navigation, cid, type, title]);

  const executeDeleteSelected = useCallback(
    async (scope) => {
      const targetIds = selectedMessages
        .map((m) => getMsgId(m))
        .filter((id) => id && !id.startsWith("temp-"));
      if (targetIds.length === 0) return;

      const prevSnapshot = messages;
      const idSet = new Set(targetIds);
      exitSelection();

      setMessages((prev) =>
        scope === "me"
          ? prev.filter((m) => !idSet.has(getMsgId(m)))
          : prev.map((m) =>
              idSet.has(getMsgId(m))
                ? { ...m, isDeletedForEveryone: true, message: "" }
                : m
            )
      );

      try {
        if (targetIds.length === 1) {
          await deleteMessageById(targetIds[0], scope);
        } else {
          await bulkDeleteMessages({
            conversationType: type,
            conversationId: cid,
            messageIds: targetIds,
            scope,
          });
        }
      } catch (err) {
        setMessages(prevSnapshot);
        showAlert({
          type: "danger",
          title: "Delete failed",
          message: getFriendlyError(err),
        });
      }
    },
    [selectedMessages, messages, exitSelection, type, cid, showAlert]
  );

  const handleDeleteSelectedPrompt = useCallback(() => {
    if (selectedMessages.length === 0) return;
    const buttons = [
      {
        text: "Delete for me",
        style: "destructive",
        onPress: () => executeDeleteSelected("me"),
      },
    ];
    if (canDeleteForEveryone) {
      buttons.push({
        text: "Delete for everyone",
        style: "destructive",
        onPress: () => executeDeleteSelected("everyone"),
      });
    }
    buttons.push({ text: "Cancel", style: "cancel" });

    showAlert({
      type: "warning",
      title:
        selectedMessages.length === 1
          ? "Delete message?"
          : `Delete ${selectedMessages.length} messages?`,
      message: canDeleteForEveryone
        ? "Choose whether to delete for yourself or everyone."
        : "Messages will be removed from your view only.",
      buttons,
    });
  }, [selectedMessages.length, canDeleteForEveryone, executeDeleteSelected, showAlert]);

  useEffect(() => {
    const unsub = navigation?.addListener?.("blur", () => {
      setMenuOpen(false);
    });
    return unsub;
  }, [navigation]);

  useEffect(() => {
    if (!selectionMode) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      exitSelection();
      return true;
    });
    return () => sub.remove();
  }, [selectionMode, exitSelection]);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setSearchOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) {
      searchAbortRef.current?.abort();
      setSearchQuery("");
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError("");
      setHasSearched(false);
      return;
    }

    const q = searchQuery.trim();
    if (q.length < 2) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError("");
      setHasSearched(false);
      return;
    }

    const timer = setTimeout(async () => {
      searchAbortRef.current?.abort();
      const controller = new AbortController();
      searchAbortRef.current = controller;
      setSearchLoading(true);
      setSearchError("");

      try {
        const hits = await searchMessages({
          conversationType: type,
          conversationId: cid,
          q,
          type: "all",
          limit: 20,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setSearchResults(hits);
        setHasSearched(true);
      } catch (err) {
        if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        setSearchError(getFriendlyError(err));
        setSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery, type, cid, searchRetryTick]);

  const highlightTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
    };
  }, []);

  const flashHighlight = useCallback((targetId) => {
    const tid = toId(targetId);
    if (!tid) return;
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    setHighlightedMessageId(tid);
    highlightTimerRef.current = setTimeout(() => {
      highlightTimerRef.current = null;
      setHighlightedMessageId((curr) => (curr === tid ? null : curr));
    }, 1400);
  }, []);

  const handleSelectSearchResult = useCallback(
    async (hit) => {
      const targetId = toId(hit?.parentMessageId || hit?.id);
      setSearchOpen(false);
      if (!targetId) return;

      const localIdx = invertedMessages.findIndex(
        (m) => getMsgId(m) === targetId
      );
      if (localIdx >= 0) {
        listRef.current?.scrollToIndex({ index: localIdx, animated: true });
        flashHighlight(targetId);
        return;
      }

      try {
        const res = await fetchMessages({
          type,
          conversationId: cid,
          userId: user?._id,
          username: user?.username,
          peerUsername: title,
          around: targetId,
          limit: MESSAGE_PAGE_SIZE,
        });
        const items = res?.items || [];
        setMessages(items);
        setHasMore(Boolean(res?.hasMore));
        setHasMoreNewer(Boolean(res?.hasMoreNewer));
        setNextCursor(res?.nextCursor || null);

        const nextIdx = [...items]
          .reverse()
          .findIndex((m) => getMsgId(m) === targetId);
        if (nextIdx >= 0) {
          setTimeout(() => {
            listRef.current?.scrollToIndex({ index: nextIdx, animated: true });
            flashHighlight(targetId);
          }, 120);
        } else {
          showAlert({
            type: "info",
            title: "Message unavailable",
            message: "That message is no longer available in this conversation.",
          });
        }
      } catch (err) {
        showAlert({
          type: "danger",
          title: "Jump failed",
          message: getFriendlyError(err),
        });
      }
    },
    [invertedMessages, type, cid, user?._id, user?.username, title, flashHighlight, showAlert]
  );

  const handleOpenChatInfo = useCallback(() => {
    navigation.navigate("ChatInfo", {
      conversationId: cid,
      type,
      title,
      avatar,
    });
  }, [navigation, cid, type, title, avatar]);

  const handleQuickCamera = useCallback(async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showAlert({
        type: "warning",
        title: "Camera permission needed",
        message:
          "Please allow camera access in your phone Settings to take a photo.",
      });
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images", "videos"],
      quality: 0.85,
    });
    if (!res.canceled && Array.isArray(res.assets) && res.assets.length > 0) {
      const a = res.assets[0];
      const isVideo = a.type === "video";
      setPreviewFiles([
        {
          uri: a.uri,
          name:
            a.fileName ||
            a.uri?.split("/").pop() ||
            `${isVideo ? "video" : "photo"}-${Date.now()}.${
              isVideo ? "mp4" : "jpg"
            }`,
          size: Number(a.fileSize || 0),
          type: a.mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
          kind: isVideo ? "video" : "image",
          durationSec: a.duration ? Math.round(a.duration / 1000) : 0,
        },
      ]);
    }
  }, [showAlert]);

  const uploadSingleAttachment = useCallback(
    async (fileObj, existingTempId = null) => {
      if (!user?._id || !cid) return;
      const tempId =
        existingTempId ||
        `temp-file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nowIso = new Date().toISOString();
      const controller = new AbortController();
      uploadControllersRef.current.set(tempId, controller);

      setMessages((prev) => {
        if (existingTempId) {
          return prev.map((m) =>
            m.tempId === existingTempId
              ? { ...m, status: "uploading", uploadProgress: 0 }
              : m
          );
        }
        return [
          ...prev,
          {
            tempId,
            fromSelf: true,
            localUri: fileObj.uri,
            message: "",
            messageDetails: {
              fileName: fileObj.name,
              fileSize: fileObj.size,
              mimeType: fileObj.type,
              kind: fileObj.kind,
              durationSec: fileObj.durationSec || 0,
            },
            date: nowIso,
            status: "uploading",
            uploadProgress: 0,
          },
        ];
      });

      try {
        const uploaded = await uploadFileToSpaces(fileObj, {
          conversationType: type,
          conversationId: cid,
          signal: controller.signal,
          onProgress: ({ percent }) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.tempId === tempId ? { ...m, uploadProgress: percent } : m
              )
            );
          },
        });

        const doc = await sendFileMessage({
          type,
          conversationId: cid,
          title,
          userId: user._id,
          username: user.username,
          peerUsername: title,
          uploadedKey: uploaded?.key,
          uploadId: uploaded?.uploadId,
          signal: controller.signal,
        });

        const Url = doc?.message?.text || "";
        const rawDetails = doc?.messageDetails || {
          fileName: fileObj.name,
          fileSize: fileObj.size,
          mimeType: fileObj.type,
          kind: fileObj.kind,
        };
        const messageDetails = {
          ...rawDetails,
          kind: rawDetails.kind || fileObj.kind,
          durationSec: Number(
            rawDetails.durationSec || fileObj.durationSec || 0
          ),
        };
        const persistedId = toId(doc?._id || doc?.id);
        const sock = getSocket();
        if (sock && Url) {
          const emitFileWithRoom = (event, payload) => {
            if (!isDm && !roomJoinedRef.current) {
              const joined = new Promise((resolve) => {
                const timer = setTimeout(resolve, 1500);
                roomJoinWaitersRef.current.push(() => {
                  clearTimeout(timer);
                  resolve();
                });
              });
              sock.emit(type === "channel" ? "join-channel" : "join chat", cid, user._id);
              joined.then(() => sock.emit(event, payload));
              return;
            }
            sock.emit(event, payload, (ack) => {
              if (ack && ack.ok === false && !isDm) {
                sock.emit(type === "channel" ? "join-channel" : "join chat", cid, user._id);
                setTimeout(() => sock.emit(event, payload), 400);
              }
            });
          };
          if (type === "group") {
            emitFileWithRoom("group-file-upload", {
              id: persistedId,
              chatId: cid,
              chatName: title,
              from: user.username,
              Url,
              messageDetails,
              date: new Date().toISOString(),
            });
          } else if (type === "channel") {
            emitFileWithRoom("channel-file-upload", {
              id: persistedId,
              channelId: cid,
              from: user.username,
              Url,
              messageDetails,
              date: new Date().toISOString(),
            });
          } else {
            sock.emit("send-file", {
              id: persistedId,
              to: title,
              from: user.username,
              Url,
              messageDetails,
              date: new Date().toISOString(),
            });
          }
        }

        setMessages((prev) => {
          const next = prev.map((m) =>
            m.tempId === tempId
              ? {
                  id: persistedId || tempId,
                  fromSelf: true,
                  localUri: m.localUri || fileObj.uri,
                  message: Url,
                  messageDetails,
                  date: doc?.createdAt || nowIso,
                  status: "sent",
                }
              : m
          );
          return mergeUniqueMessages([], next);
        });
      } catch (err) {
        if (err?.name === "CanceledError" || controller.signal.aborted) {
          setMessages((prev) => prev.filter((m) => m.tempId !== tempId));
          return;
        }
        const status = err?.response?.status ?? err?.status ?? "none";
        const code = err?.code || "none";
        const rawMsg =
          err?.response?.data?.msg ||
          err?.response?.data?.message ||
          err?.message ||
          "Upload failed";
        const msg = String(rawMsg).replace(/\s+/g, " ").slice(0, 80);
        console.warn(`[media] upload status=${status} code=${code} error=${msg}`);
        showAlert({
          type: "danger",
          title: fileObj?.kind === "voice" ? "Voice note failed" : "Upload failed",
          message: getFriendlyError(err),
        });
        setMessages((prev) =>
          prev.map((m) =>
            m.tempId === tempId
              ? { ...m, status: "failed", localFile: fileObj }
              : m
          )
        );
      } finally {
        uploadControllersRef.current.delete(tempId);
      }
    },
    [user?._id, user?.username, cid, type, title, showAlert]
  );

  const handleSendAttachments = useCallback(
    async ({ files, caption }) => {
      setPreviewFiles([]);
      for (const f of files || []) {
        await uploadSingleAttachment(f);
      }
      if (caption) {
        handleSend(caption);
      }
    },
    [uploadSingleAttachment, handleSend]
  );

  const handleSendVoice = useCallback(
    async (voice) => {
      if (!voice?.uri) return;
      await uploadSingleAttachment({
        uri: voice.uri,
        name: voice.name || `voice-${Date.now()}.m4a`,
        size: Number(voice.size || 0),
        type: voice.type || "audio/mp4",
        kind: "voice",
        durationSec: Number(voice.durationSec || 0),
      });
    },
    [uploadSingleAttachment]
  );

  const handleCancelUpload = useCallback((msg) => {
    const tid = msg?.tempId;
    if (!tid) return;
    const ctrl = uploadControllersRef.current.get(tid);
    ctrl?.abort();
    uploadControllersRef.current.delete(tid);
    setMessages((prev) => prev.filter((m) => m.tempId !== tid));
  }, []);

  useEffect(() => {
    if (type !== "group" || !cid || !isFocused) {
      setGroupCallStatus(null);
      return;
    }
    let cancelled = false;
    checkGroupCallStatus(cid).then((res) => {
      if (!cancelled) {
        setGroupCallStatus(res?.active ? res : null);
      }
    });
    const sock = getSocket();
    const onEnded = ({ chatId } = {}) => {
      if (String(chatId) === String(cid)) {
        setGroupCallStatus(null);
      }
    };
    sock?.on("group-call:ended", onEnded);
    return () => {
      cancelled = true;
      sock?.off("group-call:ended", onEnded);
    };
  }, [type, cid, isFocused, checkGroupCallStatus]);

  const onStartCall = useCallback(
    (kind) => {
      const callKind = kind === "video" ? "video" : "voice";
      if (type === "group") {
        startGroupCall({
          chatId: cid,
          type: callKind,
          groupName: title,
        });
        return;
      }
      startCall({
        conversationId: cid,
        peerUser: {
          id: cid,
          name: title,
          avatar,
        },
        type: callKind,
      });
    },
    [type, startCall, startGroupCall, cid, title, avatar]
  );

  const handleClearChat = useCallback(async () => {
    if (!cid) return;
    const ok = await confirm({
      title: "Clear this chat?",
      message: "Messages will be removed only for you. Others keep their copy.",
      confirmText: "Clear chat",
      destructive: true,
    });
    if (!ok) return;

    try {
      await clearChat({ conversationType: type, conversationId: cid });
      setMessages([]);
      setHasMore(false);
      setHasMoreNewer(false);
      setNextCursor(null);
      DeviceEventEmitter.emit("rq-chat-cleared", {
        conversationType: type,
        conversationId: cid,
      });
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
    }
  }, [cid, type, confirm, showAlert]);

  const handleScrollToLatest = useCallback(() => {
    if (hasMoreNewer) {
      loadInitial();
    } else {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    }
    isScrolledUpRef.current = false;
    setShowScrollToLatest(false);
    setScrolledUnreadCount(0);
  }, [hasMoreNewer, loadInitial]);

  useEffect(() => {
    setConvPref(getConversationPref(type, cid));
    loadConversationPreferences().catch((err) => {
      console.warn("[theme] load prefs failed:", err?.message || err);
    });
    return subscribeConversationPrefs(() => {
      setConvPref(getConversationPref(type, cid));
    });
  }, [type, cid]);

  const resolvedChatTheme = useMemo(
    () =>
      resolveChatTheme({
        colorId: convPref?.theme?.colorId || "default",
        wallpaperId: convPref?.theme?.wallpaperId || "none",
        customColor: convPref?.theme?.customColor || "",
        customWallpaperUrl: convPref?.theme?.customWallpaperUrl || "",
        dimStrength: convPref?.theme?.dimStrength,
        baseTheme: theme,
      }),
    [
      convPref?.theme?.colorId,
      convPref?.theme?.wallpaperId,
      convPref?.theme?.customColor,
      convPref?.theme?.customWallpaperUrl,
      convPref?.theme?.dimStrength,
      theme,
    ]
  );

  const typingText =
    typingUsers.length > 0
      ? isDm
        ? "typing..."
        : `${typingUsers[0].name} is typing...`
      : "";

  const keyExtractor = useCallback(
    (item, idx) => getMsgId(item) || String(idx),
    []
  );

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: resolvedChatTheme.chatBg },
      ]}
    >
      <StatusBar
        style={theme.statusBarStyle}
        backgroundColor={theme.header}
        translucent
      />
      {searchOpen ? (
        <ChatSearchBar
          query={searchQuery}
          onChangeQuery={setSearchQuery}
          onClose={() => setSearchOpen(false)}
          results={searchResults}
          loading={searchLoading}
          error={searchError}
          hasSearched={hasSearched}
          onSelectResult={handleSelectSearchResult}
          onRetry={() => setSearchRetryTick((t) => t + 1)}
          keyboardHeight={keyboardHeight}
        />
      ) : (
        <>
          {selectionMode ? (
            <SelectionBar
              selectedCount={selectedMessages.length}
              singleMessage={singleSelected}
              isSaved={
                singleSelected ? savedIds.has(getMsgId(singleSelected)) : false
              }
              canCopy={canCopySelected}
              canDelete={canDeleteSelected}
              canForward={canForwardSelected}
              onClose={exitSelection}
              onReply={() => {
                if (singleSelected) handleReplySelect(singleSelected);
                exitSelection();
              }}
              onCopy={handleCopySelected}
              onForward={() => {
                const toForward = [...selectedMessages];
                exitSelection();
                navigation.navigate("Forward", { messages: toForward });
              }}
              onDelete={handleDeleteSelectedPrompt}
              onToggleSave={handleToggleSaveSelected}
              onOpenThread={handleOpenThreadSelected}
              onInfo={() => {
                if (singleSelected?.fromSelf) {
                  setInfoMessage(singleSelected);
                }
                exitSelection();
              }}
            />
          ) : (
            <ChatHeader
              title={title}
              avatar={avatar}
              type={type}
              subtitle={typingText}
              isTyping={typingUsers.length > 0}
              onBack={() => navigation.goBack()}
              onPressTitle={handleOpenChatInfo}
              onVoiceCall={
                type === "dm" || type === "group"
                  ? () => onStartCall("voice")
                  : undefined
              }
              onVideoCall={
                type === "dm" || type === "group"
                  ? () => onStartCall("video")
                  : undefined
              }
              onPressMenu={(anchor) => {
                setMenuAnchor(anchor || null);
                setMenuOpen(true);
              }}
            />
          )}

          <View ref={listAreaRef} collapsable={false} style={styles.listArea}>
          {resolvedChatTheme.wallpaperImage ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
              <Image
                source={resolvedChatTheme.wallpaperImage}
                resizeMode="cover"
                style={StyleSheet.absoluteFillObject}
                onError={(e) => {
                  console.warn(
                    "[theme] wallpaper image failed:",
                    e?.nativeEvent?.error || "load error"
                  );
                }}
              />
              <View
                style={[
                  StyleSheet.absoluteFillObject,
                  {
                    backgroundColor:
                      theme.mode === "dark"
                        ? `rgba(0,0,0,${resolvedChatTheme.dimOpacity})`
                        : `rgba(255,255,255,${resolvedChatTheme.dimOpacity})`,
                  },
                ]}
              />
            </View>
          ) : null}
          <GroupCallJoinBar
            visible={
              type === "group" &&
              Boolean(groupCallStatus?.active) &&
              groupCall?.status === "idle"
            }
            type={groupCallStatus?.type || "voice"}
            participantCount={groupCallStatus?.participantCount || 0}
            onJoin={() =>
              joinGroupCall({
                chatId: cid,
                type: groupCallStatus?.type || "voice",
                groupName: title,
              })
            }
          />
          {singleSelected &&
          !singleSelected.isDeletedForEveryone &&
          !singleSelected.isDeleted ? (
            <ReactionPicker
              activeEmoji={activeSingleReaction}
              anchor={reactionAnchor}
              onSelect={(emoji) => handleReact(singleSelected, emoji)}
            />
          ) : null}
          {offlineNotice ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                paddingVertical: 6,
                backgroundColor: theme.surfaceAlt,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: theme.border,
              }}
            >
              <Ionicons
                name="cloud-offline-outline"
                size={14}
                color={theme.textSecondary}
              />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  color: theme.textSecondary,
                }}
              >
                Offline - showing saved data
              </Text>
            </View>
          ) : null}
          {loadingInitial && messages.length === 0 ? (
            <ChatSkeleton />
          ) : error && messages.length === 0 ? (
            <View style={styles.center}>
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {error}
              </Text>
              <Pressable
                onPress={loadInitial}
                style={[styles.retryBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.retryText, { color: theme.white }]}>
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : (
            <FlatList
              ref={listRef}
              style={styles.listTransparent}
              inverted
              data={invertedMessages}
              keyExtractor={keyExtractor}
              initialNumToRender={12}
              maxToRenderPerBatch={8}
              windowSize={9}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              onEndReached={loadOlder}
              onEndReachedThreshold={0.25}
              initialNumToRender={12}
              maxToRenderPerBatch={8}
              windowSize={7}
              updateCellsBatchingPeriod={50}
              scrollEventThrottle={100}
              onScrollBeginDrag={() => {
                if (reactionAnchor || selectedIds.size === 1) {
                  setReactionAnchor(null);
                  exitSelection();
                }
              }}
              onScroll={(e) => {
                const y = e?.nativeEvent?.contentOffset?.y || 0;
                scrollOffsetRef.current = y;
                const scrolledUp = y > 300;
                isScrolledUpRef.current = scrolledUp;
                setShowScrollToLatest(scrolledUp);
                if (y < 40) {
                  setScrolledUnreadCount(0);
                }
              }}
              contentContainerStyle={styles.listContent}
              ListFooterComponent={
                loadingOlder ? (
                  <View style={styles.olderLoader}>
                    <ActivityIndicator size="small" color={theme.accent} />
                  </View>
                ) : !hasMore && messages.length > 0 ? (
                  <Text
                    style={[styles.beginning, { color: theme.textSecondary }]}
                  >
                    Beginning of conversation
                  </Text>
                ) : null
              }
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Text
                    style={[styles.emptyText, { color: theme.textSecondary }]}
                  >
                    No messages yet. Say hello!
                  </Text>
                </View>
              }
              renderItem={({ item, index }) => {
                // In inverted list, index+1 is the older (previous chronologically) message,
                // and index-1 is the newer (next chronologically) message.
                const olderMsg = invertedMessages[index + 1];
                const newerMsg = invertedMessages[index - 1];

                const showDate =
                  !olderMsg || isDifferentDay(item.date, olderMsg.date);

                const curSenderKey = item.fromSelf
                  ? "self"
                  : toId(item?.sender?.id || item?.sender) || "other";
                const olderSenderKey = olderMsg
                  ? olderMsg.fromSelf
                    ? "self"
                    : toId(olderMsg?.sender?.id || olderMsg?.sender) || "other"
                  : null;
                const newerSenderKey = newerMsg
                  ? newerMsg.fromSelf
                    ? "self"
                    : toId(newerMsg?.sender?.id || newerMsg?.sender) || "other"
                  : null;

                const sameAsOlder =
                  olderMsg &&
                  !isDifferentDay(item.date, olderMsg.date) &&
                  curSenderKey === olderSenderKey &&
                  Math.abs(
                    new Date(item.date).getTime() -
                      new Date(olderMsg.date).getTime()
                  ) <=
                    5 * 60 * 1000;

                const sameAsNewer =
                  newerMsg &&
                  !isDifferentDay(item.date, newerMsg.date) &&
                  curSenderKey === newerSenderKey &&
                  Math.abs(
                    new Date(newerMsg.date).getTime() -
                      new Date(item.date).getTime()
                  ) <=
                    5 * 60 * 1000;

                const senderName = item.fromSelf
                  ? user?.username || "You"
                  : item?.sender?.username ||
                    (isDm ? title : "Unknown member");

                const msgId = getMsgId(item);
                const isHighlighted =
                  Boolean(highlightedMessageId) && msgId === highlightedMessageId;
                const isDeleted = Boolean(
                  item?.isDeletedForEveryone || item?.isDeleted
                );
                const isUnsent =
                  item?.status === "sending" ||
                  item?.status === "failed" ||
                  msgId.startsWith("temp-");
                const isCallMsg =
                  item?.messageType === "call" || Boolean(item?.call?.kind);

                return (
                  <HighlightableRow
                    rowRef={(el) => {
                      if (el) messageRowRefs.current.set(msgId, el);
                      else messageRowRefs.current.delete(msgId);
                    }}
                    isHighlighted={isHighlighted}
                    highlightColor={
                      theme.isDark
                        ? "rgba(0, 168, 132, 0.22)"
                        : "rgba(0, 168, 132, 0.16)"
                    }
                  >
                    {showDate ? <DateSeparator date={item.date} /> : null}
                    <SwipeableMessage
                      message={item}
                      disabled={selectionMode || isDeleted || isUnsent}
                      onReply={handleReplySelect}
                    >
                      <MessageBubble
                        message={item}
                        isGroupOrChannel={isGroupOrChannel}
                        isDm={isDm}
                        showSenderHeader={!sameAsOlder}
                        showAvatar={!sameAsNewer}
                        senderKey={curSenderKey}
                        senderName={senderName}
                        senderAvatar={item?.sender?.profilePicture || ""}
                        currentUserId={user?._id || ""}
                        selectionMode={selectionMode}
                        isSelected={selectedIds.has(msgId)}
                        onPress={handleToggleSelect}
                        onRetry={(failed) => {
                          if (failed?.localFile) {
                            uploadSingleAttachment(failed.localFile, failed.tempId);
                          } else {
                            handleSend(failed.message, failed.tempId);
                          }
                        }}
                        onCancelUpload={handleCancelUpload}
                        onOpenMedia={({ kind, uri, title: mediaTitle }) =>
                          navigation.navigate("MediaViewer", {
                            kind,
                            uri,
                            title: mediaTitle,
                            messageId: msgId,
                          })
                        }
                        onLongPress={handleEnterSelection}
                        onReact={handleReact}
                        onCallAgain={isDm ? onStartCall : undefined}
                        onPressInfo={(m) => setInfoMessage(m)}
                        bubbleOutColor={resolvedChatTheme.bubbleOut}
                        bubbleOutTextColor={resolvedChatTheme.bubbleOutText}
                        onPressSender={(info) =>
                          navigation.navigate("UserProfile", info)
                        }
                        onPressQuote={(targetId) => {
                          const tid = toId(targetId);
                          const idx = invertedMessages.findIndex(
                            (m) => getMsgId(m) === tid
                          );
                          if (idx >= 0) {
                            listRef.current?.scrollToIndex({
                              index: idx,
                              animated: true,
                            });
                            flashHighlight(tid);
                          }
                        }}
                      />
                    </SwipeableMessage>
                  </HighlightableRow>
                );
              }}
            />
          )}

          {showScrollToLatest ? (
            <Pressable
              onPress={handleScrollToLatest}
              style={({ pressed }) => [
                styles.scrollLatestBtn,
                {
                  backgroundColor: theme.isDark ? "#202C33" : theme.surface,
                  borderColor: theme.isDark
                    ? "rgba(255,255,255,0.16)"
                    : theme.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
              hitSlop={8}
            >
              <Ionicons
                name="chevron-down"
                size={22}
                color={theme.isDark ? "#E9EDEF" : theme.text}
              />
              {scrolledUnreadCount > 0 ? (
                <View
                  style={[
                    styles.scrollUnreadBadge,
                    { backgroundColor: theme.accent },
                  ]}
                >
                  <Text style={styles.scrollUnreadText}>
                    {scrolledUnreadCount > 99 ? "99+" : scrolledUnreadCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ) : null}
          {snackbarMsg ? (
            <View
              style={[
                styles.snackbar,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.snackbarText, { color: theme.text }]}>
                {snackbarMsg}
              </Text>
            </View>
          ) : null}
          {typingUsers.length > 0 ? (
            <TypingDotsBanner label={typingText} theme={theme} />
          ) : null}
        </View>

        <View
          style={{
            paddingBottom: keyboardHeight > 0 ? keyboardHeight : insets.bottom,
          }}
        >
          <Composer
            placeholder={`Message ${type === "channel" ? `#${title}` : title}`}
            replyingTo={replyingTo}
            onCancelReply={() => setReplyingTo(null)}
            onSend={(text) => handleSend(text)}
            onSendVoice={handleSendVoice}
            onTypingStart={() => emitTyping("typing:start")}
            onTypingStop={() => emitTyping("typing:stop")}
            onPressAttach={() => setAttachmentSheetOpen(true)}
            onPressCamera={handleQuickCamera}
            onPasteImage={(itemsOrItem, captionText) => {
              const list = Array.isArray(itemsOrItem)
                ? itemsOrItem
                : itemsOrItem
                ? [itemsOrItem]
                : [];
              if (list.length === 0) return;
              setPreviewFiles(
                list.map((it, idx) =>
                  idx === 0 ? { ...it, initialCaption: captionText || "" } : it
                )
              );
            }}
            focusTrigger={composerFocusTick}
          />
        </View>
        </>
      )}

      <AttachmentSheet
        visible={attachmentSheetOpen}
        onClose={() => setAttachmentSheetOpen(false)}
        onPicked={(picked) => setPreviewFiles(picked)}
      />

      <AttachmentPreview
        visible={previewFiles.length > 0}
        files={previewFiles}
        initialCaption={previewFiles[0]?.initialCaption || ""}
        onClose={() => {
          setPreviewFiles([]);
          setComposerFocusTick((t) => t + 1);
        }}
        onSend={handleSendAttachments}
      />

      <ChatMenu
        visible={menuOpen}
        anchor={menuAnchor}
        onClose={() => setMenuOpen(false)}
        onSearch={() => setSearchOpen(true)}
        onChatInfo={handleOpenChatInfo}
        onChatTheme={() => setThemeModalOpen(true)}
        onClearChat={handleClearChat}
      />

      <ChatThemeModal
        visible={themeModalOpen}
        conversationType={type}
        conversationId={cid}
        initialColorId={convPref?.theme?.colorId || "default"}
        initialWallpaperId={convPref?.theme?.wallpaperId || "none"}
        initialCustomColor={convPref?.theme?.customColor || ""}
        initialCustomWallpaperUrl={convPref?.theme?.customWallpaperUrl || ""}
        initialDimStrength={convPref?.theme?.dimStrength ?? null}
        onClose={() => setThemeModalOpen(false)}
        onSave={(themePayload) =>
          saveConversationPreference({
            conversationType: type,
            conversationId: cid,
            theme: themePayload,
          }).catch((err) => {
            console.warn("[theme] save failed:", err?.message || err);
            showAlert({
              type: "danger",
              title: "Could not save theme",
              message: getFriendlyError(err),
            });
          })
        }
      />

      <MessageInfoSheet
        visible={Boolean(infoMessage)}
        message={infoMessage}
        isDm={isDm}
        onClose={() => setInfoMessage(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  listArea: {
    flex: 1,
    position: "relative",
  },
  listTransparent: {
    flex: 1,
    backgroundColor: "transparent",
  },
  listContent: {
    paddingVertical: 10,
  },
  scrollLatestBtn: {
    position: "absolute",
    right: 16,
    bottom: 14,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    elevation: 5,
    shadowColor: "#000000",
    shadowOpacity: 0.25,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  scrollUnreadBadge: {
    position: "absolute",
    top: -6,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollUnreadText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },
  snackbar: {
    position: "absolute",
    bottom: 14,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    elevation: 4,
    shadowColor: "#000000",
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  snackbarText: {
    fontSize: 13,
    fontWeight: "600",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  olderLoader: {
    paddingVertical: 12,
  },
  beginning: {
    textAlign: "center",
    fontSize: 12,
    paddingVertical: 14,
  },
  emptyWrap: {
    paddingVertical: 40,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
  },
  typingBanner: {
    paddingHorizontal: 12,
    paddingBottom: 6,
    alignItems: "flex-start",
  },
  typingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  typingDotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  typingBannerText: {
    fontSize: 12.5,
    fontWeight: "500",
  },
  errorText: {
    fontSize: 14,
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryText: {
    fontSize: 14,
    fontWeight: "600",
  },
});
