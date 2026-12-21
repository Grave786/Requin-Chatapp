import React from "react";
import { X, Trash2, CheckCheck } from "lucide-react";

export function SelectionBar({
  selectedCount = 0,
  totalLoadedSelectable = 0,
  allLoadedSelected = false,
  onSelectAll,
  onDelete,
  onCancel,
}) {
  return (
    <div className="h-16 px-4 sm:px-5 flex items-center justify-between gap-3 bg-rq-panel border-b border-rq-line shrink-0 z-20">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel selection"
          title="Cancel (Esc)"
          className="h-9 w-9 rounded-lg flex items-center justify-center text-rq-muted hover:text-rq-text hover:bg-rq-hover transition shrink-0"
        >
          <X size={18} />
        </button>
        <span className="text-sm font-semibold text-rq-text truncate">
          {selectedCount} selected
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onSelectAll}
          disabled={totalLoadedSelectable === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-rq-line bg-rq-elevated hover:bg-rq-hover text-rq-text px-3 py-1.5 text-xs font-medium disabled:opacity-40 transition"
        >
          <CheckCheck size={14} className="text-rq-accent" />
          <span>{allLoadedSelected ? "Clear all" : "Select all"}</span>
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={selectedCount === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 text-xs font-medium disabled:opacity-40 transition"
        >
          <Trash2 size={14} />
          <span>Delete</span>
        </button>
      </div>
    </div>
  );
}

export default SelectionBar;
