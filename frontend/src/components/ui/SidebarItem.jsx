import React, { useEffect, useRef } from "react";
import { Badge } from "./Badge";

export function SidebarItem({
  icon: Icon,
  avatar,
  label,
  active = false,
  badge,
  onClick,
  onContextMenu,
  menuSlot,
  trailing,
}) {
  const hoverTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const handleMouseEnter = () => {
    if (typeof label !== "string" || !label.trim()) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      window.dispatchEvent(
        new CustomEvent("rq-prefetch-conv", { detail: { label } })
      );
    }, 150);
  };

  const handleMouseLeave = () => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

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
      onContextMenu={onContextMenu}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onKeyDown={handleKeyDown}
      title={typeof label === "string" ? label : undefined}
      className={`group relative h-9 px-3 rounded-lg flex items-center gap-3 cursor-pointer transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent ${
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
      <span
        title={typeof label === "string" ? label : undefined}
        className="flex-1 min-w-0 truncate text-sm"
      >
        {label}
      </span>
      {trailing && <span className="shrink-0">{trailing}</span>}
      {badge ? <Badge count={badge} /> : null}
      {menuSlot && (
        <span className="hidden group-hover:inline-flex group-focus-within:inline-flex shrink-0">
          {menuSlot}
        </span>
      )}
    </div>
  );
}
