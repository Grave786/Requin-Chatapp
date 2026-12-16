import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { Menu, MessageSquareText, Hash, Users, MessageCircle } from "lucide-react";
import { threadsRoute } from "../utilis/APIRoutes";
import { Avatar, IconButton, Spinner, EmptyState } from "./ui";

function formatShort(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export default function ThreadsView({ onOpenThread, onOpenSidebar }) {
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  const fetchThreads = useCallback(async (pageNum = 1, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setError("");

    try {
      const res = await axios.get(`${threadsRoute}/list`, {
        params: { page: pageNum, limit: 20 },
      });
      if (res.data?.status) {
        const items = Array.isArray(res.data.data) ? res.data.data : [];
        setThreads((prev) => (append ? [...prev, ...items] : items));
        setHasMore(Boolean(res.data.hasMore));
        setPage(pageNum);
      }
    } catch {
      setError("Failed to load threads");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchThreads(1, false);
  }, [fetchThreads]);

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-rq-panel rq-fade-in">
      <div className="h-16 px-5 flex items-center gap-3 border-b border-rq-line bg-rq-panel shrink-0">
        {onOpenSidebar && (
          <IconButton
            icon={Menu}
            label="Open sidebar"
            onClick={onOpenSidebar}
            className="md:hidden -ml-2"
          />
        )}
        <div className="h-9 w-9 rounded-lg bg-rq-elevated border border-rq-line flex items-center justify-center text-rq-accent">
          <MessageSquareText size={18} />
        </div>
        <div>
          <h1 className="text-sm font-semibold text-rq-text">Threads</h1>
          <p className="text-xs text-rq-muted">
            Active conversations with replies
          </p>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto rq-scroll p-5">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Spinner size={24} />
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/30 bg-rq-elevated p-4 text-sm text-red-400">
            {error}
          </div>
        ) : threads.length === 0 ? (
          <EmptyState
            icon={MessageSquareText}
            title="No threads yet"
            hint="Use 'Reply in Thread' on any message to start a focused discussion"
          />
        ) : (
          <div className="max-w-3xl mx-auto space-y-3">
            {threads.map(({ parent, conversation }) => {
              const pid = String(parent?.id || parent?.Id || "");
              const convIcon =
                conversation?.type === "channel" ? (
                  <Hash size={12} />
                ) : conversation?.type === "group" ? (
                  <Users size={12} />
                ) : (
                  <MessageCircle size={12} />
                );

              return (
                <button
                  type="button"
                  key={pid}
                  onClick={() => onOpenThread?.({ parent, conversation })}
                  className="w-full text-left rounded-xl border border-rq-line bg-rq-elevated hover:bg-rq-hover p-4 transition"
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rq-accent">
                      {convIcon}
                      <span>{conversation?.name || "Conversation"}</span>
                    </span>
                    <span className="text-[11px] text-rq-faint">
                      {formatShort(parent?.lastReplyAt || parent?.date)}
                    </span>
                  </div>
                  <div className="flex items-start gap-3">
                    <Avatar
                      src={parent?.sender?.profilePicture}
                      name={parent?.sender?.username || "User"}
                      size={32}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-rq-text">
                        {parent?.sender?.username || "User"}
                      </p>
                      <p className="text-sm text-rq-muted truncate mt-0.5">
                        {String(parent?.message || "").startsWith("http")
                          ? parent?.messageDetails?.fileName || "Attachment"
                          : parent?.message}
                      </p>
                      <div className="mt-2 flex items-center gap-2 text-xs text-rq-accent font-medium">
                        <MessageSquareText size={13} />
                        <span>
                          {parent?.replyCount || 0}{" "}
                          {parent?.replyCount === 1 ? "reply" : "replies"}
                        </span>
                        {parent?.lastReplySenderName && (
                          <span className="text-rq-faint font-normal">
                            · Last reply by {parent.lastReplySenderName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}

            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchThreads(page + 1, true)}
                  className="text-xs font-medium text-rq-accent hover:underline px-4 py-2 rounded-lg bg-rq-elevated border border-rq-line"
                >
                  {loadingMore ? "Loading..." : "Load more threads"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
