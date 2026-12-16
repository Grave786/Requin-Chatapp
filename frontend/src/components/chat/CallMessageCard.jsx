import React from "react";
import {
  Phone,
  Video,
  PhoneMissed,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";

function formatCallDuration(seconds) {
  const total = Number(seconds);
  if (!Number.isFinite(total) || total <= 0) return "";
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
}

export function CallMessageCard({
  message,
  formattedTime,
  ticksSlot,
  onCallAgain,
}) {
  const call = message?.call || null;
  const text = String(message?.message || "");
  const kind =
    call?.kind || (/video/i.test(text) ? "video" : "voice");
  const isVideo = kind === "video";
  const fromSelf = Boolean(message?.fromSelf);
  const status = call?.status || "";

  const isCompleted = status === "completed";
  const isMissed = status === "missed";
  const isDeclined = status === "declined";
  const isCancelled = status === "cancelled";
  const isFailed = status === "failed";

  let secondLine = "";
  let tone = "default"; // default | success | danger | muted | warning

  if (isCompleted) {
    secondLine = formatCallDuration(call?.durationSec) || "Answered";
    tone = "success";
  } else if (isMissed) {
    if (fromSelf) {
      secondLine = "No answer";
      tone = "muted";
    } else {
      secondLine = "Missed call";
      tone = "danger";
    }
  } else if (isCancelled) {
    if (fromSelf) {
      secondLine = "Cancelled";
      tone = "muted";
    } else {
      secondLine = "Missed call";
      tone = "danger";
    }
  } else if (isDeclined) {
    secondLine = "Declined";
    tone = "danger";
  } else if (isFailed) {
    secondLine = "Call failed";
    tone = "warning";
  }

  const isRed = tone === "danger";
  const iconBadgeClass =
    tone === "danger"
      ? "bg-red-500/15 text-red-500"
      : tone === "warning"
      ? "bg-amber-500/15 text-amber-500"
      : tone === "muted"
      ? "bg-rq-panel text-rq-muted border border-rq-line"
      : "bg-rq-accent-soft text-rq-accent";

  const Icon = isRed ? PhoneMissed : isVideo ? Video : Phone;
  const DirectionIcon = fromSelf ? ArrowUpRight : ArrowDownLeft;

  return (
    <div className="mt-0.5 w-[280px] max-w-full rounded-[14px] border border-rq-line bg-rq-elevated px-3.5 py-2.5 flex items-center gap-3">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${iconBadgeClass}`}
      >
        <Icon size={18} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span
            className={`text-sm font-semibold truncate ${
              isRed ? "text-red-500" : "text-rq-text"
            }`}
          >
            {isVideo ? "Video call" : "Voice call"}
          </span>
          <DirectionIcon
            size={13}
            className={isRed ? "text-red-500 shrink-0" : "text-rq-muted shrink-0"}
            aria-hidden="true"
          />
        </div>

        <div className="flex items-center justify-between gap-2 mt-0.5">
          {secondLine ? (
            <span
              className={`text-xs truncate ${
                isRed
                  ? "text-red-500 font-medium"
                  : tone === "warning"
                  ? "text-amber-500 font-medium"
                  : "text-rq-muted"
              }`}
            >
              {secondLine}
            </span>
          ) : (
            <span className="text-xs text-rq-muted">
              {fromSelf ? "Outgoing" : "Incoming"}
            </span>
          )}
          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] text-rq-faint">{formattedTime}</span>
            {ticksSlot}
          </div>
        </div>
      </div>

      {onCallAgain && (
        <button
          type="button"
          onClick={() => onCallAgain(kind)}
          className="text-xs font-medium text-rq-accent hover:text-[#115E59] hover:underline shrink-0"
        >
          Call again
        </button>
      )}
    </div>
  );
}
