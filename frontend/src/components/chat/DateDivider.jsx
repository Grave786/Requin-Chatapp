import React from "react";

export const DateDivider = React.memo(function DateDivider({ label }) {
  return (
    <div className="my-4 flex justify-center">
      <span className="rounded-full border border-rq-line bg-rq-elevated px-3 py-0.5 text-[11px] font-medium text-rq-muted shadow-sm">
        {label}
      </span>
    </div>
  );
});
