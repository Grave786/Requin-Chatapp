import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  FileText,
  Music,
  Film,
  File as FileIcon,
  Send,
  AlertCircle,
  RotateCcw,
  CheckCircle2,
} from "lucide-react";
import ReadableBytes from "../../utilis/ReadableBytes";
import {
  FALLBACK_MAX_UPLOAD_BYTES,
  fetchUploadConfig,
} from "../../utilis/uploadToSpaces";
import { ModalShell, Spinner } from "../ui";

export const MAX_UPLOAD_FILES = 10;
export const MAX_UPLOAD_SIZE_BYTES = FALLBACK_MAX_UPLOAD_BYTES;
export const UPLOAD_ACCEPT_ATTR = "*/*";

function sanitizeFileName(rawName) {
  const base = String(rawName || "file").split(/[\\/]/).pop() || "file";
  return base.replace(/[^\w.\-() ]+/g, "_").slice(0, 120) || "file";
}

function validateClientFile(file, maxBytes = FALLBACK_MAX_UPLOAD_BYTES) {
  if (!file) return { ok: false, error: "Invalid file" };
  if (file.size <= 0) {
    return { ok: false, error: "Empty file (0 bytes)" };
  }
  if (file.size > maxBytes) {
    return { ok: false, error: "File is larger than 1 GB" };
  }
  const cleanName = sanitizeFileName(file.name);
  return { ok: true, cleanName };
}

function buildSanitizedFile(file, cleanName) {
  if (!file || file.name === cleanName) return file;
  try {
    return new File([file], cleanName, {
      type: file.type,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
}

export function FileSendDialog({
  open,
  files = [],
  conversationName = "conversation",
  onClose,
  onSendFile,
  onSendCaption,
}) {
  const [items, setItems] = useState([]);
  const [caption, setCaption] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [truncatedNotice, setTruncatedNotice] = useState(false);
  const [maxUploadBytes, setMaxUploadBytes] = useState(FALLBACK_MAX_UPLOAD_BYTES);

  const objectUrlsRef = useRef(new Set());
  const abortControllersRef = useRef(new Map());
  const captionRef = useRef(null);

  const revokeAllUrls = () => {
    for (const url of objectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    objectUrlsRef.current.clear();
  };

  useEffect(() => {
    if (!isUploading) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
      return "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isUploading]);

  useEffect(() => {
    if (!open) {
      for (const ctrl of abortControllersRef.current.values()) {
        try {
          ctrl.abort();
        } catch {
          // ignore
        }
      }
      abortControllersRef.current.clear();
      revokeAllUrls();
      setItems([]);
      setCaption("");
      setIsUploading(false);
      setTruncatedNotice(false);
      return;
    }

    let cancelled = false;
    fetchUploadConfig().then((limit) => {
      if (!cancelled && limit) {
        setMaxUploadBytes(limit);
      }
    });

    const rawList = Array.isArray(files) ? files : [];
    const clipped = rawList.slice(0, MAX_UPLOAD_FILES);
    setTruncatedNotice(rawList.length > MAX_UPLOAD_FILES);

    const nextItems = clipped.map((rawFile, idx) => {
      const check = validateClientFile(rawFile, maxUploadBytes);
      const cleanName = check.cleanName || sanitizeFileName(rawFile?.name);
      const sanitizedFile = check.ok ? buildSanitizedFile(rawFile, cleanName) : rawFile;
      const mime = String(rawFile?.type || "").toLowerCase();
      const isImg = mime.startsWith("image/");
      const isVideo = mime.startsWith("video/");
      let previewUrl = "";
      if (check.ok && (isImg || isVideo)) {
        try {
          previewUrl = URL.createObjectURL(rawFile);
          objectUrlsRef.current.add(previewUrl);
        } catch {
          previewUrl = "";
        }
      }
      return {
        id: `${Date.now()}-${idx}-${cleanName}`,
        file: sanitizedFile,
        name: cleanName,
        size: Number(rawFile?.size || 0),
        mime,
        isImg,
        isVideo,
        isAudio: mime.startsWith("audio/"),
        previewUrl,
        error: check.ok ? "" : check.error,
        status: check.ok ? "pending" : "invalid",
        progress: 0,
        loadedBytes: 0,
      };
    });

    setItems(nextItems);
    setCaption(String(files?.initialCaption || ""));
    setTimeout(() => captionRef.current?.focus(), 20);

    return () => {
      cancelled = true;
      revokeAllUrls();
    };
  }, [open, files, maxUploadBytes]);

  const validItems = useMemo(
    () => items.filter((it) => it.status !== "invalid"),
    [items]
  );

  const removeItem = (id) => {
    if (isUploading) return;
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target?.previewUrl) {
        try {
          URL.revokeObjectURL(target.previewUrl);
          objectUrlsRef.current.delete(target.previewUrl);
        } catch {
          // ignore
        }
      }
      return prev.filter((it) => it.id !== id);
    });
  };

  const cancelFileUpload = (id) => {
    const ctrl = abortControllersRef.current.get(id);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(id);
    }
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, status: "cancelled", progress: 0 } : it
      )
    );
  };

  const uploadSingleItem = async (item, itemCaption = "") => {
    const controller = new AbortController();
    abortControllersRef.current.set(item.id, controller);

    setItems((prev) =>
      prev.map((it) =>
        it.id === item.id
          ? { ...it, status: "uploading", progress: 0, error: "" }
          : it
      )
    );

    try {
      await onSendFile?.(item.file, {
        signal: controller.signal,
        ...(itemCaption ? { caption: itemCaption } : {}),
        onProgress: (info) => {
          const pct = typeof info === "object" ? Number(info?.percent || 0) : Number(info || 0);
          const loaded = typeof info === "object" ? Number(info?.loaded || 0) : 0;
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id ? { ...it, progress: pct, loadedBytes: loaded } : it
            )
          );
        },
      });
      abortControllersRef.current.delete(item.id);
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, status: "done", progress: 100, loadedBytes: it.size }
            : it
        )
      );
      return true;
    } catch (err) {
      abortControllersRef.current.delete(item.id);
      const isCanceled =
        err?.name === "CanceledError" ||
        err?.code === "ERR_CANCELED" ||
        controller.signal.aborted;
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: isCanceled ? "cancelled" : "error",
                error: isCanceled
                  ? "Cancelled"
                  : err?.response?.data?.msg ||
                    err?.response?.data?.message ||
                    "Upload failed",
              }
            : it
        )
      );
      return false;
    }
  };

  const handleSendAll = async () => {
    if (isUploading) return;
    const toUpload = items.filter(
      (it) =>
        it.status === "pending" ||
        it.status === "error" ||
        it.status === "cancelled"
    );
    if (toUpload.length === 0) return;

    const cleanedCaption = String(caption || "").replace(
      /^[\s\u200B\u200C\u200D\uFEFF]+|[\s\u200B\u200C\u200D\uFEFF]+$/g,
      ""
    );
    const hasCaption =
      cleanedCaption.replace(/[\s\u200B\u200C\u200D\uFEFF]/g, "").length > 0;

    setIsUploading(true);
    let allSucceeded = true;

    for (let idx = 0; idx < toUpload.length; idx += 1) {
      const item = toUpload[idx];
      const itemCaption = idx === 0 && hasCaption ? cleanedCaption : "";
      const ok = await uploadSingleItem(item, itemCaption);
      if (!ok) allSucceeded = false;
    }

    setIsUploading(false);
    if (allSucceeded) {
      onClose?.();
    }
  };

  const handleCaptionKeyDown = (e) => {
    if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
    const isTouchDevice =
      typeof window !== "undefined" &&
      ("ontouchstart" in window || navigator.maxTouchPoints > 0);
    if (e.key === "Enter" && !e.shiftKey && !isTouchDevice) {
      e.preventDefault();
      handleSendAll();
    }
  };

  const handleCaptionChange = (e) => {
    setCaption(e.target.value);
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  };

  if (!open) return null;

  const sendableCount = items.filter(
    (it) =>
      it.status === "pending" ||
      it.status === "error" ||
      it.status === "cancelled"
  ).length;
  const titleCount = validItems.length || items.length;
  const title = `Send ${titleCount} ${titleCount === 1 ? "file" : "files"} to ${conversationName}`;

  return (
    <ModalShell
      open={open}
      onClose={() => {
        if (!isUploading) onClose?.();
      }}
      title={title}
      width="max-w-lg"
    >
      <div className="space-y-4">
        {truncatedNotice && (
          <p className="text-xs text-amber-500">
            Only the first {MAX_UPLOAD_FILES} files were included.
          </p>
        )}

        <div className="max-h-72 overflow-y-auto rq-scroll space-y-2 pr-1">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-rq-line bg-rq-elevated p-2.5 flex items-center gap-3"
            >
              <div className="h-11 w-11 rounded-lg border border-rq-line bg-rq-panel flex items-center justify-center overflow-hidden shrink-0">
                {item.previewUrl && item.isImg ? (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="h-full w-full object-cover"
                  />
                ) : item.previewUrl && item.isVideo ? (
                  <video
                    src={item.previewUrl}
                    preload="metadata"
                    muted
                    className="h-full w-full object-cover"
                  />
                ) : item.isAudio ? (
                  <Music size={18} className="text-rq-accent" />
                ) : item.isVideo ? (
                  <Film size={18} className="text-rq-accent" />
                ) : item.name.toLowerCase().endsWith(".pdf") ? (
                  <FileText size={18} className="text-rq-accent" />
                ) : (
                  <FileIcon size={18} className="text-rq-muted" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-rq-text truncate">
                    {item.name}
                  </p>
                  <span className="text-[11px] text-rq-muted shrink-0">
                    {ReadableBytes(item.size)}
                  </span>
                </div>

                {item.error && (
                  <p className="mt-0.5 text-[11px] text-red-500 flex items-center gap-1">
                    <AlertCircle size={12} className="shrink-0" />
                    <span className="truncate">{item.error}</span>
                  </p>
                )}

                {item.status === "uploading" && (
                  <div className="mt-1.5 space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-rq-line overflow-hidden">
                      <div
                        className="h-full bg-rq-accent transition-all duration-150"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-rq-muted tabular-nums">
                      {item.progress}% · {ReadableBytes(item.loadedBytes || 0)} / {ReadableBytes(item.size)}
                    </p>
                  </div>
                )}

                {item.status === "done" && (
                  <p className="mt-0.5 text-[11px] text-emerald-500 flex items-center gap-1">
                    <CheckCircle2 size={12} />
                    <span>Sent</span>
                  </p>
                )}
              </div>

              <div className="shrink-0 flex items-center gap-1">
                {item.status === "uploading" && (
                  <button
                    type="button"
                    onClick={() => cancelFileUpload(item.id)}
                    className="p-1.5 rounded-lg text-rq-muted hover:text-red-500 hover:bg-rq-hover transition"
                    title="Cancel upload"
                    aria-label="Cancel upload"
                  >
                    <X size={14} />
                  </button>
                )}
                {item.status === "error" && !isUploading && (
                  <button
                    type="button"
                    onClick={() => uploadSingleItem(item)}
                    className="p-1.5 rounded-lg text-rq-accent hover:bg-rq-hover transition"
                    title="Retry"
                    aria-label="Retry upload"
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
                {item.status !== "uploading" && !isUploading && (
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="p-1.5 rounded-lg text-rq-muted hover:text-rq-text hover:bg-rq-hover transition"
                    title="Remove file"
                    aria-label="Remove file"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div>
          <textarea
            ref={captionRef}
            rows={1}
            value={caption}
            onChange={handleCaptionChange}
            onKeyDown={handleCaptionKeyDown}
            disabled={isUploading}
            placeholder="Add a caption (optional)..."
            className="w-full rounded-xl border border-rq-line bg-rq-elevated px-3 py-2 text-sm text-rq-text placeholder:text-rq-muted resize-none overflow-y-auto rq-scroll focus:outline-none focus:ring-2 focus:ring-rq-accent"
            style={{ maxHeight: "120px" }}
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isUploading}
            onClick={onClose}
            className="rounded-lg border border-rq-line bg-rq-elevated hover:bg-rq-hover text-rq-text px-4 py-2 text-sm font-medium disabled:opacity-40 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isUploading || sendableCount === 0}
            onClick={handleSendAll}
            className="rounded-lg bg-rq-accent hover:opacity-90 text-white px-4 py-2 text-sm font-medium disabled:opacity-40 transition inline-flex items-center gap-2"
          >
            {isUploading ? <Spinner size={15} /> : <Send size={15} />}
            <span>{isUploading ? "Sending..." : `Send (${sendableCount})`}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

export default FileSendDialog;
