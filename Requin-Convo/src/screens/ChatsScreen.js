import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  FlatList,
  Keyboard,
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
  buildLastMessageFromMessage,
  clearMultipleConversations,
  fetchConversations,
  mergeConversationLists,
  pickNewestLastMessage,
} from "../api/chats";
import { canCreateChannel, canCreateGroup } from "../api/groups";
import { prefetchConversationMessages } from "../api/messages";
import { getSocket, onSocketChange } from "../socket/socket";
import { getCache, setCache } from "../utils/cache";
import {
  getSync as getPersistentSync,
  set as setPersistent,
  TTL_CONVERSATIONS_MS,
} from "../utils/persistentCache";
import { getCached, invalidate, patchCached } from "../utils/messageCache";
import { publishInAppBanner, setTotalUnread } from "../state/unreadStore";
import {
  bindConversationPrefsSocket,
  getAllConversationPrefs,
  getConversationPref,
  isConversationMuted,
  loadConversationPreferences,
  saveConversationPreference,
  subscribeConversationPrefs,
} from "../state/chatPrefsStore";
import { formatMessagePreview, toId } from "../utils/format";
import ChatListItem from "../components/ChatListItem";
import ChatsMenu from "../components/ChatsMenu";
import BrandLogo from "../components/BrandLogo";
import ScreenHeader from "../components/ScreenHeader";
import { SkeletonList } from "../components/Skeleton";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "dm", label: "Direct" },
  { id: "group", label: "Groups" },
  { id: "channel", label: "Channels" },
];

function chatsSignature(list = []) {
  if (!Array.isArray(list)) return "";
  return list
    .map(
      (c) =>
        `${String(c?.key || "")}:${String(c?.lastMessageId || "")}:${String(
          c?.lastMessageAt || ""
        )}:${Number(c?.unreadCount || 0)}:${String(
          c?.lastMessagePreview || ""
        )}:${c?.lastMessageFromSelf ? 1 : 0}:${c?.lastMessageDelivered ? 1 : 0}:${
          c?.lastMessageRead ? 1 : 0
        }:${String(c?.lastMessageSenderName || "")}:${
          c?.lastMessageDeleted ? 1 : 0
        }:${String(c?.title || "")}:${String(c?.avatar || "")}`
    )
    .join("|");
}

function isNetworkFailure(err) {
  return Boolean(err && !err.response);
}

export default function ChatsScreen({ navigation }) {
  const { user } = useAuth();
  const { theme } = useTheme();
  const { showAlert, confirm } = useAlert();
  const insets = useSafeAreaInsets();

  const cacheKey = user?._id
    ? `chats:list:${toId(user?.orgId) || "org"}:${toId(user._id)}`
    : "";

  const initialCachedChats = useMemo(() => {
    const mem = cacheKey ? getCache(cacheKey) : null;
    if (Array.isArray(mem) && mem.length > 0) return mem;
    const persisted = getPersistentSync("conversations");
    return Array.isArray(persisted) ? persisted : null;
  }, [cacheKey]);

  const [conversations, setConversations] = useState(
    () => initialCachedChats || []
  );
  const [loading, setLoading] = useState(() => !initialCachedChats);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [offlineNotice, setOfflineNotice] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [clearing, setClearing] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [socketRev, setSocketRev] = useState(0);
  const [typingByConv, setTypingByConv] = useState({});
  const [chatPrefs, setChatPrefs] = useState(() => getAllConversationPrefs());
  const typingTimersRef = useRef(new Map());

  const allowCreateGroup = canCreateGroup(user);
  const allowCreateChannel = canCreateChannel(user);
  const canCreateAny = allowCreateGroup || allowCreateChannel;
  const lastMissingRefetchRef = useRef(0);

  const activeConvRef = useRef(null);
  const searchInputRef = useRef(null);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const sessionLastMsgRef = useRef(new Map());
  const prefetchAbortRef = useRef(null);
  const lastLoadAtRef = useRef(0);
  const hadDisconnectRef = useRef(false);

  const loadChats = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (!user?._id) return;
      const mem = !isRefresh && cacheKey ? getCache(cacheKey) : null;
      const persisted =
        !isRefresh && !mem ? getPersistentSync("conversations") : null;
      const cached =
        Array.isArray(mem) && mem.length > 0
          ? mem
          : Array.isArray(persisted) && persisted.length > 0
          ? persisted
          : null;

      if (cached) {
        setConversations((prev) => {
          const merged = mergeConversationLists(
            prev,
            cached,
            sessionLastMsgRef.current
          );
          return chatsSignature(prev) === chatsSignature(merged)
            ? prev
            : merged;
        });
        setLoading(false);
      } else if (isRefresh) {
        setRefreshing(true);
      } else if (conversationsRef.current.length === 0) {
        setLoading(true);
      }
      setError("");

      try {
        const list = await fetchConversations({
          userId: user._id,
          role: user.role || "user",
        });
        lastLoadAtRef.current = Date.now();
        hadDisconnectRef.current = false;
        setOfflineNotice(false);
        let finalMerged = list;
        setConversations((prev) => {
          const merged = mergeConversationLists(
            prev,
            list,
            sessionLastMsgRef.current
          );
          finalMerged = merged;
          for (const item of merged) {
            if (item?.key && (item.lastMessagePreview || item.lastMessageAt)) {
              sessionLastMsgRef.current.set(item.key, item);
            }
          }
          return chatsSignature(prev) === chatsSignature(merged)
            ? prev
            : merged;
        });
        if (cacheKey) setCache(cacheKey, finalMerged, 60000);
        setPersistent("conversations", finalMerged, {
          ttlMs: TTL_CONVERSATIONS_MS,
        });
      } catch (err) {
        if (
          (cached || conversationsRef.current.length > 0) &&
          isNetworkFailure(err)
        ) {
          setOfflineNotice(true);
        } else if (!cached && conversationsRef.current.length === 0) {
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
    loadConversationPreferences();
    return subscribeConversationPrefs((next) => {
      setChatPrefs({ ...next });
    });
  }, [loadChats]);

  useEffect(() => {
    const sum = conversations.reduce(
      (acc, c) => acc + Math.max(0, Number(c?.unreadCount || 0)),
      0
    );
    setTotalUnread(sum);
  }, [conversations]);

  useEffect(() => {
    const s1 = Keyboard.addListener("keyboardDidShow", () => {
      setKeyboardOpen(true);
      setFabOpen(false);
    });
    const s2 = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOpen(false);
    });
    return () => {
      s1?.remove?.();
      s2?.remove?.();
    };
  }, []);

  // Sequential background prefetch for top 5 conversations by last activity
  useEffect(() => {
    if (!user?._id || conversations.length === 0) return undefined;
    if (AppState.currentState !== "active") return undefined;

    prefetchAbortRef.current?.abort();
    const controller = new AbortController();
    prefetchAbortRef.current = controller;

    const top5 = [...conversations]
      .filter((c) => c?.conversationId && (c.lastMessagePreview || c.lastMessageAt))
      .sort((a, b) => {
        const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
        const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      })
      .slice(0, 5);

    (async () => {
      for (const item of top5) {
        if (controller.signal.aborted || AppState.currentState !== "active") break;
        if (getCached(user._id, item.conversationId)) continue;
        try {
          await prefetchConversationMessages({
            type: item.type,
            conversationId: item.conversationId,
            userId: user._id,
            username: user.username,
            peerUsername: item.title,
            signal: controller.signal,
          });
        } catch {
          // ignore background prefetch errors
        }
        if (controller.signal.aborted) break;
        await new Promise((r) => setTimeout(r, 180));
      }
    })();

    return () => controller.abort();
  }, [user?._id, user?.username, conversations.length]);

  const handlePrefetchOnPressIn = useCallback(
    (item) => {
      if (!user?._id || !item?.conversationId) return;
      if (AppState.currentState !== "active") return;
      if (getCached(user._id, item.conversationId)) return;
      prefetchConversationMessages({
        type: item.type,
        conversationId: item.conversationId,
        userId: user._id,
        username: user.username,
        peerUsername: item.title,
      }).catch(() => {});
    },
    [user?._id, user?.username]
  );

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
    return onSocketChange(() => {
      setSocketRev((r) => r + 1);
    });
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active" && user?._id) {
        loadChats({ isRefresh: false });
      }
    });
    return () => sub?.remove?.();
  }, [user?._id, loadChats]);

  const joinConversationRooms = useCallback((sock, list) => {
    if (!sock?.connected || !Array.isArray(list)) return;
    for (const item of list) {
      if (item?.type === "group" && item?.conversationId) {
        sock.emit("join chat", toId(item.conversationId));
      } else if (item?.type === "channel" && item?.conversationId) {
        sock.emit("join-channel", toId(item.conversationId));
      }
    }
  }, []);

  useEffect(() => {
    const sock = getSocket();
    if (sock?.connected && conversations.length > 0) {
      joinConversationRooms(sock, conversations);
    }
  }, [conversations, socketRev, joinConversationRooms]);

  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;

    const bumpConversation = ({
      id = "",
      type,
      conversationId,
      senderName,
      preview,
      messageType = "",
      messageDetails = null,
      date,
      fromSelf = false,
      deliveredAt = null,
      readAt = null,
      isDeletedForEveryone = false,
      forceReplace = false,
    }) => {
      const cid = toId(conversationId);
      const sNameLower = String(senderName || "").trim().toLowerCase();
      const matchItem = (item) => {
        if (type && item.type !== type) return false;
        if (cid && toId(item.conversationId) === cid) return true;
        if (type === "dm" && sNameLower) {
          return String(item.title || "").trim().toLowerCase() === sNameLower;
        }
        return false;
      };

      const currentList = conversationsRef.current || [];
      const currentTarget = currentList.find(matchItem);

      if (!currentTarget) {
        if ((type === "group" || type === "channel") && cid) {
          const now = Date.now();
          if (now - lastMissingRefetchRef.current > 3000) {
            lastMissingRefetchRef.current = now;
            loadChats({ isRefresh: false });
          }
        }
      } else {
        const isOpenNow =
          activeConvRef.current &&
          activeConvRef.current.type === currentTarget.type &&
          toId(activeConvRef.current.conversationId) ===
            toId(currentTarget.conversationId);

        if (!isOpenNow && user?._id) {
          invalidate(user._id, currentTarget.conversationId);
        }

        if (
          !fromSelf &&
          !forceReplace &&
          !isOpenNow &&
          !isConversationMuted(currentTarget.type, currentTarget.conversationId)
        ) {
          publishInAppBanner({
            conversationId: currentTarget.conversationId,
            type: currentTarget.type,
            title: currentTarget.title,
            avatar: currentTarget.avatar || "",
            senderName: senderName || currentTarget.title,
            preview,
          });
        }
      }

      setConversations((prev) => {
        const idx = prev.findIndex(matchItem);
        if (idx === -1) return prev;

        const target = prev[idx];
        const isCurrentlyOpen =
          activeConvRef.current &&
          activeConvRef.current.type === target.type &&
          toId(activeConvRef.current.conversationId) ===
            toId(target.conversationId);

        const candidate = {
          lastMessageId: toId(id),
          lastMessagePreview: isDeletedForEveryone
            ? "This message was deleted"
            : preview || "",
          lastMessageType: isDeletedForEveryone ? "text" : messageType || "",
          lastMessageDetails: isDeletedForEveryone ? null : messageDetails || null,
          lastMessageAt: date || (forceReplace ? null : new Date().toISOString()),
          lastMessageFromSelf: Boolean(fromSelf),
          lastMessageSenderName:
            !fromSelf &&
            senderName &&
            String(senderName).trim() !== "Unknown member"
              ? String(senderName).trim()
              : "",
          lastMessageDelivered: Boolean(deliveredAt || readAt),
          lastMessageRead: Boolean(readAt),
          lastMessageDeleted: Boolean(isDeletedForEveryone),
        };

        const merged = pickNewestLastMessage(target, candidate, { forceReplace });
        const updated = {
          ...merged,
          unreadCount:
            fromSelf || isCurrentlyOpen || forceReplace
              ? 0
              : (target.unreadCount || 0) + 1,
        };
        sessionLastMsgRef.current.set(updated.key, updated);
        const next = [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
        if (cacheKey) setCache(cacheKey, next, 60000);
        setPersistent("conversations", next, { ttlMs: TTL_CONVERSATIONS_MS });
        return next;
      });
    };

    const onDmMsg = (p) => {
      if (p?.id && p?.sender && sock?.connected) {
        sock.emit("dm:ack-delivered", {
          messageId: p.id,
          fromUsername: p.sender,
        });
      }
      const msgType = p?.messageType || (p?.call?.kind ? "call" : "");
      return bumpConversation({
        id: p?.id || p?._id,
        type: "dm",
        senderName: p?.sender,
        preview: formatMessagePreview(p?.message, p?.messageDetails, msgType),
        messageType: msgType,
        messageDetails: p?.messageDetails || null,
        date: p?.date,
      });
    };

    const onGroupMsg = (p) => {
      const msgType = p?.messageType || (p?.call?.kind ? "call" : "");
      return bumpConversation({
        id: p?.id || p?._id,
        type: "group",
        conversationId: p?.chatId,
        senderName: p?.senderName,
        preview: formatMessagePreview(p?.message, p?.messageDetails, msgType),
        messageType: msgType,
        messageDetails: p?.messageDetails || null,
        date: p?.date,
        fromSelf: user?._id && toId(p?.sender) === toId(user._id),
      });
    };

    const onChannelMsg = (p) => {
      const msgType = p?.messageType || (p?.call?.kind ? "call" : "");
      return bumpConversation({
        id: p?.id || p?._id,
        type: "channel",
        conversationId: p?.channelId,
        senderName: p?.senderName,
        preview: formatMessagePreview(p?.message, p?.messageDetails, msgType),
        messageType: msgType,
        messageDetails: p?.messageDetails || null,
        date: p?.date,
        fromSelf: user?._id && toId(p?.sender) === toId(user._id),
      });
    };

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
        id: notif.messageId || notif._id,
        type: nType,
        conversationId: notif.conversationId,
        senderName: notif.senderName,
        preview: notif.preview || "New message",
        messageType: notif.type || "",
        date: notif.createdAt,
      });
    };

    const onLocalLastMessage = ({
      type: convType,
      conversationId: convId,
      message,
      forceReplace = true,
    } = {}) => {
      const cid = toId(convId);
      if (!convType || !cid) return;
      if (!message) {
        setConversations((prev) => {
          const next = prev.map((item) => {
            if (item.type !== convType || toId(item.conversationId) !== cid) {
              return item;
            }
            const cleared = {
              ...item,
              lastMessageId: "",
              lastMessagePreview: "",
              lastMessageType: "",
              lastMessageDetails: null,
              lastMessageFromSelf: false,
              lastMessageSenderName: "",
              lastMessageDelivered: false,
              lastMessageRead: false,
              lastMessageDeleted: false,
            };
            sessionLastMsgRef.current.set(cleared.key, cleared);
            return cleared;
          });
          if (cacheKey) setCache(cacheKey, next, 60000);
          setPersistent("conversations", next, { ttlMs: TTL_CONVERSATIONS_MS });
          return next;
        });
        return;
      }

      const candidate = buildLastMessageFromMessage(message, user?._id);
      if (!candidate) return;
      setConversations((prev) => {
        const idx = prev.findIndex(
          (it) => it.type === convType && toId(it.conversationId) === cid
        );
        if (idx === -1) return prev;
        const target = prev[idx];
        const merged = pickNewestLastMessage(target, candidate, { forceReplace });
        const updated = { ...merged, unreadCount: 0 };
        sessionLastMsgRef.current.set(updated.key, updated);
        const next = [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
        if (cacheKey) setCache(cacheKey, next, 60000);
        setPersistent("conversations", next, { ttlMs: TTL_CONVERSATIONS_MS });
        return next;
      });
    };

    const onStatus = ({ ids, deliveredAt, readAt } = {}) => {
      if (!Array.isArray(ids) || ids.length === 0) return;
      const idSet = new Set(ids.map(String));
      setConversations((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          if (!item?.lastMessageId || !idSet.has(String(item.lastMessageId))) {
            return item;
          }
          changed = true;
          const updated = {
            ...item,
            lastMessageDelivered: Boolean(
              item.lastMessageDelivered || deliveredAt || readAt
            ),
            lastMessageRead: Boolean(item.lastMessageRead || readAt),
          };
          sessionLastMsgRef.current.set(updated.key, updated);
          return updated;
        });
        if (!changed) return prev;
        if (cacheKey) setCache(cacheKey, next, 60000);
        return next;
      });
    };

    const onCallUpdated = (doc) => {
      const docId = toId(doc?._id || doc?.id);
      if (!docId) return;
      const callPreview = formatMessagePreview(
        doc?.message?.text || doc?.message || "",
        null,
        "call"
      );
      setConversations((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          if (String(item?.lastMessageId || "") !== docId) return item;
          changed = true;
          const updated = {
            ...item,
            lastMessagePreview: callPreview || item.lastMessagePreview,
            lastMessageType: "call",
          };
          sessionLastMsgRef.current.set(updated.key, updated);
          return updated;
        });
        if (!changed) return prev;
        if (cacheKey) setCache(cacheKey, next, 60000);
        return next;
      });
    };

    const onChatCleared = ({ conversationType, conversationId }) => {
      const cid = toId(conversationId);
      if (user?._id && cid) {
        invalidate(user._id, cid);
      }
      setConversations((prev) => {
        const next = prev.map((item) => {
          if (item.type !== conversationType || toId(item.conversationId) !== cid) {
            return item;
          }
          const cleared = {
            ...item,
            lastMessageId: "",
            lastMessagePreview: "",
            lastMessageType: "",
            lastMessageDetails: null,
            lastMessageFromSelf: false,
            lastMessageSenderName: "",
            lastMessageDelivered: false,
            lastMessageRead: false,
            lastMessageDeleted: false,
            unreadCount: 0,
          };
          sessionLastMsgRef.current.set(cleared.key, cleared);
          return cleared;
        });
        if (cacheKey) setCache(cacheKey, next, 60000);
        setPersistent("conversations", next, { ttlMs: TTL_CONVERSATIONS_MS });
        return next;
      });
    };

    const onCacheMessageDeleted = ({ messageId, scope }) => {
      const targetId = toId(messageId);
      if (!targetId) return;
      if (scope !== "me") {
        setConversations((prev) => {
          let changed = false;
          const next = prev.map((item) => {
            if (String(item?.lastMessageId || "") !== targetId) return item;
            changed = true;
            const updated = {
              ...item,
              lastMessagePreview: "This message was deleted",
              lastMessageType: "text",
              lastMessageDetails: null,
              lastMessageDeleted: true,
            };
            sessionLastMsgRef.current.set(updated.key, updated);
            return updated;
          });
          if (!changed) return prev;
          if (cacheKey) setCache(cacheKey, next, 60000);
          setPersistent("conversations", next, { ttlMs: TTL_CONVERSATIONS_MS });
          return next;
        });
      }
      for (const conv of conversationsRef.current || []) {
        const cid = toId(conv?.conversationId);
        if (!cid) continue;
        if (
          activeConvRef.current &&
          toId(activeConvRef.current.conversationId) === cid
        ) {
          continue;
        }
        patchCached(user?._id, cid, (entry) => ({
          messages:
            scope === "me"
              ? entry.messages.filter((m) => toId(m?.id || m?.Id || m?._id) !== targetId)
              : entry.messages.map((m) =>
                  toId(m?.id || m?.Id || m?._id) === targetId
                    ? { ...m, isDeletedForEveryone: true, message: "" }
                    : m
                ),
        }));
      }
    };

    const onCacheMessagesDeleted = ({ messageIds, scope }) => {
      if (!Array.isArray(messageIds) || messageIds.length === 0) return;
      const idSet = new Set(messageIds.map(String));
      if (scope !== "me") {
        setConversations((prev) => {
          let changed = false;
          const next = prev.map((item) => {
            if (!item?.lastMessageId || !idSet.has(String(item.lastMessageId))) {
              return item;
            }
            changed = true;
            const updated = {
              ...item,
              lastMessagePreview: "This message was deleted",
              lastMessageType: "text",
              lastMessageDetails: null,
              lastMessageDeleted: true,
            };
            sessionLastMsgRef.current.set(updated.key, updated);
            return updated;
          });
          if (!changed) return prev;
          if (cacheKey) setCache(cacheKey, next, 60000);
          setPersistent("conversations", next, { ttlMs: TTL_CONVERSATIONS_MS });
          return next;
        });
      }
      for (const conv of conversationsRef.current || []) {
        const cid = toId(conv?.conversationId);
        if (!cid) continue;
        if (
          activeConvRef.current &&
          toId(activeConvRef.current.conversationId) === cid
        ) {
          continue;
        }
        patchCached(user?._id, cid, (entry) => ({
          messages:
            scope === "me"
              ? entry.messages.filter((m) => !idSet.has(toId(m?.id || m?.Id || m?._id)))
              : entry.messages.map((m) =>
                  idSet.has(toId(m?.id || m?.Id || m?._id))
                    ? { ...m, isDeletedForEveryone: true, message: "" }
                    : m
                ),
        }));
      }
    };

    const onCacheReactionUpdated = ({ messageId, reactions }) => {
      const targetId = toId(messageId);
      if (!targetId) return;
      for (const conv of conversationsRef.current || []) {
        const cid = toId(conv?.conversationId);
        if (!cid) continue;
        if (
          activeConvRef.current &&
          toId(activeConvRef.current.conversationId) === cid
        ) {
          continue;
        }
        patchCached(user?._id, cid, (entry) => ({
          messages: entry.messages.map((m) =>
            toId(m?.id || m?.Id || m?._id) === targetId
              ? { ...m, reactions: Array.isArray(reactions) ? reactions : [] }
              : m
          ),
        }));
      }
    };

    const onConversationsChanged = () => {
      loadChats({ isRefresh: false });
    };

    const onSocketConnect = () => {
      joinConversationRooms(sock, conversationsRef.current);
      const recent = Date.now() - lastLoadAtRef.current < 10000;
      if (hadDisconnectRef.current || !recent) {
        loadChats({ isRefresh: false });
      }
    };

    const onSocketDisconnect = () => {
      hadDisconnectRef.current = true;
    };

    const clearTypingEntry = (convKey, uid) => {
      const timerKey = `${convKey}:${uid}`;
      const existing = typingTimersRef.current.get(timerKey);
      if (existing) {
        clearTimeout(existing);
        typingTimersRef.current.delete(timerKey);
      }
      setTypingByConv((prev) => {
        const cur = prev[convKey];
        if (!cur || !cur[uid]) return prev;
        const nextConv = { ...cur };
        delete nextConv[uid];
        const next = { ...prev };
        if (Object.keys(nextConv).length === 0) delete next[convKey];
        else next[convKey] = nextConv;
        return next;
      });
    };

    const onTypingStart = (p) => {
      const t = p?.conversationType;
      const cid = toId(p?.conversationId);
      const uid = toId(p?.user?.id);
      if (!t || !cid || !uid || uid === toId(user?._id)) return;
      const convKey = `${t}:${cid}`;
      const uname = p?.user?.name || "Someone";
      setTypingByConv((prev) => ({
        ...prev,
        [convKey]: { ...(prev[convKey] || {}), [uid]: uname },
      }));
      const timerKey = `${convKey}:${uid}`;
      const oldTimer = typingTimersRef.current.get(timerKey);
      if (oldTimer) clearTimeout(oldTimer);
      typingTimersRef.current.set(
        timerKey,
        setTimeout(() => {
          clearTypingEntry(convKey, uid);
        }, 5000)
      );
    };

    const onTypingStop = (p) => {
      const t = p?.conversationType;
      const cid = toId(p?.conversationId);
      const uid = toId(p?.user?.id);
      if (!t || !cid || !uid) return;
      clearTypingEntry(`${t}:${cid}`, uid);
    };

    const unbindPrefs = bindConversationPrefsSocket(sock);
    sock.on("connect", onSocketConnect);
    sock.on("disconnect", onSocketDisconnect);
    sock.on("typing:start", onTypingStart);
    sock.on("typing:stop", onTypingStop);
    sock.on("msg-recieve", onDmMsg);
    sock.on("file-upload", onDmMsg);
    sock.on("group-msg-receive", onGroupMsg);
    sock.on("group-file-receive", onGroupMsg);
    sock.on("channel-msg-receive", onChannelMsg);
    sock.on("channel-file-receive", onChannelMsg);
    sock.on("channel-approved", onConversationsChanged);
    sock.on("notification:new", onNotif);
    sock.on("chat-cleared", onChatCleared);
    sock.on("messages:status", onStatus);
    sock.on("messages:call-updated", onCallUpdated);
    sock.on("message-deleted", onCacheMessageDeleted);
    sock.on("messages-deleted", onCacheMessagesDeleted);
    sock.on("message-reaction-updated", onCacheReactionUpdated);

    const localClearSub = DeviceEventEmitter.addListener(
      "rq-chat-cleared",
      onChatCleared
    );
    const localConvSub = DeviceEventEmitter.addListener(
      "rq-conversations-changed",
      onConversationsChanged
    );
    const localLastMsgSub = DeviceEventEmitter.addListener(
      "rq-chat-last-message",
      onLocalLastMessage
    );

    return () => {
      for (const timer of typingTimersRef.current.values()) {
        clearTimeout(timer);
      }
      typingTimersRef.current.clear();
      localClearSub?.remove?.();
      localConvSub?.remove?.();
      localLastMsgSub?.remove?.();
      unbindPrefs?.();
      sock.off("connect", onSocketConnect);
      sock.off("disconnect", onSocketDisconnect);
      sock.off("typing:start", onTypingStart);
      sock.off("typing:stop", onTypingStop);
      sock.off("msg-recieve", onDmMsg);
      sock.off("file-upload", onDmMsg);
      sock.off("group-msg-receive", onGroupMsg);
      sock.off("group-file-receive", onGroupMsg);
      sock.off("channel-msg-receive", onChannelMsg);
      sock.off("channel-file-receive", onChannelMsg);
      sock.off("channel-approved", onConversationsChanged);
      sock.off("notification:new", onNotif);
      sock.off("chat-cleared", onChatCleared);
      sock.off("messages:status", onStatus);
      sock.off("messages:call-updated", onCallUpdated);
      sock.off("notification:new", onNotif);
      sock.off("chat-cleared", onChatCleared);
      sock.off("message-deleted", onCacheMessageDeleted);
      sock.off("messages-deleted", onCacheMessagesDeleted);
      sock.off("message-reaction-updated", onCacheReactionUpdated);
    };
  }, [user?._id, cacheKey, loadChats, socketRev, joinConversationRooms]);

  const listData = useMemo(() => {
    const q = search.trim().toLowerCase();
    const enriched = conversations.map((item) => {
      const pref =
        chatPrefs[`${String(item.type || "dm").toLowerCase()}:${toId(item.conversationId)}`] ||
        getConversationPref(item.type, item.conversationId);
      const mutedUntilTs = pref?.mutedUntil ? new Date(pref.mutedUntil).getTime() : 0;
      const isMuted = Number.isFinite(mutedUntilTs) && mutedUntilTs > Date.now();
      return {
        ...item,
        pinned: Boolean(pref?.pinned),
        pinnedAt: pref?.pinnedAt || null,
        isMuted,
      };
    });

    const filtered = enriched.filter((item) => {
      if (activeFilter !== "all" && item.type !== activeFilter) return false;
      if (q && !String(item.title || "").toLowerCase().includes(q)) return false;
      return true;
    });

    if (q.length > 0) {
      return filtered;
    }

    const pinnedList = [];
    const withActivity = [];
    const withoutActivity = [];
    for (const item of filtered) {
      if (item.pinned) {
        pinnedList.push(item);
      } else if (item.lastMessagePreview || (item.unreadCount || 0) > 0) {
        withActivity.push(item);
      } else {
        withoutActivity.push(item);
      }
    }

    pinnedList.sort((a, b) => {
      const ta = a.pinnedAt ? new Date(a.pinnedAt).getTime() : 0;
      const tb = b.pinnedAt ? new Date(b.pinnedAt).getTime() : 0;
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });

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

    const topSection = [...pinnedList, ...withActivity];

    if (withoutActivity.length === 0) {
      return topSection;
    }

    return [
      ...topSection,
      { key: "__people_header__", isSectionHeader: true, title: "PEOPLE" },
      ...withoutActivity,
    ];
  }, [conversations, activeFilter, search, chatPrefs]);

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

  const selectedItems = useMemo(
    () => listData.filter((c) => !c.isSectionHeader && selectedKeys.has(c.key)),
    [listData, selectedKeys]
  );
  const singleSelectedChat = selectedItems.length === 1 ? selectedItems[0] : null;

  const handleTogglePinSelected = useCallback(async () => {
    if (!singleSelectedChat) return;
    const nextPinned = !singleSelectedChat.pinned;
    exitSelection();
    try {
      await saveConversationPreference({
        conversationType: singleSelectedChat.type,
        conversationId: singleSelectedChat.conversationId,
        pinned: nextPinned,
      });
    } catch (err) {
      showAlert({
        type: "warning",
        title: "Pin failed",
        message: getFriendlyError(err),
      });
    }
  }, [singleSelectedChat, exitSelection, showAlert]);

  const handleMuteSelected = useCallback(() => {
    if (!singleSelectedChat) return;
    const target = singleSelectedChat;
    exitSelection();
    if (target.isMuted) {
      saveConversationPreference({
        conversationType: target.type,
        conversationId: target.conversationId,
        muteDuration: "off",
      }).catch((err) => {
        showAlert({
          type: "danger",
          title: "Unmute failed",
          message: getFriendlyError(err),
        });
      });
      return;
    }
    showAlert({
      type: "info",
      title: `Mute ${target.title || "chat"}`,
      message: "Choose how long to mute notifications for this conversation.",
      buttons: [
        {
          text: "8 hours",
          onPress: () =>
            saveConversationPreference({
              conversationType: target.type,
              conversationId: target.conversationId,
              muteDuration: "8h",
            }).catch(() => {}),
        },
        {
          text: "1 week",
          onPress: () =>
            saveConversationPreference({
              conversationType: target.type,
              conversationId: target.conversationId,
              muteDuration: "1w",
            }).catch(() => {}),
        },
        {
          text: "Always",
          onPress: () =>
            saveConversationPreference({
              conversationType: target.type,
              conversationId: target.conversationId,
              muteDuration: "always",
            }).catch(() => {}),
        },
        { text: "Cancel", style: "cancel" },
      ],
    });
  }, [singleSelectedChat, exitSelection, showAlert]);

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
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {singleSelectedChat ? (
                <>
                  <Pressable
                    onPress={handleTogglePinSelected}
                    hitSlop={8}
                    style={styles.selIconBtn}
                    accessibilityLabel={singleSelectedChat.pinned ? "Unpin chat" : "Pin chat"}
                  >
                    <Ionicons
                      name={singleSelectedChat.pinned ? "pin-outline" : "pin"}
                      size={20}
                      color={theme.headerText}
                    />
                  </Pressable>
                  <Pressable
                    onPress={handleMuteSelected}
                    hitSlop={8}
                    style={styles.selIconBtn}
                    accessibilityLabel={singleSelectedChat.isMuted ? "Unmute chat" : "Mute chat"}
                  >
                    <Ionicons
                      name={singleSelectedChat.isMuted ? "volume-high-outline" : "volume-mute-outline"}
                      size={20}
                      color={theme.headerText}
                    />
                  </Pressable>
                </>
              ) : null}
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
            </View>
          ) : null}
        </View>
      ) : (
        <View onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}>
          <ScreenHeader
            title="Requin Convo"
            largeTitle
            left={<BrandLogo height={28} />}
            right={[
              {
                key: "menu",
                icon: "ellipsis-vertical",
                label: "Chats menu",
                onPress: () => {
                  setMenuAnchor(headerHeight > 0 ? { bottom: headerHeight } : null);
                  setMenuOpen(true);
                },
              },
            ]}
          />
        </View>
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
          initialNumToRender={12}
          maxToRenderPerBatch={8}
          windowSize={7}
          updateCellsBatchingPeriod={50}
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
                typingText={
                  typingByConv[`${item.type}:${toId(item.conversationId)}`]
                    ? "typing..."
                    : ""
                }
                onPress={handleOpenChat}
                onPressIn={handlePrefetchOnPressIn}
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

      {canCreateAny && !showFilterChips && !selectionMode && !keyboardOpen ? (
        <>
          {fabOpen ? (
            <Pressable
              style={styles.fabBackdrop}
              onPress={() => setFabOpen(false)}
            />
          ) : null}
          <View
            style={[
              styles.fabWrap,
              { bottom: Math.max(insets.bottom, 12) + 12 },
            ]}
            pointerEvents="box-none"
          >
            {fabOpen ? (
              <View
                style={[
                  styles.speedDial,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                {allowCreateGroup ? (
                  <Pressable
                    onPress={() => {
                      setFabOpen(false);
                      navigation?.navigate("NewGroup");
                    }}
                    style={({ pressed }) => [
                      styles.speedItem,
                      pressed ? { backgroundColor: theme.surfaceAlt } : null,
                    ]}
                  >
                    <Ionicons
                      name="people-outline"
                      size={18}
                      color={theme.primary}
                    />
                    <Text style={[styles.speedLabel, { color: theme.text }]}>
                      New group
                    </Text>
                  </Pressable>
                ) : null}
                {allowCreateChannel ? (
                  <Pressable
                    onPress={() => {
                      setFabOpen(false);
                      navigation?.navigate("NewChannel");
                    }}
                    style={({ pressed }) => [
                      styles.speedItem,
                      pressed ? { backgroundColor: theme.surfaceAlt } : null,
                    ]}
                  >
                    <Ionicons
                      name="megaphone-outline"
                      size={18}
                      color={theme.primary}
                    />
                    <Text style={[styles.speedLabel, { color: theme.text }]}>
                      New channel
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            <Pressable
              onPress={() => setFabOpen((v) => !v)}
              style={({ pressed }) => [
                styles.fab,
                {
                  backgroundColor: theme.primary,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
              accessibilityLabel="New group or channel"
            >
              <Ionicons
                name={fabOpen ? "close" : "add"}
                size={26}
                color="#FFFFFF"
              />
            </Pressable>
          </View>
        </>
      ) : null}

      <ChatsMenu
        visible={menuOpen}
        anchor={menuAnchor}
        onClose={() => setMenuOpen(false)}
        canCreateGroup={allowCreateGroup}
        canCreateChannel={allowCreateChannel}
        onNewGroup={() => navigation?.navigate("NewGroup")}
        onNewChannel={() => navigation?.navigate("NewChannel")}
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
  fabBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "transparent",
  },
  fabWrap: {
    position: "absolute",
    right: 16,
    alignItems: "flex-end",
    gap: 10,
  },
  speedDial: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    elevation: 6,
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    minWidth: 168,
  },
  speedItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  speedLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
  fab: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000000",
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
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
