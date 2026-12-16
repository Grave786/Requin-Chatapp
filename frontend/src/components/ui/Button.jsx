import React from "react";
import { Spinner } from "./Spinner";

const VARIANT_CLASSES = {
  primary: "bg-rq-accent text-white hover:bg-[#115E59] dark:hover:bg-rq-accent dark:hover:brightness-110 active:scale-[0.99]",
  secondary: "bg-rq-elevated text-rq-text hover:bg-rq-hover",
  ghost: "text-rq-muted hover:bg-rq-hover",
  danger: "bg-red-600 hover:bg-red-700 text-white",
};

const SIZE_CLASSES = {
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-base",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  loadingText,
  icon,
  fullWidth = false,
  type = "button",
  className = "",
  children,
  disabled,
  style,
  ...rest
}) {
  const isWhiteText = variant === "primary" || variant === "danger";
  const mergedStyle = isWhiteText ? { color: "#ffffff", ...style } : style;

  return (
    <button
      type={type}
      disabled={Boolean(disabled || loading)}
      style={mergedStyle}
      className={`rounded-xl font-semibold transition inline-flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent focus-visible:ring-offset-2 focus-visible:ring-offset-rq-panel disabled:opacity-60 disabled:cursor-not-allowed ${
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary
      } ${SIZE_CLASSES[size] || SIZE_CLASSES.md} ${
        fullWidth ? "w-full" : ""
      } ${className}`}
      {...rest}
    >
      {loading ? (
        <>
          <Spinner size={18} />
          <span>{loadingText || children}</span>
        </>
      ) : (
        <>
          <span>{children}</span>
          {icon}
        </>
      )}
    </button>
  );
}
