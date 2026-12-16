import React, { useState } from "react";
import { FileText, Clock, Check, CheckCheck, AlertCircle, MessageSquareText, Bookmark } from "lucide-react";
import { Avatar, AudioPlayer, SkeletonBox } from "../ui";
import { CallMessageCard } from "./CallMessageCard";

function formatShortTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function MessageRowInner({
  message,
  showHeader = true,
  senderName,
  senderAvatar,
  formattedTime,
  isDm = false,
  isLastRead = false,
  isSaved = false,
  isHighlighted = false,
  onRetrySend,
  onCallAgain,
  onOpenThread,
  onToggleSave,
}) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [showStatusInfo, setShowStatusInfo] = useState(false);

  const text = message?.message || "";
  const isUrl = typeof text === "string" && text.startsWith("http");
  let pathname = "";
  if (isUrl) {
    try {
      pathname = new URL(text).pathname.toLowerCase();
    } catch (e) {
      pathname = text.split("?")[0].split("#")[0].toLowerCase();
    }
  }
  const isImage =
    isUrl &&
    (pathname.endsWith(".jpg") ||
      pathname.endsWith(".png") ||
      pathname.endsWith(".jpeg"));
  const isPdf = isUrl && pathname.endsWith(".pdf");
  const isAudio =
    isUrl &&
    /\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(pathname);

  const isCallCard =
    message?.messageType === "call" ||
    Boolean(message?.call?.kind) ||
    (!message?.messageType &&
      (text === "Voice Call" || text === "Video Call"));

  const pdfName =
    message?.messageDetails?.fileName ||
    message?.messageDetails?.files?.name ||
    "PDF Document";

  const renderBody = () => {
    if (isImage) {
      return (
        <div className="relative mt-1 inline-block">
          {!imgLoaded && !imgError && (
            <SkeletonBox className="w-56 h-40 rounded-lg border border-rq-line" />
          )}
          <img
            src={text}
            alt="File content"
            loading="lazy"
            decoding="async"
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgError(true)}
            onClick={() => window.open(text, "_blank")}
            className={`max-w-sm max-h-72 rounded-lg object-cover border border-rq-line cursor-pointer transition-opacity duration-200 ${
              imgLoaded ? "opacity-100" : "opacity-0 absolute inset-0"
            }`}
          />
          {imgError && (
            <div className="px-3 py-2 rounded-lg border border-rq-line bg-rq-elevated text-xs text-rq-muted">
              Image unavailable
            </div>
          )}
        </div>
      );
    }

    if (isPdf) {
      return (
        <div
          onClick={() => window.open(text, "_blank")}
          className="mt-1 inline-flex items-center gap-3 rounded-xl border border-rq-line bg-rq-elevated px-3.5 py-2.5 cursor-pointer hover:bg-rq-hover transition max-w-sm"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rq-accent-soft text-rq-accent">
            <FileText size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-rq-text truncate">{pdfName}</p>
            <p className="text-[11px] font-medium text-rq-muted">PDF</p>
          </div>
        </div>
      );
    }

    if (isAudio) {
      return (
        <div className="mt-1">
          <AudioPlayer src={text} />
        </div>
      );
    }

    return (
      <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words text-rq-text">
        {text}
      </p>
    );
  };

  const showDmTicks = Boolean(isDm && message?.fromSelf);
  const deliveredLabel = message?.deliveredAt
    ? `Delivered ${formatShortTime(message.deliveredAt)}`
    : "";
  const seenLabel = message?.readAt
    ? `Seen ${formatShortTime(message.readAt)}`
    : "";
  const statusTooltip = [deliveredLabel, seenLabel].filter(Boolean).join(" · ");

  const renderDmStatusTick = () => {
    if (!showDmTicks) return null;
    if (message?.status === "sending") {
      return (
        <Clock
          size={12}
          className="text-rq-faint shrink-0"
          aria-label="Sending"
          title="Sending..."
        />
      );
    }
    if (message?.status === "failed") {
      return (
        <button
          type="button"
          onClick={() => onRetrySend?.(message)}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-red-500 hover:underline shrink-0"
          title="Message failed. Click to retry"
        >
          <AlertCircle size={12} />
          <span>Retry</span>
        </button>
      );
    }
    if (message?.readAt) {
      return (
        <button
          type="button"
          onClick={() => setShowStatusInfo((s) => !s)}
          title={statusTooltip || "Read"}
          aria-label={statusTooltip || "Read"}
          className="inline-flex items-center shrink-0 focus:outline-none"
        >
          <CheckCheck size={14} className="text-[#2563EB] dark:text-[#3B82F6]" />
        </button>
      );
    }
    if (message?.deliveredAt) {
      return (
        <button
          type="button"
          onClick={() => setShowStatusInfo((s) => !s)}
          title={statusTooltip || "Delivered"}
          aria-label={statusTooltip || "Delivered"}
          className="inline-flex items-center text-rq-faint shrink-0 focus:outline-none"
        >
          <CheckCheck size={14} />
        </button>
      );
    }
    return (
      <span title="Sent" aria-label="Sent" className="inline-flex items-center text-rq-faint shrink-0">
        <Check size={13} />
      </span>
    );
  };

  const msgId = String(message?.id || message?.Id || message?._id || "");
  const canInteract =
    Boolean(msgId) &&
    !msgId.startsWith("temp-") &&
    message?.status !== "sending" &&
    message?.status !== "failed" &&
    !isCallCard;
  const replyCount = Number(message?.replyCount || 0);

  return (
    <div
      id={msgId ? `msg-${msgId}` : undefined}
      className={`group relative flex items-start gap-3 px-3 rounded-lg hover:bg-rq-hover transition ${
        isCallCard ? "py-0.5 mt-1" : showHeader ? "py-1 mt-3 pt-1.5" : "py-1 mt-0.5"
      } ${isHighlighted ? "bg-rq-elevated ring-1 ring-rq-accent" : ""}`}
    >
      {canInteract && (onOpenThread || onToggleSave) && (
        <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 absolute right-3 -top-3 z-10 flex items-center gap-0.5 rounded-lg border border-rq-line bg-rq-panel px-1 py-0.5 shadow-sm transition">
          {onOpenThread && (
            <button
              type="button"
              onClick={() => onOpenThread(message)}
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
              title="Reply in thread"
            >
              <MessageSquareText size={13} />
              <span className="hidden sm:inline">Reply in Thread</span>
            </button>
          )}
          {onToggleSave && (
            <button
              type="button"
              onClick={() => onToggleSave(message, !isSaved)}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium hover:bg-rq-hover transition ${
                isSaved ? "text-rq-accent" : "text-rq-muted hover:text-rq-text"
              }`}
              title={isSaved ? "Remove from Saved" : "Save Message"}
            >
              <Bookmark size={13} fill={isSaved ? "currentColor" : "none"} />
              <span className="hidden sm:inline">
                {isSaved ? "Remove from Saved" : "Save Message"}
              </span>
            </button>
          )}
        </div>
      )}
      {showHeader ? (
        <Avatar
          src={senderAvatar ?? message?.sender?.profilePicture}
          name={senderName || "Unknown"}
          size={36}
          className="mt-0.5"
        />
      ) : (
        <div className="w-9 shrink-0 pt-1 text-right">
          <span className="text-[10px] text-rq-faint opacity-0 group-hover:opacity-100 transition">
            {formattedTime}
          </span>
        </div>
      )}

      <div className="min-w-0 flex-1">
        {showHeader && (
          <div className="flex items-baseline gap-2 mb-0.5">
            <span
              className={`text-sm font-semibold ${
                message?.fromSelf ? "text-rq-text dark:text-rq-accent" : "text-rq-text"
              }`}
            >
              {senderName}
            </span>
            <span className="text-xs text-rq-faint">{formattedTime}</span>
            {renderDmStatusTick()}
          </div>
        )}
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            {isCallCard ? (
              <CallMessageCard
                message={message}
                formattedTime={formattedTime}
                ticksSlot={renderDmStatusTick()}
                onCallAgain={onCallAgain}
              />
            ) : (
              renderBody()
            )}
          </div>
          {!showHeader && !isCallCard && renderDmStatusTick()}
        </div>
        {showStatusInfo && statusTooltip && (
          <p className="mt-0.5 text-[11px] text-rq-faint">{statusTooltip}</p>
        )}
        {isLastRead && message?.readAt && (
          <p className="mt-0.5 text-[11px] text-rq-faint">
            Seen at {formatShortTime(message.readAt)}
          </p>
        )}
        {replyCount > 0 && onOpenThread && (
          <button
            type="button"
            onClick={() => onOpenThread(message)}
            className="mt-1.5 inline-flex items-center gap-2 rounded-lg border border-rq-line bg-rq-elevated hover:bg-rq-hover px-2.5 py-1 text-xs transition"
          >
            <MessageSquareText size={13} className="text-rq-accent shrink-0" />
            <span className="font-medium text-rq-accent">
              {replyCount} {replyCount === 1 ? "reply" : "replies"}
            </span>
            {message?.lastReplySenderName && (
              <span className="text-rq-muted truncate max-w-[160px]">
                · {message.lastReplySenderName}
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}

export const MessageRow = React.memo(MessageRowInner);
