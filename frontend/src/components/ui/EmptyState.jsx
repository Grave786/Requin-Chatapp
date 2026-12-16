import React from "react";

export function EmptyState({ icon: Icon, title, hint, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-6 py-12 text-rq-muted">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rq-elevated text-rq-faint">
          <Icon size={24} />
        </div>
      )}
      {title && <h3 className="text-sm font-semibold text-rq-text">{title}</h3>}
      {hint && <p className="mt-1 max-w-xs text-xs text-rq-muted">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
