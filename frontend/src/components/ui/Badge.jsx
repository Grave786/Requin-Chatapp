import React from "react";

export function Badge({ count, tone = "accent", className = "" }) {
  if (!count) return null;

  const display = count > 99 ? "99+" : String(count);
  const toneClasses =
    tone === "danger"
      ? "bg-rq-danger text-white"
      : "bg-rq-accent text-white";

  return (
    <span
      className={`inline-flex min-w-[20px] h-5 px-1.5 items-center justify-center rounded-full text-[11px] font-semibold leading-none ${toneClasses} ${className}`}
    >
      {display}
    </span>
  );
}
