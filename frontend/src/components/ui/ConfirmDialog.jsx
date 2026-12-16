import React from "react";
import { AlertTriangle } from "lucide-react";
import { ModalShell } from "./ModalShell";
import { Spinner } from "./Spinner";

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  tone = "default",
  loading = false,
  onConfirm,
  onCancel,
}) {
  const isDanger = tone === "danger";

  const handleClose = () => {
    if (!loading) {
      onCancel?.();
    }
  };

  return (
    <ModalShell
      open={open}
      title={title}
      width="max-w-sm"
      onClose={handleClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            autoFocus
            disabled={loading}
            onClick={handleClose}
            className="bg-rq-elevated text-rq-text border border-rq-line rounded-lg px-4 py-2 text-sm hover:bg-rq-hover transition disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            style={{ color: "#ffffff" }}
            className={`font-medium rounded-lg px-4 py-2 text-sm inline-flex items-center gap-2 transition disabled:opacity-60 ${
              isDanger
                ? "bg-red-600 hover:bg-red-700 text-white"
                : "bg-rq-accent hover:opacity-90 text-white"
            }`}
          >
            {loading && <Spinner size={16} />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      }
    >
      <div className="flex items-start gap-3">
        <div className="h-10 w-10 shrink-0 rounded-full bg-rq-elevated border border-rq-line flex items-center justify-center">
          <AlertTriangle
            size={20}
            className={isDanger ? "text-red-500" : "text-rq-accent"}
          />
        </div>
        <div className="text-sm text-rq-muted leading-relaxed pt-0.5">
          {message}
        </div>
      </div>
    </ModalShell>
  );
}
