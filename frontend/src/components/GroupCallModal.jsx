import React, { useEffect, useRef } from "react";
import { Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import { Avatar } from "./ui";

function VideoTile({ stream, muted = false, mirrored = false }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream || null;
      if (stream) {
        ref.current.play?.().catch(() => {});
      }
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`h-full w-full object-cover ${mirrored ? "scale-x-[-1]" : ""}`}
    />
  );
}

function AudioSink({ stream }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream || null;
      if (stream) {
        ref.current.play?.().catch(() => {});
      }
    }
  }, [stream]);

  return <audio ref={ref} autoPlay className="hidden" />;
}

export function GroupCallModal({
  open,
  call,
  currentUserId,
  participants = [],
  localStream,
  remoteStreams = {},
  isMuted = false,
  isCameraOff = false,
  onToggleMute,
  onToggleCamera,
  onLeave,
}) {
  if (!open || !call) return null;

  const isVideo = call.type === "video";
  const count = Math.max(1, participants.length);
  const gridClass =
    count === 1
      ? "grid-cols-1"
      : count === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : count <= 4
      ? "grid-cols-2"
      : "grid-cols-2 sm:grid-cols-3";

  return (
    <div
      className="fixed inset-0 z-[1200] flex flex-col bg-zinc-950 text-white rq-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Group call"
    >
      <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
        <div>
          <h2 className="text-sm font-semibold">{call.groupName || "Group Call"}</h2>
          <p className="text-xs text-zinc-400">
            {participants.length} {participants.length === 1 ? "participant" : "participants"}
          </p>
        </div>
      </div>

      <div className={`flex-1 min-h-0 p-3 grid ${gridClass} gap-3 auto-rows-fr`}>
        {participants.map((p) => {
          const isSelf = String(p.userId) === String(currentUserId);
          const stream = isSelf ? localStream : remoteStreams[p.userId];
          const hasVideoTrack =
            isVideo &&
            Boolean(stream) &&
            !p.cameraOff &&
            stream.getVideoTracks().some((t) => t.enabled && t.readyState === "live");

          return (
            <div
              key={p.userId}
              className="relative rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 flex items-center justify-center"
            >
              {!isSelf && stream ? <AudioSink stream={stream} /> : null}
              {hasVideoTrack ? (
                <VideoTile stream={stream} muted={isSelf} mirrored={isSelf} />
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Avatar src={p.avatar} name={p.name} size="lg" />
                </div>
              )}

              <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                <span className="px-2.5 py-1 rounded-lg bg-black/60 text-xs font-medium truncate">
                  {isSelf ? "You" : p.name}
                </span>
                {p.muted ? (
                  <span className="p-1.5 rounded-full bg-red-500/90 text-white">
                    <MicOff size={12} />
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-center gap-4 px-5 py-4 border-t border-white/10 bg-zinc-900/90">
        <button
          type="button"
          onClick={onToggleMute}
          className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
            isMuted ? "bg-red-500 text-white" : "bg-zinc-800 text-white hover:bg-zinc-700"
          }`}
          aria-label={isMuted ? "Unmute" : "Mute"}
          title={isMuted ? "Unmute" : "Mute"}
        >
          {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
        </button>

        {isVideo ? (
          <button
            type="button"
            onClick={onToggleCamera}
            className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
              isCameraOff ? "bg-red-500 text-white" : "bg-zinc-800 text-white hover:bg-zinc-700"
            }`}
            aria-label={isCameraOff ? "Turn camera on" : "Turn camera off"}
            title={isCameraOff ? "Turn camera on" : "Turn camera off"}
          >
            {isCameraOff ? <VideoOff size={20} /> : <Video size={20} />}
          </button>
        ) : null}

        <button
          type="button"
          onClick={onLeave}
          className="flex h-12 px-5 items-center justify-center gap-2 rounded-full bg-red-600 text-white font-medium text-sm hover:bg-red-700 transition"
          aria-label="Leave call"
        >
          <PhoneOff size={18} />
          <span>Leave</span>
        </button>
      </div>
    </div>
  );
}

export default GroupCallModal;
