import React, { useEffect } from "react";
import { Trash2 } from "lucide-react";
import { ModalShell, Spinner } from "../ui";

export function DeleteMessageDialog({
  open,
  canDeleteForEveryone = false,
  selectedCount = 1,
  disabledEveryoneReason = "",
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

  const isBulk = selectedCount > 1;
  const dialogTitle = isBulk
    ? `Delete ${selectedCount} messages?`
    : "Delete message?";

  return (
    <ModalShell
      open={open}
      onClose={() => !loading && onClose?.()}
      title={dialogTitle}
      width="max-w-sm"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
            <Trash2 size={18} />
          </div>
          <div className="space-y-1">
            <p className="text-sm text-rq-muted">
              {canDeleteForEveryone
                ? isBulk
                  ? `Choose whether to delete these ${selectedCount} messages just for you or for everyone in this conversation.`
                  : "Choose whether to delete this message just for you or for everyone in this conversation."
                : isBulk
                ? `These ${selectedCount} messages will be removed from your view.`
                : "This message will be removed from your view."}
            </p>
            {!canDeleteForEveryone && disabledEveryoneReason && (
              <p className="text-xs text-rq-muted">{disabledEveryoneReason}</p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          {canDeleteForEveryone && (
            <button
              type="button"
              disabled={loading}
              onClick={() => onConfirm?.("everyone")}
              className="w-full rounded-lg bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-sm font-medium disabled:opacity-50 transition inline-flex items-center justify-center gap-2"
            >
              {loading && <Spinner size={14} />}
              <span>Delete for everyone</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => onConfirm?.("me")}
            className="w-full rounded-lg border border-rq-line bg-rq-elevated hover:bg-rq-hover text-rq-text px-4 py-2 text-sm font-medium disabled:opacity-50 transition"
          >
            Delete for me
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => onClose?.()}
            className="w-full rounded-lg px-4 py-2 text-sm font-medium text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
          >
            Cancel
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
