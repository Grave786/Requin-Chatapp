import React from "react";
import { AlertCircle } from "lucide-react";

export function TextField({
  id,
  label,
  type = "text",
  value,
  onChange,
  icon: Icon,
  rightSlot,
  error,
  hint,
  className = "",
  inputRef,
  disabled,
  ...rest
}) {
  const errorId = id ? `${id}-error` : undefined;
  const hasError = Boolean(error);

  return (
    <div className={className}>
      {label && (
        <label
          htmlFor={id}
          className="block text-sm font-medium text-rq-text mb-1.5"
        >
          {label}
        </label>
      )}
      <div className="group relative flex items-center">
        {Icon && (
          <Icon
            className="pointer-events-none absolute left-3.5 h-5 w-5 text-rq-faint transition group-focus-within:text-rq-accent"
            aria-hidden="true"
          />
        )}
        <input
          ref={inputRef}
          id={id}
          type={type}
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-invalid={hasError || undefined}
          aria-describedby={hasError && errorId ? errorId : undefined}
          className={`h-12 w-full rounded-xl border bg-rq-elevated ${
            Icon ? "pl-11" : "pl-4"
          } ${
            rightSlot ? "pr-11" : "pr-4"
          } text-base text-rq-text placeholder:text-rq-faint transition focus:outline-none focus:border-rq-accent focus:ring-2 focus:ring-rq-accent-soft ${
            hasError ? "border-red-500" : "border-rq-line"
          } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
          {...rest}
        />
        {rightSlot && (
          <div className="absolute right-2 flex items-center">{rightSlot}</div>
        )}
      </div>
      {hasError ? (
        <p
          id={errorId}
          role="alert"
          className="mt-1.5 flex items-center gap-1.5 text-xs text-red-500"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-rq-muted">{hint}</p>
      ) : null}
    </div>
  );
}
