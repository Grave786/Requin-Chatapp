import React, { useState, useEffect, useRef, Suspense } from "react";
import {
  FileText,
  Clock,
  Check,
  CheckCheck,
  AlertCircle,
  MessageSquareText,
  Bookmark,
  Reply,
  SmilePlus,
  Plus,
  Trash2,
  CheckSquare,
  MoreVertical,
} from "lucide-react";
import lazyWithRetry from "../../utilis/lazyWithRetry";
import { DownloadProgressButton, openInlineFile } from "../../utilis/downloadFile";
import { renderRichText, stripRichText } from "../../utilis/richText";
import ReadableBytes from "../../utilis/ReadableBytes";
import { Avatar, AudioPlayer, SkeletonBox, Spinner } from "../ui";
import { isResolvableProfile, openUserProfile } from "../../api/chatUsers";
import { CallMessageCard } from "./CallMessageCard";
import { FeedbackMessage } from "../FeedbackMessage";

const EmojiPicker = lazyWithRetry(() => import("emoji-picker-react"));
const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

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

function escapeRegExp(str) {
  return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedText(value, query, isCurrent) {
  const raw = String(value || "");
  const q = String(query || "").trim();
  if (!raw || q.length < 2) return raw;
  const re = new RegExp(`(${escapeRegExp(q)})`, "ig");
  const parts = raw.split(re);
  if (parts.length <= 1) return raw;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className={
          isCurrent
            ? "rounded px-0.5 bg-amber-400 text-slate-950 font-semibold ring-1 ring-amber-600"
            : "rounded px-0.5 bg-amber-200 text-slate-900"
        }
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function MessageRowInner({
  message,
  showHeader = true,
  isLastInCluster = true,
  senderName,
  senderAvatar,
  formattedTime,
  isDm = false,
  isLastRead = false,
  isSaved = false,
  isHighlighted = false,
  searchQuery = "",
  isCurrentSearchMatch = false,
  selectMode = false,
  isSelected = false,
  onEnterSelectMode,
  onToggleSelect,
  currentUserId = "",
  activePopoverId = null,
  onTogglePopover,
  onReplyQuote,
  onJumpToReply,
  onReact,
  onDeleteRequest,
  onRetrySend,
  onDiscardFailed,
  onCallAgain,
  onOpenThread,
  onToggleSave,
}) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [showStatusInfo, setShowStatusInfo] = useState(false);
  const [showFullEmoji, setShowFullEmoji] = useState(false);
  const [detectedSize, setDetectedSize] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [menuFlipUp, setMenuFlipUp] = useState(false);

  const pickerRef = useRef(null);
  const reactBtnRef = useRef(null);
  const menuRef = useRef(null);
  const moreBtnRef = useRef(null);
  const longPressTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const isSelf = Boolean(message?.fromSelf);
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
  const isOtherFile =
    isUrl &&
    !isImage &&
    !isPdf &&
    !isAudio &&
    Boolean(message?.messageDetails?.fileName || message?.messageDetails?.files?.name);

  const isCallCard =
    message?.messageType === "call" ||
    Boolean(message?.call?.kind) ||
    (!message?.messageType &&
      (text === "Voice Call" || text === "Video Call"));

  const isFeedbackCard =
    message?.messageType === "feedback" ||
    Boolean(message?.feedback?.category);

  const isDeletedForEveryone = Boolean(
    message?.isDeletedForEveryone || message?.isDeleted
  );

  const hasVisibleText =
    String(text || "").replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length > 0;
  const shouldRender =
    isCallCard || isFeedbackCard || isUrl || hasVisibleText || isDeletedForEveryone;

  const msgId = String(message?.id || message?.Id || message?._id || "");
  const isReactionOpen = Boolean(shouldRender && msgId && activePopoverId === msgId);
  const menuPopoverId = msgId ? `menu:${msgId}` : "";
  const isMenuOpen = Boolean(shouldRender && menuPopoverId && activePopoverId === menuPopoverId);

  useEffect(() => {
    if (!isReactionOpen) {
      setShowFullEmoji(false);
      return;
    }
    const handleOutside = (e) => {
      if (
        pickerRef.current?.contains(e.target) ||
        reactBtnRef.current?.contains(e.target)
      ) {
        return;
      }
      onTogglePopover?.(null);
    };
    const handleKey = (e) => {
      if (e.key === "Escape") onTogglePopover?.(null);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isReactionOpen, onTogglePopover]);

  useEffect(() => {
    if (!isMenuOpen) {
      setMenuFlipUp(false);
      return;
    }
    const btnEl = moreBtnRef.current;
    if (btnEl && typeof window !== "undefined") {
      const rect = btnEl.getBoundingClientRect();
      setMenuFlipUp(rect.bottom + 180 > window.innerHeight - 80);
    }
    const focusTimer = setTimeout(() => {
      const firstItem = menuRef.current?.querySelector?.('[role="menuitem"]');
      firstItem?.focus?.();
    }, 0);
    const handleOutside = (e) => {
      if (
        menuRef.current?.contains(e.target) ||
        moreBtnRef.current?.contains(e.target)
      ) {
        return;
      }
      onTogglePopover?.(null);
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onTogglePopover?.(null);
        moreBtnRef.current?.focus?.();
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isMenuOpen, onTogglePopover]);

  const groupedReactions = React.useMemo(() => {
    const raw = Array.isArray(message?.reactions) ? message.reactions : [];
    const map = new Map();
    for (const r of raw) {
      if (!r?.emoji) continue;
      if (!map.has(r.emoji)) {
        map.set(r.emoji, { emoji: r.emoji, count: 0, reactedByMe: false, users: [] });
      }
      const entry = map.get(r.emoji);
      entry.count += 1;
      if (currentUserId && String(r.userId) === String(currentUserId)) {
        entry.reactedByMe = true;
      }
      if (r.userName) entry.users.push(r.userName);
    }
    return Array.from(map.values());
  }, [message?.reactions, currentUserId]);

  if (!shouldRender) {
    return null;
  }

  const fileName =
    message?.messageDetails?.fileName ||
    message?.messageDetails?.files?.name ||
    (isPdf ? "PDF Document" : "File");
  const metaFileSize =
    Number(
      message?.messageDetails?.fileSize ||
        message?.messageDetails?.files?.size ||
        0
    ) || detectedSize;
  const fileExtLabel = (() => {
    const m = String(fileName).match(/\.([a-z0-9]+)$/i);
    return m ? m[1].toUpperCase() : isPdf ? "PDF" : "FILE";
  })();

  const fileCaption =
    isImage || isPdf || isOtherFile
      ? String(message?.messageDetails?.caption || "").trim()
      : "";

  const renderCaptionBlock = () => {
    if (!fileCaption) return null;
    return (
      <p
        style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}
        className="mt-1.5 text-[14px] leading-relaxed whitespace-pre-wrap text-rq-text"
      >
        {renderRichText(fileCaption, (segment) =>
          renderHighlightedText(segment, searchQuery, isCurrentSearchMatch)
        )}
      </p>
    );
  };

  const renderBody = () => {
    if (isImage) {
      return (
        <div>
          <div className="group/img relative inline-block">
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
              className={`max-w-full sm:max-w-xs max-h-72 rounded-lg object-cover border border-rq-line cursor-pointer transition-opacity duration-200 ${
                imgLoaded ? "opacity-100" : "opacity-0 absolute inset-0"
              }`}
            />
            {imgLoaded && !imgError && (
              <div className="opacity-0 group-hover/img:opacity-100 focus-within:opacity-100 absolute top-2 right-2 transition">
                <DownloadProgressButton
                  messageId={msgId}
                  url={text}
                  fileName={fileName || "image.jpg"}
                  fileSize={metaFileSize}
                  onKnownSize={setDetectedSize}
                  compact
                />
              </div>
            )}
            {imgError && (
              <div className="px-3 py-2 rounded-lg border border-rq-line bg-rq-panel text-xs text-rq-muted">
                Image unavailable
              </div>
            )}
          </div>
          {renderCaptionBlock()}
        </div>
      );
    }

    if (isPdf || isOtherFile) {
      const isExecutableRisk = /\.(exe|bat|cmd|msi|scr|apk|jar|js|vbs|ps1)$/i.test(
        String(fileName || "")
      );
      return (
        <div className="inline-flex flex-col gap-1.5 rounded-xl border border-rq-line bg-rq-panel px-3 py-2 max-w-full">
          <div className="flex items-center gap-3 max-w-full">
            <div
              onClick={() => openInlineFile(msgId, text, fileName)}
              className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer hover:opacity-85 transition"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rq-accent-soft text-rq-accent">
                <FileText size={18} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-rq-text truncate">
                  {renderHighlightedText(fileName, searchQuery, isCurrentSearchMatch)}
                </p>
                <p className="text-[11px] font-medium text-rq-muted truncate">
                  {fileExtLabel}
                  {metaFileSize > 0 ? ` · ${ReadableBytes(metaFileSize)}` : ""}
                </p>
              </div>
            </div>
            <DownloadProgressButton
              messageId={msgId}
              url={text}
              fileName={fileName}
              fileSize={metaFileSize}
              onKnownSize={setDetectedSize}
            />
          </div>
          {isExecutableRisk && (
            <p className="text-[11px] text-amber-500 leading-snug">
              This file type can harm your computer. Only open it if you trust the sender.
            </p>
          )}
          {renderCaptionBlock()}
        </div>
      );
    }

    if (isAudio) {
      return (
        <div className="min-w-[210px] max-w-full">
          <AudioPlayer src={text} />
        </div>
      );
    }

    const isLongText =
      !isImage &&
      !isPdf &&
      !isOtherFile &&
      !isAudio &&
      !isCallCard &&
      (String(text || "").split(/\r?\n/).length > 14 || String(text || "").length > 900);

    return (
      <div>
        <p
          style={{ overflowWrap: "anywhere", wordBreak: "break-word" }}
          className={`text-[14.5px] leading-relaxed whitespace-pre-wrap text-rq-text ${
            isLongText && !isExpanded ? "line-clamp-[14]" : ""
          }`}
        >
          {renderRichText(text, (segment) =>
            renderHighlightedText(segment, searchQuery, isCurrentSearchMatch)
          )}
        </p>
        {isLongText && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsExpanded((prev) => !prev);
            }}
            className="mt-1 text-xs font-medium text-rq-accent hover:underline"
          >
            {isExpanded ? "Show less" : "Read more"}
          </button>
        )}
      </div>
    );
  };

  const showDmTicks = Boolean(isDm && isSelf);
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
          className="text-rq-muted shrink-0"
          aria-label="Sending"
          title="Sending..."
        />
      );
    }
    if (message?.status === "failed") {
      return (
        <span className="inline-flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onRetrySend?.(message)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-red-500 hover:underline shrink-0"
            title="Message failed. Click to retry"
          >
            <AlertCircle size={12} />
            <span>Retry</span>
          </button>
          {onDiscardFailed && (
            <button
              type="button"
              onClick={() => onDiscardFailed(message)}
              className="text-[11px] font-medium text-rq-muted hover:text-rq-text hover:underline shrink-0"
              title="Discard failed message"
            >
              Discard
            </button>
          )}
        </span>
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
          className="inline-flex items-center text-rq-muted shrink-0 focus:outline-none"
        >
          <CheckCheck size={14} />
        </button>
      );
    }
    return (
      <span title="Sent" aria-label="Sent" className="inline-flex items-center text-rq-muted shrink-0">
        <Check size={13} />
      </span>
    );
  };

  const isSelectable = !isDeletedForEveryone && Boolean(msgId) && !msgId.startsWith("temp-");

  const handleTouchStart = () => {
    if (selectMode || !isSelectable || !onEnterSelectMode) return;
    longPressTimerRef.current = setTimeout(() => {
      onEnterSelectMode(message);
    }, 500);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const canInteract =
    !selectMode &&
    Boolean(msgId) &&
    !msgId.startsWith("temp-") &&
    message?.status !== "sending" &&
    message?.status !== "failed";
  const replyCount = Number(message?.replyCount || 0);

  const isDark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");

  const handleSelectReaction = (emoji) => {
    onReact?.(message, emoji);
    onTogglePopover?.(null);
  };

  const hasMoreItems = Boolean(
    (!isDeletedForEveryone && !isCallCard && (onOpenThread || onToggleSave)) ||
      (isSelectable && onEnterSelectMode) ||
      onDeleteRequest
  );

  const hasUpperMenuItems = Boolean(
    (!isDeletedForEveryone && !isCallCard && (onOpenThread || onToggleSave)) ||
      (isSelectable && onEnterSelectMode)
  );

  const handleMenuKeyDown = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = Array.from(
      menuRef.current?.querySelectorAll?.('[role="menuitem"]') || []
    );
    if (items.length === 0) return;
    e.preventDefault();
    const idx = items.indexOf(document.activeElement);
    const nextIdx =
      e.key === "ArrowDown"
        ? (idx + 1) % items.length
        : (idx - 1 + items.length) % items.length;
    items[nextIdx]?.focus?.();
  };

  const hoverToolbar = canInteract && (
    <div
      className={`opacity-0 group-hover:opacity-100 focus-within:opacity-100 ${
        isReactionOpen || isMenuOpen ? "opacity-100 z-30" : "z-20"
      } absolute top-1 flex items-center gap-0.5 rounded-lg border border-rq-line bg-rq-panel px-1 py-0.5 shadow-sm transition ${
        isSelf ? "right-full mr-1.5" : "left-full ml-1.5"
      }`}
    >
      {!isDeletedForEveryone && onReact && (
        <span ref={reactBtnRef} className="inline-flex">
          <button
            type="button"
            onClick={() => onTogglePopover?.(isReactionOpen ? null : msgId)}
            className="inline-flex items-center rounded px-1.5 py-1 text-[11px] font-medium text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
            title="React"
            aria-label="React to message"
          >
            <SmilePlus size={14} />
          </button>
        </span>
      )}
      {!isDeletedForEveryone && onReplyQuote && (
        <button
          type="button"
          onClick={() => onReplyQuote(message, senderName)}
          className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium text-rq-muted hover:text-rq-text hover:bg-rq-hover transition whitespace-nowrap"
          title="Reply"
        >
          <Reply size={13} />
          <span className="hidden md:inline">Reply</span>
        </button>
      )}
      {hasMoreItems && (
        <div className="relative inline-flex">
          <button
            ref={moreBtnRef}
            type="button"
            onClick={() =>
              onTogglePopover?.(isMenuOpen ? null : menuPopoverId)
            }
            className={`inline-flex items-center rounded px-1.5 py-1 text-[11px] font-medium hover:bg-rq-hover transition ${
              isMenuOpen
                ? "text-rq-accent bg-rq-hover"
                : "text-rq-muted hover:text-rq-text"
            }`}
            title="More actions"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
          >
            <MoreVertical size={13} />
          </button>

          {isMenuOpen && (
            <div
              ref={menuRef}
              role="menu"
              onKeyDown={handleMenuKeyDown}
              className={`absolute ${
                menuFlipUp ? "bottom-full mb-1.5" : "top-full mt-1.5"
              } ${
                isSelf ? "right-0" : "left-0"
              } z-40 w-40 rounded-xl border border-rq-line bg-rq-panel py-1 shadow-xl rq-fade-in`}
            >
              {!isDeletedForEveryone && !isCallCard && onOpenThread && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onTogglePopover?.(null);
                    onOpenThread(message);
                  }}
                  className="w-full px-3 py-1.5 text-left text-xs font-medium text-rq-text hover:bg-rq-hover focus:bg-rq-hover focus:outline-none flex items-center gap-2 transition"
                >
                  <MessageSquareText size={13} className="text-rq-muted shrink-0" />
                  <span>Thread</span>
                </button>
              )}
              {!isDeletedForEveryone && !isCallCard && onToggleSave && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onTogglePopover?.(null);
                    onToggleSave(message, !isSaved);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs font-medium hover:bg-rq-hover focus:bg-rq-hover focus:outline-none flex items-center gap-2 transition ${
                    isSaved ? "text-rq-accent" : "text-rq-text"
                  }`}
                >
                  <Bookmark
                    size={13}
                    fill={isSaved ? "currentColor" : "none"}
                    className={isSaved ? "text-rq-accent shrink-0" : "text-rq-muted shrink-0"}
                  />
                  <span>{isSaved ? "Unsave" : "Save"}</span>
                </button>
              )}
              {isSelectable && onEnterSelectMode && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onTogglePopover?.(null);
                    onEnterSelectMode(message);
                  }}
                  className="w-full px-3 py-1.5 text-left text-xs font-medium text-rq-text hover:bg-rq-hover focus:bg-rq-hover focus:outline-none flex items-center gap-2 transition"
                >
                  <CheckSquare size={13} className="text-rq-muted shrink-0" />
                  <span>Select</span>
                </button>
              )}
              {onDeleteRequest && hasUpperMenuItems && (
                <div className="my-1 border-t border-rq-line" />
              )}
              {onDeleteRequest && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onTogglePopover?.(null);
                    onDeleteRequest(message);
                  }}
                  className="w-full px-3 py-1.5 text-left text-xs font-medium text-red-500 hover:bg-rq-hover focus:bg-rq-hover focus:outline-none flex items-center gap-2 transition"
                >
                  <Trash2 size={13} className="shrink-0" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const quotedReply = message?.replyTo && message.replyTo.messageId && (
    <button
      type="button"
      onClick={() => onJumpToReply?.(message.replyTo.messageId)}
      className="mb-1.5 w-full text-left rounded-lg bg-rq-panel border border-rq-line border-l-4 border-l-rq-accent px-2.5 py-1.5 flex items-center gap-2 hover:bg-rq-hover transition"
    >
      {message.replyTo.type === "image" && message.replyTo.thumbnailUrl && (
        <img
          src={message.replyTo.thumbnailUrl}
          alt=""
          className="h-8 w-8 rounded object-cover shrink-0 border border-rq-line"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold text-rq-accent truncate">
          {message.replyTo.senderName || "Unknown member"}
        </p>
        <p className="text-xs text-rq-muted truncate">
          {message.replyTo.type === "deleted"
            ? "Message deleted"
            : stripRichText(
                String(message.replyTo.snippet || "Message").split(/\r?\n/)[0]
              )}
        </p>
      </div>
    </button>
  );

  return (
    <div
      id={msgId ? `msg-${msgId}` : undefined}
      onClick={(e) => {
        if (selectMode && isSelectable) {
          e.preventDefault();
          e.stopPropagation();
          onToggleSelect?.(message, e.shiftKey);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={cancelLongPress}
      onTouchMove={cancelLongPress}
      className={`flex items-center gap-2 ${isSelf ? "justify-end" : "justify-start"} ${
        showHeader ? "mt-2.5" : "mt-0.5"
      } ${
        selectMode && isSelectable ? "cursor-pointer select-none" : ""
      } ${
        isSelected
          ? "rounded-xl bg-rq-accent-soft py-1 px-1.5"
          : isHighlighted
          ? "rounded-xl bg-rq-elevated ring-1 ring-rq-accent py-1 px-1"
          : ""
      }`}
    >
      {selectMode && (
        <div className="shrink-0 flex items-center justify-center w-6">
          {isSelectable ? (
            <span
              role="checkbox"
              aria-checked={isSelected}
              className={`h-5 w-5 rounded-full border flex items-center justify-center transition ${
                isSelected
                  ? "bg-rq-accent border-rq-accent text-white"
                  : "border-rq-muted bg-rq-panel"
              }`}
            >
              {isSelected && <Check size={12} strokeWidth={3} />}
            </span>
          ) : (
            <span className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
      )}
      <div
        className={`flex items-end gap-2 min-w-0 ${
          isFeedbackCard ? "max-w-[80%]" : "max-w-[80%] sm:max-w-[65%]"
        } ${
          isSelf ? "flex-row-reverse" : "flex-row"
        }`}
      >
        <div className="w-8 shrink-0 flex justify-center">
          {isLastInCluster ? (
            (() => {
              const senderId = isSelf
                ? currentUserId
                : message?.sender?.id ||
                  message?.sender?._id ||
                  (typeof message?.sender === "string" &&
                  /^[0-9a-fA-F]{24}$/.test(message.sender)
                    ? message.sender
                    : "");
              const canOpen = isResolvableProfile(senderId, senderName);
              const handleProfileOpen = (e) => {
                e?.stopPropagation?.();
                openUserProfile({
                  id: senderId,
                  name: senderName,
                  avatar: senderAvatar ?? message?.sender?.profilePicture,
                });
              };
              if (!canOpen) {
                return (
                  <Avatar
                    src={senderAvatar ?? message?.sender?.profilePicture}
                    name={senderName || "Unknown"}
                    size={32}
                    className="border border-rq-line"
                  />
                );
              }
              return (
                <button
                  type="button"
                  onClick={handleProfileOpen}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleProfileOpen(e);
                    }
                  }}
                  aria-label={`View profile of ${senderName}`}
                  className="rounded-full cursor-pointer hover:ring-2 hover:ring-rq-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent transition"
                >
                  <Avatar
                    src={senderAvatar ?? message?.sender?.profilePicture}
                    name={senderName || "Unknown"}
                    size={32}
                    className="border border-rq-line"
                  />
                </button>
              );
            })()
          ) : (
            <div className="w-8 h-8 shrink-0" aria-hidden="true" />
          )}
        </div>

        <div className={`flex flex-col min-w-0 max-w-full ${isSelf ? "items-end" : "items-start"}`}>
          <div className="group relative min-w-0 max-w-full">
            {hoverToolbar}

            {isReactionOpen && (
              <div
                ref={pickerRef}
                className={`absolute bottom-full mb-1.5 z-30 ${
                  isSelf ? "right-0" : "left-0"
                }`}
              >
                <div className="inline-flex items-center gap-1 rounded-full border border-rq-line bg-rq-panel px-2 py-1 shadow-lg">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleSelectReaction(emoji)}
                      className="h-7 w-7 rounded-full hover:bg-rq-hover flex items-center justify-center text-base transition"
                    >
                      {emoji}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowFullEmoji((prev) => !prev)}
                    className="h-7 w-7 rounded-full hover:bg-rq-hover flex items-center justify-center text-rq-muted hover:text-rq-text transition"
                    title="More emojis"
                    aria-label="More emojis"
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {showFullEmoji && (
                  <div className="mt-1.5 rounded-xl overflow-hidden shadow-xl border border-rq-line">
                    <Suspense fallback={<div className="p-3 bg-rq-panel"><Spinner size={16} /></div>}>
                      <EmojiPicker
                        onEmojiClick={(ev) => handleSelectReaction(ev.emoji)}
                        theme={isDark ? "dark" : "light"}
                        height={320}
                        width={290}
                      />
                    </Suspense>
                  </div>
                )}
              </div>
            )}

            {isCallCard && !isDeletedForEveryone ? (
              <CallMessageCard
                message={message}
                formattedTime={formattedTime}
                ticksSlot={renderDmStatusTick()}
                onCallAgain={onCallAgain}
              />
            ) : isFeedbackCard && !isDeletedForEveryone ? (
              <FeedbackMessage
                message={message}
                senderName={senderName}
                isSelf={isSelf}
                isDm={isDm}
                showHeader={showHeader}
                formattedTime={formattedTime}
                ticksSlot={renderDmStatusTick()}
                quotedReply={quotedReply}
                searchQuery={searchQuery}
                isCurrentSearchMatch={isCurrentSearchMatch}
                renderHighlightedText={renderHighlightedText}
              />
            ) : (
              <div
                className={`min-w-0 max-w-full px-3 py-2 rounded-2xl shadow-sm ${
                  isSelf
                    ? "bg-rq-accent-soft text-rq-text rounded-br-sm"
                    : "bg-rq-elevated text-rq-text border border-rq-line rounded-bl-sm"
                }`}
              >
                {!isDm && !isSelf && showHeader && (
                  (() => {
                    const senderId =
                      message?.sender?.id ||
                      message?.sender?._id ||
                      (typeof message?.sender === "string" &&
                      /^[0-9a-fA-F]{24}$/.test(message.sender)
                        ? message.sender
                        : "");
                    const canOpen = isResolvableProfile(senderId, senderName);
                    if (!canOpen) {
                      return (
                        <p className="text-xs font-semibold text-rq-accent mb-0.5 truncate">
                          {senderName}
                        </p>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openUserProfile({
                            id: senderId,
                            name: senderName,
                            avatar: senderAvatar ?? message?.sender?.profilePicture,
                          });
                        }}
                        aria-label={`View profile of ${senderName}`}
                        className="block text-left text-xs font-semibold text-rq-accent mb-0.5 truncate cursor-pointer hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent rounded"
                      >
                        {senderName}
                      </button>
                    );
                  })()
                )}

                {isDeletedForEveryone ? (
                  <p className="text-sm italic text-rq-muted">
                    {isSelf ? "You deleted this message" : "This message was deleted"}
                  </p>
                ) : (
                  <>
                    {quotedReply}
                    {renderBody()}
                  </>
                )}

                <div className="mt-1 flex items-center justify-end gap-1 select-none">
                  <span className="text-[10.5px] leading-none text-rq-muted">
                    {formattedTime}
                  </span>
                  {!isDeletedForEveryone && renderDmStatusTick()}
                </div>
              </div>
            )}
          </div>

          {!isDeletedForEveryone && groupedReactions.length > 0 && (
            <div className={`mt-1 flex flex-wrap gap-1 ${isSelf ? "justify-end" : "justify-start"}`}>
              {groupedReactions.map((r) => (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onReact?.(message, r.emoji)}
                  title={r.users.length > 0 ? r.users.join(", ") : r.emoji}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${
                    r.reactedByMe
                      ? "border-rq-accent bg-rq-accent-soft text-rq-accent font-medium"
                      : "border-rq-line bg-rq-elevated text-rq-text hover:bg-rq-hover"
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="text-[11px]">{r.count}</span>
                </button>
              ))}
            </div>
          )}

          {showStatusInfo && statusTooltip && (
            <p className={`mt-0.5 text-[11px] text-rq-muted ${isSelf ? "text-right" : "text-left"}`}>
              {statusTooltip}
            </p>
          )}

          {isLastRead && message?.readAt && (
            <p className="mt-0.5 text-[11px] text-rq-muted text-right">
              Seen at {formatShortTime(message.readAt)}
            </p>
          )}

          {replyCount > 0 && onOpenThread && (
            <button
              type="button"
              onClick={() => onOpenThread(message)}
              className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-rq-line bg-rq-elevated hover:bg-rq-hover px-2.5 py-0.5 text-xs transition"
            >
              <MessageSquareText size={12} className="text-rq-accent shrink-0" />
              <span className="font-medium text-rq-accent">
                {replyCount} {replyCount === 1 ? "reply" : "replies"}
              </span>
              {message?.lastReplySenderName && (
                <span className="text-rq-muted truncate max-w-[140px]">
                  · {message.lastReplySenderName}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export const MessageRow = React.memo(MessageRowInner);
