import React, { useEffect, useRef, useState } from "react";
import {
  Video,
  VideoOff,
  Mic,
  MicOff,
  PhoneOff,
  Phone,
  X,
  RotateCcw,
  AlertCircle,
  Minimize2,
} from "lucide-react";
import { Avatar, IconButton } from "./ui";

function formatDuration(seconds = 0) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VideoCallModal({
  open,
  callState,
  peer,
  callDuration,
  isMuted,
  isCameraOff,
  remoteMuted = false,
  remoteCameraOff = false,
  localStream,
  remoteStream,
  mediaError,
  onAccept,
  onReject,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onRetry,
  onFallbackVoice,
  onCloseError,
  onMinimize,
}) {
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const [, setTrackTick] = useState(0);

  useEffect(() => {
    if (!remoteStream) return undefined;
    const bump = () => setTrackTick((t) => t + 1);
    const tracks = remoteStream.getVideoTracks();
    tracks.forEach((t) => {
      t.addEventListener?.("mute", bump);
      t.addEventListener?.("unmute", bump);
      t.addEventListener?.("ended", bump);
    });
    remoteStream.addEventListener?.("addtrack", bump);
    remoteStream.addEventListener?.("removetrack", bump);
    return () => {
      tracks.forEach((t) => {
        t.removeEventListener?.("mute", bump);
        t.removeEventListener?.("unmute", bump);
        t.removeEventListener?.("ended", bump);
      });
      remoteStream.removeEventListener?.("addtrack", bump);
      remoteStream.removeEventListener?.("removetrack", bump);
    };
  }, [remoteStream]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream || null;
      if (localStream) {
        localVideoRef.current.play().catch(() => {});
      }
    }
  }, [localStream, isCameraOff, open]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream || null;
      if (remoteStream) {
        remoteVideoRef.current.play().catch(() => {});
      }
    }
  }, [remoteStream, open]);

  if (!open) return null;

  const isConnected = callState === "connected";
  const isError = callState === "error";
  const hasRemoteVideo =
    Boolean(remoteStream) &&
    !remoteCameraOff &&
    remoteStream
      .getVideoTracks()
      .some((t) => t.enabled && !t.muted && t.readyState === "live");

  const statusText =
    callState === "outgoing"
      ? "Calling..."
      : callState === "ringing"
      ? "Ringing..."
      : callState === "incoming"
      ? "Incoming video call"
      : callState === "connecting"
      ? "Connecting..."
      : callState === "connected"
      ? formatDuration(callDuration)
      : "Call unavailable";

  return (
    <div
      className="fixed inset-0 z-[1200] flex flex-col bg-rq-app text-rq-text rq-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Video call"
    >
      {/* Top Bar */}
      <div className="h-16 px-5 border-b border-rq-line bg-rq-sidebar flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Avatar
            src={peer?.profilePicture}
            name={peer?.username || "User"}
            size={36}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-semibold text-rq-text truncate">
                {peer?.username || "Unknown User"}
              </h2>
              {isConnected && remoteMuted && (
                <span
                  title={`${peer?.username || "User"} is muted`}
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-red-500/15 text-red-500 shrink-0"
                >
                  <MicOff size={10} />
                </span>
              )}
            </div>
            <p
              className={`text-xs ${
                isConnected ? "text-rq-accent font-medium tabular-nums" : "text-rq-muted"
              }`}
            >
              {statusText}
              {isConnected && remoteMuted
                ? ` · ${peer?.username || "User"} is muted`
                : ""}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={isError ? onCloseError : onMinimize}
          aria-label={isError ? "Close video call" : "Minimize video call"}
          title={isError ? "Close" : "Minimize"}
          className="p-2 rounded-lg text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
        >
          {isError ? <X size={20} /> : <Minimize2 size={20} />}
        </button>
      </div>

      {/* Main Remote Video Stage */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center p-4 sm:p-6 bg-rq-panel overflow-hidden">
        <div className="relative w-full h-full max-w-5xl rounded-2xl border border-rq-line bg-rq-elevated overflow-hidden flex items-center justify-center shadow-xl">
          {remoteStream && hasRemoteVideo ? (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="flex flex-col items-center gap-3 text-center px-4">
              <div className="relative flex items-center justify-center">
                {(callState === "outgoing" || callState === "ringing" || callState === "incoming") && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 -m-3 rounded-full bg-rq-accent-soft animate-ping"
                  />
                )}
                <Avatar
                  src={peer?.profilePicture}
                  name={peer?.username || "User"}
                  size={112}
                  className="relative ring-4 ring-rq-panel"
                />
              </div>
              <p className="text-base font-semibold text-rq-text">
                {peer?.username || "Unknown User"}
              </p>
              <p className="text-xs text-rq-muted">
                {isConnected && (remoteCameraOff || remoteStream)
                  ? "Camera off"
                  : statusText}
              </p>
            </div>
          )}

          {/* Local Picture-in-Picture Preview */}
          {(localStream || isConnected) && (
            <div className="absolute bottom-4 right-4 w-32 h-44 sm:w-44 sm:h-32 rounded-2xl border-2 border-rq-line bg-rq-sidebar overflow-hidden shadow-lg flex items-center justify-center">
              {localStream && !isCameraOff ? (
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <Avatar name="You" size={44} />
                  <span className="text-[10px] text-rq-muted">Camera off</span>
                </div>
              )}
            </div>
          )}

          {/* Media Error Overlay */}
          {isError && mediaError && (
            <div className="absolute inset-x-4 bottom-6 mx-auto max-w-md rounded-2xl border border-red-500/30 bg-rq-panel p-4 shadow-2xl space-y-3">
              <div className="flex items-start gap-2.5 text-sm text-red-500">
                <AlertCircle size={18} className="shrink-0 mt-0.5" />
                <span>{mediaError}</span>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={onCloseError}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-rq-elevated border border-rq-line text-rq-text hover:bg-rq-hover transition"
                >
                  Close
                </button>
                {onFallbackVoice && (
                  <button
                    type="button"
                    onClick={onFallbackVoice}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium bg-rq-elevated border border-rq-line text-rq-text hover:bg-rq-hover transition inline-flex items-center gap-1.5"
                  >
                    <Phone size={13} />
                    <span>Voice call</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRetry}
                  style={{ color: "#ffffff" }}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-rq-accent text-white hover:opacity-90 transition inline-flex items-center gap-1.5"
                >
                  <RotateCcw size={13} />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Control Bar */}
      {!isError && (
        <div className="h-20 px-6 border-t border-rq-line bg-rq-sidebar flex items-center justify-center gap-5 shrink-0">
          {isConnected && isMuted && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-1 text-xs font-medium text-red-500">
              <MicOff size={12} />
              <span>You are muted</span>
            </span>
          )}
          {callState === "incoming" ? (
            <>
              <button
                type="button"
                onClick={onReject}
                aria-label="Decline video call"
                title="Decline"
                style={{ color: "#ffffff" }}
                className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition active:scale-95"
              >
                <PhoneOff size={22} />
              </button>
              <button
                type="button"
                onClick={onAccept}
                aria-label="Accept video call"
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
                <>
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
                  <button
                    type="button"
                    onClick={onToggleCamera}
                    aria-label={isCameraOff ? "Turn camera on" : "Turn camera off"}
                    title={isCameraOff ? "Turn camera on" : "Turn camera off"}
                    className={`h-12 w-12 rounded-full border border-rq-line flex items-center justify-center transition ${
                      isCameraOff
                        ? "bg-red-600 text-white border-red-600"
                        : "bg-rq-elevated text-rq-text hover:bg-rq-hover"
                    }`}
                  >
                    {isCameraOff ? <VideoOff size={20} /> : <Video size={20} />}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onEnd}
                aria-label={callState === "outgoing" ? "Cancel call" : "End call"}
                title={callState === "outgoing" ? "Cancel" : "End call"}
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
  );
}

const VideoCall = ({ currentChat, onStartVideoCall }) => {
  if (!currentChat || currentChat.isGroupChat || currentChat.isChannel) {
    return null;
  }

  return (
    <IconButton
      icon={Video}
      label="Video call"
      onClick={() => onStartVideoCall?.(currentChat)}
    />
  );
};

export default VideoCall;
