import React, { useEffect } from "react";
import { Eraser } from "lucide-react";
import { ModalShell, Spinner } from "../ui";

export function ClearChatDialog({
  open,
  loading = false,
  onConfirm,
  onClose,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !loading) onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, loading, onClose]);

  if (!open) return null;

  return (
    <ModalShell
      open={open}
      onClose={() => !loading && onClose?.()}
      title="Clear chat?"
      width="max-w-sm"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
            <Eraser size={18} />
          </div>
          <p className="text-sm text-rq-muted">
            Clear this chat? All messages will be removed from your view only.
            Other members keep their copy.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => onClose?.()}
            className="rounded-lg border border-rq-line bg-rq-elevated hover:bg-rq-hover text-rq-text px-4 py-2 text-sm font-medium disabled:opacity-50 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onConfirm?.()}
            className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-medium disabled:opacity-50 transition inline-flex items-center justify-center gap-2"
          >
            {loading && <Spinner size={14} />}
            <span>Clear chat</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export default ClearChatDialog;
