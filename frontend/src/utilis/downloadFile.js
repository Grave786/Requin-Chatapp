import React, { useState, useRef, useCallback, useEffect } from "react";
import { Download, X, Check, RotateCcw } from "lucide-react";
import { toast } from "react-toastify";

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

function triggerSameTabAnchor(href, fileName) {
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  link.rel = "noopener noreferrer";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadFile(
  url,
  fileName,
  { onProgress, fallbackSize = 0, signal } = {}
) {
  if (!url) throw new Error("Missing file URL");
  const safeName = sanitizeDownloadName(fileName, url);

  let response;
  try {
    response = await fetch(url, { mode: "cors", signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    console.debug("downloadFile CORS/fetch fallback:", err?.message || err);
    triggerSameTabAnchor(url, safeName);
    return { fallback: true, total: Number(fallbackSize) || 0 };
  }

  const headerLength = Number(response.headers.get("content-length")) || 0;
  const total = headerLength || Number(fallbackSize) || 0;

  let blob;
  if (response.body && typeof response.body.getReader === "function") {
    const reader = response.body.getReader();
    const chunks = [];
    let loaded = 0;
    let lastEmit = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const now = Date.now();
        if (now - lastEmit >= 100) {
          lastEmit = now;
          const percent =
            total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : null;
          onProgress?.({ loaded, total, percent });
        }
      }
    }
    onProgress?.({ loaded, total: total || loaded, percent: 100 });
    const contentType =
      response.headers.get("content-type") || "application/octet-stream";
    blob = new Blob(chunks, { type: contentType });
  } else {
    onProgress?.({ loaded: 0, total, percent: null });
    blob = await response.blob();
    onProgress?.({ loaded: blob.size, total: total || blob.size, percent: 100 });
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    triggerSameTabAnchor(objectUrl, safeName);
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }

  return { fallback: false, total: total || blob.size };
}

export function DownloadProgressButton({
  url,
  fileName,
  fileSize = 0,
  onKnownSize,
  compact = false,
  className = "",
}) {
  const [status, setStatus] = useState("idle"); // idle | downloading | done | error
  const [percent, setPercent] = useState(null);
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
      if (!url || status === "downloading") return;

      const controller = new AbortController();
      abortRef.current = controller;
      setStatus("downloading");
      setPercent(fileSize > 0 ? 0 : null);

      try {
        const result = await downloadFile(url, fileName, {
          fallbackSize: fileSize,
          signal: controller.signal,
          onProgress: ({ total, percent: nextPct }) => {
            if (total > 0 && !fileSize) onKnownSize?.(total);
            setPercent(nextPct);
          },
        });
        if (result?.total > 0 && !fileSize) onKnownSize?.(result.total);
        setStatus("done");
        setPercent(100);
        doneTimerRef.current = setTimeout(() => {
          setStatus("idle");
          setPercent(null);
        }, 1800);
      } catch (err) {
        if (err?.name === "AbortError") {
          setStatus("idle");
          setPercent(null);
          return;
        }
        setStatus("error");
        setPercent(null);
        toast.error("Download failed", { toastId: "file-download-error" });
      } finally {
        abortRef.current = null;
      }
    },
    [url, fileName, fileSize, status, onKnownSize]
  );

  const handleCancel = useCallback((e) => {
    e?.stopPropagation();
    abortRef.current?.abort();
  }, []);

  const sizePx = compact ? 30 : 34;
  const r = compact ? 12 : 14;
  const circumference = 2 * Math.PI * r;
  const dashOffset =
    typeof percent === "number"
      ? circumference - (percent / 100) * circumference
      : circumference * 0.7;

  if (status === "downloading") {
    return (
      <div
        className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={handleCancel}
          aria-label={`Cancel downloading ${fileName || "file"}`}
          aria-valuenow={typeof percent === "number" ? percent : undefined}
          aria-valuemin={0}
          aria-valuemax={100}
          role="progressbar"
          title="Cancel download"
          style={{ width: sizePx, height: sizePx }}
          className="relative inline-flex items-center justify-center rounded-full bg-rq-panel border border-rq-line text-rq-text hover:bg-rq-hover transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rq-accent"
        >
          <svg
            width={sizePx}
            height={sizePx}
            viewBox={`0 0 ${sizePx} ${sizePx}`}
            className={`absolute inset-0 -rotate-90 ${
              percent === null ? "animate-spin" : ""
            }`}
          >
            <circle
              cx={sizePx / 2}
              cy={sizePx / 2}
              r={r}
              fill="none"
              stroke="var(--rq-line)"
              strokeWidth="2.5"
            />
            <circle
              cx={sizePx / 2}
              cy={sizePx / 2}
              r={r}
              fill="none"
              stroke="var(--rq-accent)"
              strokeWidth="2.5"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
            />
          </svg>
          <X size={12} className="relative z-10 text-rq-muted" />
        </button>
        {typeof percent === "number" && (
          <span className="text-[11px] font-medium text-rq-muted tabular-nums">
            {percent}%
          </span>
        )}
      </div>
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
