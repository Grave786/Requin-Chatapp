import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { toast } from "react-toastify";
import {
  Menu,
  Bookmark,
  Search,
  Trash2,
  ExternalLink,
  CornerDownRight,
  FileText,
  AlertTriangle,
  Hash,
  Users,
  MessageCircle,
} from "lucide-react";
import { savedItemsRoute } from "../utilis/APIRoutes";
import { renderRichText } from "../utilis/richText";
import { Avatar, IconButton, Spinner, EmptyState, AudioPlayer } from "./ui";
import { isResolvableProfile, openUserProfile } from "../api/chatUsers";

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

export default function SavedItemsView({
  onOpenConversation,
  onSavedIdsChange,
  onOpenSidebar,
}) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchSaved = useCallback(
    async (pageNum = 1, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");

      try {
        const res = await axios.get(savedItemsRoute, {
          params: {
            filter,
            search: debouncedSearch,
            page: pageNum,
            limit: 20,
          },
        });
        if (res.data?.status) {
          const list = Array.isArray(res.data.data) ? res.data.data : [];
          setItems((prev) => (append ? [...prev, ...list] : list));
          setHasMore(Boolean(res.data.hasMore));
          setPage(pageNum);
        }
      } catch {
        setError("Failed to load saved items");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [filter, debouncedSearch]
  );

  useEffect(() => {
    fetchSaved(1, false);
  }, [fetchSaved]);

  const handleRemove = async (messageId) => {
    const prevItems = items;
    setItems((curr) => curr.filter((i) => i.messageId !== messageId));
    onSavedIdsChange?.(messageId, false);
    try {
      await axios.delete(`${savedItemsRoute}/${messageId}`);
      toast.success("Removed from Saved items", { toastId: "saved-remove-ok" });
    } catch {
      setItems(prevItems);
      onSavedIdsChange?.(messageId, true);
      toast.error("Could not remove saved item");
    }
  };

  const renderPreview = (item) => {
    if (item.unavailable) {
      return (
        <div className="mt-1 inline-flex items-center gap-2 rounded-lg border border-rq-line bg-rq-elevated px-3 py-2 text-xs text-rq-muted">
          <AlertTriangle size={14} className="text-amber-500 shrink-0" />
          <span>{item.message}</span>
        </div>
      );
    }
    if (item.attachmentUnavailable) {
      return (
        <div className="mt-1 inline-flex items-center gap-2 rounded-lg border border-rq-line bg-rq-elevated px-3 py-2 text-xs text-rq-muted">
          <AlertTriangle size={14} className="text-amber-500 shrink-0" />
          <span>Attachment is no longer accessible</span>
        </div>
      );
    }
    if (item.kind === "image") {
      return (
        <img
          src={item.message}
          alt="Saved attachment"
          onClick={() => window.open(item.message, "_blank")}
          className="mt-1.5 max-w-[260px] max-h-48 rounded-lg object-cover border border-rq-line cursor-pointer"
        />
      );
    }
    if (item.kind === "audio") {
      return (
        <div className="mt-1.5 max-w-xs">
          <AudioPlayer src={item.message} compact />
        </div>
      );
    }
    if (item.kind === "pdf" || item.kind === "file") {
      const name = item.messageDetails?.fileName || "Attachment";
      return (
        <button
          type="button"
          onClick={() => window.open(item.message, "_blank")}
          className="mt-1.5 inline-flex items-center gap-2.5 rounded-lg border border-rq-line bg-rq-elevated px-3 py-2 hover:bg-rq-hover transition"
        >
          <FileText size={16} className="text-rq-accent shrink-0" />
          <span className="text-xs font-medium text-rq-text truncate max-w-[220px]">
            {name}
          </span>
        </button>
      );
    }
    return (
      <p className="mt-1 text-sm text-rq-text whitespace-pre-wrap break-words leading-relaxed">
        {renderRichText(item.message)}
      </p>
    );
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-rq-panel rq-fade-in">
      <div className="h-16 px-5 flex items-center justify-between gap-3 border-b border-rq-line bg-rq-panel shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenSidebar && (
            <IconButton
              icon={Menu}
              label="Open sidebar"
              onClick={onOpenSidebar}
              className="md:hidden -ml-2"
            />
          )}
          <div className="h-9 w-9 rounded-lg bg-rq-elevated border border-rq-line flex items-center justify-center text-rq-accent shrink-0">
            <Bookmark size={18} />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-rq-text">Saved items</h1>
            <p className="text-xs text-rq-muted truncate">
              Your private bookmarked messages & files
            </p>
          </div>
        </div>
      </div>

      <div className="px-5 py-3 border-b border-rq-line bg-rq-sidebar flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-1.5">
          {[
            { key: "all", label: "All" },
            { key: "messages", label: "Messages" },
            { key: "media", label: "Files & media" },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                filter === tab.key
                  ? "bg-rq-accent text-white"
                  : "bg-rq-elevated text-rq-muted hover:text-rq-text"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-rq-faint"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved items..."
            className="h-9 w-full rounded-lg bg-rq-elevated border border-rq-line pl-8 pr-3 text-xs text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none"
          />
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
        ) : items.length === 0 ? (
          <EmptyState
            icon={Bookmark}
            title="No saved items"
            hint="Bookmark important messages or files using the message menu"
          />
        ) : (
          <div className="max-w-3xl mx-auto space-y-3">
            {items.map((item) => {
              const convIcon =
                item.conversationType === "channel" ? (
                  <Hash size={12} />
                ) : item.conversationType === "group" ? (
                  <Users size={12} />
                ) : (
                  <MessageCircle size={12} />
                );

              return (
                <div
                  key={item._id}
                  className="rounded-xl border border-rq-line bg-rq-elevated p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs text-rq-muted">
                    <span className="inline-flex items-center gap-1.5 font-medium text-rq-accent">
                      {convIcon}
                      <span>{item.conversationName}</span>
                      <span className="text-rq-faint uppercase text-[10px]">
                        · {item.conversationType}
                      </span>
                    </span>
                    <span className="text-[11px] text-rq-faint">
                      Saved {formatShort(item.savedAt)}
                    </span>
                  </div>

                  <div className="flex items-start gap-3">
                    {(() => {
                      const sId = String(item.senderId || "");
                      const sCanOpen = isResolvableProfile(sId, item.senderName);
                      const openSavedSender = (e) => {
                        e?.stopPropagation?.();
                        openUserProfile({
                          id: sId,
                          name: item.senderName,
                          avatar: item.senderAvatar,
                        });
                      };
                      return sCanOpen ? (
                        <button
                          type="button"
                          onClick={openSavedSender}
                          aria-label={`View profile of ${item.senderName}`}
                          className="rounded-full cursor-pointer hover:ring-2 hover:ring-rq-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition shrink-0"
                        >
                          <Avatar
                            src={item.senderAvatar}
                            name={item.senderName || "User"}
                            size={34}
                          />
                        </button>
                      ) : (
                        <Avatar
                          src={item.senderAvatar}
                          name={item.senderName || "User"}
                          size={34}
                        />
                      );
                    })()}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        {isResolvableProfile(item.senderId, item.senderName) ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openUserProfile({
                                id: item.senderId,
                                name: item.senderName,
                                avatar: item.senderAvatar,
                              });
                            }}
                            aria-label={`View profile of ${item.senderName}`}
                            className="text-xs font-semibold text-rq-text cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent rounded"
                          >
                            {item.senderName}
                          </button>
                        ) : (
                          <span className="text-xs font-semibold text-rq-text">
                            {item.senderName}
                          </span>
                        )}
                        <span className="text-[11px] text-rq-faint">
                          {formatShort(item.originalDate)}
                        </span>
                      </div>
                      {renderPreview(item)}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-rq-line flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenConversation?.(item, {})}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rq-elevated hover:bg-rq-hover px-2.5 py-1.5 text-xs font-medium text-rq-text transition"
                      >
                        <ExternalLink size={12} />
                        <span>Open conversation</span>
                      </button>
                      {!item.unavailable && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenConversation?.(item, {
                              jumpToMessageId: item.parentMessageId || item.messageId,
                              threadParentId: item.parentMessageId || null,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-rq-elevated hover:bg-rq-hover px-2.5 py-1.5 text-xs font-medium text-rq-accent transition"
                        >
                          <CornerDownRight size={12} />
                          <span>Jump to message</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemove(item.messageId)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rq-muted hover:text-red-500 hover:bg-rq-elevated transition"
                    >
                      <Trash2 size={12} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {hasMore && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => fetchSaved(page + 1, true)}
                  className="text-xs font-medium text-rq-accent hover:underline px-4 py-2 rounded-lg bg-rq-elevated border border-rq-line"
                >
                  {loadingMore ? "Loading..." : "Load more"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
