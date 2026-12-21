import React, { useEffect, useMemo, useRef, useState, useCallback } from "react";
import axios from "axios";
import format from "date-fns/format";
import {
  Search,
  X,
  ChevronUp,
  ChevronDown,
  FileText,
  Link2,
  Loader2,
  RotateCcw,
  CornerDownRight,
} from "lucide-react";
import { searchMessagesRoute } from "../../utilis/APIRoutes";
import { Avatar } from "../ui";

const TYPE_FILTERS = [
  { id: "all", label: "All" },
  { id: "files", label: "Files", icon: FileText },
  { id: "links", label: "Links", icon: Link2 },
];

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedSnippet(text, query) {
  const raw = String(text || "");
  const q = String(query || "").trim();
  if (!raw || q.length < 2) return raw;
  const re = new RegExp(`(${escapeRegExp(q)})`, "ig");
  const parts = raw.split(re);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="rounded px-0.5 bg-amber-300 text-slate-900 font-medium"
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

export function ChatSearchBar({
  open,
  onClose,
  conversationType,
  conversationId,
  participants = [],
  currentUserId,
  onJumpToMessage,
  activeHitId = null,
  onSearchQueryChange,
}) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [fromFilter, setFromFilter] = useState("");
  const [results, setResults] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      setQuery("");
      setTypeFilter("all");
      setFromFilter("");
      setResults([]);
      setActiveIndex(-1);
      setError("");
      setHasSearched(false);
      onSearchQueryChange?.("");
    }
  }, [open, onSearchQueryChange]);

  useEffect(() => {
    onSearchQueryChange?.(query.trim().length >= 2 ? query.trim() : "");
  }, [query, onSearchQueryChange]);

  const senderOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const p of participants || []) {
      const id = String(p?.id || p?.userId?._id || p?.userId || p?._id || "");
      const name = p?.username || p?.userId?.username || p?.name || "";
      if (!id || !name || seen.has(id)) continue;
      if (currentUserId && id === String(currentUserId)) continue;
      seen.add(id);
      list.push({ id, name });
    }
    return list;
  }, [participants, currentUserId]);

  const trimmedQuery = query.trim();
  const canSearch =
    trimmedQuery.length >= 2 || typeFilter !== "all" || Boolean(fromFilter);

  useEffect(() => {
    if (!open || !conversationType || !conversationId) return;

    if (!canSearch) {
      if (abortRef.current) abortRef.current.abort();
      setResults([]);
      setActiveIndex(-1);
      setIsLoading(false);
      setError("");
      setHasSearched(false);
      return;
    }

    const timer = setTimeout(async () => {
      if (abortRef.current) abortRef.current.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError("");

      try {
        const res = await axios.get(searchMessagesRoute, {
          params: {
            conversationType,
            conversationId,
            q: trimmedQuery,
            type: typeFilter,
            ...(fromFilter ? { from: fromFilter } : {}),
            limit: 20,
          },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const hits = Array.isArray(res.data?.data) ? res.data.data : [];
        setResults(hits);
        setHasSearched(true);
        if (hits.length > 0) {
          setActiveIndex(0);
          onJumpToMessage?.(hits[0]);
        } else {
          setActiveIndex(-1);
        }
      } catch (err) {
        if (err?.name === "CanceledError" || err?.code === "ERR_CANCELED") return;
        setError(err?.response?.data?.msg || "Search failed. Please try again.");
        setResults([]);
        setActiveIndex(-1);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [
    open,
    conversationType,
    conversationId,
    trimmedQuery,
    typeFilter,
    fromFilter,
    canSearch,
    retryTick,
  ]);

  const stepMatch = useCallback(
    (delta) => {
      if (!results.length) return;
      const nextIdx =
        activeIndex < 0
          ? 0
          : (activeIndex + delta + results.length) % results.length;
      setActiveIndex(nextIdx);
      onJumpToMessage?.(results[nextIdx]);
    },
    [results, activeIndex, onJumpToMessage]
  );

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose?.();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      stepMatch(e.shiftKey ? -1 : 1);
    }
  };

  if (!open) return null;

  const counterText =
    results.length > 0 && activeIndex >= 0
      ? `${activeIndex + 1} of ${results.length}`
      : hasSearched
      ? "0 of 0"
      : "";

  return (
    <div className="border-b border-rq-line bg-rq-sidebar px-4 py-2.5 shrink-0 z-20">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-rq-muted"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={100}
            placeholder="Search in conversation..."
            aria-label="Search in conversation"
            className="w-full h-9 pl-9 pr-3 rounded-lg bg-rq-elevated border border-rq-line text-sm text-rq-text placeholder:text-rq-muted focus:outline-none focus:ring-2 focus:ring-rq-accent"
          />
        </div>

        <div className="flex items-center gap-1">
          {counterText && (
            <span className="text-xs text-rq-muted tabular-nums px-1.5">
              {counterText}
            </span>
          )}
          <button
            type="button"
            onClick={() => stepMatch(-1)}
            disabled={results.length === 0}
            aria-label="Previous match"
            title="Previous match (Shift+Enter)"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-rq-muted hover:text-rq-text hover:bg-rq-hover disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <ChevronUp size={16} />
          </button>
          <button
            type="button"
            onClick={() => stepMatch(1)}
            disabled={results.length === 0}
            aria-label="Next match"
            title="Next match (Enter)"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-rq-muted hover:text-rq-text hover:bg-rq-hover disabled:opacity-40 disabled:pointer-events-none transition"
          >
            <ChevronDown size={16} />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            title="Close (Esc)"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {TYPE_FILTERS.map((f) => {
          const active = typeFilter === f.id;
          const Icon = f.icon;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                active
                  ? "bg-rq-accent text-white border-rq-accent"
                  : "bg-rq-elevated text-rq-muted border-rq-line hover:text-rq-text"
              }`}
            >
              {Icon && <Icon size={12} />}
              {f.label}
            </button>
          );
        })}

        <select
          value={fromFilter}
          onChange={(e) => setFromFilter(e.target.value)}
          aria-label="Filter by sender"
          className="h-7 px-2 rounded-full text-xs bg-rq-elevated border border-rq-line text-rq-text focus:outline-none focus:ring-1 focus:ring-rq-accent"
        >
          <option value="">From: Anyone</option>
          {currentUserId && <option value={String(currentUserId)}>From: Me</option>}
          {senderOptions.map((s) => (
            <option key={s.id} value={s.id}>
              From: {s.name}
            </option>
          ))}
        </select>
      </div>

      {trimmedQuery.length === 1 && typeFilter === "all" && !fromFilter && (
        <p className="mt-2 text-xs text-rq-muted">
          Type at least 2 characters to search
        </p>
      )}

      {isLoading && (
        <div className="mt-2 flex items-center gap-2 text-xs text-rq-muted py-1">
          <Loader2 size={14} className="animate-spin text-rq-accent" />
          <span>Searching messages...</span>
        </div>
      )}

      {!isLoading && error && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-rq-line bg-rq-elevated px-3 py-2 text-xs text-red-500">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="inline-flex items-center gap-1 font-medium text-rq-accent hover:underline shrink-0"
          >
            <RotateCcw size={12} />
            Retry
          </button>
        </div>
      )}

      {!isLoading && !error && hasSearched && results.length === 0 && (
        <p className="mt-2 text-xs text-rq-muted py-1">No messages found</p>
      )}

      {!isLoading && !error && results.length > 0 && (
        <div className="mt-2 max-h-56 overflow-y-auto rq-scroll rounded-lg border border-rq-line bg-rq-panel divide-y divide-rq-line">
          {results.map((hit, idx) => {
            const isSelected =
              idx === activeIndex ||
              (activeHitId && String(activeHitId) === String(hit.id));
            return (
              <button
                key={hit.id}
                type="button"
                onClick={() => {
                  setActiveIndex(idx);
                  onJumpToMessage?.(hit);
                }}
                className={`w-full text-left px-3 py-2 flex items-start gap-2.5 transition ${
                  isSelected ? "bg-rq-hover" : "hover:bg-rq-elevated"
                }`}
              >
                <Avatar
                  src={hit.sender?.avatar}
                  name={hit.sender?.name || "User"}
                  size={28}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-rq-text truncate">
                      {hit.sender?.name || "Unknown"}
                    </span>
                    <span className="text-[11px] text-rq-muted shrink-0">
                      {hit.createdAt
                        ? format(new Date(hit.createdAt), "MMM d, h:mm a")
                        : ""}
                    </span>
                  </div>
                  <p className="text-xs text-rq-muted line-clamp-2 mt-0.5 break-words">
                    {hit.parentMessageId && (
                      <span className="inline-flex items-center gap-0.5 text-rq-accent mr-1 font-medium">
                        <CornerDownRight size={11} />
                        Thread:
                      </span>
                    )}
                    {hit.fileName
                      ? renderHighlightedSnippet(hit.fileName, trimmedQuery)
                      : renderHighlightedSnippet(hit.snippet, trimmedQuery)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ChatSearchBar;
