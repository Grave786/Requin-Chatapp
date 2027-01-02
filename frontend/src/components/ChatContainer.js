import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, Suspense } from "react";
import lazyWithRetry from "../utilis/lazyWithRetry";
import format from "date-fns/format";
import axios from "axios";
import ChatInput from "./ChatInput";
import {
  getAllMessageRoute,
  sendFileRoute,
  sendMessageRoute,
  sendMessageToGroupRoute,
  getGroupMessagesRoute,
  sendGroupFileRoute,
  sendAudioRoute,
  sendGroupAudioRoute,
  sendMessageToChannel,
  getChannelMessagesRoute,
  sendChannelFileRoute,
  sendChannelAudioRoute,
  markReadRoute,
  threadsRoute,
  messageReactRoute,
  deleteMessageRoute,
  bulkDeleteMessagesRoute,
  clearChatRoute,
  chatWallpaperRoute,
} from "../utilis/APIRoutes";
import { getPresenceMeta, formatCustomStatusText } from "../utilis/userStatus";
import { toast } from "react-toastify";
import VoiceCall from "./VoiceCall";
import VideoCall from "./VideoCall";
import { IoMdNotifications } from "react-icons/io";
import { BsFillFilePdfFill } from "react-icons/bs";
import { Users, Hash, Info, MessageSquare, Menu, RefreshCw, ArrowDown, Search, MoreVertical, Eraser, Palette, X, VolumeX, Volume2 } from "lucide-react";
import { CHAT_COLOR_THEMES, CHAT_WALLPAPERS, resolveChatTheme, resizeWallpaperImage } from "../utilis/chatThemes";
import { Avatar, IconButton, EmptyState, Skeleton } from "./ui";
import { MessageRow } from "./chat/MessageRow";
import { DateDivider } from "./chat/DateDivider";
import { DeleteMessageDialog } from "./chat/DeleteMessageDialog";
import { TypingIndicator } from "./chat/TypingIndicator";
import { ChatSearchBar } from "./chat/ChatSearchBar";
import { SelectionBar } from "./chat/SelectionBar";
import { FileSendDialog } from "./chat/FileSendDialog";
import { ClearChatDialog } from "./chat/ClearChatDialog";
import { touchRecent } from "../utilis/recentChats";
import { uploadFileDirectToSpaces } from "../utilis/uploadToSpaces";
import {
  getCached as getCachedMessages,
  invalidate as invalidateMessageCache,
  reconcileFreshWindow,
  setCached as setCachedMessages,
} from "../utilis/messageCache";

const ThreadPanel = lazyWithRetry(() => import("./chat/ThreadPanel"));
const ContactChatDetails = lazyWithRetry(() => import("./ContactChatDetails"));
const UpdateGroupDetails = lazyWithRetry(() => import("./UpdateGroupDetails"));

const MESSAGE_PAGE_SIZE = 30;
const MAX_BULK_SELECT = 100;

function applyDeletedIdsToList(prev, ids, scope, deletedAt, deletedBy) {
  const idSet = new Set((ids || []).map((id) => String(id || "")));
  if (idSet.size === 0) return prev;
  if (scope === "me") {
    return prev.filter((m) => !idSet.has(String(m.id || m.Id || m._id || "")));
  }
  const ts = deletedAt || new Date().toISOString();
  return prev.map((m) => {
    const mid = String(m.id || m.Id || m._id || "");
    if (idSet.has(mid)) {
      return {
        ...m,
        isDeleted: true,
        isDeletedForEveryone: true,
        deletedAt: ts,
        deletedBy: deletedBy || "",
        message: "",
        messageDetails: null,
        call: null,
        reactions: [],
      };
    }
    if (m.replyTo && idSet.has(String(m.replyTo.messageId))) {
      return {
        ...m,
        replyTo: {
          ...m.replyTo,
          type: "deleted",
          snippet: "Message deleted",
          thumbnailUrl: "",
        },
      };
    }
    return m;
  });
}

const SKELETON_ROWS = [
  { w1: "w-3/4", w2: "w-1/2" },
  { w1: "w-2/3", w2: null },
  { w1: "w-4/5", w2: "w-2/5" },
  { w1: "w-1/2", w2: null },
  { w1: "w-3/5", w2: "w-1/3" },
  { w1: "w-5/6", w2: "w-2/3" },
  { w1: "w-2/5", w2: null },
];

function MessageSkeletonRow({ line1 = "w-3/4", line2 = "w-1/2" }) {
  return (
    <div className="flex items-start gap-3 px-3 py-1.5">
      <Skeleton className="h-9 w-9 rounded-full shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0 space-y-2">
        <div className="flex items-center gap-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2.5 w-10" />
        </div>
        <Skeleton className={`h-3 ${line1} max-w-full`} />
        {line2 && <Skeleton className={`h-3 ${line2} max-w-full`} />}
      </div>
    </div>
  );
}

function getMessageKey(msg) {
  const explicitId = msg?.id || msg?.Id || msg?._id;
  if (explicitId) return `id:${String(explicitId)}`;
  const senderKey =
    msg?.fromSelf
      ? "self"
      : msg?.sender?.username || (typeof msg?.sender === "string" ? msg.sender : "other");
  const ts = msg?.date ? Math.floor(new Date(msg.date).getTime() / 2000) : 0;
  return `fb:${senderKey}:${msg?.message || ""}:${ts}`;
}

function mergeUniqueMessages(existing, incoming, { prepend = false } = {}) {
  const combined = prepend ? [...incoming, ...existing] : [...existing, ...incoming];
  const byKey = new Map();
  for (const item of combined) {
    if (!item) continue;
    const key = getMessageKey(item);
    const prev = byKey.get(key);
    byKey.set(key, prev ? { ...prev, ...item } : item);
  }
  return Array.from(byKey.values()).sort((a, b) => {
    const ta = new Date(a?.date || a?.createdAt || 0).getTime() || 0;
    const tb = new Date(b?.date || b?.createdAt || 0).getTime() || 0;
    if (ta !== tb) return ta - tb;
    const ia = String(a?.id || a?.Id || a?._id || "");
    const ib = String(b?.id || b?.Id || b?._id || "");
    return ia.localeCompare(ib);
  });
}

function ChatContainer({ currentChat, currentUser, userDetails, socket, onlineUsers, typingUsers = [], onOpenSidebar, socketStatus = "connected", socketReconnectKey = 0, onStartVoiceCall, onStartVideoCall, isCallCoveringChat = false, isAnyCallActive = false, activeGroupCallStatus = null, onJoinGroupCall, savedMessageIds, onToggleSave, initialThreadParentId = null, onClearInitialThread, jumpToMessageId = null, onClearJumpToMessage, onChatCleared, convPrefs = {}, onUpdateConvPref }) {
  const [messages, setMessages] = useState([]);
  const [arrivalMessage, setArrivalMessage] = useState(null);
  const [OpenContactDetails, setOpenContactDetails] = useState(false);
  const [openGroupDetails, setOpenGroupDetails] = useState(false);
  const [userInChat, setUserInChat] = useState(null);
  const [users, setUsers] = useState([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isLoadingNewer, setIsLoadingNewer] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMoreNewer, setHasMoreNewer] = useState(false);
  const [newerCursor, setNewerCursor] = useState(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSearchHitId, setActiveSearchHitId] = useState(null);
  const [activeThreadParent, setActiveThreadParent] = useState(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [hasNewIncoming, setHasNewIncoming] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [activePopoverId, setActivePopoverId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isDeletingMsg, setIsDeletingMsg] = useState(false);
  const [deleteWindowMs, setDeleteWindowMs] = useState(48 * 60 * 60 * 1000);
  const [pendingUploadFiles, setPendingUploadFiles] = useState([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [isThemeModalOpen, setIsThemeModalOpen] = useState(false);
  const [themeColorDraft, setThemeColorDraft] = useState("default");
  const [themeWallpaperDraft, setThemeWallpaperDraft] = useState("none");
  const [themeCustomColorDraft, setThemeCustomColorDraft] = useState("");
  const [themeCustomWallpaperUrl, setThemeCustomWallpaperUrl] = useState("");
  const [themeDimDraft, setThemeDimDraft] = useState(50);
  const [isUploadingWallpaper, setIsUploadingWallpaper] = useState(false);
  const wallpaperInputRef = useRef(null);
  const [isClearDialogOpen, setIsClearDialogOpen] = useState(false);
  const [isClearingChat, setIsClearingChat] = useState(false);
  const lastSelectedIdRef = useRef(null);
  const dragCounterRef = useRef(0);
  const headerMenuRef = useRef(null);

  const messagesContainerRef = useRef(null);
  const topSentinelRef = useRef(null);
  const bottomRef = useRef(null);
  const wasNearBottomRef = useRef(true);
  const scrollRafRef = useRef(null);
  const scrollModeRef = useRef("initial"); // "initial" | "append" | "prepend" | "none"
  const scrollSnapshotRef = useRef(null);
  const activeAbortRef = useRef(null);
  const olderInFlightRef = useRef(false);
  const newerInFlightRef = useRef(false);
  const refreshInFlightRef = useRef(false);
  const pendingStatusUpdatesRef = useRef(new Map());

  const toastOptions = {
    position: "top-right",
    pauseOnHover: "true",
    draggable: "true",
    theme: "light",
  };

  const fetchMessagesPage = useCallback(
    async ({ before = null, after = null, around = null, mode = "initial", signal } = {}) => {
      if (!currentChat || !userDetails?._id) return null;

      if (currentChat.isChannel) {
        const response = await axios.get(
          `${getChannelMessagesRoute}/${currentChat._id}/${userDetails._id}`,
          {
            params: {
              limit: MESSAGE_PAGE_SIZE,
              ...(before ? { before } : {}),
              ...(after ? { after } : {}),
              ...(around ? { around } : {}),
            },
            signal,
          }
        );
        if (!response.data?.success) {
          throw new Error(response.data?.message || "Failed to load channel messages");
        }
        if (mode === "initial" || mode === "refresh") {
          setUsers(response.data.participants || []);
          if (mode === "initial") {
            socket.current?.emit("join-channel", currentChat._id, userDetails._id);
          }
        }
        return {
          items: response.data.data || [],
          hasMore:
            typeof response.data.hasMore === "boolean"
              ? response.data.hasMore
              : (response.data.data || []).length === MESSAGE_PAGE_SIZE,
          hasMoreNewer: Boolean(response.data.hasMoreNewer),
          nextCursor: response.data.nextCursor || null,
          newerCursor: response.data.newerCursor || null,
        };
      }

      if (currentChat.isGroupChat) {
        const response = await axios.get(
          `${getGroupMessagesRoute}/${currentChat._id}/${userDetails._id}`,
          {
            params: {
              limit: MESSAGE_PAGE_SIZE,
              ...(before ? { before } : {}),
              ...(after ? { after } : {}),
              ...(around ? { around } : {}),
            },
            signal,
          }
        );
        if (!response.data?.success) {
          throw new Error(response.data?.msg || "Failed to load group messages");
        }
        if (mode === "initial" || mode === "refresh") {
          const groupUsers = response.data.users || [];
          setUsers(groupUsers);
          const meInChat = groupUsers.find(
            (u) => String(u.userId?._id || u.userId) === String(userDetails._id)
          );
          setUserInChat(meInChat || null);
          if (mode === "initial" && meInChat?.status !== "left") {
            socket.current?.emit("join chat", currentChat._id, userDetails._id);
          }
        }
        if (response.data?.deleteForEveryoneWindowMs) {
          setDeleteWindowMs(Number(response.data.deleteForEveryoneWindowMs));
        }
        return {
          items: response.data.data || [],
          hasMore:
            typeof response.data.hasMore === "boolean"
              ? response.data.hasMore
              : (response.data.data || []).length === MESSAGE_PAGE_SIZE,
          hasMoreNewer: Boolean(response.data.hasMoreNewer),
          nextCursor: response.data.nextCursor || null,
          newerCursor: response.data.newerCursor || null,
        };
      }

      const response = await axios.post(
        getAllMessageRoute,
        {
          from: userDetails?.username,
          to: currentChat.username,
          limit: MESSAGE_PAGE_SIZE,
          ...(before ? { before } : {}),
          ...(after ? { after } : {}),
          ...(around ? { around } : {}),
        },
        { signal }
      );
      if (response.data?.deleteForEveryoneWindowMs) {
        setDeleteWindowMs(Number(response.data.deleteForEveryoneWindowMs));
      } else if (response.headers?.["x-delete-window-ms"]) {
        setDeleteWindowMs(Number(response.headers["x-delete-window-ms"]));
      }
      const list = Array.isArray(response.data)
        ? response.data
        : response.data?.data || [];
      return {
        items: list,
        hasMore:
          typeof response.data?.hasMore === "boolean"
            ? response.data.hasMore
            : list.length === MESSAGE_PAGE_SIZE,
        hasMoreNewer: Boolean(response.data?.hasMoreNewer),
        nextCursor: response.data?.nextCursor || null,
        newerCursor: response.data?.newerCursor || null,
      };
    },
    [currentChat, userDetails?._id, userDetails?.username, socket]
  );

  // Initial load of latest 30 messages
  useEffect(() => {
    if (!currentChat || !userDetails?._id) return;
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
    }
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setIsInitialLoading(true);
    setHasMore(false);
    setNextCursor(null);
    setHasMoreNewer(false);
    setNewerCursor(null);
    setIsSearchOpen(false);
    setSearchQuery("");
    setActiveSearchHitId(null);
    setSelectMode(false);
    setSelectedIds(new Set());
    setIsBulkDeleteOpen(false);
    setHasNewIncoming(false);
    lastSelectedIdRef.current = null;

    const cached = getCachedMessages(
      userDetails?.orgId,
      userDetails?._id,
      currentChat._id
    );

    if (cached && Array.isArray(cached.messages) && cached.messages.length > 0) {
      scrollModeRef.current = "initial";
      setMessages(cached.messages);
      setHasMore(cached.hasMore);
      setNextCursor(cached.cursor);
      setHasMoreNewer(false);
      setNewerCursor(null);
      setIsInitialLoading(false);

      fetchMessagesPage({ mode: "refresh", signal: controller.signal })
        .then((res) => {
          if (!res || controller.signal.aborted) return;
          scrollModeRef.current = "none";
          setMessages((prev) => {
            const next = reconcileFreshWindow(prev, res.items);
            setCachedMessages(
              userDetails?.orgId,
              userDetails?._id,
              currentChat._id,
              {
                messages: next.slice(-30),
                cursor: res.nextCursor || cached.cursor,
                hasMore: res.hasMore,
              }
            );
            return next;
          });
          setHasMore(res.hasMore);
          setNextCursor(res.nextCursor);
        })
        .catch(() => {});

      return () => {
        controller.abort();
      };
    }

    scrollModeRef.current = "initial";

    fetchMessagesPage({ mode: "initial", signal: controller.signal })
      .then((res) => {
        if (!res || controller.signal.aborted) return;
        setCachedMessages(
          userDetails?.orgId,
          userDetails?._id,
          currentChat._id,
          {
            messages: res.items,
            cursor: res.nextCursor,
            hasMore: res.hasMore,
          }
        );
        setMessages(res.items);
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
        setHasMoreNewer(false);
        setNewerCursor(null);
      })
      .catch((error) => {
        if (error?.name === "CanceledError" || error?.code === "ERR_CANCELED") return;
        console.error("fetchMessages failed", error?.response?.status, error?.response?.data || error.message);
        toast.error("Could not load messages", { toastId: "load-messages-error" });
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsInitialLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [currentChat?._id, userDetails?._id, fetchMessagesPage]);

  const loadOlderMessages = useCallback(async () => {
    if (!hasMore || olderInFlightRef.current || isInitialLoading || messages.length === 0) return;
    const oldest = messages[0];
    const beforeCursor =
      nextCursor || oldest?.Id || oldest?.id || oldest?._id || null;
    if (!beforeCursor) return;

    const container = messagesContainerRef.current;
    if (container) {
      scrollSnapshotRef.current = {
        scrollHeight: container.scrollHeight,
        scrollTop: container.scrollTop,
      };
    }
    olderInFlightRef.current = true;
    setIsLoadingOlder(true);
    scrollModeRef.current = "prepend";

    try {
      const res = await fetchMessagesPage({ before: beforeCursor, mode: "older" });
      if (res) {
        setMessages((prev) => mergeUniqueMessages(prev, res.items, { prepend: true }));
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
      }
    } catch (error) {
      console.error("loadOlderMessages failed", error?.response?.status, error?.message);
      toast.error("Could not load older messages", { toastId: "older-messages-error" });
    } finally {
      olderInFlightRef.current = false;
      setIsLoadingOlder(false);
    }
  }, [hasMore, nextCursor, isInitialLoading, messages, fetchMessagesPage]);

  const loadNewerMessages = useCallback(async () => {
    if (!hasMoreNewer || newerInFlightRef.current || isInitialLoading || messages.length === 0) return;
    const newest = messages[messages.length - 1];
    const afterCursor =
      newerCursor || newest?.Id || newest?.id || newest?._id || null;
    if (!afterCursor) return;

    newerInFlightRef.current = true;
    setIsLoadingNewer(true);
    scrollModeRef.current = "none";

    try {
      const res = await fetchMessagesPage({ after: afterCursor, mode: "newer" });
      if (res) {
        setMessages((prev) => mergeUniqueMessages(prev, res.items, { prepend: false }));
        setHasMoreNewer(res.hasMoreNewer);
        setNewerCursor(res.newerCursor);
      }
    } catch (error) {
      console.error("loadNewerMessages failed", error?.response?.status, error?.message);
    } finally {
      newerInFlightRef.current = false;
      setIsLoadingNewer(false);
    }
  }, [hasMoreNewer, newerCursor, isInitialLoading, messages, fetchMessagesPage]);

  const handleJumpToSearchHit = useCallback(
    async (hit) => {
      if (!hit?.id) return;
      const targetId = String(hit.parentMessageId || hit.id);
      setActiveSearchHitId(String(hit.id));

      const focusMessageEl = (idStr) => {
        const el = document.getElementById(`msg-${idStr}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          setHighlightedMessageId(idStr);
          setTimeout(() => setHighlightedMessageId(null), 2400);
          return true;
        }
        return false;
      };

      const existingMsg = messages.find(
        (m) => String(m.id || m.Id || m._id || "") === targetId
      );
      if (existingMsg && focusMessageEl(targetId)) {
        if (hit.parentMessageId) {
          setActiveThreadParent(existingMsg);
        }
        return;
      }

      try {
        scrollModeRef.current = "none";
        const res = await fetchMessagesPage({ around: targetId, mode: "around" });
        if (!res) return;
        setMessages(res.items);
        setHasMore(res.hasMore);
        setNextCursor(res.nextCursor);
        setHasMoreNewer(res.hasMoreNewer);
        setNewerCursor(res.newerCursor);

        if (hit.parentMessageId) {
          const parentMsg = (res.items || []).find(
            (m) => String(m.id || m.Id || m._id || "") === targetId
          );
          if (parentMsg) setActiveThreadParent(parentMsg);
        }

        requestAnimationFrame(() => {
          setTimeout(() => {
            focusMessageEl(targetId);
          }, 60);
        });
      } catch (err) {
        toast.error("Could not jump to message", { toastId: "search-jump-error" });
      }
    },
    [messages, fetchMessagesPage]
  );

  const handleJumpToLatest = useCallback(async () => {
    if (hasMoreNewer) {
      scrollModeRef.current = "initial";
      try {
        const res = await fetchMessagesPage({ mode: "initial" });
        if (res) {
          setMessages(res.items);
          setHasMore(res.hasMore);
          setNextCursor(res.nextCursor);
          setHasMoreNewer(false);
          setNewerCursor(null);
        }
      } catch {
        toast.error("Could not load latest messages", { toastId: "jump-latest-error" });
      }
    } else {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    setShowJumpToLatest(false);
    setHasNewIncoming(false);
  }, [hasMoreNewer, fetchMessagesPage]);

  useEffect(() => {
    if (!currentChat?._id) return;
    const onKeyDown = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "f") return;
      const activeEl = document.activeElement;
      if (activeEl?.closest('[role="dialog"], [aria-modal="true"]')) return;
      e.preventDefault();
      setIsSearchOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentChat?._id]);

  const handleRefreshMessages = useCallback(async () => {
    if (!currentChat || refreshInFlightRef.current || isInitialLoading) return;
    refreshInFlightRef.current = true;
    setIsRefreshing(true);
    scrollModeRef.current = "none";

    try {
      const res = await fetchMessagesPage({ mode: "refresh" });
      if (res) {
        setMessages((prev) => mergeUniqueMessages(prev, res.items, { prepend: false }));
      }
    } catch (error) {
      toast.error("Failed to refresh messages", { toastId: "refresh-messages-error" });
    } finally {
      refreshInFlightRef.current = false;
      setIsRefreshing(false);
    }
  }, [currentChat, isInitialLoading, fetchMessagesPage]);

  const handleMessagesScroll = useCallback(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    wasNearBottomRef.current = distanceFromBottom <= 200;

    if (!scrollRafRef.current) {
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        const el = messagesContainerRef.current;
        if (!el) return;
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        setShowJumpToLatest(dist > 300);
        if (dist <= 120) setHasNewIncoming(false);
      });
    }

    if (container.scrollTop < 120 && hasMore && !olderInFlightRef.current && !isInitialLoading) {
      loadOlderMessages();
    }
    if (
      distanceFromBottom < 120 &&
      hasMoreNewer &&
      !newerInFlightRef.current &&
      !isInitialLoading
    ) {
      loadNewerMessages();
    }
  }, [hasMore, hasMoreNewer, isInitialLoading, loadOlderMessages, loadNewerMessages]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const root = messagesContainerRef.current;
    const sentinel = topSentinelRef.current;
    if (!root || !sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadOlderMessages();
        }
      },
      { root, rootMargin: "200px 0px 0px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadOlderMessages, currentChat?._id]);

  // Re-join room and sync missed messages after Socket.IO reconnect
  useEffect(() => {
    if (!socketReconnectKey || !currentChat || !userDetails?._id) return;
    if (currentChat.isChannel) {
      socket.current?.emit("join-channel", currentChat._id, userDetails._id);
    } else if (currentChat.isGroupChat && userInChat?.status !== "left") {
      socket.current?.emit("join chat", currentChat._id, userDetails._id);
    }
    handleRefreshMessages();
  }, [socketReconnectKey]);

  const emitWithAck = useCallback(
    (eventName, payload) => {
      const sock = socket.current;
      if (!sock) return;
      try {
        sock.timeout(4000).emit(eventName, payload, (err, ack) => {
          if (err) {
            console.warn(`Socket ack timeout for ${eventName}`);
          } else if (ack && ack.ok === false) {
            console.warn(`Socket ack rejected for ${eventName}:`, ack.error);
          }
        });
      } catch (e) {
        sock.emit(eventName, payload);
      }
    },
    [socket]
  );

  // sending messages to one to one chat and group chat 
  const handleSendMsg = async (msg) => {
    const trimmed = String(msg || "").replace(/^[\s\u200B\u200C\u200D\uFEFF]+|[\s\u200B\u200C\u200D\uFEFF]+$/g, "");
    if (!trimmed.replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length) return;
    msg = trimmed;
    setIsSending(true);
    const activeReply = replyingTo;
    try {
      let response;

      if (currentChat.isGroupChat) {
        response = await axios.post(sendMessageToGroupRoute, {
          senderId: userDetails?._id,
          chatId: currentChat._id,
          chatName: currentChat.chatName,
          senderName: userDetails.username,
          messageContent: msg,
          ...(activeReply?.messageId ? { replyToMessageId: activeReply.messageId } : {}),
        });

        if (response.status === 200) {
          try {
            touchRecent(userDetails, {
              type: "group",
              id: currentChat?._id,
              name: currentChat?.chatName || "",
            });
          } catch (e) {}
          const persistedId = response.data?._id;
          const persistedDate = response.data?.createdAt || new Date();
          const persistedReplyTo = response.data?.replyTo || activeReply || null;
          emitWithAck("send-group-msg", {
            id: persistedId,
            chatId: currentChat._id,
            from: userDetails?.username,
            chatName: currentChat.chatName,
            message: msg,
            replyTo: persistedReplyTo,
            date: persistedDate,
          });

          const newMessage = {
            id: persistedId,
            fromSelf: true,
            message: msg,
            replyTo: persistedReplyTo,
            date: persistedDate,
            sender: userDetails,
          };
          scrollModeRef.current = "append";
          setMessages((prevMessages) => mergeUniqueMessages(prevMessages, [newMessage]));
          if (activeReply) setReplyingTo(null);
        } else {
          console.error("send group message unexpected status", response.status, response.data);
          toast.error("Message could not be sent", { toastId: "send-message-error" });
        }
      } else {
        const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const nowDate = new Date();
        scrollModeRef.current = "append";
        setMessages((prev) => [
          ...prev,
          {
            id: tempId,
            tempId,
            fromSelf: true,
            message: msg,
            date: nowDate,
            status: "sending",
          },
        ]);

        try {
          response = await axios.post(sendMessageRoute, {
            from: userDetails?.username,
            to: currentChat.username,
            message: msg,
            ...(activeReply?.messageId ? { replyToMessageId: activeReply.messageId } : {}),
          });

          if (response.status === 200) {
            try {
              touchRecent(userDetails, {
                type: "dm",
                id: currentChat?._id || currentChat?.id || currentChat?.hrmsId,
                name: currentChat?.username || "",
                avatar: currentChat?.profilePicture || "",
              });
            } catch (e) {}
            try {
          touchRecent(userDetails, {
            type: "channel",
            id: currentChat?._id,
            name: currentChat?.name || "",
          });
        } catch (e) {}
        const persistedId = response.data?.data?._id;
            const persistedDate = response.data?.data?.createdAt || nowDate;
            const persistedReplyTo = response.data?.data?.replyTo || activeReply || null;
            const bufferedStatus = persistedId
              ? pendingStatusUpdatesRef.current.get(String(persistedId))
              : null;
            if (bufferedStatus && persistedId) {
              pendingStatusUpdatesRef.current.delete(String(persistedId));
            }
            emitWithAck("send-msg", {
              id: persistedId,
              to: currentChat.username,
              from: userDetails?.username,
              message: msg,
              replyTo: persistedReplyTo,
              date: persistedDate,
            });

            setMessages((prev) =>
              prev.map((m) =>
                m.tempId === tempId
                  ? {
                      id: persistedId,
                      fromSelf: true,
                      message: msg,
                      messageType: "text",
                      replyTo: persistedReplyTo,
                      date: persistedDate,
                      status: "sent",
                      deliveredAt: bufferedStatus?.deliveredAt || null,
                      readAt: bufferedStatus?.readAt || null,
                    }
                  : m
              )
            );
            if (activeReply) setReplyingTo(null);
          } else {
            setMessages((prev) =>
              prev.map((m) =>
                m.tempId === tempId ? { ...m, status: "failed" } : m
              )
            );
            toast.error("Message could not be sent", { toastId: "send-message-error" });
          }
        } catch (dmErr) {
          setMessages((prev) =>
            prev.map((m) =>
              m.tempId === tempId ? { ...m, status: "failed" } : m
            )
          );
          throw dmErr;
        }
      }
    } catch (error) {
      console.error("send message failed", error?.response?.status, error?.response?.data || error.message);
      if (error.response && error.response.status === 403) {
        toast.error("You are no longer a participant in this group.", { toastId: "send-message-error" });
      } else {
        toast.error("Message could not be sent", { toastId: "send-message-error" });
      }
    } finally {
      setIsSending(false);
    }
  };

  // Sending messages to channels
  const handleChannelMsg = async (msg) => {
    const trimmed = String(msg || "").replace(/^[\s\u200B\u200C\u200D\uFEFF]+|[\s\u200B\u200C\u200D\uFEFF]+$/g, "");
    if (!trimmed.replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length) return;
    msg = trimmed;
    setIsSending(true);
    const activeReply = replyingTo;
    try {
      const response = await axios.post(sendMessageToChannel, {
        senderId: userDetails?._id,
        senderName: userDetails.username,
        channelId: currentChat._id,
        messageContent: msg,
        ...(activeReply?.messageId ? { replyToMessageId: activeReply.messageId } : {}),
      });

      if (response.status === 201) {
        try {
          touchRecent(userDetails, {
            type: "channel",
            id: currentChat?._id,
            name: currentChat?.name || "",
          });
        } catch (e) {}
        const persistedId = response.data?.data?._id;
        const persistedDate = response.data?.data?.createdAt || new Date();
        const persistedReplyTo = response.data?.data?.replyTo || activeReply || null;
        emitWithAck("send-channel-msg", {
          id: persistedId,
          channelId: currentChat._id,
          from: userDetails?.username,
          message: msg,
          replyTo: persistedReplyTo,
          date: persistedDate,
        });

        const newMessage = {
          id: persistedId,
          fromSelf: true,
          message: msg,
          replyTo: persistedReplyTo,
          date: persistedDate,
          sender: userDetails,
        };
        scrollModeRef.current = "append";
        setMessages((prevMessages) => mergeUniqueMessages(prevMessages, [newMessage]));
        if (activeReply) setReplyingTo(null);
      } else {
        console.error("send channel message unexpected status", response.status, response.data);
        toast.error("Message could not be sent", { toastId: "send-message-error" });
      }
    } catch (error) {
      console.error("send message failed", error?.response?.status, error?.response?.data || error.message);
      toast.error("Message could not be sent", { toastId: "send-message-error" });
    } finally {
      setIsSending(false);
    }
  };

  // sending file function (direct browser -> Spaces multipart/single upload)
  const handleSendFile = async (sendfile, opts = {}) => {
    const { onProgress, signal, rethrowOnError = false, caption = "" } = opts || {};
    const cleanCaption = typeof caption === "string" ? caption.trim().slice(0, 1000) : "";
    setIsUploadingFile(true);

    try {
      const uploaded = await uploadFileDirectToSpaces(sendfile, {
        conversationType: currentChat.isGroupChat ? "group" : "dm",
        conversationId: currentChat._id,
        onProgress,
        signal,
      });

      const payload = {
        uploadedKey: uploaded?.key,
        uploadId: uploaded?.uploadId,
        sender: userDetails?._id,
        from: userDetails?.username,
        ...(cleanCaption ? { caption: cleanCaption } : {}),
        ...(currentChat.isGroupChat
          ? {
              chatId: currentChat._id,
              senderName: userDetails.username,
              chatName: currentChat.chatName,
            }
          : {
              to: currentChat.username,
            }),
      };

      const response = currentChat.isGroupChat
        ? await axios.post(`${sendGroupFileRoute}/getFiles`, payload, { signal })
        : await axios.post(sendFileRoute, payload, { signal });

      const Url = response.data?.data?.message?.text;
      if (!Url) {
        throw new Error("File URL missing in server response");
      }

      const rawDetails = response.data?.data?.messageDetails || {};
      const messageDetails = {
        ...rawDetails,
        ...(cleanCaption && !rawDetails.caption ? { caption: cleanCaption } : {}),
      };
      const persistedId = response.data?.data?._id;

      if (response.status === 200) {
        try {
          touchRecent(userDetails, {
            type: currentChat.isGroupChat ? "group" : "dm",
            id: currentChat?._id || currentChat?.id || currentChat?.hrmsId,
            name: currentChat.isGroupChat ? currentChat.chatName : currentChat.username,
            avatar: currentChat?.profilePicture || "",
            aliasIds: [
              currentChat?._id,
              currentChat?.id,
              currentChat?.hrmsId,
              currentChat?.employeeId,
              currentChat?.userId,
              currentChat?.username,
            ].filter(Boolean),
          });
        } catch (e) {}
        if (currentChat.isGroupChat) {
          socket.current?.emit("group-file-upload", {
            id: persistedId,
            chatId: currentChat._id,
            chatName: currentChat.chatName,
            from: userDetails?.username,
            Url,
            messageDetails,
            date: new Date(),
          });
        } else {
          socket.current?.emit("send-file", {
            id: persistedId,
            to: currentChat.username,
            from: userDetails?.username,
            Url,
            messageDetails,
            date: new Date(),
          });
        }
        scrollModeRef.current = "append";
        setMessages((prevMessages) =>
          mergeUniqueMessages(prevMessages, [
            {
              id: response.data?.data?._id,
              fromSelf: true,
              message: Url,
              messageDetails: messageDetails,
              sender: userDetails,
              date: new Date(),
            },
          ])
        );
      } else if (response.status === 400) {
        toast.error(response.message, toastOptions);
      }
    } catch (error) {
      console.error("handleSendFile failed", error?.response?.status, error?.response?.data || error.message);
      if (rethrowOnError) throw error;
      toast.error("File could not be sent", { toastId: "send-file-error" });
    } finally {
      setIsUploadingFile(false);
    }
  };

  const handleChannelFile = async (sendChannelFile, opts = {}) => {
    const { onProgress, signal, rethrowOnError = false, caption = "" } = opts || {};
    const cleanCaption = typeof caption === "string" ? caption.trim().slice(0, 1000) : "";
    setIsUploadingFile(true);
    try {
      const uploaded = await uploadFileDirectToSpaces(sendChannelFile, {
        conversationType: "channel",
        conversationId: currentChat._id,
        onProgress,
        signal,
      });

      const response = await axios.post(
        `${sendChannelFileRoute}/get-channel-files`,
        {
          uploadedKey: uploaded?.key,
          uploadId: uploaded?.uploadId,
          sender: userDetails?._id,
          senderName: userDetails?.username,
          from: userDetails?.username,
          channelId: currentChat._id,
          ...(cleanCaption ? { caption: cleanCaption } : {}),
        },
        { signal }
      );
      const Url = response.data?.data?.message?.text;
      if (!Url) {
        throw new Error("Channel file URL missing in server response");
      }
      const rawDetails = response.data?.data?.messageDetails || {};
      const messageDetails = {
        ...rawDetails,
        ...(cleanCaption && !rawDetails.caption ? { caption: cleanCaption } : {}),
      };
      const persistedId = response.data?.data?._id;
      socket.current?.emit("channel-file-upload", {
        id: persistedId,
        channelId: currentChat._id,
        from: userDetails?.username,
        Url,
        messageDetails,
        date: new Date(),
      });
      if (response.status === 200) {
        try {
          touchRecent(userDetails, {
            type: "channel",
            id: currentChat?._id,
            name: currentChat?.name || "",
          });
        } catch (e) {}
        scrollModeRef.current = "append";
        setMessages((prevMessages) =>
          mergeUniqueMessages(prevMessages, [
            { id: response.data?.data?._id, fromSelf: true, message: Url, messageDetails, sender: userDetails, date: new Date() },
          ])
        );
      }
    } catch (error) {
      console.error("handleChannelFile failed", error?.response?.status, error?.response?.data || error.message);
      if (rethrowOnError) throw error;
      toast.error("File could not be sent", { toastId: "send-file-error" });
    } finally {
      setIsUploadingFile(false);
    }
  }
  //voice recording function
  const handleAudioFile = async (blob) => {
    const base64Audio = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
    });

    let formData;
    let sendAudioRouteUrl;
    let socketEvent;
    if (currentChat.isGroupChat) {
      // Group chat
      formData = {
        audio: base64Audio,
        sender: userDetails?._id,
        senderName: userDetails.username,
        chatName: currentChat.chatName,
        chatId: currentChat._id,
      };
      sendAudioRouteUrl = sendGroupAudioRoute;
      socketEvent = "send-group-msg";
    } else {
      // One-to-one chat
      formData = {
        audio: base64Audio,
        from: userDetails?.username,
        to: currentChat.username,
      };
      sendAudioRouteUrl = sendAudioRoute;
      socketEvent = "send-msg";
    }

    try {
      const response = await axios.post(sendAudioRouteUrl, formData);

      const Url = response.data?.data?.message?.text;
      if (!Url) {
        throw new Error("Audio URL missing in server response");
      }

      if (response.status === 200) {
        try {
          touchRecent(userDetails, {
            type: currentChat.isGroupChat ? "group" : "dm",
            id: currentChat?._id || currentChat?.id || currentChat?.hrmsId,
            name: currentChat.isGroupChat ? currentChat.chatName : currentChat.username,
            avatar: currentChat?.profilePicture || "",
            aliasIds: [
              currentChat?._id,
              currentChat?.id,
              currentChat?.hrmsId,
              currentChat?.employeeId,
              currentChat?.userId,
              currentChat?.username,
            ].filter(Boolean),
          });
        } catch (e) {}
        socket.current?.emit(socketEvent, {
          ...(currentChat.isGroupChat
            ? { chatId: currentChat._id }
            : { to: currentChat.username }),
          from: userDetails?.username,
          message: Url,
          date: new Date(),
        });
        setMessages((prevMessages) => [
          ...prevMessages,
          { fromSelf: true, message: Url, sender: userDetails, date: new Date() },
        ]);
        return true;
      } else if (response.status === 400) {
        toast.error(response.data.msg, toastOptions);
      }
      return false;
    } catch (error) {
      console.error(
        "Voice message upload failed",
        error?.response?.status,
        error?.response?.data || error.message
      );
      toast.error("Voice message could not be sent", { ...toastOptions, toastId: "send-voice-error" });
      return false;
    }
  };

  const handleChannelAudio = async (blob) => {
    const base64Audio = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
    });

    const formData = {
      audio: base64Audio,
      sender: userDetails?._id,
      senderName: userDetails.username,
      channelId: currentChat._id,
    };

    try {
      const response = await axios.post(`${sendChannelAudioRoute}`, formData);

      const Url = response.data?.data?.message?.text;
      if (!Url) {
        throw new Error("Audio URL missing in server response");
      }

      socket.current?.emit("send-channel-msg", {
        channelId: currentChat._id,
        from: userDetails?.username,
        message: Url,
        date: new Date(),
      });
      if (response.status === 200) {
        setMessages((prevMessages) => [
          ...prevMessages,
          { fromSelf: true, message: Url, sender: userDetails, date: new Date() },
        ]);
        if (!currentChat.isGroupChat) {
          touchRecent(userDetails, {
            type: "dm",
            id: currentChat?._id || currentChat?.id || currentChat?.hrmsId,
            name: currentChat?.username || "",
            avatar: currentChat?.profilePicture || "",
          });
        }
        return true;
      }
      return false;
    } catch (error) {
      console.error(
        "Channel voice message upload failed",
        error?.response?.status,
        error?.response?.data || error.message
      );
      toast.error("Voice message could not be sent", { ...toastOptions, toastId: "send-voice-error" });
      return false;
    }
  }
  const handleChatUpdate = (updatedChat) => {
    // Update current chat details dynamically
    if (updatedChat._id === currentChat._id) {
      currentChat.chatName = updatedChat.chatName;
      currentChat.profilePic = updatedChat.profilePic;
    }
  };


  //receive msgs, files, notifications
  useEffect(() => {
    // Request notification permission
    const requestNotificationPermission = async () => {
      if ("Notification" in window) {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          //alert("Permission denied for notifications")
        }
      }
    };
    //handle receiving message
    const handleMessage = ({ id, message, messageType, call, feedback, attachments, sender, replyTo, date, createdAt }) => {
      if (currentChat && currentChat.username === sender) {
        setArrivalMessage({
          id,
          fromSelf: false,
          message,
          messageType: messageType || undefined,
          call: call || null,
          feedback: feedback || null,
          attachments: Array.isArray(attachments) ? attachments : [],
          replyTo: replyTo || null,
          date: date || createdAt || new Date(),
        });

        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          const previewBody =
            messageType === "feedback"
              ? `Feedback: ${String(message || "").trim().slice(0, 40)}`
              : message;
          new Notification(`New message from ${sender}`, {
            body: previewBody,
            icon: <IoMdNotifications />,
          });
        }
      }
    };

    //handle receiving file
    const handleFile = ({ id, message, sender, messageDetails, date }) => {
      if (currentChat && currentChat.username === sender) {
        if (messageDetails) {
          setArrivalMessage({
            id,
            fromSelf: false,
            message,
            messageDetails,
            date: date || new Date(),
          });

          if (typeof Notification !== "undefined" && Notification.permission === "granted") {
            new Notification(`New file from ${sender}`, {
              body: messageDetails.fileName || "You have received a new file.",
              icon: <IoMdNotifications />,
            });
          }
        }
      }
    };

    const handleGroupFileReceive = ({ id, sender, message, chatId, chatName, messageDetails, date }) => {
      if (currentChat && currentChat._id === chatId) {
        const userInChat = users.find(
          (user) => String(user.userId?._id || user.userId) === String(userDetails._id)
        );

        if (userInChat?.status !== "left" && messageDetails) {
          setArrivalMessage({
            id,
            fromSelf: false,
            sender: { username: sender },
            message,
            messageDetails,
            date: date || new Date(),
          });
        }
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          new Notification(`New message from ${sender}`, {
            body: `Message in group "${chatName}": ${messageDetails?.fileName || "File"}`,
            icon: <IoMdNotifications />,
          });
        }
      }
    };

    const handleMessageToGroup = ({ id, message, messageType, feedback, attachments, sender, chatId, chatName, replyTo, date }) => {
      if (currentChat?._id === chatId) {
        const userInChat = users.find(
          (user) => String(user.userId?._id || user.userId) === String(userDetails._id)
        );
        if (userInChat?.status !== "left") {
          setArrivalMessage({
            id,
            fromSelf: false,
            message,
            messageType: messageType || undefined,
            feedback: feedback || null,
            attachments: Array.isArray(attachments) ? attachments : [],
            replyTo: replyTo || null,
            sender: { username: sender },
            date: date || new Date(),
          });
        }
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          const previewBody =
            messageType === "feedback"
              ? `Feedback: ${String(message || "").trim().slice(0, 40)}`
              : message;
          new Notification(`New message from ${sender}`, {
            body: `Message in group "${chatName}": ${previewBody}`,
            icon: <IoMdNotifications />,
          });
        }
      }
    };

    const handleMessageToChannel = ({ id, message, messageType, feedback, attachments, sender, channelId, replyTo, date }) => {
      if (currentChat && currentChat._id === channelId) {
        setArrivalMessage({
          id,
          fromSelf: false,
          message,
          messageType: messageType || undefined,
          feedback: feedback || null,
          attachments: Array.isArray(attachments) ? attachments : [],
          replyTo: replyTo || null,
          sender: { username: sender },
          date: date || new Date(),
        });
      }
    };

    const handleChannelFileReceive = ({ id, sender, message, channelId, date }) => {
      if (currentChat && currentChat._id === channelId) {
        setArrivalMessage({
          id,
          fromSelf: false,
          message,
          sender: { username: sender },
          date: date || new Date(),
        });
      }
    };
    requestNotificationPermission();
    if (socket.current) {
      socket.current.on("group-file-receive", handleGroupFileReceive);
      socket.current.on("msg-recieve", handleMessage);
      socket.current.on("file-upload", handleFile);
      socket.current.on("group-msg-receive", handleMessageToGroup);
      socket.current.on("channel-msg-receive", handleMessageToChannel);
      socket.current.on("channel-file-receive", handleChannelFileReceive);
    }

    const handleMessagesStatus = ({ ids, deliveredAt, readAt, recipientUsername }) => {
      if (!Array.isArray(ids) || ids.length === 0) return;
      if (
        recipientUsername &&
        currentChat?.username &&
        String(recipientUsername).trim().toLowerCase() !==
          String(currentChat.username).trim().toLowerCase()
      ) {
        return;
      }
      const idSet = new Set(ids.map(String));
      setMessages((prev) => {
        const matched = new Set();
        const next = prev.map((m) => {
          const mid = String(m.id || m.Id || m._id || "");
          if (!idSet.has(mid)) return m;
          matched.add(mid);
          return {
            ...m,
            deliveredAt: m.deliveredAt || deliveredAt || readAt || null,
            readAt: m.readAt || readAt || null,
          };
        });
        for (const id of idSet) {
          if (!matched.has(id)) {
            const existing = pendingStatusUpdatesRef.current.get(id);
            pendingStatusUpdatesRef.current.set(id, {
              deliveredAt: existing?.deliveredAt || deliveredAt || readAt || null,
              readAt: existing?.readAt || readAt || null,
            });
          }
        }
        return next;
      });
    };

    const handleCallUpdated = (payload = {}) => {
      const targetId = String(payload?.messageId || payload?.id || payload?._id || "");
      const call = payload?.call;
      if (!targetId || !call) return;
      const belongsToCurrent = (() => {
        if (!currentChat) return false;
        if (currentChat.isGroupChat) {
          return payload?.chatId
            ? String(payload.chatId) === String(currentChat._id)
            : true;
        }
        if (currentChat.isChannel) return false;
        if (payload?.chatId) return false;
        const peerLower = String(currentChat.username || "").trim().toLowerCase();
        const sLower = String(payload?.sender || "").trim().toLowerCase();
        const tLower = String(payload?.to || "").trim().toLowerCase();
        if (!sLower && !tLower) return true;
        return peerLower === sLower || peerLower === tLower;
      })();

      setMessages((prev) => {
        const exists = prev.some(
          (m) => String(m.id || m.Id || m._id || "") === targetId
        );
        if (!exists && !belongsToCurrent) return prev;
        scrollModeRef.current = "none";
        const myNameLower = String(userDetails?.username || "").trim().toLowerCase();
        const senderLower = String(payload?.sender || "").trim().toLowerCase();
        const incomingMsg = {
          id: targetId,
          fromSelf: Boolean(myNameLower && senderLower && myNameLower === senderLower),
          message:
            payload?.message ||
            (call?.kind === "video" ? "Video Call" : "Voice Call"),
          messageType: "call",
          call,
          date: payload?.createdAt || payload?.date || new Date().toISOString(),
        };
        if (!exists) {
          return mergeUniqueMessages(prev, [incomingMsg]);
        }
        return prev.map((m) => {
          const mid = String(m.id || m.Id || m._id || "");
          if (mid !== targetId) return m;
          return {
            ...m,
            messageType: "call",
            call,
            ...(payload?.message ? { message: payload.message } : {}),
          };
        });
      });
    };

    const handleThreadCountUpdated = (payload) => {
      const targetId = String(payload?.parentMessageId || "");
      if (!targetId) return;
      setMessages((prev) =>
        prev.map((m) => {
          const mid = String(m.id || m.Id || m._id || "");
          if (mid !== targetId) return m;
          return {
            ...m,
            replyCount: Number(payload.replyCount || 0),
            lastReplyAt: payload.lastReplyAt || m.lastReplyAt || null,
            lastReplySenderName: payload.lastReplySenderName || m.lastReplySenderName || "",
          };
        })
      );
    };

    const handleReactionUpdated = ({ messageId, reactions }) => {
      const targetId = String(messageId || "");
      if (!targetId) return;
      setMessages((prev) =>
        prev.map((m) => {
          const mid = String(m.id || m.Id || m._id || "");
          if (mid !== targetId) return m;
          return {
            ...m,
            reactions: Array.isArray(reactions) ? reactions : [],
          };
        })
      );
    };

    const handleMessageDeleted = ({ messageId, scope, deletedAt, deletedBy }) => {
      const targetId = String(messageId || "");
      if (!targetId) return;
      scrollModeRef.current = "none";
      setMessages((prev) =>
        applyDeletedIdsToList(prev, [targetId], scope, deletedAt, deletedBy)
      );
    };

    const handleMessagesDeleted = ({ messageIds, scope, deletedAt, deletedBy }) => {
      if (!Array.isArray(messageIds) || messageIds.length === 0) return;
      scrollModeRef.current = "none";
      setMessages((prev) =>
        applyDeletedIdsToList(prev, messageIds, scope, deletedAt, deletedBy)
      );
    };

    const handleChatCleared = ({ conversationType, conversationId }) => {
      if (!currentChat?._id) return;
      const curType = currentChat.isGroupChat
        ? "group"
        : currentChat.isChannel
        ? "channel"
        : "dm";
      if (
        curType === conversationType &&
        String(currentChat._id) === String(conversationId)
      ) {
        invalidateMessageCache(
          userDetails?.orgId,
          userDetails?._id,
          currentChat._id
        );
        scrollModeRef.current = "none";
        setMessages([]);
        setHasMore(false);
        setHasMoreNewer(false);
        setNextCursor(null);
        setNewerCursor(null);
        setActiveThreadParent(null);
        setSelectMode(false);
        setSelectedIds(new Set());
        onChatCleared?.(conversationType, conversationId);
      }
    };

    socket.current?.on("messages:status", handleMessagesStatus);
    socket.current?.on("messages:call-updated", handleCallUpdated);
    socket.current?.on("thread-reply-count-updated", handleThreadCountUpdated);
    socket.current?.on("message-reaction-updated", handleReactionUpdated);
    socket.current?.on("message-deleted", handleMessageDeleted);
    socket.current?.on("messages-deleted", handleMessagesDeleted);
    socket.current?.on("chat-cleared", handleChatCleared);

    return () => {
      if (socket.current) {
        socket.current.off("group-file-receive", handleGroupFileReceive);
        socket.current.off("msg-recieve", handleMessage);
        socket.current.off("file-upload", handleFile);
        socket.current.off("group-msg-receive", handleMessageToGroup);
        socket.current.off("channel-msg-receive", handleMessageToChannel);
        socket.current.off("channel-file-receive", handleChannelFileReceive);
        socket.current.off("messages:status", handleMessagesStatus);
        socket.current.off("messages:call-updated", handleCallUpdated);
        socket.current.off("thread-reply-count-updated", handleThreadCountUpdated);
        socket.current.off("message-reaction-updated", handleReactionUpdated);
        socket.current.off("message-deleted", handleMessageDeleted);
        socket.current.off("messages-deleted", handleMessagesDeleted);
        socket.current.off("chat-cleared", handleChatCleared);
      }
    };
  }, [socket, socketStatus, socketReconnectKey, currentChat, users, userDetails?._id]);

  useEffect(() => {
    if (!currentChat?._id || !userDetails?._id || isInitialLoading || hasMoreNewer) {
      return;
    }
    if (messages.length === 0) return;
    setCachedMessages(userDetails?.orgId, userDetails?._id, currentChat._id, {
      messages: messages.slice(-30),
      cursor: nextCursor,
      hasMore,
    });
  }, [
    currentChat?._id,
    userDetails?._id,
    userDetails?.orgId,
    messages,
    isInitialLoading,
    hasMoreNewer,
    nextCursor,
    hasMore,
  ]);

  // Open requested thread automatically (e.g. from ThreadsView or SavedItemsView)
  useEffect(() => {
    if (!initialThreadParentId || !currentChat) return;
    const targetId = String(initialThreadParentId);
    const localMatch = messages.find(
      (m) => String(m.id || m.Id || m._id || "") === targetId
    );
    if (localMatch) {
      setActiveThreadParent(localMatch);
      onClearInitialThread?.();
      return;
    }
    if (!isInitialLoading) {
      axios
        .get(`${threadsRoute}/${targetId}`, { params: { limit: 1 } })
        .then((res) => {
          if (res.data?.status && res.data?.parent) {
            setActiveThreadParent(res.data.parent);
          }
        })
        .catch(() => {})
        .finally(() => onClearInitialThread?.());
    }
  }, [initialThreadParentId, currentChat, messages, isInitialLoading, onClearInitialThread]);

  // Jump to & highlight target message (e.g. from SavedItemsView)
  useEffect(() => {
    if (!jumpToMessageId || isInitialLoading) return;
    const targetId = String(jumpToMessageId);
    const el = document.getElementById(`msg-${targetId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMessageId(targetId);
      const timer = setTimeout(() => setHighlightedMessageId(null), 2600);
      onClearJumpToMessage?.();
      return () => clearTimeout(timer);
    }
  }, [jumpToMessageId, isInitialLoading, messages, onClearJumpToMessage]);

  // Keep call message cards in sync with local call initiation/finalization
  useEffect(() => {
    const onCallCreated = (event) => {
      const detail = event?.detail;
      const doc = detail?.messageDoc || detail;
      const callId = doc?._id || doc?.id;
      const toUsername = detail?.toUsername || detail?.to;
      if (!callId || !currentChat || currentChat.isGroupChat || currentChat.isChannel) return;
      if (
        toUsername &&
        currentChat.username &&
        String(toUsername).trim().toLowerCase() !== String(currentChat.username).trim().toLowerCase()
      ) {
        return;
      }
      scrollModeRef.current = "append";
      setMessages((prev) =>
        mergeUniqueMessages(prev, [
          {
            id: callId,
            fromSelf: true,
            message:
              doc?.message?.text ||
              doc?.message ||
              (doc?.call?.kind === "video" ? "Video Call" : "Voice Call"),
            messageType: "call",
            call: doc?.call || null,
            date: doc?.createdAt || doc?.date || new Date().toISOString(),
          },
        ])
      );
    };

    const onCallUpdated = (event) => {
      const detail = event?.detail;
      const targetId = String(detail?._id || detail?.id || detail?.messageId || "");
      if (!targetId || !detail?.call) return;
      scrollModeRef.current = "none";
      setMessages((prev) =>
        mergeUniqueMessages(prev, [
          {
            id: targetId,
            messageType: "call",
            call: detail.call,
            ...(detail?.message?.text || detail?.message
              ? { message: detail?.message?.text || detail?.message }
              : {}),
            date: detail?.createdAt || detail?.date || new Date().toISOString(),
          },
        ])
      );
    };

    window.addEventListener("rq-call-created", onCallCreated);
    window.addEventListener("rq-call-updated", onCallUpdated);
    return () => {
      window.removeEventListener("rq-call-created", onCallCreated);
      window.removeEventListener("rq-call-updated", onCallUpdated);
    };
  }, [currentChat]);

  // Batch mark incoming DM messages as read only when chat is open, visible, focused, and uncovered
  useEffect(() => {
    const markVisibleDmRead = () => {
      if (
        !currentChat ||
        currentChat.isGroupChat ||
        currentChat.isChannel ||
        !currentChat.username ||
        isCallCoveringChat ||
        document.visibilityState !== "visible" ||
        !document.hasFocus()
      ) {
        return;
      }

      const unreadIds = messages
        .filter((m) => !m.fromSelf && !m.readAt && (m.id || m.Id))
        .map((m) => String(m.id || m.Id));

      if (unreadIds.length === 0) return;

      const nowIso = new Date().toISOString();
      const idSet = new Set(unreadIds);
      setMessages((prev) =>
        prev.map((m) => {
          const mid = String(m.id || m.Id || "");
          return idSet.has(mid)
            ? { ...m, deliveredAt: m.deliveredAt || nowIso, readAt: nowIso }
            : m;
        })
      );

      axios
        .post(markReadRoute, {
          fromUsername: currentChat.username,
          messageIds: unreadIds,
        })
        .catch(() => {});
    };

    markVisibleDmRead();
    window.addEventListener("focus", markVisibleDmRead);
    document.addEventListener("visibilitychange", markVisibleDmRead);
    return () => {
      window.removeEventListener("focus", markVisibleDmRead);
      document.removeEventListener("visibilitychange", markVisibleDmRead);
    };
  }, [currentChat, messages, isCallCoveringChat]);

  useEffect(() => {
    if (arrivalMessage) {
      scrollModeRef.current = "append";
      setMessages((prev) =>
        mergeUniqueMessages(prev, [
          {
            ...arrivalMessage,
            senderName:
              arrivalMessage.sender?.username ||
              arrivalMessage.sender?.name ||
              "Unknown",
          },
        ])
      );
    }
  }, [arrivalMessage]);

  // Preserve scroll position on prepend; auto-scroll only on initial load or new message append
  useLayoutEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;

    if (scrollModeRef.current === "prepend" && scrollSnapshotRef.current) {
      const { scrollHeight, scrollTop } = scrollSnapshotRef.current;
      container.scrollTop = container.scrollHeight - scrollHeight + scrollTop;
      scrollSnapshotRef.current = null;
      scrollModeRef.current = "none";
      return;
    }

    if (scrollModeRef.current === "initial") {
      container.scrollTop = container.scrollHeight;
      wasNearBottomRef.current = true;
      scrollModeRef.current = "none";
      return;
    }

    if (scrollModeRef.current === "append") {
      const lastMsg = messages[messages.length - 1];
      const isOwn = Boolean(lastMsg?.fromSelf);
      if (isOwn || wasNearBottomRef.current) {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        wasNearBottomRef.current = true;
      }
      scrollModeRef.current = "none";
    }
  }, [messages]);

  const dateAndTime = (date) => {
    const validDate = new Date(date);

    const formattedDate = validDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });

    const formattedTime = validDate.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "numeric",
      hour12: true,
    });

    return `${formattedTime}`;
  };

  // function for format date
  const formatDate = (date) => {
    const parsedDate = Date.parse(date);
    if (isNaN(parsedDate)) return "Invalid Date";
    const d = new Date(parsedDate);
    const now = new Date();
    const todayKey = format(now, "yyyy-MM-dd");
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const yesterdayKey = format(yesterday, "yyyy-MM-dd");
    const targetKey = format(d, "yyyy-MM-dd");
    if (targetKey === todayKey) return "Today";
    if (targetKey === yesterdayKey) return "Yesterday";
    return format(d, "EEEE, MMMM d");
  };

  const isDifferentDay = (currentMessageDate, previousMessageDate) => {
    const currentParsed = Date.parse(currentMessageDate);
    const previousParsed = Date.parse(previousMessageDate);

    if (!isNaN(currentParsed) && !isNaN(previousParsed)) {
      return (
        format(new Date(currentParsed), "yyyy-MM-dd") !==
        format(new Date(previousParsed), "yyyy-MM-dd")
      );
    }
    return false;
  };

  //   function to display messages according to their type
  const renderMessageContent = (message) => {
    return (
      <>
        {message.message && message.message.startsWith("http") ? (
          <>
            {message.message.endsWith("jpg") ||
              message.message.endsWith("png") ||
              message.message.endsWith("jpeg") ? (
              <div
                onClick={() =>
                  window.open(
                    `${message.message}?${new Date().getTime()}`,
                    "_blank"
                  )
                }
              >
                <img
                  src={`${message.message}?${new Date().getTime()}`}
                  alt="File content"
                  className="md:w-48 md:h-48 xs:w-32 xs:h-32 object-cover"
                />
                <p className="text-xs text-end font-medium text-white p-0 pt-1">
                  {dateAndTime(message.date)}{" "}
                </p>
              </div>
            ) : message.message.endsWith("pdf") ? (
              <>
                <div
                  onClick={() =>
                    window.open(
                      `${message.message}?${new Date().getTime()}`,
                      "_blank"
                    )
                  }
                  className="flex items-center md:w-64 md:h-auto text-grayAccent cursor-pointer md:block xs:hidden"
                >
                  <div class="bg-green-800 text-white rounded-lg p-1 md:w-64 inline-block relative">
                    <div class="flex items-center">
                      <div class="mr-1">
                        <BsFillFilePdfFill className="h-8 w-8 text-green-200" />
                      </div>
                      <div class="flex-1">
                        <p>Pdf File</p>
                      </div>
                    </div>
                    <div class="flex justify-end text-sm text-white mt-2">
                      <p>{dateAndTime(message.date)}</p>
                    </div>
                  </div>
                </div>
                <div
                  className="flex flex-row gap-2 cursor-pointer w-16 md:hidden"
                  onClick={() =>
                    window.open(
                      `${message.message}?${new Date().getTime()}`,
                      "_blank"
                    )
                  }
                >
                  <BsFillFilePdfFill className="h-6 w-6 text-green-800" />
                  <p>Pdf file</p>
                </div>
              </>
            ) : message.message.endsWith("webm") ? (
              <div className="flex flex-col items-center md:items-start space-y-2 p-2 bg-gray-800 rounded-lg shadow-md w-full md:w-auto">
                <audio
                  controls
                  className="xs:w-28 sm:w-40 md:w-80 md:h-10 xs:h-8 rounded-md bg-gray-900 focus:outline-none xs:p-1 md:p-0"
                >
                  <source src={message.message} type="audio/webm" />
                  Your browser does not support the audio element.
                </audio>
                <div className="flex justify-between items-center w-full text-xs text-white">
                  <p className="font-medium">{message.messageDetails?.files?.name || "Audio File"}</p>
                  <p className="text-white">{dateAndTime(message.date)}</p>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <div className="">
            <p className="cursor-pointer">{message.message}</p>
            <span className="text-xs text-grayAccent font-medium p-0">
              <p>{dateAndTime(message.date)}</p>
            </span>
          </div>
        )}
      </>
    );
  };

  const isOnline = onlineUsers?.some(
    (user) => user?.userId === currentChat?.username
  );

  const handleReplyQuote = useCallback((message, senderName) => {
    const mid = String(message?.id || message?.Id || message?._id || "");
    if (!mid) return;
    const rawText = String(message?.message || "");
    const isCall = message?.messageType === "call" || Boolean(message?.call?.kind);
    const isFeedback =
      message?.messageType === "feedback" || Boolean(message?.feedback?.category);
    let type = "text";
    let snippet = rawText.slice(0, 120);
    let thumbnailUrl = "";
    if (message?.isDeleted) {
      type = "deleted";
      snippet = "Message deleted";
    } else if (isFeedback) {
      type = "feedback";
      snippet = `Feedback: ${rawText.trim().slice(0, 40)}`;
    } else if (isCall) {
      type = "call";
      snippet = message?.call?.kind === "video" ? "Video Call" : "Voice Call";
    } else if (/^https?:\/\//i.test(rawText)) {
      const cleanPath = rawText.split("?")[0].split("#")[0].toLowerCase();
      if (/\.(jpe?g|png|webp|gif)$/i.test(cleanPath)) {
        type = "image";
        snippet = "Photo";
        thumbnailUrl = rawText;
      } else if (/\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(cleanPath)) {
        type = "audio";
        snippet = "Voice message";
      } else {
        type = "file";
        snippet = message?.messageDetails?.fileName || "File";
      }
    }
    setReplyingTo({
      messageId: mid,
      senderName: senderName || "User",
      snippet,
      type,
      thumbnailUrl,
    });
  }, []);

  const handleJumpToReply = useCallback((targetId) => {
    const idStr = String(targetId || "");
    if (!idStr) return;
    const el = document.getElementById(`msg-${idStr}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMessageId(idStr);
      setTimeout(() => setHighlightedMessageId(null), 2400);
    } else {
      toast.info("Message cleared or not available in loaded history", {
        toastId: "reply-original-missing",
      });
    }
  }, []);

  const handleToggleReaction = useCallback(async (message, emoji) => {
    const mid = String(message?.id || message?.Id || message?._id || "");
    if (!mid || !emoji) return;
    try {
      const res = await axios.post(messageReactRoute(mid), { emoji });
      if (res.data?.status) {
        const nextReactions = Array.isArray(res.data.reactions)
          ? res.data.reactions
          : [];
        setMessages((prev) =>
          prev.map((m) =>
            String(m.id || m.Id || m._id || "") === mid
              ? { ...m, reactions: nextReactions }
              : m
          )
        );
      }
    } catch {
      toast.error("Could not update reaction", { toastId: "reaction-error" });
    }
  }, []);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
    setIsBulkDeleteOpen(false);
    lastSelectedIdRef.current = null;
  }, []);

  useEffect(() => {
    if (!selectMode || isBulkDeleteOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        exitSelectMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectMode, isBulkDeleteOpen, exitSelectMode]);

  const handleEnterSelectMode = useCallback((message) => {
    const mid = String(message?.id || message?.Id || message?._id || "");
    if (!mid || mid.startsWith("temp-") || message?.isDeletedForEveryone || message?.isDeleted) {
      return;
    }
    setActivePopoverId(null);
    setSelectMode(true);
    setSelectedIds(new Set([mid]));
    lastSelectedIdRef.current = mid;
  }, []);

  const handleToggleSelect = useCallback(
    (message, isShift = false) => {
      const mid = String(message?.id || message?.Id || message?._id || "");
      if (!mid || mid.startsWith("temp-") || message?.isDeletedForEveryone || message?.isDeleted) {
        return;
      }
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (isShift && lastSelectedIdRef.current) {
          const idxA = messages.findIndex(
            (m) => String(m.id || m.Id || m._id || "") === lastSelectedIdRef.current
          );
          const idxB = messages.findIndex(
            (m) => String(m.id || m.Id || m._id || "") === mid
          );
          if (idxA !== -1 && idxB !== -1) {
            const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
            let hitLimit = false;
            for (let i = start; i <= end; i++) {
              const item = messages[i];
              const itemId = String(item?.id || item?.Id || item?._id || "");
              if (
                !itemId ||
                itemId.startsWith("temp-") ||
                item?.isDeletedForEveryone ||
                item?.isDeleted
              ) {
                continue;
              }
              if (!next.has(itemId)) {
                if (next.size >= MAX_BULK_SELECT) {
                  hitLimit = true;
                  break;
                }
                next.add(itemId);
              }
            }
            if (hitLimit) {
              toast.info(`You can select up to ${MAX_BULK_SELECT} messages at a time`, {
                toastId: "bulk-select-limit",
              });
            }
            lastSelectedIdRef.current = mid;
            return next;
          }
        }

        if (next.has(mid)) {
          next.delete(mid);
        } else {
          if (next.size >= MAX_BULK_SELECT) {
            toast.info(`You can select up to ${MAX_BULK_SELECT} messages at a time`, {
              toastId: "bulk-select-limit",
            });
            return prev;
          }
          next.add(mid);
        }
        lastSelectedIdRef.current = mid;
        return next;
      });
    },
    [messages]
  );

  const selectableLoadedIds = React.useMemo(
    () =>
      messages
        .filter((m) => {
          const mid = String(m?.id || m?.Id || m?._id || "");
          return (
            Boolean(mid) &&
            !mid.startsWith("temp-") &&
            !m?.isDeletedForEveryone &&
            !m?.isDeleted
          );
        })
        .map((m) => String(m.id || m.Id || m._id || "")),
    [messages]
  );

  const allLoadedSelected =
    selectableLoadedIds.length > 0 &&
    selectableLoadedIds
      .slice(0, MAX_BULK_SELECT)
      .every((id) => selectedIds.has(id));

  const handleSelectAllLoaded = useCallback(() => {
    if (allLoadedSelected) {
      setSelectedIds(new Set());
      lastSelectedIdRef.current = null;
      return;
    }
    if (selectableLoadedIds.length > MAX_BULK_SELECT) {
      toast.info(`Selected the maximum of ${MAX_BULK_SELECT} messages`, {
        toastId: "bulk-select-limit",
      });
    }
    setSelectedIds(new Set(selectableLoadedIds.slice(0, MAX_BULK_SELECT)));
  }, [allLoadedSelected, selectableLoadedIds]);

  const bulkDeleteEligibility = React.useMemo(() => {
    if (selectedIds.size === 0) {
      return { canDeleteForEveryone: false, reason: "" };
    }
    const now = Date.now();
    let hasOtherSender = false;
    let hasExpired = false;
    for (const m of messages) {
      const mid = String(m?.id || m?.Id || m?._id || "");
      if (!selectedIds.has(mid)) continue;
      if (!m.fromSelf) {
        hasOtherSender = true;
      } else if (!m.date || now - new Date(m.date).getTime() > deleteWindowMs) {
        hasExpired = true;
      }
    }
    if (!hasOtherSender && !hasExpired) {
      return { canDeleteForEveryone: true, reason: "" };
    }
    const reason =
      hasOtherSender && hasExpired
        ? '"Delete for everyone" is unavailable because the selection includes messages from others and messages older than 48 hours.'
        : hasOtherSender
        ? '"Delete for everyone" is unavailable because the selection includes messages from other participants.'
        : '"Delete for everyone" is unavailable because some selected messages are older than 48 hours.';
    return { canDeleteForEveryone: false, reason };
  }, [selectedIds, messages, deleteWindowMs]);

  const handleConfirmDelete = useCallback(
    async (scope) => {
      if (isBulkDeleteOpen) {
        if (selectedIds.size === 0 || isDeletingMsg || !currentChat?._id) return;
        const conversationType = currentChat.isGroupChat
          ? "group"
          : currentChat.isChannel
          ? "channel"
          : "dm";
        setIsDeletingMsg(true);
        try {
          const res = await axios.post(bulkDeleteMessagesRoute, {
            conversationType,
            conversationId: currentChat._id,
            messageIds: Array.from(selectedIds),
            scope,
          });
          const deletedIds = Array.isArray(res.data?.deletedIds)
            ? res.data.deletedIds
            : [];
          const deletedCount = Number(res.data?.deletedCount ?? deletedIds.length);
          const skippedCount = Number(res.data?.skippedCount ?? 0);

          if (deletedIds.length > 0) {
            scrollModeRef.current = "none";
            setMessages((prev) =>
              applyDeletedIdsToList(
                prev,
                deletedIds,
                scope,
                new Date().toISOString(),
                userDetails?._id
              )
            );
          }

          exitSelectMode();

          if (skippedCount > 0) {
            toast.info(
              `${deletedCount} deleted, ${skippedCount} could not be deleted${
                scope === "everyone" ? " for everyone" : ""
              }`,
              { toastId: "bulk-delete-partial" }
            );
          } else {
            toast.success(
              `${deletedCount} message${deletedCount === 1 ? "" : "s"} deleted`,
              { toastId: "bulk-delete-ok" }
            );
          }
        } catch (err) {
          toast.error(
            err?.response?.data?.msg || "Could not delete selected messages",
            { toastId: "bulk-delete-error" }
          );
          setIsBulkDeleteOpen(false);
        } finally {
          setIsDeletingMsg(false);
        }
        return;
      }

      const target = deleteTarget;
      const mid = String(target?.id || target?.Id || target?._id || "");
      if (!mid || isDeletingMsg) return;
      setIsDeletingMsg(true);
      try {
        await axios.delete(deleteMessageRoute(mid), { data: { scope } });
        scrollModeRef.current = "none";
        setMessages((prev) =>
          applyDeletedIdsToList(
            prev,
            [mid],
            scope,
            new Date().toISOString(),
            userDetails?._id
          )
        );
        setDeleteTarget(null);
      } catch (err) {
        toast.error(err?.response?.data?.msg || "Could not delete message", {
          toastId: "delete-msg-error",
        });
      } finally {
        setIsDeletingMsg(false);
      }
    },
    [
      isBulkDeleteOpen,
      selectedIds,
      isDeletingMsg,
      currentChat,
      userDetails?._id,
      exitSelectMode,
      deleteTarget,
    ]
  );

  const prevTypingCountRef = useRef(0);
  useEffect(() => {
    const count = Array.isArray(typingUsers) ? typingUsers.length : 0;
    if (count > 0 && prevTypingCountRef.current === 0 && wasNearBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    prevTypingCountRef.current = count;
  }, [typingUsers]);

  const handleTypingStart = useCallback(() => {
    const sock = socket?.current;
    if (!sock || !currentChat?._id) return;
    if (currentChat.isGroupChat) {
      sock.emit("typing:start", {
        conversationType: "group",
        conversationId: currentChat._id,
      });
    } else if (currentChat.isChannel) {
      sock.emit("typing:start", {
        conversationType: "channel",
        conversationId: currentChat._id,
      });
    } else if (currentChat.username) {
      sock.emit("typing:start", {
        conversationType: "dm",
        conversationId: currentChat._id,
        toUsername: currentChat.username,
      });
    }
  }, [socket, currentChat]);

  const handleTypingStop = useCallback(() => {
    const sock = socket?.current;
    if (!sock || !currentChat?._id) return;
    if (currentChat.isGroupChat) {
      sock.emit("typing:stop", {
        conversationType: "group",
        conversationId: currentChat._id,
      });
    } else if (currentChat.isChannel) {
      sock.emit("typing:stop", {
        conversationType: "channel",
        conversationId: currentChat._id,
      });
    } else if (currentChat.username) {
      sock.emit("typing:stop", {
        conversationType: "dm",
        conversationId: currentChat._id,
        toUsername: currentChat.username,
      });
    }
  }, [socket, currentChat]);

  useEffect(() => {
    if (!currentChat?._id) return;
    const onPaste = (e) => {
      if (pendingUploadFiles.length > 0) return;
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
      const pastedFiles = Array.from(e.clipboardData?.files || []);
      if (pastedFiles.length === 0) return;
      e.preventDefault();
      setPendingUploadFiles(pastedFiles);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [currentChat?._id, pendingUploadFiles.length]);

  useEffect(() => {
    if (!isHeaderMenuOpen) return;
    const onOutside = (e) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target)) {
        setIsHeaderMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setIsHeaderMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [isHeaderMenuOpen]);

  const handleConfirmClearChat = useCallback(async () => {
    if (!currentChat?._id || isClearingChat) return;
    const conversationType = currentChat.isGroupChat
      ? "group"
      : currentChat.isChannel
      ? "channel"
      : "dm";
    setIsClearingChat(true);
    try {
      await axios.post(clearChatRoute, {
        conversationType,
        conversationId: currentChat._id,
      });
      scrollModeRef.current = "none";
      setMessages([]);
      setHasMore(false);
      setHasMoreNewer(false);
      setNextCursor(null);
      setNewerCursor(null);
      setActiveThreadParent(null);
      exitSelectMode();
      setIsClearDialogOpen(false);
      onChatCleared?.(conversationType, currentChat._id);
      toast.success("Chat cleared", { toastId: "chat-cleared-ok" });
    } catch (err) {
      toast.error(
        err?.response?.data?.msg || "Could not clear chat. Please try again.",
        { toastId: "chat-cleared-error" }
      );
    } finally {
      setIsClearingChat(false);
    }
  }, [currentChat, isClearingChat, exitSelectMode, onChatCleared]);

  const handleOpenDetails = () => {
    if (currentChat?.isGroupChat) {
      setOpenGroupDetails((prev) => !prev);
    } else if (!currentChat?.isChannel) {
      setOpenContactDetails((prev) => !prev);
    }
  };

  return (
    <>
      {currentChat && (
        <div className="flex flex-1 min-h-0 overflow-hidden bg-rq-panel">
        <div
          onDragEnter={(e) => {
            if (!e.dataTransfer?.types?.includes("Files")) return;
            e.preventDefault();
            dragCounterRef.current += 1;
            setIsDraggingFiles(true);
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer?.types?.includes("Files")) return;
            e.preventDefault();
          }}
          onDragLeave={() => {
            dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
            if (dragCounterRef.current === 0) setIsDraggingFiles(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            dragCounterRef.current = 0;
            setIsDraggingFiles(false);
            const dropped = Array.from(e.dataTransfer?.files || []);
            if (dropped.length > 0) setPendingUploadFiles(dropped);
          }}
          className="relative flex flex-1 flex-col min-w-0 min-h-0 bg-rq-panel"
        >
          {isDraggingFiles && (
            <div className="absolute inset-0 z-40 bg-rq-panel/90 border-2 border-dashed border-rq-accent flex items-center justify-center pointer-events-none">
              <div className="rounded-2xl bg-rq-elevated border border-rq-line px-6 py-4 shadow-lg text-center">
                <p className="text-sm font-semibold text-rq-accent">Drop files to send</p>
              </div>
            </div>
          )}
          {selectMode ? (
            <SelectionBar
              selectedCount={selectedIds.size}
              totalLoadedSelectable={selectableLoadedIds.length}
              allLoadedSelected={allLoadedSelected}
              onSelectAll={handleSelectAllLoaded}
              onDelete={() => setIsBulkDeleteOpen(true)}
              onCancel={exitSelectMode}
            />
          ) : (
          <div className="h-16 px-5 flex items-center justify-between bg-rq-panel border-b border-rq-line shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {onOpenSidebar && (
                <IconButton
                  icon={Menu}
                  label="Open sidebar"
                  onClick={onOpenSidebar}
                  className="md:hidden -ml-2"
                />
              )}
              {currentChat.isGroupChat ? (
                <button
                  type="button"
                  onClick={() => setOpenGroupDetails(!openGroupDetails)}
                  className="h-9 w-9 shrink-0 rounded-lg bg-rq-elevated border border-rq-line flex items-center justify-center text-rq-muted hover:text-rq-text transition"
                  aria-label="Group details"
                >
                  <Users size={18} />
                </button>
              ) : currentChat.isChannel ? (
                <div className="h-9 w-9 shrink-0 rounded-lg bg-rq-elevated border border-rq-line flex items-center justify-center text-rq-muted">
                  <Hash size={18} />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setOpenContactDetails(!OpenContactDetails)}
                  className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent"
                  aria-label="Contact details"
                >
                  <Avatar
                    src={currentChat?.profilePicture}
                    name={currentChat?.username || ""}
                    size={36}
                    online={Boolean(isOnline)}
                    dotColor={
                      isOnline
                        ? getPresenceMeta(currentChat?.presence).color
                        : undefined
                    }
                  />
                </button>
              )}

              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-rq-text truncate">
                  {currentChat.isGroupChat
                    ? currentChat.chatName
                    : currentChat.username
                    ? currentChat.username
                    : currentChat.name}
                </h2>
                <p className="text-xs text-rq-muted truncate">
                  {currentChat.isGroupChat
                    ? `${currentChat.users?.length || users?.length || 0} members`
                    : currentChat.isChannel
                    ? currentChat.description ||
                      `${currentChat.privacy || "channel"} · ${
                        currentChat.participants?.length || 0
                      } participants`
                    : typingUsers.length > 0 ? (
                        <span className="text-rq-accent font-medium">typing...</span>
                      ) : (() => {
                        const presenceMeta = getPresenceMeta(currentChat?.presence);
                        const customText = formatCustomStatusText(currentChat);
                        const label = isOnline ? presenceMeta.label : "Offline";
                        return customText ? `${label} · ${customText}` : label;
                      })()}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <IconButton
                icon={Search}
                label="Search in conversation"
                onClick={() => setIsSearchOpen((prev) => !prev)}
                className={isSearchOpen ? "text-rq-accent bg-rq-hover" : ""}
              />
              <IconButton
                icon={RefreshCw}
                label="Refresh messages"
                onClick={handleRefreshMessages}
                disabled={isRefreshing || isInitialLoading}
                className={isRefreshing ? "animate-spin text-rq-accent" : ""}
              />
              {!currentChat.isChannel && !isAnyCallActive && (
                <>
                  <VoiceCall
                    currentChat={currentChat}
                    onStartVoiceCall={onStartVoiceCall}
                  />
                  <VideoCall
                    currentChat={currentChat}
                    onStartVideoCall={onStartVideoCall}
                  />
                </>
              )}
              {!currentChat.isChannel && (
                <IconButton
                  icon={Info}
                  label="Details"
                  onClick={handleOpenDetails}
                />
              )}
              <div ref={headerMenuRef} className="relative">
                <IconButton
                  icon={MoreVertical}
                  label="Conversation menu"
                  onClick={() => setIsHeaderMenuOpen((prev) => !prev)}
                />
                {isHeaderMenuOpen && (
                  <div className="absolute right-0 top-full mt-1.5 z-30 w-44 rounded-xl border border-rq-line bg-rq-panel shadow-xl py-1 rq-fade-in">
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        const convType = currentChat.isGroupChat
                          ? "group"
                          : currentChat.isChannel
                          ? "channel"
                          : "dm";
                        const curPref = convPrefs?.[`${convType}:${String(currentChat._id)}`];
                        setThemeColorDraft(curPref?.theme?.colorId || "default");
                        setThemeWallpaperDraft(curPref?.theme?.wallpaperId || "none");
                        setThemeCustomColorDraft(curPref?.theme?.customColor || "");
                        setThemeCustomWallpaperUrl(curPref?.theme?.customWallpaperUrl || "");
                        setThemeDimDraft(
                          typeof curPref?.theme?.dimStrength === "number"
                            ? curPref.theme.dimStrength
                            : document.documentElement.classList.contains("dark")
                            ? 50
                            : 42
                        );
                        setIsThemeModalOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-rq-text hover:bg-rq-hover flex items-center gap-2 transition"
                    >
                      <Palette size={14} />
                      <span>Chat theme</span>
                    </button>
                    {(() => {
                      const convType = currentChat.isGroupChat
                        ? "group"
                        : currentChat.isChannel
                        ? "channel"
                        : "dm";
                      const curPref = convPrefs?.[`${convType}:${String(currentChat._id)}`];
                      const isMuted = Boolean(
                        curPref?.mutedUntil &&
                          new Date(curPref.mutedUntil).getTime() > Date.now()
                      );
                      return isMuted ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsHeaderMenuOpen(false);
                            onUpdateConvPref?.({
                              conversationType: convType,
                              conversationId: currentChat._id,
                              muteDuration: "off",
                            });
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-medium text-rq-text hover:bg-rq-hover flex items-center gap-2 transition"
                        >
                          <Volume2 size={14} />
                          <span>Unmute</span>
                        </button>
                      ) : (
                        [
                          { id: "8h", label: "Mute (8h)" },
                          { id: "1w", label: "Mute (1 week)" },
                          { id: "always", label: "Mute (Always)" },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setIsHeaderMenuOpen(false);
                              onUpdateConvPref?.({
                                conversationType: convType,
                                conversationId: currentChat._id,
                                muteDuration: opt.id,
                              });
                            }}
                            className="w-full px-3 py-2 text-left text-xs font-medium text-rq-text hover:bg-rq-hover flex items-center gap-2 transition"
                          >
                            <VolumeX size={14} />
                            <span>{opt.label}</span>
                          </button>
                        ))
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        setIsClearDialogOpen(true);
                      }}
                      className="w-full px-3 py-2 text-left text-xs font-medium text-red-500 hover:bg-rq-hover flex items-center gap-2 transition"
                    >
                      <Eraser size={14} />
                      <span>Clear chat</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          )}
          {currentChat.isGroupChat &&
            activeGroupCallStatus?.active &&
            String(activeGroupCallStatus.chatId) === String(currentChat._id) &&
            !isAnyCallActive && (
              <div className="flex items-center justify-between px-4 py-2 bg-rq-accent-soft border-b border-rq-line text-xs rq-fade-in">
                <span className="font-medium text-rq-text">
                  Group {activeGroupCallStatus.type === "video" ? "video" : "voice"} call in progress ({activeGroupCallStatus.participantCount} in call)
                </span>
                <button
                  type="button"
                  onClick={() => onJoinGroupCall?.(currentChat, activeGroupCallStatus.type)}
                  className="px-3 py-1 rounded-lg bg-emerald-500 text-white font-semibold hover:bg-emerald-600 transition"
                >
                  Join
                </button>
              </div>
            )}
          <ChatSearchBar
            open={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            conversationType={
              currentChat.isGroupChat
                ? "group"
                : currentChat.isChannel
                ? "channel"
                : "dm"
            }
            conversationId={currentChat._id}
            participants={
              currentChat.isGroupChat || currentChat.isChannel
                ? users
                : [currentChat]
            }
            currentUserId={userDetails?._id}
            onJumpToMessage={handleJumpToSearchHit}
            activeHitId={activeSearchHitId}
            onSearchQueryChange={setSearchQuery}
          />
          {(() => {
            const convType = currentChat.isGroupChat
              ? "group"
              : currentChat.isChannel
              ? "channel"
              : "dm";
            const curPref = convPrefs?.[`${convType}:${String(currentChat._id)}`];
            const isDark = document.documentElement.classList.contains("dark");
            const resolved = resolveChatTheme({
              colorId: curPref?.theme?.colorId || "default",
              wallpaperId: curPref?.theme?.wallpaperId || "none",
              customColor: curPref?.theme?.customColor || "",
              customWallpaperUrl: curPref?.theme?.customWallpaperUrl || "",
              dimStrength: curPref?.theme?.dimStrength,
              isDark,
            });
            const dimRgba = isDark
              ? `rgba(0,0,0,${resolved.dimOpacity})`
              : `rgba(255,255,255,${resolved.dimOpacity})`;
            const dimGradient = `linear-gradient(${dimRgba}, ${dimRgba})`;
            const msgBgStyle = {
              ...(resolved.backgroundColor ? { backgroundColor: resolved.backgroundColor } : {}),
              ...(resolved.wallpaperUrl
                ? {
                    backgroundImage: `${dimGradient}, url(${resolved.wallpaperUrl})`,
                    backgroundSize: "cover",
                    backgroundPosition: "center",
                  }
                : {}),
              ...(resolved.bubbleOut ? { "--rq-accent": resolved.bubbleOut } : {}),
            };
            return (
          <div
            ref={messagesContainerRef}
            onScroll={handleMessagesScroll}
            style={msgBgStyle}
            className="flex-1 overflow-y-auto rq-scroll px-5 py-4 bg-rq-panel"
          >
            <div ref={topSentinelRef} className="h-px w-full shrink-0" aria-hidden="true" />
            {isLoadingOlder && (
              <div className="space-y-2 py-2 rq-fade-in" aria-label="Loading older messages">
                {SKELETON_ROWS.slice(0, 3).map((row, idx) => (
                  <MessageSkeletonRow key={idx} line1={row.w1} line2={row.w2} />
                ))}
              </div>
            )}
            {!hasMore && !isInitialLoading && messages.length > 0 && (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-rq-muted">
                <MessageSquare className="h-4 w-4 shrink-0" />
                <span>This is the beginning of your conversation</span>
              </div>
            )}
            {messages.length === 0 && userInChat?.status === "left" && (
              <div className="text-center text-xs text-rq-muted mb-4">
                You have left the group. You can only view previous messages.
              </div>
            )}
            {isInitialLoading && messages.length === 0 ? (
              <div className="space-y-3 py-2 rq-fade-in" aria-label="Loading messages">
                {SKELETON_ROWS.map((row, idx) => (
                  <MessageSkeletonRow key={idx} line1={row.w1} line2={row.w2} />
                ))}
              </div>
            ) : !isInitialLoading && messages.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title="No messages yet"
                hint="Say hello"
              />
            ) : (
              (() => {
                const isDm = !currentChat?.isGroupChat && !currentChat?.isChannel;
                let lastReadId = null;
                if (isDm) {
                  for (let i = messages.length - 1; i >= 0; i--) {
                    const m = messages[i];
                    if (m?.fromSelf && m?.readAt) {
                      lastReadId = String(m.id || m.Id || "");
                      break;
                    }
                  }
                }
                return messages.map((message, index) => {
                const previousMessage = messages[index - 1];
                const showDateTag =
                  !previousMessage ||
                  isDifferentDay(message.date, previousMessage.date);
                if (
                  userInChat?.status === "left" &&
                  new Date(message.date) > new Date(userInChat?.leftAt)
                ) {
                  return null;
                }

                const currentSenderKey = message.fromSelf
                  ? userDetails?.username || "self"
                  : message?.sender?.username ||
                    (typeof message?.sender === "string"
                      ? message.sender
                      : currentChat?.username || "other");

                const prevSenderKey = previousMessage
                  ? previousMessage.fromSelf
                    ? userDetails?.username || "self"
                    : previousMessage?.sender?.username ||
                      (typeof previousMessage?.sender === "string"
                        ? previousMessage.sender
                        : currentChat?.username || "other")
                  : null;

                const withinFiveMinutes =
                  previousMessage &&
                  Math.abs(
                    new Date(message.date).getTime() -
                      new Date(previousMessage.date).getTime()
                  ) <=
                    5 * 60 * 1000;

                const showHeader =
                  showDateTag ||
                  currentSenderKey !== prevSenderKey ||
                  !withinFiveMinutes;

                const nextMessage = messages[index + 1];
                const nextSenderKey = nextMessage
                  ? nextMessage.fromSelf
                    ? userDetails?.username || "self"
                    : nextMessage?.sender?.username ||
                      (typeof nextMessage?.sender === "string"
                        ? nextMessage.sender
                        : currentChat?.username || "other")
                  : null;
                const nextIsDifferentDay =
                  !nextMessage || isDifferentDay(nextMessage.date, message.date);
                const nextWithinFiveMinutes =
                  nextMessage &&
                  Math.abs(
                    new Date(nextMessage.date).getTime() -
                      new Date(message.date).getTime()
                  ) <=
                    5 * 60 * 1000;
                const isLastInCluster =
                  nextIsDifferentDay ||
                  currentSenderKey !== nextSenderKey ||
                  !nextWithinFiveMinutes;

                const senderName = message.fromSelf
                  ? userDetails?.username || "You"
                  : message?.sender?.username ||
                    (typeof message?.sender === "string"
                      ? message.sender
                      : currentChat?.username || "Unknown");

                const isGroupOrChannel = Boolean(
                  currentChat?.isGroupChat || currentChat?.isChannel
                );

                const senderAvatar = message.fromSelf
                  ? userDetails?.profilePicture
                  : isGroupOrChannel
                  ? message?.sender?.profilePicture
                  : currentChat?.profilePicture;

                return (
                  <div key={getMessageKey(message) || index}>
                    {showDateTag && (
                      <DateDivider label={formatDate(message.date)} />
                    )}
                    <MessageRow
                      message={message}
                      showHeader={showHeader}
                      isLastInCluster={isLastInCluster}
                      senderName={senderName}
                      senderAvatar={senderAvatar}
                      formattedTime={dateAndTime(message.date)}
                      isDm={isDm}
                      isLastRead={Boolean(
                        lastReadId &&
                          String(message.id || message.Id || "") === lastReadId
                      )}
                      isSaved={Boolean(
                        savedMessageIds?.has(
                          String(message.id || message.Id || message._id || "")
                        )
                      )}
                      isHighlighted={Boolean(
                        highlightedMessageId &&
                          highlightedMessageId ===
                            String(message.id || message.Id || message._id || "")
                      )}
                      searchQuery={isSearchOpen ? searchQuery : ""}
                      isCurrentSearchMatch={Boolean(
                        isSearchOpen &&
                          activeSearchHitId &&
                          activeSearchHitId ===
                            String(message.id || message.Id || message._id || "")
                      )}
                      selectMode={selectMode}
                      isSelected={selectedIds.has(
                        String(message.id || message.Id || message._id || "")
                      )}
                      onEnterSelectMode={handleEnterSelectMode}
                      onToggleSelect={handleToggleSelect}
                      currentUserId={userDetails?._id}
                      activePopoverId={activePopoverId}
                      onTogglePopover={setActivePopoverId}
                      onReplyQuote={handleReplyQuote}
                      onJumpToReply={handleJumpToReply}
                      onReact={handleToggleReaction}
                      onDeleteRequest={(m) => setDeleteTarget(m)}
                      onOpenThread={(m) => setActiveThreadParent(m)}
                      onToggleSave={onToggleSave}
                      onRetrySend={(failedMsg) => {
                        setMessages((prev) =>
                          prev.filter((m) => m.tempId !== failedMsg.tempId)
                        );
                        handleSendMsg(failedMsg.message);
                      }}
                      onDiscardFailed={(failedMsg) => {
                        setMessages((prev) =>
                          prev.filter((m) => m.tempId !== failedMsg.tempId)
                        );
                      }}
                      onCallAgain={
                        !currentChat?.isGroupChat && !currentChat?.isChannel
                          ? (callType) =>
                              callType === "video"
                                ? onStartVideoCall?.(currentChat)
                                : onStartVoiceCall?.(currentChat)
                          : undefined
                      }
                    />
                  </div>
                );
              });
              })()
            )}
            {isLoadingNewer && (
              <div className="space-y-2 py-2 rq-fade-in" aria-label="Loading newer messages">
                {SKELETON_ROWS.slice(0, 2).map((row, idx) => (
                  <MessageSkeletonRow key={idx} line1={row.w1} line2={row.w2} />
                ))}
              </div>
            )}
            <TypingIndicator
              typingUsers={typingUsers}
              isDm={!currentChat?.isGroupChat && !currentChat?.isChannel}
              peerAvatar={currentChat?.profilePicture}
            />
            <div ref={bottomRef} />
          </div>
            );
          })()}

          <div className="relative shrink-0">
            {(showJumpToLatest || hasMoreNewer || hasNewIncoming) && (
              <button
                type="button"
                onClick={handleJumpToLatest}
                aria-label={hasNewIncoming ? "New messages" : "Jump to latest"}
                style={{ color: "#fff" }}
                className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-3 z-20 rounded-full bg-rq-accent text-white shadow-xl flex items-center justify-center gap-1.5 rq-fade-in hover:opacity-90 transition ${
                  hasNewIncoming ? "h-9 px-3.5 text-xs font-medium" : "h-10 w-10"
                }`}
              >
                <ArrowDown size={16} />
                {hasNewIncoming && <span>New messages</span>}
              </button>
            )}

            <ChatInput
              handleSendMsg={handleSendMsg}
              handleSendFile={handleSendFile}
              handleChannelMsg={handleChannelMsg}
              handleChannelAudio={handleChannelAudio}
              currentChat={currentChat}
              currentUser={currentUser}
              userDetails={userDetails}
              handleAudioFile={handleAudioFile}
              handleChannelFile={handleChannelFile}
              isSending={isSending}
              isUploadingFile={isUploadingFile}
              replyingTo={replyingTo}
              onCancelReply={() => setReplyingTo(null)}
              onTypingStart={handleTypingStart}
              onTypingStop={handleTypingStop}
              onFilesSelected={(files) => setPendingUploadFiles(files)}
              onFeedbackSent={(feedbackDoc) => {
                if (!feedbackDoc || !currentChat) return;
                const persistedId = feedbackDoc.id || feedbackDoc._id;
                const persistedDate = feedbackDoc.createdAt || feedbackDoc.date || new Date();
                const msgText = feedbackDoc.message || "";
                const feedbackMeta = feedbackDoc.feedback || { category: "comments" };
                const atts = Array.isArray(feedbackDoc.attachments)
                  ? feedbackDoc.attachments
                  : [];

                if (currentChat.isGroupChat) {
                  try {
                    touchRecent(userDetails, {
                      type: "group",
                      id: currentChat._id,
                      name: currentChat.chatName || "",
                    });
                  } catch (e) {}
                  emitWithAck("send-group-msg", {
                    id: persistedId,
                    chatId: currentChat._id,
                    from: userDetails?.username,
                    chatName: currentChat.chatName,
                    message: msgText,
                    messageType: "feedback",
                    feedback: feedbackMeta,
                    attachments: atts,
                    date: persistedDate,
                  });
                } else if (currentChat.isChannel) {
                  try {
                    touchRecent(userDetails, {
                      type: "channel",
                      id: currentChat._id,
                      name: currentChat.name || "",
                    });
                  } catch (e) {}
                  emitWithAck("send-channel-msg", {
                    id: persistedId,
                    channelId: currentChat._id,
                    from: userDetails?.username,
                    message: msgText,
                    messageType: "feedback",
                    feedback: feedbackMeta,
                    attachments: atts,
                    date: persistedDate,
                  });
                } else {
                  try {
                    touchRecent(userDetails, {
                      type: "dm",
                      id: currentChat?._id || currentChat?.id || currentChat?.hrmsId,
                      name: currentChat?.username || "",
                      avatar: currentChat?.profilePicture || "",
                    });
                  } catch (e) {}
                  emitWithAck("send-msg", {
                    id: persistedId,
                    to: currentChat.username,
                    from: userDetails?.username,
                    message: msgText,
                    messageType: "feedback",
                    feedback: feedbackMeta,
                    attachments: atts,
                    date: persistedDate,
                  });
                }

                scrollModeRef.current = "append";
                setMessages((prev) =>
                  mergeUniqueMessages(prev, [
                    {
                      id: persistedId,
                      fromSelf: true,
                      message: msgText,
                      messageType: "feedback",
                      feedback: feedbackMeta,
                      attachments: atts,
                      date: persistedDate,
                      sender: userDetails,
                      ...( !currentChat.isGroupChat && !currentChat.isChannel
                        ? { status: "sent", deliveredAt: null, readAt: null }
                        : {} ),
                    },
                  ])
                );
              }}
            />
          </div>
        </div>
        {activeThreadParent && (
          <Suspense fallback={null}>
            <ThreadPanel
              parentMessage={activeThreadParent}
              currentChat={currentChat}
              userDetails={userDetails}
              socket={socket}
              socketStatus={socketStatus}
              socketReconnectKey={socketReconnectKey}
              onClose={() => setActiveThreadParent(null)}
              onParentUpdated={(parentUpdate) => {
                const targetId = String(parentUpdate?.parentMessageId || "");
                if (!targetId) return;
                setMessages((prev) =>
                  prev.map((m) => {
                    const mid = String(m.id || m.Id || m._id || "");
                    if (mid !== targetId) return m;
                    return {
                      ...m,
                      replyCount: Number(parentUpdate.replyCount || 0),
                      lastReplyAt: parentUpdate.lastReplyAt || m.lastReplyAt || null,
                      lastReplySenderName:
                        parentUpdate.lastReplySenderName || m.lastReplySenderName || "",
                    };
                  })
                );
              }}
            />
          </Suspense>
        )}
        </div>
      )}
      {OpenContactDetails && (
        <Suspense fallback={null}>
          <ContactChatDetails
            currentChat={currentChat}
            OpenContactDetails={OpenContactDetails}
            closeContactDetails={() => setOpenContactDetails(false)}
          />
        </Suspense>
      )}

      {openGroupDetails && (
        <Suspense fallback={null}>
          <UpdateGroupDetails
            currentUser={currentUser}
            currentChat={currentChat}
            userDetails={userDetails}
            openGroupDetails={openGroupDetails}
            closeGroupDetails={() => setOpenGroupDetails(false)}
            onChatUpdate={handleChatUpdate}
          />
        </Suspense>
      )}

      <DeleteMessageDialog
        open={Boolean(deleteTarget) || isBulkDeleteOpen}
        selectedCount={isBulkDeleteOpen ? selectedIds.size : 1}
        canDeleteForEveryone={
          isBulkDeleteOpen
            ? bulkDeleteEligibility.canDeleteForEveryone
            : Boolean(
                deleteTarget?.fromSelf &&
                  !(deleteTarget?.isDeletedForEveryone || deleteTarget?.isDeleted) &&
                  deleteTarget?.date &&
                  Date.now() - new Date(deleteTarget.date).getTime() <= deleteWindowMs
              )
        }
        disabledEveryoneReason={
          isBulkDeleteOpen ? bulkDeleteEligibility.reason : ""
        }
        loading={isDeletingMsg}
        onConfirm={handleConfirmDelete}
        onClose={() => {
          setDeleteTarget(null);
          setIsBulkDeleteOpen(false);
        }}
      />

      <ClearChatDialog
        open={isClearDialogOpen}
        loading={isClearingChat}
        onConfirm={handleConfirmClearChat}
        onClose={() => setIsClearDialogOpen(false)}
      />

      {isThemeModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setIsThemeModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-rq-line bg-rq-panel p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-rq-text">Chat theme</h3>
              <button
                type="button"
                onClick={() => setIsThemeModalOpen(false)}
                className="p-1 rounded-lg text-rq-muted hover:text-rq-text hover:bg-rq-hover"
              >
                <X size={16} />
              </button>
            </div>

            {(() => {
              const isDark = document.documentElement.classList.contains("dark");
              const previewTheme = resolveChatTheme({
                colorId: themeColorDraft,
                wallpaperId: themeWallpaperDraft,
                customColor: themeCustomColorDraft,
                customWallpaperUrl: themeCustomWallpaperUrl,
                dimStrength: themeDimDraft,
                isDark,
              });
              const dimRgba = isDark
                ? `rgba(0,0,0,${previewTheme.dimOpacity})`
                : `rgba(255,255,255,${previewTheme.dimOpacity})`;
              const dimGradient = `linear-gradient(${dimRgba}, ${dimRgba})`;
              return (
                <div
                  style={{
                    ...(previewTheme.backgroundColor
                      ? { backgroundColor: previewTheme.backgroundColor }
                      : {}),
                    ...(previewTheme.wallpaperUrl
                      ? {
                          backgroundImage: `${dimGradient}, url(${previewTheme.wallpaperUrl})`,
                          backgroundSize: "cover",
                          backgroundPosition: "center",
                        }
                      : {}),
                  }}
                  className="rounded-xl border border-rq-line p-3 space-y-2 bg-rq-elevated"
                >
                  <div className="max-w-[80%] rounded-xl bg-rq-panel px-3 py-1.5 text-xs text-rq-text shadow-sm">
                    Hey! How does this theme look?
                  </div>
                  <div
                    style={
                      previewTheme.bubbleOut
                        ? {
                            backgroundColor: previewTheme.bubbleOut,
                            color: previewTheme.bubbleOutText || "#FFFFFF",
                          }
                        : undefined
                    }
                    className="ml-auto max-w-[80%] rounded-xl bg-rq-accent px-3 py-1.5 text-xs text-white shadow-sm"
                  >
                    Clean and easy to read!
                  </div>
                </div>
              );
            })()}

            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rq-muted">
                  Color theme
                </p>
                <label className="flex items-center gap-1.5 text-[11px] text-rq-muted cursor-pointer">
                  <span>Custom</span>
                  <input
                    type="color"
                    value={themeCustomColorDraft || "#00A884"}
                    onChange={(e) => setThemeCustomColorDraft(e.target.value)}
                    className="h-5 w-7 rounded border border-rq-line bg-transparent cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                {CHAT_COLOR_THEMES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setThemeColorDraft(c.id);
                      setThemeCustomColorDraft("");
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition ${
                      !themeCustomColorDraft && themeColorDraft === c.id
                        ? "border-rq-accent bg-rq-accent-soft text-rq-text font-medium"
                        : "border-rq-line text-rq-muted hover:text-rq-text"
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: c.swatch }}
                    />
                    <span>{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rq-muted">
                  Wallpaper
                </p>
                <div className="flex items-center gap-2">
                  <input
                    ref={wallpaperInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file || !currentChat?._id) return;
                      const convType = currentChat.isGroupChat
                        ? "group"
                        : currentChat.isChannel
                        ? "channel"
                        : "dm";
                      setIsUploadingWallpaper(true);
                      try {
                        const resized = await resizeWallpaperImage(file, 1920);
                        const fd = new FormData();
                        fd.append("wallpaper", resized);
                        const res = await axios.post(
                          chatWallpaperRoute(convType, currentChat._id),
                          fd
                        );
                        const uploadedUrl = res.data?.data?.theme?.customWallpaperUrl || "";
                        setThemeCustomWallpaperUrl(uploadedUrl);
                        setThemeWallpaperDraft("custom");
                        toast.success("Wallpaper uploaded");
                      } catch (err) {
                        toast.error(err?.response?.data?.msg || "Failed to upload wallpaper");
                      } finally {
                        setIsUploadingWallpaper(false);
                      }
                    }}
                  />
                  <button
                    type="button"
                    disabled={isUploadingWallpaper}
                    onClick={() => wallpaperInputRef.current?.click()}
                    className="text-[11px] font-semibold text-rq-accent hover:underline disabled:opacity-50"
                  >
                    {isUploadingWallpaper ? "Uploading..." : "Upload your own"}
                  </button>
                  {themeCustomWallpaperUrl && (
                    <button
                      type="button"
                      disabled={isUploadingWallpaper}
                      onClick={async () => {
                        if (!currentChat?._id) return;
                        const convType = currentChat.isGroupChat
                          ? "group"
                          : currentChat.isChannel
                          ? "channel"
                          : "dm";
                        setIsUploadingWallpaper(true);
                        try {
                          await axios.delete(chatWallpaperRoute(convType, currentChat._id));
                          setThemeCustomWallpaperUrl("");
                          if (themeWallpaperDraft === "custom") {
                            setThemeWallpaperDraft("none");
                          }
                          toast.success("Custom wallpaper removed");
                        } catch (err) {
                          toast.error(err?.response?.data?.msg || "Failed to remove wallpaper");
                        } finally {
                          setIsUploadingWallpaper(false);
                        }
                      }}
                      className="text-[11px] font-medium text-red-500 hover:underline disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {CHAT_WALLPAPERS.map((w) => {
                  const selected = themeWallpaperDraft === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setThemeWallpaperDraft(w.id)}
                      className={`relative h-14 rounded-lg border overflow-hidden flex items-center justify-center text-[11px] transition ${
                        selected
                          ? "border-rq-accent ring-2 ring-rq-accent/40 text-rq-accent font-semibold"
                          : "border-rq-line text-rq-muted hover:text-rq-text"
                      }`}
                    >
                      {w.src ? (
                        <img
                          src={w.src}
                          alt={w.label}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span>{w.label}</span>
                      )}
                    </button>
                  );
                })}
                {themeCustomWallpaperUrl && (
                  <button
                    type="button"
                    onClick={() => setThemeWallpaperDraft("custom")}
                    className={`relative h-14 rounded-lg border overflow-hidden flex items-center justify-center text-[11px] transition ${
                      themeWallpaperDraft === "custom"
                        ? "border-rq-accent ring-2 ring-rq-accent/40 text-rq-accent font-semibold"
                        : "border-rq-line text-rq-muted hover:text-rq-text"
                    }`}
                  >
                    <img
                      src={themeCustomWallpaperUrl}
                      alt="Custom"
                      className="h-full w-full object-cover"
                    />
                  </button>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rq-muted">
                  Dim strength
                </p>
                <span className="text-[11px] text-rq-muted">{themeDimDraft}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={85}
                value={themeDimDraft}
                onChange={(e) => setThemeDimDraft(Number(e.target.value))}
                className="w-full accent-rq-accent cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={async () => {
                  const convType = currentChat.isGroupChat
                    ? "group"
                    : currentChat.isChannel
                    ? "channel"
                    : "dm";
                  if (themeCustomWallpaperUrl) {
                    await axios
                      .delete(chatWallpaperRoute(convType, currentChat._id))
                      .catch(() => {});
                    setThemeCustomWallpaperUrl("");
                  }
                  onUpdateConvPref?.({
                    conversationType: convType,
                    conversationId: currentChat._id,
                    theme: {
                      colorId: "default",
                      wallpaperId: "none",
                      customColor: "",
                      customWallpaper: "",
                      dimStrength: null,
                    },
                  });
                  setIsThemeModalOpen(false);
                }}
                className="text-xs font-medium text-rq-muted hover:text-rq-text hover:underline"
              >
                Reset to default
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsThemeModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-rq-muted hover:bg-rq-hover"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const convType = currentChat.isGroupChat
                      ? "group"
                      : currentChat.isChannel
                      ? "channel"
                      : "dm";
                    onUpdateConvPref?.({
                      conversationType: convType,
                      conversationId: currentChat._id,
                      theme: {
                        colorId: themeColorDraft,
                        wallpaperId: themeWallpaperDraft,
                        customColor: themeCustomColorDraft,
                        dimStrength: themeDimDraft,
                      },
                    });
                    setIsThemeModalOpen(false);
                  }}
                  className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-rq-accent text-white hover:opacity-90 transition"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <FileSendDialog
        open={pendingUploadFiles.length > 0}
        files={pendingUploadFiles}
        conversationName={
          currentChat?.isGroupChat
            ? currentChat.chatName
            : currentChat?.isChannel
            ? `#${currentChat.name}`
            : currentChat?.username || "conversation"
        }
        onClose={() => setPendingUploadFiles([])}
        onSendFile={(file, opts) =>
          currentChat?.isChannel
            ? handleChannelFile(file, { ...opts, rethrowOnError: true })
            : handleSendFile(file, { ...opts, rethrowOnError: true })
        }
        onSendCaption={(captionText) =>
          currentChat?.isChannel
            ? handleChannelMsg(captionText)
            : handleSendMsg(captionText)
        }
      />
    </>
  );
}

export default React.memo(ChatContainer);
