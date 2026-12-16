import React, { useState } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { IconButton } from "./IconButton";

export function SidebarSection({
  title,
  count,
  defaultOpen = true,
  onAdd,
  children,
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between px-2 py-1">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex flex-1 items-center gap-1.5 text-left rounded-md px-1 py-0.5 hover:bg-rq-hover transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent"
        >
          <ChevronRight
            size={14}
            className={`text-rq-faint transition-transform duration-150 ${
              open ? "rotate-90" : ""
            }`}
          />
          <span className="text-[13px] font-medium text-rq-muted truncate">
            {title}
          </span>
          {count !== undefined && (
            <span className="text-[12px] text-rq-faint">{count}</span>
          )}
        </button>
        {onAdd && (
          <IconButton
            icon={Plus}
            label={`Add ${title}`}
            onClick={onAdd}
            size={15}
            className="p-1"
          />
        )}
      </div>
      {open && <div className="mt-1 space-y-0.5 px-1">{children}</div>}
    </div>
  );
}
