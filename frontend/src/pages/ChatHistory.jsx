import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
  useRef,
} from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import format from "date-fns/format";
import {
  ArrowLeft,
  Search,
  MessageSquare,
  Users,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Lock,
} from "lucide-react";
import { adminChatHistoryRoute } from "../utilis/APIRoutes";
import {
  Avatar,
  IconButton,
  EmptyState,
  ThemeToggle,
  Skeleton,
  Spinner,
} from "../components/ui";

const CONVO_PAGE_SIZE = 20;
const MSG_PAGE_SIZE = 30;

function ConversationListSkeleton() {
  return (
    <div className="space-y-2 p-3" aria-label="Loading conversations">
      {Array.from({ length: 7 }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3 rounded-xl border border-rq-line bg-rq-elevated px-3 py-2.5"
        >
          <Skeleton className="h-9 w-9 rounded-full shrink-0" />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

function MessagePaneSkeleton() {
  return (
    <div className="space-y-3 p-4" aria-label="Loading messages">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="flex items-start gap-3">
          <Skeleton className="h-8 w-8 rounded-full shrink-0" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

const ChatHistory = ({ embedded = false }) => {
  const navigate = useNavigate();
  const [chatType, setChatType] = useState("direct");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [conversations, setConversations] = useState([]);
  const [convoLoading, setConvoLoading] = useState(true);
  const [convoError, setConvoError] = useState("");
  const [convoPage, setConvoPage] = useState(1);
  const [convoTotalPages, setConvoTotalPages] = useState(1);
  const [convoTotal, setConvoTotal] = useState(0);
  const [convoRetry, setConvoRetry] = useState(0);

  const [selectedConvo, setSelectedConvo] = useState(null);
  const [messages, setMessages] = useState([]);
  const [msgLoading, setMsgLoading] = useState(false);
  const [msgLoadingOlder, setMsgLoadingOlder] = useState(false);
  const [msgError, setMsgError] = useState("");
  const [hasMoreMsgs, setHasMoreMsgs] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [msgRetry, setMsgRetry] = useState(0);

  const convoAbortRef = useRef(null);
  const msgAbortRef = useRef(null);
  const msgListRef = useRef(null);
  const scrollModeRef = useRef("initial");
  const scrollSnapshotRef = useRef(null);
  const olderInFlightRef = useRef(false);
  const convoCacheRef = useRef(new Map());
  const forceRefreshRef = useRef(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setConvoPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (convoAbortRef.current) convoAbortRef.current.abort();
    const controller = new AbortController();
    convoAbortRef.current = controller;
    setConvoLoading(true);
    setConvoError("");

    axios
      .get(adminChatHistoryRoute, {
        params: {
          type: chatType,
          page: convoPage,
          limit: CONVO_PAGE_SIZE,
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
        },
        signal: controller.signal,
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        setConversations(res.data?.data || []);
        setConvoTotal(Number(res.data?.total || 0));
        setConvoTotalPages(Number(res.data?.totalPages || 1));
      })
      .catch((err) => {
        if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        if (err?.response?.status === 403) {
          navigate("/", { replace: true });
          return;
        }
        setConvoError(
          err?.response?.data?.msg || "Could not load conversations."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setConvoLoading(false);
      });

    return () => controller.abort();
  }, [chatType, convoPage, debouncedSearch, convoRetry, navigate]);

  const fetchConversationMessages = useCallback(
    async ({ convo, before = null, signal } = {}) => {
      if (!convo) return null;
      const targetId = convo.type === "group" ? convo.id : "pair";
      const res = await axios.get(
        `${adminChatHistoryRoute}/${convo.type}/${encodeURIComponent(targetId)}`,
        {
          params: {
            limit: MSG_PAGE_SIZE,
            ...(before ? { before } : {}),
            ...(convo.type === "direct"
              ? { userA: convo.userA, userB: convo.userB }
              : {}),
          },
          signal,
        }
      );
      return {
        items: res.data?.data || [],
        hasMore: Boolean(res.data?.hasMore),
        nextCursor: res.data?.nextCursor || null,
      };
    },
    []
  );

  useEffect(() => {
    if (!selectedConvo) {
      setMessages([]);
      setHasMoreMsgs(false);
      setNextCursor(null);
      setMsgError("");
      return;
    }

    const cacheKey = `${selectedConvo.type}:${selectedConvo.id}`;
    const shouldForce = forceRefreshRef.current;
    forceRefreshRef.current = false;

    if (!shouldForce && convoCacheRef.current.has(cacheKey)) {
      const cached = convoCacheRef.current.get(cacheKey);
      setMsgError("");
      setMsgLoading(false);
      scrollModeRef.current = "initial";
      setMessages(cached.items);
      setHasMoreMsgs(cached.hasMore);
      setNextCursor(cached.nextCursor);
      return;
    }

    if (msgAbortRef.current) msgAbortRef.current.abort();
    const controller = new AbortController();
    msgAbortRef.current = controller;
    setMsgLoading(true);
    setMsgError("");
    scrollModeRef.current = "initial";

    fetchConversationMessages({ convo: selectedConvo, signal: controller.signal })
      .then((res) => {
        if (!res || controller.signal.aborted) return;
        convoCacheRef.current.set(cacheKey, res);
        setMessages(res.items);
        setHasMoreMsgs(res.hasMore);
        setNextCursor(res.nextCursor);
      })
      .catch((err) => {
        if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        setMsgError(err?.response?.data?.msg || "Could not load messages.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setMsgLoading(false);
      });

    return () => controller.abort();
  }, [selectedConvo, msgRetry, fetchConversationMessages]);

  const loadOlderMessages = useCallback(async () => {
    if (
      !selectedConvo ||
      !hasMoreMsgs ||
      olderInFlightRef.current ||
      msgLoading ||
      messages.length === 0
    ) {
      return;
    }
    const beforeCursor = nextCursor || messages[0]?.id;
    if (!beforeCursor) return;
    const container = msgListRef.current;
    if (container) {
      scrollSnapshotRef.current = {
        height: container.scrollHeight,
        top: container.scrollTop,
      };
    }
    olderInFlightRef.current = true;
    setMsgLoadingOlder(true);
    scrollModeRef.current = "prepend";

    try {
      const res = await fetchConversationMessages({
        convo: selectedConvo,
        before: beforeCursor,
      });
      if (res) {
        const cacheKey = `${selectedConvo.type}:${selectedConvo.id}`;
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => String(m.id)));
          const older = res.items.filter((m) => !seen.has(String(m.id)));
          const merged = [...older, ...prev];
          convoCacheRef.current.set(cacheKey, {
            items: merged,
            hasMore: res.hasMore,
            nextCursor: res.nextCursor,
          });
          return merged;
        });
        setHasMoreMsgs(res.hasMore);
        setNextCursor(res.nextCursor);
      }
    } catch {
      // keep existing messages visible
    } finally {
      olderInFlightRef.current = false;
      setMsgLoadingOlder(false);
    }
  }, [selectedConvo, hasMoreMsgs, msgLoading, messages, nextCursor, fetchConversationMessages]);

  useLayoutEffect(() => {
    const el = msgListRef.current;
    if (!el) return;
    if (scrollModeRef.current === "prepend" && scrollSnapshotRef.current) {
      el.scrollTop =
        el.scrollHeight - scrollSnapshotRef.current.height + scrollSnapshotRef.current.top;
      scrollSnapshotRef.current = null;
      scrollModeRef.current = "none";
      return;
    }
    if (scrollModeRef.current === "initial") {
      el.scrollTop = el.scrollHeight;
      scrollModeRef.current = "none";
    }
  }, [messages]);

  const handleMessageScroll = useCallback(() => {
    const el = msgListRef.current;
    if (!el) return;
    if (el.scrollTop < 120 && hasMoreMsgs && !olderInFlightRef.current && !msgLoading) {
      loadOlderMessages();
    }
  }, [hasMoreMsgs, msgLoading, loadOlderMessages]);

  const formatDateTime = (value) => {
    if (!value) return "";
    const d = new Date(value);
    return isNaN(d.getTime()) ? "" : format(d, "MMM d, h:mm a");
  };

  return (
    <div className={`flex flex-col min-h-0 flex-1 ${embedded ? "" : "rq-app h-screen"}`}>
      {!embedded && (
        <header className="h-14 px-5 border-b border-rq-line bg-rq-sidebar flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <IconButton
              icon={ArrowLeft}
              label="Back to Admin Panel"
              onClick={() => navigate("/admin-panel")}
            />
            <h1 className="text-base font-semibold text-rq-text">Chat History</h1>
          </div>
          <ThemeToggle />
        </header>
      )}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left pane: conversation list */}
        <aside className="w-80 lg:w-96 shrink-0 border-r border-rq-line bg-rq-sidebar flex flex-col min-h-0">
          <div className="p-3 border-b border-rq-line space-y-2.5 shrink-0">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setChatType("direct");
                  setConvoPage(1);
                  setSelectedConvo(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  chatType === "direct"
                    ? "bg-rq-accent text-white"
                    : "bg-rq-elevated text-rq-muted hover:text-rq-text"
                }`}
              >
                <MessageSquare size={14} />
                <span>Direct</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChatType("group");
                  setConvoPage(1);
                  setSelectedConvo(null);
                }}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  chatType === "group"
                    ? "bg-rq-accent text-white"
                    : "bg-rq-elevated text-rq-muted hover:text-rq-text"
                }`}
              >
                <Users size={14} />
                <span>Group</span>
              </button>
            </div>

            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-rq-muted pointer-events-none"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={`Search ${chatType === "direct" ? "direct" : "group"} chats...`}
                className="w-full rounded-lg border border-rq-line bg-rq-elevated pl-8 pr-3 py-1.5 text-xs text-rq-text placeholder:text-rq-muted focus:outline-none focus:border-rq-accent"
              />
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto rq-scroll">
            {convoLoading ? (
              <ConversationListSkeleton />
            ) : convoError ? (
              <div className="flex flex-col items-center justify-center py-12 px-4 text-center gap-2.5">
                <AlertCircle size={24} className="text-rq-danger" />
                <p className="text-xs text-rq-text">{convoError}</p>
                <button
                  type="button"
                  onClick={() => setConvoRetry((n) => n + 1)}
                  className="rounded-lg bg-rq-accent text-white px-3 py-1 text-xs font-medium hover:opacity-90"
                >
                  Retry
                </button>
              </div>
            ) : conversations.length === 0 ? (
              <div className="py-10 px-3">
                <EmptyState
                  icon={chatType === "direct" ? MessageSquare : Users}
                  title={`No ${chatType} conversations`}
                  hint="Conversations in your organization will appear here"
                />
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {conversations.map((c) => {
                  const isSelected = selectedConvo?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedConvo(c)}
                      className={`w-full text-left flex items-center gap-3 rounded-xl px-3 py-2.5 transition ${
                        isSelected
                          ? "bg-rq-accent-soft text-rq-text"
                          : "hover:bg-rq-hover text-rq-text"
                      }`}
                    >
                      <Avatar
                        src={c.avatars?.[0] || ""}
                        name={c.title}
                        size={36}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium truncate">{c.title}</p>
                          {c.lastMessageAt && (
                            <span className="text-[11px] text-rq-muted shrink-0">
                              {format(new Date(c.lastMessageAt), "MMM d")}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-rq-muted truncate">
                          {c.type === "group"
                            ? `${c.memberCount || 0} members`
                            : c.preview || `${c.messageCount || 0} messages`}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!convoLoading && !convoError && convoTotal > 0 && (
            <div className="px-3 py-2 border-t border-rq-line flex items-center justify-between text-xs text-rq-muted shrink-0">
              <span>
                {convoPage}/{convoTotalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={convoPage <= 1}
                  onClick={() => setConvoPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-rq-line bg-rq-panel p-1 disabled:opacity-40 hover:bg-rq-hover"
                  aria-label="Previous conversations page"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  disabled={convoPage >= convoTotalPages}
                  onClick={() => setConvoPage((p) => Math.min(convoTotalPages, p + 1))}
                  className="rounded border border-rq-line bg-rq-panel p-1 disabled:opacity-40 hover:bg-rq-hover"
                  aria-label="Next conversations page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Right pane: read-only message transcript */}
        <section className="flex-1 min-w-0 flex flex-col bg-rq-panel min-h-0">
          {!selectedConvo ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <EmptyState
                icon={MessageSquare}
                title="Select a conversation"
                hint="Choose a direct or group conversation on the left to inspect its read-only history"
              />
            </div>
          ) : (
            <>
              <div className="h-14 px-5 border-b border-rq-line flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-rq-text truncate">
                    {selectedConvo.title}
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1 rounded-full border border-rq-line bg-rq-elevated px-2.5 py-0.5 text-[11px] text-rq-muted">
                    <Lock size={11} />
                    <span>Read-only</span>
                  </span>
                  <IconButton
                    icon={RefreshCw}
                    label="Refresh messages"
                    onClick={() => {
                      if (!selectedConvo) return;
                      forceRefreshRef.current = true;
                      setMsgRetry((n) => n + 1);
                    }}
                    disabled={msgLoading}
                    className={msgLoading ? "animate-spin text-rq-accent" : ""}
                  />
                </div>
              </div>

              <div
                ref={msgListRef}
                onScroll={handleMessageScroll}
                className="flex-1 min-h-0 overflow-y-auto rq-scroll px-5 py-4 space-y-3"
              >
                {msgLoadingOlder && (
                  <div className="flex items-center justify-center gap-2 py-2 text-xs text-rq-muted">
                    <Spinner size={14} />
                    <span>Loading older messages...</span>
                  </div>
                )}

                {!hasMoreMsgs && !msgLoading && messages.length > 0 && (
                  <div className="py-2 text-center text-[11px] text-rq-muted">
                    Beginning of conversation
                  </div>
                )}

                {msgLoading ? (
                  <MessagePaneSkeleton />
                ) : msgError ? (
                  <div className="flex flex-col items-center justify-center py-12 gap-2.5 text-center">
                    <AlertCircle size={24} className="text-rq-danger" />
                    <p className="text-sm text-rq-text">{msgError}</p>
                    <button
                      type="button"
                      onClick={() => setMsgRetry((n) => n + 1)}
                      className="rounded-lg bg-rq-accent text-white px-4 py-1.5 text-xs font-medium hover:opacity-90"
                    >
                      Retry
                    </button>
                  </div>
                ) : messages.length === 0 ? (
                  <EmptyState
                    icon={MessageSquare}
                    title="No messages"
                    hint="This conversation has no messages"
                  />
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-start gap-3 rounded-xl border border-rq-line bg-rq-elevated px-3.5 py-2.5"
                    >
                      <Avatar src={m.senderAvatar} name={m.senderName} size={32} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-xs font-semibold text-rq-text truncate">
                            {m.senderName || "Former User"}
                          </span>
                          <span className="text-[11px] text-rq-muted shrink-0">
                            {formatDateTime(m.date)}
                          </span>
                        </div>
                        <p
                          className={`mt-1 text-sm break-words whitespace-pre-wrap ${
                            m.isDeletedForEveryone || m.isDeleted
                              ? "italic text-rq-muted"
                              : "text-rq-text"
                          }`}
                        >
                          {m.isDeletedForEveryone || m.isDeleted
                            ? `Message deleted by sender${
                                m.deletedAt ? ` · ${formatDateTime(m.deletedAt)}` : ""
                              }`
                            : m.messageType === "call" || m.call?.kind
                            ? (() => {
                                const kind =
                                  m.call?.kind === "video" ? "Video call" : "Voice call";
                                const status = m.call?.status
                                  ? ` · ${m.call.status}`
                                  : "";
                                const sec = Number(m.call?.durationSec || 0);
                                const dur =
                                  sec > 0
                                    ? ` (${
                                        sec >= 60
                                          ? `${Math.floor(sec / 60)}m ${sec % 60}s`
                                          : `${sec}s`
                                      })`
                                    : "";
                                return `${kind}${status}${dur}`;
                              })()
                            : m.message || m.messageDetails?.fileName || "Attachment"}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default ChatHistory;
