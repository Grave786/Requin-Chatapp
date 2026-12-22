import { File, UploadType } from "expo-file-system";
import apiClient from "./client";
import { toId } from "../utils/format";

export const FALLBACK_MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB
export const MAX_UPLOAD_FILES = 10;
const UPLOAD_TIMEOUT_MS = 120000;
const STALL_TIMEOUT_MS = 60000;
const PART_CONCURRENCY = 3;
const MAX_PART_RETRIES = 2;

const SAFE_INLINE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".pdf",
  ".mp3",
  ".wav",
  ".ogg",
  ".m4a",
  ".mp4",
  ".webm",
  ".txt",
]);

function resolveSafeContentType(cleanName, mimeType) {
  const dotIdx = cleanName.lastIndexOf(".");
  const ext = dotIdx >= 0 ? cleanName.slice(dotIdx).toLowerCase() : "";
  const rawMime = String(mimeType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (
    SAFE_INLINE_EXTENSIONS.has(ext) &&
    rawMime &&
    rawMime !== "text/html" &&
    rawMime !== "image/svg+xml"
  ) {
    return rawMime;
  }
  return "application/octet-stream";
}

let cachedMaxUploadBytes = null;

export function sanitizeFileName(rawName) {
  const base = String(rawName || "file").split(/[\\/]/).pop() || "file";
  return base.replace(/[^\w.\-() ]+/g, "_").slice(0, 120) || "file";
}

export async function fetchUploadConfig() {
  if (cachedMaxUploadBytes) return cachedMaxUploadBytes;
  try {
    const res = await apiClient.get("/api/uploads/config", { timeout: 10000 });
    const val = Number(res.data?.maxUploadBytes);
    if (Number.isFinite(val) && val > 0) {
      cachedMaxUploadBytes = val;
      return val;
    }
  } catch {
    // use fallback
  }
  return FALLBACK_MAX_UPLOAD_BYTES;
}

export function validateAttachmentFile(file, maxBytes = FALLBACK_MAX_UPLOAD_BYTES) {
  if (!file || !file.uri) return { ok: false, error: "Invalid file" };
  const size = Number(file.size || 0);
  if (size < 0) return { ok: false, error: "Invalid file size" };
  if (size > maxBytes) {
    return { ok: false, error: "File exceeds 1 GB limit" };
  }
  return { ok: true, cleanName: sanitizeFileName(file.name) };
}

function uploadBlobWithXhr({ url, blob, contentType, onProgress, signal, registerXhr }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "CanceledError";
      reject(err);
      return;
    }

    const xhr = new XMLHttpRequest();
    registerXhr?.(xhr);

    const onAbortSignal = () => {
      try {
        xhr.abort();
      } catch {
        // ignore
      }
    };
    signal?.addEventListener("abort", onAbortSignal, { once: true });

    xhr.open("PUT", url, true);
    xhr.timeout = UPLOAD_TIMEOUT_MS;
    if (contentType) {
      xhr.setRequestHeader("Content-Type", contentType);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(evt.loaded);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener("abort", onAbortSignal);
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader("ETag") || xhr.getResponseHeader("etag") || "";
        resolve(etag.replace(/^"+|"+$/g, "").trim());
      } else {
        const err = new Error(`Upload failed (${xhr.status})`);
        err.status = xhr.status;
        err.response = {
          status: xhr.status,
          data: { msg: `Storage upload failed (${xhr.status})` },
        };
        reject(err);
      }
    };

    xhr.ontimeout = () => {
      signal?.removeEventListener("abort", onAbortSignal);
      reject(new Error("Upload timed out"));
    };

    xhr.onerror = () => {
      signal?.removeEventListener("abort", onAbortSignal);
      reject(new Error("Network error during upload"));
    };

    xhr.onabort = () => {
      signal?.removeEventListener("abort", onAbortSignal);
      const err = new Error("Aborted");
      err.name = "CanceledError";
      reject(err);
    };

    xhr.send(blob);
  });
}

async function uploadPartWithRetry({
  partNumber,
  url,
  blob,
  onPartProgress,
  signal,
  registerXhr,
}) {
  let attempt = 0;
  while (true) {
    try {
      const etag = await uploadBlobWithXhr({
        url,
        blob,
        onProgress: onPartProgress,
        signal,
        registerXhr,
      });
      return { partNumber, etag: etag ? `"${etag}"` : "" };
    } catch (err) {
      if (err?.name === "CanceledError" || signal?.aborted) throw err;
      attempt += 1;
      if (attempt >= MAX_PART_RETRIES) throw err;
      const delay = 500 * Math.pow(2, attempt - 1);
      await new Promise((r) => setTimeout(r, delay));
    }
  }
}

async function uploadSingleWithTask({
  localFile,
  url,
  contentType,
  totalSize,
  onProgress,
  signal,
}) {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "CanceledError";
    throw err;
  }

  const taskController = new AbortController();
  let timedOut = false;
  let stallTimer = null;

  const resetStallTimer = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      timedOut = true;
      taskController.abort();
    }, STALL_TIMEOUT_MS);
  };

  const maxTimer = setTimeout(() => {
    timedOut = true;
    taskController.abort();
  }, UPLOAD_TIMEOUT_MS);

  const onOuterAbort = () => taskController.abort();
  signal?.addEventListener("abort", onOuterAbort, { once: true });
  resetStallTimer();

  const task = localFile.createUploadTask(url, {
    httpMethod: "PUT",
    uploadType: UploadType.BINARY_CONTENT,
    headers: {
      "Content-Type": contentType,
    },
    signal: taskController.signal,
    onProgress: ({ bytesSent }) => {
      resetStallTimer();
      onProgress?.(bytesSent);
    },
  });

  try {
    const result = await task.uploadAsync();
    if (result.status < 200 || result.status >= 300) {
      const err = new Error(`Storage upload failed (${result.status})`);
      err.status = result.status;
      err.response = {
        status: result.status,
        data: { msg: `Storage upload failed (${result.status})` },
      };
      throw err;
    }
    return result;
  } catch (err) {
    if (signal?.aborted && !timedOut) {
      const abortErr = new Error("Aborted");
      abortErr.name = "CanceledError";
      throw abortErr;
    }
    if (timedOut) {
      const timeoutErr = new Error("Upload timed out");
      timeoutErr.code = "ECONNABORTED";
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (stallTimer) clearTimeout(stallTimer);
    clearTimeout(maxTimer);
    signal?.removeEventListener("abort", onOuterAbort);
    try {
      task.release();
    } catch {
      // ignore
    }
  }
}

export async function uploadFileToSpaces(
  file,
  { conversationType, conversationId, onProgress, signal } = {}
) {
  if (!file?.uri) {
    throw new Error("Invalid file");
  }
  const cleanName = sanitizeFileName(file?.name);
  const mimeType = file?.type || "application/octet-stream";
  const safeContentType = resolveSafeContentType(cleanName, mimeType);

  const localFile = new File(file.uri);
  if (!localFile.exists) {
    throw new Error("Selected file could not be read");
  }
  const totalSize = Number(file?.size || localFile.size || 0);
  if (!Number.isFinite(totalSize) || totalSize <= 0) {
    throw new Error("File is empty or unreadable");
  }

  const initRes = await apiClient.post(
    "/api/uploads/init",
    {
      fileName: cleanName,
      size: totalSize,
      mimeType,
      conversationType,
      conversationId: toId(conversationId),
    },
    { timeout: UPLOAD_TIMEOUT_MS, signal }
  );

  const { mode, uploadId, key, partSize, putUrl, parts = [] } = initRes.data || {};
  if (!uploadId || !key) {
    throw new Error("Invalid upload initialization response");
  }

  const activeXhrs = new Set();
  const registerXhr = (xhr) => activeXhrs.add(xhr);

  const abortOnServer = () => {
    for (const xhr of activeXhrs) {
      try {
        xhr.abort();
      } catch {
        // ignore
      }
    }
    activeXhrs.clear();
    apiClient.post("/api/uploads/abort", { key, uploadId }).catch(() => {});
  };

  signal?.addEventListener("abort", abortOnServer, { once: true });

  try {
    if (mode === "single") {
      await uploadSingleWithTask({
        localFile,
        url: putUrl,
        contentType: safeContentType,
        totalSize,
        onProgress: (loaded) => {
          onProgress?.({
            loaded,
            total: totalSize,
            percent:
              totalSize > 0
                ? Math.min(99, Math.round((loaded * 100) / totalSize))
                : 0,
          });
        },
        signal,
      });

      const compRes = await apiClient.post(
        "/api/uploads/complete",
        { key, uploadId, parts: [] },
        { timeout: UPLOAD_TIMEOUT_MS, signal }
      );
      onProgress?.({ loaded: totalSize, total: totalSize, percent: 100 });
      return compRes.data?.file || { key, uploadId };
    }

    const partLoaded = new Array(parts.length).fill(0);
    const emitTotalProgress = () => {
      const loaded = partLoaded.reduce((sum, n) => sum + n, 0);
      const percent =
        totalSize > 0
          ? Math.min(99, Math.round((loaded * 100) / totalSize))
          : 0;
      onProgress?.({ loaded, total: totalSize, percent });
    };

    const completedParts = new Array(parts.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < parts.length) {
        const idx = cursor++;
        const part = parts[idx];
        const start = (part.partNumber - 1) * partSize;
        const end = Math.min(totalSize, start + partSize);
        const chunk = localFile.slice(start, end);

        const result = await uploadPartWithRetry({
          partNumber: part.partNumber,
          url: part.url,
          blob: chunk,
          onPartProgress: (loadedBytes) => {
            partLoaded[idx] = Math.min(chunk.size, loadedBytes);
            emitTotalProgress();
          },
          signal,
          registerXhr,
        });
        partLoaded[idx] = chunk.size;
        emitTotalProgress();
        completedParts[idx] = result;
      }
    };

    const workers = Array.from(
      { length: Math.min(PART_CONCURRENCY, parts.length) },
      () => worker()
    );
    await Promise.all(workers);

    const compRes = await apiClient.post(
      "/api/uploads/complete",
      { key, uploadId, parts: completedParts },
      { timeout: UPLOAD_TIMEOUT_MS, signal }
    );
    onProgress?.({ loaded: totalSize, total: totalSize, percent: 100 });
    return compRes.data?.file || { key, uploadId };
  } catch (err) {
    if (err?.name === "CanceledError" || signal?.aborted) {
      abortOnServer();
    }
    throw err;
  } finally {
    signal?.removeEventListener("abort", abortOnServer);
  }
}

export async function sendFileMessage({
  type = "dm",
  conversationId,
  title = "",
  userId,
  username,
  peerUsername,
  uploadedKey,
  uploadId,
  signal,
} = {}) {
  const uid = toId(userId);
  const cid = toId(conversationId);

  if (type === "channel") {
    const res = await apiClient.post(
      "/api/messages/get-channel-files",
      {
        uploadedKey,
        uploadId,
        sender: uid,
        senderName: username,
        from: username,
        channelId: cid,
      },
      { timeout: UPLOAD_TIMEOUT_MS, signal }
    );
    return res.data?.data || null;
  }

  if (type === "group") {
    const res = await apiClient.post(
      "/api/messages/getFiles",
      {
        uploadedKey,
        uploadId,
        sender: uid,
        from: username,
        chatId: cid,
        senderName: username,
        chatName: title,
      },
      { timeout: UPLOAD_TIMEOUT_MS, signal }
    );
    return res.data?.data || null;
  }

  const res = await apiClient.post(
    "/api/messages/get-files",
    {
      uploadedKey,
      uploadId,
      sender: uid,
      from: username,
      to: peerUsername,
    },
    { timeout: UPLOAD_TIMEOUT_MS, signal }
  );
  return res.data?.data || null;
}
