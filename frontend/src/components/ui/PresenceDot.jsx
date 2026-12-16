import React from "react";

export function PresenceDot({ online, color, size = 10, className = "" }) {
  return (
    <span
      style={{
        width: size,
        height: size,
        ...(color ? { backgroundColor: color } : {}),
      }}
      className={`inline-block rounded-full ring-2 ring-rq-sidebar ${
        color ? "" : online ? "bg-rq-online" : "bg-rq-faint"
      } ${className}`}
      aria-label={online ? "Online" : "Offline"}
    />
  );
}
