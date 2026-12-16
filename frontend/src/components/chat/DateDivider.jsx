import React from "react";

export const DateDivider = React.memo(function DateDivider({ label }) {
  return (
    <div className="my-4 flex items-center gap-3">
      <div className="h-px flex-1 bg-rq-line" />
      <span className="rounded-full border border-rq-line bg-rq-elevated px-3 py-0.5 text-xs font-medium text-rq-muted">
        {label}
      </span>
      <div className="h-px flex-1 bg-rq-line" />
    </div>
  );
});
