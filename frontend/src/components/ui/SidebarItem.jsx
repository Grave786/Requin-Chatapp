import React from "react";
import { Badge } from "./Badge";

export function SidebarItem({
  icon: Icon,
  avatar,
  label,
  active = false,
  badge,
  onClick,
  trailing,
}) {
  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick?.(e);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={`h-9 px-3 rounded-lg flex items-center gap-3 cursor-pointer transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent ${
        active
          ? "bg-[var(--rq-active-bg)] text-[var(--rq-active-text)] border-l-[3px] border-rq-accent pl-[9px] font-medium"
          : "text-rq-muted hover:bg-rq-hover hover:text-rq-text"
      }`}
    >
      {avatar ? (
        <span className="shrink-0">{avatar}</span>
      ) : Icon ? (
        <Icon size={16} className="shrink-0" />
      ) : null}
      <span className="flex-1 truncate text-sm">{label}</span>
      {trailing && <span className="shrink-0">{trailing}</span>}
      {badge ? <Badge count={badge} /> : null}
    </div>
  );
}
