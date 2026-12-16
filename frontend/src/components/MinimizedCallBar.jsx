import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  PhoneOff,
  Maximize2,
  GripHorizontal,
} from "lucide-react";
import { Avatar } from "./ui";

function formatDuration(seconds = 0) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function MinimizedCallBar({
  open,
  callType,
  callState,
  peer,
  callDuration,
  isMuted,
  remoteStream,
  onExpand,
  onToggleMute,
  onEnd,
}) {
  const videoRef = useRef(null);
  const [pos, setPos] = useState({ x: 20, y: 20 });
  const dragRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && callType === "video") {
      videoRef.current.srcObject = remoteStream || null;
    }
  }, [remoteStream, callType, open]);

  useEffect(() => {
    const handlePointerMove = (e) => {
      if (!dragRef.current) return;
      const { startX, startY, origX, origY } = dragRef.current;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const maxX = Math.max(12, window.innerWidth - 260);
      const maxY = Math.max(12, window.innerHeight - 200);
      setPos({
        x: Math.min(maxX, Math.max(12, origX - dx)),
        y: Math.min(maxY, Math.max(12, origY - dy)),
      });
    };

    const handlePointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  if (!open) return null;

  const isConnected = callState === "connected";
  const statusLabel = isConnected
    ? formatDuration(callDuration)
    : callState === "outgoing"
    ? "Calling..."
    : callState === "incoming"
    ? "Incoming..."
    : "Connecting...";

  if (callType === "voice") {
    return (
      <div
        onClick={onExpand}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onExpand?.();
        }}
        aria-label="Expand voice call"
        className="fixed top-3 left-1/2 -translate-x-1/2 z-[1250] flex items-center gap-3 rounded-full border border-rq-line bg-rq-panel text-rq-text px-3.5 py-1.5 shadow-xl cursor-pointer hover:border-rq-accent transition rq-fade-in"
      >
        <Avatar
          src={peer?.profilePicture}
          name={peer?.username || "User"}
          size={30}
        />
        <div className="min-w-0 max-w-[160px]">
          <p className="text-xs font-semibold text-rq-text truncate">
            {peer?.username || "Voice Call"}
          </p>
          <p className="text-[11px] font-medium text-rq-accent tabular-nums">
            {statusLabel}
          </p>
        </div>

        <div
          className="flex items-center gap-1.5 pl-1"
          onClick={(e) => e.stopPropagation()}
        >
          {isConnected && (
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
              title={isMuted ? "Unmute" : "Mute"}
              className={`h-8 w-8 rounded-full border border-rq-line flex items-center justify-center transition ${
                isMuted
                  ? "bg-red-600 text-white border-red-600"
                  : "bg-rq-elevated text-rq-text hover:bg-rq-hover"
              }`}
            >
              {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
            </button>
          )}
          <button
            type="button"
            onClick={onEnd}
            aria-label="End call"
            title="End call"
            style={{ color: "#ffffff" }}
            className="h-8 w-8 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition"
          >
            <PhoneOff size={14} />
          </button>
          <button
            type="button"
            onClick={onExpand}
            aria-label="Expand call"
            title="Expand"
            className="h-8 w-8 rounded-full bg-rq-elevated border border-rq-line text-rq-text hover:bg-rq-hover flex items-center justify-center transition"
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </div>
    );
  }

  // Minimized Video Call (draggable floating PiP window)
  const hasRemoteVideo =
    Boolean(remoteStream) &&
    remoteStream.getVideoTracks().some((t) => t.enabled && t.readyState === "live");

  return (
    <div
      style={{ right: pos.x, bottom: pos.y }}
      className="fixed z-[1250] w-60 rounded-2xl border border-rq-line bg-rq-panel text-rq-text shadow-2xl overflow-hidden rq-fade-in"
    >
      <div
        onPointerDown={(e) => {
          dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pos.x,
            origY: pos.y,
          };
        }}
        className="h-8 px-2.5 bg-rq-sidebar border-b border-rq-line flex items-center justify-between cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal size={13} className="text-rq-faint shrink-0" />
          <span className="text-xs font-semibold text-rq-text truncate">
            {peer?.username || "Video Call"}
          </span>
        </div>
        <span className="text-[11px] font-medium text-rq-accent tabular-nums shrink-0">
          {statusLabel}
        </span>
      </div>

      <div
        onClick={onExpand}
        className="relative h-32 bg-rq-elevated flex items-center justify-center cursor-pointer"
      >
        {remoteStream && hasRemoteVideo ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
        ) : (
          <Avatar
            src={peer?.profilePicture}
            name={peer?.username || "User"}
            size={48}
          />
        )}
      </div>

      <div className="px-2.5 py-2 bg-rq-sidebar border-t border-rq-line flex items-center justify-center gap-2">
        {isConnected && (
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? "Unmute microphone" : "Mute microphone"}
            title={isMuted ? "Unmute" : "Mute"}
            className={`h-8 w-8 rounded-full border border-rq-line flex items-center justify-center transition ${
              isMuted
                ? "bg-red-600 text-white border-red-600"
                : "bg-rq-elevated text-rq-text hover:bg-rq-hover"
            }`}
          >
            {isMuted ? <MicOff size={14} /> : <Mic size={14} />}
          </button>
        )}
        <button
          type="button"
          onClick={onEnd}
          aria-label="End video call"
          title="End call"
          style={{ color: "#ffffff" }}
          className="h-8 w-8 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition"
        >
          <PhoneOff size={14} />
        </button>
        <button
          type="button"
          onClick={onExpand}
          aria-label="Expand video call"
          title="Expand"
          className="h-8 w-8 rounded-full bg-rq-elevated border border-rq-line text-rq-text hover:bg-rq-hover flex items-center justify-center transition"
        >
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  );
}
