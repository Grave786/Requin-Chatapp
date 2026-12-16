import React from "react";

export function IconButton({
  icon: Icon,
  label,
  onClick,
  active = false,
  danger = false,
  size = 18,
  className = "",
  type = "button",
  disabled = false,
}) {
  const stateClasses = active
    ? "bg-rq-accent-soft text-rq-accent"
    : danger
    ? "text-rq-muted hover:bg-rq-hover hover:text-rq-danger"
    : "text-rq-muted hover:bg-rq-hover hover:text-rq-text";

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`inline-flex items-center justify-center rounded-lg p-2 transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent disabled:opacity-50 disabled:cursor-not-allowed ${stateClasses} ${className}`}
    >
      {Icon ? <Icon size={size} /> : null}
    </button>
  );
}
