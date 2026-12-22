import React from "react";
import { Phone, PhoneOff, Mic, MicOff, X, RotateCcw, AlertCircle, Minimize2 } from "lucide-react";
import { Avatar, IconButton } from "./ui";

function formatDuration(seconds = 0) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VoiceCallModal({
  open,
  callState,
  peer,
  callDuration,
  isMuted,
  remoteMuted = false,
  mediaError,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onRetry,
  onCloseError,
  onMinimize,
}) {
  if (!open) return null;

  const isRinging =
    callState === "outgoing" || callState === "ringing" || callState === "incoming";
  const isConnected = callState === "connected";
  const isError = callState === "error";

  const statusText =
    callState === "outgoing"
      ? "Calling..."
      : callState === "ringing"
      ? "Ringing..."
      : callState === "incoming"
      ? "Incoming voice call"
      : callState === "connecting"
      ? "Connecting..."
      : callState === "connected"
      ? formatDuration(callDuration)
      : "Call unavailable";

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm rq-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Voice call"
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-rq-line bg-rq-panel text-rq-text shadow-2xl p-6 flex flex-col items-center text-center">
        <button
          type="button"
          onClick={isError ? onCloseError : onMinimize}
          aria-label={isError ? "Close voice call" : "Minimize voice call"}
          title={isError ? "Close" : "Minimize"}
          className="absolute top-3 right-3 p-1.5 rounded-lg text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
        >
          {isError ? <X size={18} /> : <Minimize2 size={18} />}
        </button>

        <div className="relative mt-4 mb-5 flex items-center justify-center">
          {isRinging && (
            <span
              aria-hidden="true"
              className="absolute inset-0 -m-2 rounded-full bg-rq-accent-soft animate-ping"
            />
          )}
          <Avatar
            src={peer?.profilePicture}
            name={peer?.username || "User"}
            size={88}
            className="relative ring-4 ring-rq-elevated"
          />
        </div>

        <div className="flex items-center justify-center gap-1.5 max-w-full">
          <h2 className="text-lg font-semibold text-rq-text truncate">
            {peer?.username || "Unknown User"}
          </h2>
          {isConnected && remoteMuted && (
            <span
              title={`${peer?.username || "User"} is muted`}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-red-500/15 text-red-500 shrink-0"
            >
              <MicOff size={12} />
            </span>
          )}
        </div>
        <p
          className={`mt-1 text-sm font-medium ${
            isConnected ? "text-rq-accent tabular-nums" : "text-rq-muted"
          }`}
        >
          {statusText}
        </p>
        {isConnected && (remoteMuted || isMuted) && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
            {remoteMuted && (
              <span className="text-[11px] font-medium text-rq-muted">
                {peer?.username || "User"} is muted
              </span>
            )}
            {isMuted && (
              <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-medium text-red-500">
                <MicOff size={11} />
                <span>You are muted</span>
              </span>
            )}
          </div>
        )}

        {isError && mediaError && (
          <div className="mt-4 w-full rounded-xl border border-red-500/30 bg-rq-elevated p-3 text-left space-y-2">
            <div className="flex items-start gap-2 text-xs text-red-500">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{mediaError}</span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onCloseError}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rq-panel border border-rq-line text-rq-text hover:bg-rq-hover transition"
              >
                Close
              </button>
              <button
                type="button"
                onClick={onRetry}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rq-accent text-white hover:opacity-90 transition inline-flex items-center gap-1.5"
              >
                <RotateCcw size={12} />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}

        {!isError && (
          <div className="mt-8 flex items-center justify-center gap-5">
            {callState === "incoming" ? (
              <>
                <button
                  type="button"
                  onClick={onReject}
                  aria-label="Decline call"
                  title="Decline"
                  style={{ color: "#ffffff" }}
                  className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition active:scale-95"
                >
                  <PhoneOff size={22} />
                </button>
                <button
                  type="button"
                  onClick={onAccept}
                  aria-label="Accept call"
                  title="Accept"
                  style={{ color: "#ffffff" }}
                  className="h-14 w-14 rounded-full bg-rq-accent hover:brightness-110 text-white flex items-center justify-center shadow-lg transition active:scale-95"
                >
                  <Phone size={22} />
                </button>
              </>
            ) : (
              <>
                {isConnected && (
                  <button
                    type="button"
                    onClick={onToggleMute}
                    aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
                    title={isMuted ? "Unmute" : "Mute"}
                    className={`h-12 w-12 rounded-full border border-rq-line flex items-center justify-center transition ${
                      isMuted
                        ? "bg-red-600 text-white border-red-600"
                        : "bg-rq-elevated text-rq-text hover:bg-rq-hover"
                    }`}
                  >
                    {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onEnd}
                  aria-label={callState === "outgoing" || callState === "ringing" ? "Cancel call" : "End call"}
                  title={callState === "outgoing" || callState === "ringing" ? "Cancel" : "End call"}
                  style={{ color: "#ffffff" }}
                  className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition active:scale-95"
                >
                  <PhoneOff size={22} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const VoiceCall = ({ currentChat, onStartVoiceCall }) => {
  if (!currentChat || currentChat.isGroupChat || currentChat.isChannel) {
    return null;
  }

  return (
    <IconButton
      icon={Phone}
      label="Voice call"
      onClick={() => onStartVoiceCall?.(currentChat)}
    />
  );
};

export default VoiceCall;
