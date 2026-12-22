import React from "react";
import { MessageSquarePlus } from "lucide-react";
import { renderRichText } from "../utilis/richText";

const CATEGORY_META = {
  comments: {
    label: "Comments",
    className:
      "bg-blue-500/15 text-blue-700 border-blue-500/30 dark:text-blue-300 dark:border-blue-400/30",
  },
  bug: {
    label: "Bug",
    className:
      "bg-red-500/15 text-red-700 border-red-500/30 dark:text-red-300 dark:border-red-400/30",
  },
  question: {
    label: "Question",
    className:
      "bg-amber-500/15 text-amber-800 border-amber-500/30 dark:text-amber-300 dark:border-amber-400/30",
  },
};

export function FeedbackMessage({
  message,
  senderName = "",
  isSelf = false,
  isDm = false,
  showHeader = true,
  formattedTime = "",
  ticksSlot = null,
  quotedReply = null,
  searchQuery = "",
  isCurrentSearchMatch = false,
  renderHighlightedText,
}) {
  const categoryKey = String(message?.feedback?.category || "comments").toLowerCase();
  const chip = CATEGORY_META[categoryKey] || CATEGORY_META.comments;
  const text = String(message?.message || "");
  const attachments = Array.isArray(message?.attachments)
    ? message.attachments.filter((a) => a?.url)
    : [];

  return (
    <div className="min-w-[220px] max-w-full rounded-xl border border-rq-line border-l-4 border-l-rq-accent bg-rq-accent-soft px-3.5 py-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="inline-flex items-center gap-1.5 min-w-0">
          <MessageSquarePlus size={14} className="text-rq-accent shrink-0" />
          <span className="text-xs font-semibold text-rq-accent tracking-wide">
            Feedback
          </span>
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none shrink-0 ${chip.className}`}
        >
          {chip.label}
        </span>
      </div>

      {!isDm && !isSelf && showHeader && senderName && (
        <p className="text-xs font-semibold text-rq-accent mb-1 truncate">
          {senderName}
        </p>
      )}

      {quotedReply}

      {text && (
        <p
          style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}
          className="text-[14.5px] leading-relaxed whitespace-pre-wrap text-rq-text"
        >
          {renderRichText(text, (segment) =>
            renderHighlightedText
              ? renderHighlightedText(segment, searchQuery, isCurrentSearchMatch)
              : segment
          )}
        </p>
      )}

      {attachments.length > 0 && (
        <div
          className={`mt-2 grid gap-1.5 ${
            attachments.length === 1
              ? "grid-cols-1 max-w-[240px]"
              : attachments.length === 2
              ? "grid-cols-2 max-w-[280px]"
              : "grid-cols-3 max-w-[300px]"
          }`}
        >
          {attachments.map((att, idx) => (
            <button
              key={`${att.url}-${idx}`}
              type="button"
              onClick={() => window.open(att.url, "_blank", "noopener,noreferrer")}
              title={att.fileName || `Screenshot ${idx + 1}`}
              className="group/thumb relative aspect-square w-full overflow-hidden rounded-lg border border-rq-line bg-rq-panel focus:outline-none focus:ring-2 focus:ring-rq-accent"
            >
              <img
                src={att.url}
                alt={att.fileName || `Feedback attachment ${idx + 1}`}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-150 group-hover/thumb:scale-105"
              />
            </button>
          ))}
        </div>
      )}

      <div className="mt-1.5 flex items-center justify-end gap-1 select-none">
        <span className="text-[10.5px] leading-none text-rq-muted">
          {formattedTime}
        </span>
        {ticksSlot}
      </div>
    </div>
  );
}

export default FeedbackMessage;
