import React, { useState, useRef, useCallback, useEffect } from "react";
import axios from "axios";
import { Download, Check, RotateCcw } from "lucide-react";
import { toast } from "react-toastify";
import { messageDownloadRoute } from "./APIRoutes";
import { Spinner } from "../components/ui";

export function sanitizeDownloadName(name, fallbackUrl = "") {
  let raw = String(name || "").trim();
  if (!raw && fallbackUrl) {
    try {
      const pathname = new URL(fallbackUrl).pathname;
      raw = decodeURIComponent(pathname.split("/").pop() || "");
    } catch {
      raw = String(fallbackUrl).split("?")[0].split("/").pop() || "";
    }
  }
  const cleaned = raw.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim();
  return cleaned || "download";
}

function triggerHiddenIframeDownload(signedUrl) {
  const iframe = document.createElement("iframe");
  iframe.style.display = "none";
  iframe.src = signedUrl;
  document.body.appendChild(iframe);
  setTimeout(() => {
    try {
      document.body.removeChild(iframe);
    } catch {
      // ignore
    }
  }, 60000);
}

const SAFE_INLINE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "pdf",
  "mp3",
  "wav",
  "ogg",
  "m4a",
  "mp4",
  "webm",
  "txt",
]);

function getUrlExtension(fileName = "", fallbackUrl = "") {
  const source = String(fileName || fallbackUrl || "").split("?")[0].split("#")[0];
  const idx = source.lastIndexOf(".");
  return idx >= 0 ? source.slice(idx + 1).toLowerCase() : "";
}

export async function openInlineFile(messageId, fallbackUrl = "", fileName = "") {
  const ext = getUrlExtension(fileName, fallbackUrl);
  if (!SAFE_INLINE_EXTENSIONS.has(ext)) {
    return downloadFile(fallbackUrl, fileName, { messageId });
  }
  if (messageId) {
    try {
      const res = await axios.get(messageDownloadRoute(messageId), {
        params: { disposition: "inline" },
      });
      if (res.data?.url) {
        window.open(res.data.url, "_blank", "noopener,noreferrer");
        return;
      }
    } catch {
      // fall back to stored URL if inline signing fails
    }
  }
  if (fallbackUrl) {
    window.open(fallbackUrl, "_blank", "noopener,noreferrer");
  }
}

export async function downloadFile(url, fileName, { messageId, signal } = {}) {
  if (messageId) {
    const res = await axios.get(messageDownloadRoute(messageId), { signal });
    const signedUrl = res.data?.url;
    if (!signedUrl) {
      throw new Error("Signed download URL missing");
    }
    triggerHiddenIframeDownload(signedUrl);
    return {
      fileName: res.data?.fileName || fileName,
      total: Number(res.data?.size || 0),
    };
  }

  if (!url) throw new Error("Missing file URL");
  const safeName = sanitizeDownloadName(fileName, url);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return { fileName: safeName, total: 0 };
}

export function DownloadProgressButton({
  messageId = "",
  url,
  fileName,
  fileSize = 0,
  onKnownSize,
  compact = false,
  className = "",
}) {
  const [status, setStatus] = useState("idle"); // idle | downloading | done | error
  const abortRef = useRef(null);
  const doneTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (abortRef.current) abortRef.current.abort();
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  const startDownload = useCallback(
    async (e) => {
      e?.stopPropagation();
      if ((!messageId && !url) || status === "downloading") return;

      const controller = new AbortController();
      abortRef.current = controller;
      setStatus("downloading");

      try {
        const result = await downloadFile(url, fileName, {
          messageId,
          signal: controller.signal,
        });
        if (result?.total > 0 && !fileSize) onKnownSize?.(result.total);
        setStatus("done");
        doneTimerRef.current = setTimeout(() => {
          setStatus("idle");
        }, 1800);
      } catch (err) {
        if (err?.name === "CanceledError" || err?.name === "AbortError") {
          setStatus("idle");
          return;
        }
        setStatus("error");
        toast.error("Download failed", { toastId: "file-download-error" });
      } finally {
        abortRef.current = null;
      }
    },
    [messageId, url, fileName, fileSize, status, onKnownSize]
  );

  const sizePx = compact ? 30 : 34;

  if (status === "downloading") {
    return (
      <span
        style={{ width: sizePx, height: sizePx }}
        className={`inline-flex items-center justify-center rounded-full border border-rq-line bg-rq-panel shrink-0 ${className}`}
        aria-label={`Preparing download for ${fileName || "file"}`}
      >
        <Spinner size={14} />
      </span>
    );
  }

  if (status === "done") {
    return (
      <div
        className={`inline-flex items-center gap-1 shrink-0 ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <span
          style={{ width: sizePx, height: sizePx }}
          className="inline-flex items-center justify-center rounded-full bg-rq-accent-soft text-rq-accent border border-rq-accent"
          aria-label="Downloaded"
        >
          <Check size={14} />
        </span>
        {!compact && (
          <span className="text-[11px] font-medium text-rq-accent">Downloaded</span>
        )}
      </div>
    );
  }

  if (status === "error") {
    return (
      <button
        type="button"
        onClick={startDownload}
        aria-label={`Retry downloading ${fileName || "file"}`}
        title="Download failed — click to retry"
        style={{ width: sizePx, height: sizePx }}
        className={`inline-flex items-center justify-center rounded-full border border-red-500/40 bg-rq-panel text-red-500 hover:bg-rq-hover transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent ${className}`}
      >
        <RotateCcw size={14} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={startDownload}
      aria-label={`Download ${fileName || "file"}`}
      title={`Download ${fileName || "file"}`}
      style={{ width: sizePx, height: sizePx }}
      className={`inline-flex items-center justify-center rounded-full border border-rq-line bg-rq-panel text-rq-text hover:border-rq-accent hover:text-rq-accent hover:bg-rq-hover transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent ${className}`}
    >
      <Download size={14} />
    </button>
  );
}
