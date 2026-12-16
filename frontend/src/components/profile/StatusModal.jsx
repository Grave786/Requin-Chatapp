import React from "react";
import { ModalShell } from "../ui";
import StatusEditor from "./StatusEditor";

export default function StatusModal({
  open,
  onClose,
  userId,
  initial = null,
  onSaved,
}) {
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      title="Set your status"
      width="max-w-xl"
    >
      <p className="text-sm text-rq-muted mb-4">
        Let teammates know your availability and focus window.
      </p>
      <StatusEditor
        userId={userId}
        initial={initial}
        onSaved={(s) => {
          onSaved?.(s);
          onClose?.();
        }}
        onCancel={onClose}
      />
    </ModalShell>
  );
}
