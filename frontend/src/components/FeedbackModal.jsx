import React, { useEffect, useRef, useState } from "react";
import { X, Upload, CheckCircle2, AlertCircle } from "lucide-react";
import { submitFeedback } from "../api/feedback";
import { Spinner } from "./ui";

const FEEDBACK_TYPES = [
  { id: "comments", label: "Comments" },
  { id: "bug", label: "Bug" },
  { id: "question", label: "Question" },
];

const ALLOWED_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_MESSAGE_CHARS = 1000;
const MIN_MESSAGE_CHARS = 5;

export function FeedbackModal({ open, onClose }) {
  const [type, setType] = useState("comments");
  const [message, setMessage] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [fileErrors, setFileErrors] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const modalRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (!open) {
      attachments.forEach((a) => {
        try {
          URL.revokeObjectURL(a.previewUrl);
        } catch {
          // ignore
        }
      });
      setType("comments");
      setMessage("");
      setAttachments([]);
      setFileErrors([]);
      setIsDragging(false);
      setSubmitting(false);
      setSubmitError("");
      setSubmitted(false);
      setConfirmDiscard(false);
      return;
    }
    setTimeout(() => textareaRef.current?.focus(), 20);
  }, [open]);

  const requestClose = () => {
    if (submitting) return;
    if (!submitted && (message.trim().length > 0 || attachments.length > 0)) {
      setConfirmDiscard(true);
      return;
    }
    onClose?.();
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (confirmDiscard) setConfirmDiscard(false);
        else requestClose();
      } else if (e.key === "Tab" && modalRef.current) {
        const focusables = modalRef.current.querySelectorAll(
          'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, confirmDiscard, message, attachments.length, submitting]);

  const addFiles = (incoming) => {
    const errors = [];
    const next = [...attachments];
    for (const file of Array.from(incoming || [])) {
      if (next.length >= MAX_FILES) {
        errors.push(`Maximum ${MAX_FILES} images allowed.`);
        break;
      }
      const mime = String(file.type || "").toLowerCase();
      if (!ALLOWED_MIMES.has(mime)) {
        errors.push(`${file.name || "File"}: only PNG, JPG, WebP, or GIF allowed.`);
        continue;
      }
      if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
        errors.push(`${file.name || "File"}: exceeds 5 MB limit.`);
        continue;
      }
      next.push({
        file,
        previewUrl: URL.createObjectURL(file),
        name: file.name || `screenshot-${Date.now()}.png`,
      });
    }
    setAttachments(next);
    setFileErrors(errors);
  };

  const removeAttachment = (idx) => {
    setAttachments((prev) => {
      const target = prev[idx];
      if (target?.previewUrl) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {
          // ignore
        }
      }
      return prev.filter((_, i) => i !== idx);
    });
    setFileErrors([]);
  };

  const trimmedLen = message.trim().length;
  const remainingChars = Math.max(0, MIN_MESSAGE_CHARS - trimmedLen);

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (submitting) return;
    if (trimmedLen < MIN_MESSAGE_CHARS) {
      setSubmitError(
        `Please enter at least ${MIN_MESSAGE_CHARS} characters before submitting.`
      );
      textareaRef.current?.focus();
      return;
    }
    if (trimmedLen > MAX_MESSAGE_CHARS) {
      setSubmitError(
        `Feedback message must be ${MAX_MESSAGE_CHARS} characters or fewer.`
      );
      textareaRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setSubmitError("");
    try {
      const context = {
        platform: "web",
        view: typeof window !== "undefined" ? window.location?.pathname || "/" : "/",
        userAgent:
          typeof navigator !== "undefined"
            ? String(navigator.userAgent || "").slice(0, 200)
            : "",
        utcTime: new Date().toISOString(),
      };
      await submitFeedback({
        type,
        message: message.trim(),
        files: attachments.map((a) => a.file),
        context,
      });
      setSubmitted(true);
      setTimeout(() => {
        onClose?.();
      }, 2000);
    } catch (err) {
      setSubmitError(
        err?.response?.data?.msg || "Could not send feedback. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm rq-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      onPaste={(e) => {
        const pasted = Array.from(e.clipboardData?.files || []);
        if (pasted.length > 0) {
          e.preventDefault();
          addFiles(pasted);
        }
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="Send feedback"
        className="w-full max-w-lg rounded-2xl border border-rq-line bg-rq-panel shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-rq-line">
          <h2 className="text-base font-semibold text-rq-text">Send feedback</h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
          >
            <X size={18} />
          </button>
        </div>

        {submitted ? (
          <div className="p-8 text-center space-y-3">
            <div className="mx-auto h-12 w-12 rounded-full bg-rq-accent-soft text-rq-accent flex items-center justify-center">
              <CheckCircle2 size={26} />
            </div>
            <h3 className="text-base font-semibold text-rq-text">
              Thank you for your feedback!
            </h3>
            <p className="text-sm text-rq-muted">
              Your feedback has been sent to our administrators.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div>
              <p className="text-xs font-semibold text-rq-text mb-2">
                Choose your feedback type
              </p>
              <div className="flex flex-wrap gap-2">
                {FEEDBACK_TYPES.map((t) => {
                  const active = type === t.id;
                  return (
                    <label
                      key={t.id}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition ${
                        active
                          ? "border-rq-accent bg-rq-accent-soft text-rq-accent"
                          : "border-rq-line bg-rq-elevated text-rq-text hover:bg-rq-hover"
                      }`}
                    >
                      <input
                        type="radio"
                        name="feedbackType"
                        value={t.id}
                        checked={active}
                        onChange={() => setType(t.id)}
                        className="accent-rq-accent"
                      />
                      <span>{t.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="rq-feedback-text"
                  className="text-xs font-semibold text-rq-text"
                >
                  Add feedback
                </label>
                <span className="text-[11px] text-rq-muted tabular-nums">
                  {message.length} / {MAX_MESSAGE_CHARS}
                </span>
              </div>
              <textarea
                id="rq-feedback-text"
                ref={textareaRef}
                rows={4}
                maxLength={MAX_MESSAGE_CHARS}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value.slice(0, MAX_MESSAGE_CHARS));
                  if (submitError) setSubmitError("");
                }}
                placeholder="Tell us what's working well, or what we can improve (min 5 characters)..."
                className="w-full rounded-xl border border-rq-line bg-rq-elevated p-3 text-sm text-rq-text placeholder:text-rq-faint focus:border-rq-accent focus:outline-none resize-none"
              />
              {trimmedLen > 0 && trimmedLen < MIN_MESSAGE_CHARS && (
                <p className="mt-1 text-[11px] text-amber-500">
                  Minimum {MIN_MESSAGE_CHARS} characters required ({remainingChars} more).
                </p>
              )}
            </div>

            <div>
              <p className="text-xs font-semibold text-rq-text mb-1.5">
                Add attachments (optional)
              </p>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  addFiles(e.dataTransfer?.files);
                }}
                className={`rounded-xl border border-dashed p-3 text-center transition ${
                  isDragging
                    ? "border-rq-accent bg-rq-accent-soft"
                    : "border-rq-line bg-rq-elevated"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <div className="flex items-center justify-center gap-2 text-xs text-rq-muted">
                  <Upload size={14} className="text-rq-accent" />
                  <span>Drop or paste screenshots (Ctrl+V), or</span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="font-semibold text-rq-accent hover:underline"
                  >
                    Browse
                  </button>
                </div>
                <p className="text-[11px] text-rq-faint mt-1">
                  PNG, JPG, WebP, GIF · Max 3 images, 5 MB each
                </p>
              </div>

              {fileErrors.length > 0 && (
                <div className="mt-1.5 space-y-0.5">
                  {fileErrors.map((err, i) => (
                    <p key={i} className="text-[11px] text-red-500">
                      {err}
                    </p>
                  ))}
                </div>
              )}

              {attachments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {attachments.map((att, idx) => (
                    <div
                      key={`${att.name}-${idx}`}
                      className="relative h-16 w-16 rounded-lg border border-rq-line overflow-hidden bg-rq-elevated"
                    >
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => removeAttachment(idx)}
                        aria-label={`Remove ${att.name}`}
                        className="absolute top-0.5 right-0.5 h-5 w-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <p className="text-[11px] text-rq-muted">
              Your name and basic app info (page, browser) are sent with this. Visible to administrators.
            </p>

            {submitError && (
              <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-500">
                <AlertCircle size={14} className="shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            {confirmDiscard && (
              <div className="rounded-xl border border-rq-line bg-rq-elevated p-3 flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-rq-text">
                  Discard feedback?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="rounded-lg border border-rq-line px-2.5 py-1 text-xs text-rq-text hover:bg-rq-hover"
                  >
                    Keep editing
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700"
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={requestClose}
                disabled={submitting}
                className="rounded-lg border border-rq-line bg-rq-elevated px-4 py-2 text-xs font-medium text-rq-text hover:bg-rq-hover disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-rq-accent px-4 py-2 text-xs font-medium text-white hover:opacity-90 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting && <Spinner size={13} />}
                <span>Submit</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default FeedbackModal;
