import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { IconButton } from "./IconButton";

export function ModalShell({
  open,
  title,
  onClose,
  children,
  footer,
  width = "max-w-lg",
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center p-4 bg-black/50 font-inter"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose?.();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${width} max-h-[90vh] flex flex-col bg-rq-elevated dark:bg-rq-panel text-rq-text border border-rq-line rounded-2xl shadow-xl rq-fade-in overflow-hidden`}
      >
        <div className="shrink-0 flex items-center justify-between border-b border-rq-line px-5 py-3.5">
          <h2 className="text-base font-semibold text-rq-text truncate">
            {title}
          </h2>
          <IconButton icon={X} label="Close" onClick={onClose} size={18} />
        </div>
        <div className="flex-1 overflow-y-auto rq-scroll p-5">
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-rq-line px-5 py-3 bg-rq-elevated">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
