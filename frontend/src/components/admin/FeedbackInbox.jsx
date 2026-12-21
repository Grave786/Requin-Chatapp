import React, { useCallback, useEffect, useState } from "react";
import axios from "axios";
import {
  AlertCircle,
  CheckCircle2,
  MessageSquarePlus,
  RotateCcw,
  X,
} from "lucide-react";
import { host } from "../../utilis/APIRoutes";
import { formatISTDateTime } from "../../utilis/istTime";
import { EmptyState, Skeleton, Spinner } from "../ui";

const TYPE_LABELS = {
  comments: "Comments",
  bug: "Bug",
  question: "Question",
};

function FeedbackSkeleton() {
  return (
    <div className="space-y-3 p-5 max-w-4xl mx-auto w-full">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-rq-line bg-rq-elevated p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-4 w-32" />
          </div>
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}

export default function FeedbackInbox() {
  const [items, setItems] = useState([]);
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [updatingId, setUpdatingId] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState("");

  const fetchFeedback = useCallback(
    async (pageNum = 1, append = false) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError("");

      try {
        const res = await axios.get(`${host}/api/feedback/admin`, {
          params: {
            page: pageNum,
            limit: 20,
            ...(typeFilter !== "all" ? { type: typeFilter } : {}),
            ...(statusFilter !== "all" ? { status: statusFilter } : {}),
          },
        });
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        setItems((prev) => (append ? [...prev, ...list] : list));
        setHasMore(Boolean(res.data?.hasMore));
        setPage(pageNum);
      } catch (err) {
        setError(
          err?.response?.data?.msg || "Could not load feedback. Please try again."
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [typeFilter, statusFilter]
  );

  useEffect(() => {
    fetchFeedback(1, false);
  }, [fetchFeedback]);

  const handleToggleStatus = async (item) => {
    if (!item?.id || updatingId) return;
    const nextStatus = item.status === "resolved" ? "new" : "resolved";
    setUpdatingId(item.id);
    try {
      const res = await axios.patch(
        `${host}/api/feedback/admin/${item.id}/status`,
        { status: nextStatus }
      );
      const savedStatus = res.data?.data?.status || nextStatus;
      setItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: savedStatus } : x))
      );
    } catch {
      // keep existing status on error
    } finally {
      setUpdatingId("");
    }
  };

  return (
    <div className="flex flex-1 flex-col min-h-0 bg-rq-panel">
      <div className="px-5 py-3 border-b border-rq-line bg-rq-sidebar flex flex-wrap items-center gap-3 shrink-0">
        <div className="flex items-center gap-1.5">
          {[
            { id: "all", label: "All types" },
            { id: "comments", label: "Comments" },
            { id: "bug", label: "Bug" },
            { id: "question", label: "Question" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeFilter(t.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                typeFilter === t.id
                  ? "bg-rq-accent text-white border-rq-accent"
                  : "bg-rq-elevated text-rq-muted border-rq-line hover:text-rq-text"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by status"
          className="h-8 rounded-lg border border-rq-line bg-rq-elevated px-2.5 text-xs text-rq-text ml-auto"
        >
          <option value="all">Status: All</option>
          <option value="new">Status: New</option>
          <option value="resolved">Status: Resolved</option>
        </select>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto rq-scroll">
        {loading ? (
          <FeedbackSkeleton />
        ) : error ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center gap-3">
            <AlertCircle size={28} className="text-red-500" />
            <p className="text-sm text-rq-text font-medium">{error}</p>
            <button
              type="button"
              onClick={() => fetchFeedback(1, false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rq-accent text-white px-4 py-1.5 text-xs font-medium hover:opacity-90"
            >
              <RotateCcw size={13} />
              <span>Retry</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-12">
            <EmptyState
              icon={MessageSquarePlus}
              title="No feedback found"
              hint="User feedback submissions will appear here"
            />
          </div>
        ) : (
          <div className="max-w-4xl mx-auto p-5 space-y-3">
            {items.map((item) => {
              const isResolved = item.status === "resolved";
              const isUpdating = updatingId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-rq-line bg-rq-elevated p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center rounded-full bg-rq-accent-soft px-2.5 py-0.5 text-xs font-semibold text-rq-accent">
                        {TYPE_LABELS[item.type] || item.type}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium border ${
                          isResolved
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-500"
                        }`}
                      >
                        {isResolved ? "Resolved" : "New"}
                      </span>
                    </div>

                    <span className="text-xs text-rq-muted">
                      {formatISTDateTime(item.createdAt)}
                    </span>
                  </div>

                  <div className="flex items-baseline gap-2">
                    <span className="text-sm font-semibold text-rq-text">
                      {item.sender?.name || "Unknown member"}
                    </span>
                    {item.sender?.role && (
                      <span className="text-xs text-rq-muted">
                        · {item.sender.role}
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-rq-text whitespace-pre-wrap break-words leading-relaxed">
                    {item.message}
                  </p>

                  {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {item.attachments.map((att, idx) =>
                        att.url ? (
                          <button
                            key={`${att.key}-${idx}`}
                            type="button"
                            onClick={() => setLightboxUrl(att.url)}
                            className="h-16 w-16 rounded-lg border border-rq-line overflow-hidden bg-rq-panel hover:opacity-85 transition"
                          >
                            <img
                              src={att.url}
                              alt={att.name || "Attachment"}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        ) : null
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-rq-line flex items-center justify-between gap-2">
                    <span className="text-[11px] text-rq-faint">
                      {item.context?.view ? `Page: ${item.context.view}` : ""}
                    </span>
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => handleToggleStatus(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rq-line bg-rq-panel hover:bg-rq-hover px-3 py-1.5 text-xs font-medium text-rq-text disabled:opacity-50 transition"
                    >
                      {isUpdating ? (
                        <Spinner size={12} />
                      ) : (
                        <CheckCircle2
                          size={13}
                          className={isResolved ? "text-rq-muted" : "text-rq-accent"}
                        />
                      )}
                      <span>{isResolved ? "Reopen" : "Mark resolved"}</span>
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
                  onClick={() => fetchFeedback(page + 1, true)}
                  className="rounded-lg border border-rq-line bg-rq-elevated px-4 py-2 text-xs font-medium text-rq-accent hover:bg-rq-hover disabled:opacity-50"
                >
                  {loadingMore ? "Loading..." : "Load more"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[1400] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl("")}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl("")}
            aria-label="Close image"
            className="absolute top-4 right-4 rounded-full bg-black/60 p-2 text-white hover:bg-black/80"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxUrl}
            alt="Feedback attachment"
            className="max-h-[88vh] max-w-[92vw] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
