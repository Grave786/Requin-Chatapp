import React from "react";
import { Avatar } from "../ui";

function formatTypingLabel(users = []) {
  if (users.length === 0) return "";
  if (users.length === 1) return `${users[0].name} is typing`;
  if (users.length === 2) return `${users[0].name} and ${users[1].name} are typing`;
  return `${users.length} people are typing`;
}

export function TypingIndicator({ typingUsers = [], isDm = false, peerAvatar = "" }) {
  if (!Array.isArray(typingUsers) || typingUsers.length === 0) return null;
  const first = typingUsers[0];
  const label = !isDm ? formatTypingLabel(typingUsers) : "";

  return (
    <div className="flex justify-start mt-2 rq-fade-in" aria-live="polite">
      <div className="flex items-end gap-2 max-w-[80%] sm:max-w-[65%]">
        <div className="w-8 shrink-0 flex justify-center">
          <Avatar
            src={isDm ? peerAvatar : ""}
            name={first?.name || "User"}
            size={32}
            className="border border-rq-line"
          />
        </div>
        <div className="flex flex-col items-start">
          {label && (
            <span className="text-[11px] font-medium text-rq-muted mb-0.5 px-1">
              {label}
            </span>
          )}
          <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-rq-elevated border border-rq-line shadow-sm inline-flex items-center gap-1">
            <span
              className="rq-typing-dot h-2 w-2 rounded-full bg-rq-muted"
              style={{ animationDelay: "0ms" }}
            />
            <span
              className="rq-typing-dot h-2 w-2 rounded-full bg-rq-muted"
              style={{ animationDelay: "180ms" }}
            />
            <span
              className="rq-typing-dot h-2 w-2 rounded-full bg-rq-muted"
              style={{ animationDelay: "360ms" }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
