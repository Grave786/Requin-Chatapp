import React, { useState, useEffect } from "react";
import { PresenceDot } from "./PresenceDot";

function getInitials(name = "") {
  const trimmed = String(name).trim();
  if (!trimmed || trimmed.toLowerCase() === "unknown member") return "?";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function normalizeSrc(src) {
  if (!src) return "";
  const raw =
    typeof src === "object"
      ? src.url || src.secure_url || src.Location || ""
      : src;
  const trimmed = String(raw).trim();
  if (!trimmed) return "";
  const lower = trimmed.toLowerCase();
  if (lower === "undefined" || lower === "null") return "";
  return trimmed;
}

export function Avatar({ src, name = "", size = 36, online, dotColor, className = "" }) {
  const resolvedSrc = normalizeSrc(src);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedSrc]);

  const showImage = Boolean(resolvedSrc) && !imgError;
  const fontSize = Math.max(11, Math.round(size * 0.36));
  const dotSize = Math.max(8, Math.round(size * 0.28));

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${className}`}
    >
      {showImage ? (
        <img
          src={resolvedSrc}
          alt={name || "Avatar"}
          onError={() => setImgError(true)}
          className="h-full w-full rounded-full object-cover ring-1 ring-rq-line dark:ring-0"
        />
      ) : (
        <span
          style={{ fontSize }}
          className="flex h-full w-full items-center justify-center rounded-full bg-rq-accent-soft font-semibold text-rq-accent select-none"
        >
          {getInitials(name)}
        </span>
      )}
      {online !== undefined && (
        <PresenceDot
          online={Boolean(online)}
          color={dotColor}
          size={dotSize}
          className="absolute bottom-0 right-0"
        />
      )}
    </div>
  );
}
