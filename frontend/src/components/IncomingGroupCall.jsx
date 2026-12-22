import React, { useEffect } from "react";
import { Phone, PhoneOff, Video } from "lucide-react";
import { Avatar } from "./ui";

export function IncomingGroupCall({
  invite,
  timeoutMs = 40000,
  onJoin,
  onDecline,
}) {
  useEffect(() => {
    if (!invite) return undefined;
    const timer = setTimeout(() => {
      onDecline?.(invite, { silent: true });
    }, timeoutMs);
    return () => clearTimeout(timer);
  }, [invite, timeoutMs, onDecline]);

  if (!invite) return null;

  const isVideo = invite.type === "video";
  const starterName = invite.starter?.name || "Someone";
  const groupName = invite.groupName || "Group";

  return (
    <div
      className="fixed inset-0 z-[1250] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm rq-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Incoming group call"
    >
      <div className="w-full max-w-sm rounded-2xl border border-rq-line bg-rq-panel text-rq-text shadow-2xl p-6 flex flex-col items-center text-center gap-4">
        <Avatar
          src={invite.starter?.avatar}
          name={starterName}
          size="lg"
        />
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-rq-text">
            {groupName}
          </h3>
          <p className="text-sm text-rq-muted">
            {starterName} is calling the group ({isVideo ? "video" : "voice"})
          </p>
        </div>

        <div className="flex items-center justify-center gap-5 pt-2">
          <button
            type="button"
            onClick={() => onDecline?.(invite)}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500 text-white hover:bg-red-600 transition shadow-md"
            aria-label="Decline group call"
            title="Decline"
          >
            <PhoneOff size={20} />
          </button>
          <button
            type="button"
            onClick={() => onJoin?.(invite)}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-white hover:bg-emerald-600 transition shadow-md"
            aria-label="Join group call"
            title="Join"
          >
            {isVideo ? <Video size={20} /> : <Phone size={20} />}
          </button>
        </div>
      </div>
    </div>
  );
}

export default IncomingGroupCall;
