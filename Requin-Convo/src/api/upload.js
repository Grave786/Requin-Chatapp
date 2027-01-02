import { File } from "expo-file-system";
import {
  cacheDirectory,
  copyAsync,
  createUploadTask,
  deleteAsync,
  FileSystemUploadType,
  getInfoAsync,
  uploadAsync,
} from "expo-file-system/legacy";
import apiClient from "./client";
import { API_URL } from "../config/env";
import { getToken } from "../storage/secureStore";
import { toId } from "../utils/format";

export const FALLBACK_MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB
export const MAX_UPLOAD_FILES = 10;
const UPLOAD_TIMEOUT_MS = 120000;
const STALL_TIMEOUT_MS = 60000;
const PART_CONCURRENCY = 3;
const COMPLETE_TIMEOUT_MS = 30000;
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

function parseS3ErrorXml(bodyText) {
  const text = String(bodyText || "");
  const codeMatch = text.match(/<Code>\s*([^<]+?)\s*<\/Code>/i);
  const msgMatch = text.match(/<Message>\s*([^<]+?)\s*<\/Message>/i);
  const code = codeMatch ? codeMatch[1].trim() : "";
  const msg = msgMatch ? msgMatch[1].replace(/\s+/g, " ").trim() : "";
  return { code, msg };
}

function buildStorageFailureError(status, bodyText) {
  const { code, msg } = parseS3ErrorXml(bodyText);
  if (__DEV__) {
    const safeMsg = (msg || String(bodyText || "")).replace(/\s+/g, " ").trim().slice(0, 60);
    console.log(`[storage] status=${status} code=${code || "none"} msg=${safeMsg}`);
  }
  let friendly = `Storage upload failed (${status})`;
  if (status === 403 && code === "SignatureDoesNotMatch") {
    friendly = "Upload was rejected by storage (signature)";
  } else if (code) {
    friendly = `Storage upload failed (${status}: ${code})`;
  }
  const err = new Error(friendly);
  err.status = status;
  err.s3Code = code;
  err.response = {
    status,
    data: { msg: friendly },
  };
  return err;
}

function buildSignedPutHeaders(url, contentType, extraHeaders) {
  const headers = {};
  if (extraHeaders && typeof extraHeaders === "object") {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (v !== undefined && v !== null && String(k).toLowerCase() !== "authorization") {
        headers[k] = String(v);
      }
    }
  }
  if (contentType) {
    headers["Content-Type"] = contentType;
  }
  try {
    const parsed = new URL(url);
    const signedHeadersRaw = parsed.searchParams.get("X-Amz-SignedHeaders") || "";
    const signedList = signedHeadersRaw
      .split(";")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean);
    if (signedList.includes("x-amz-acl") && !headers["x-amz-acl"] && !headers["X-Amz-Acl"]) {
      headers["x-amz-acl"] = parsed.searchParams.get("x-amz-acl") || "private";
    }
  } catch {
    // ignore URL parse errors
  }
  return headers;
}

async function ensureFileUri(uri, cleanName) {
  const raw = String(uri || "");
  if (raw.startsWith("file://")) {
    return { fileUri: raw, cleanupUri: null };
  }
  const safeBase = sanitizeFileName(cleanName || "upload");
  const target = `${cacheDirectory}upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeBase}`;
  await copyAsync({ from: raw, to: target });
  return { fileUri: target, cleanupUri: target };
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
        reject(buildStorageFailureError(xhr.status, xhr.responseText));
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
  fileUri,
  url,
  headers,
  onProgress,
  signal,
}) {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "CanceledError";
    throw err;
  }

  let timedOut = false;
  let stallTimer = null;
  let task = null;

  const abortTask = () => {
    try {
      task?.cancelAsync?.();
    } catch {
      // ignore
    }
  };

  const resetStallTimer = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      timedOut = true;
      abortTask();
    }, STALL_TIMEOUT_MS);
  };

  const maxTimer = setTimeout(() => {
    timedOut = true;
    abortTask();
  }, UPLOAD_TIMEOUT_MS);

  const onOuterAbort = () => abortTask();
  signal?.addEventListener("abort", onOuterAbort, { once: true });
  resetStallTimer();

  const uploadOptions = {
    httpMethod: "PUT",
    uploadType: FileSystemUploadType.BINARY_CONTENT,
    headers,
  };

  try {
    let result;
    if (typeof createUploadTask === "function") {
      task = createUploadTask(url, fileUri, uploadOptions, ({ totalBytesSent }) => {
        resetStallTimer();
        onProgress?.(totalBytesSent);
      });
      result = await task.uploadAsync();
    } else {
      result = await uploadAsync(url, fileUri, uploadOptions);
    }

    if (!result) {
      throw new Error("Upload cancelled");
    }
    if (result.status < 200 || result.status >= 300) {
      throw buildStorageFailureError(result.status, result.body);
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

  const { fileUri, cleanupUri } = await ensureFileUri(file.uri, cleanName);
  let localFile = null;
  let totalSize = 0;
  try {
    const info = await getInfoAsync(fileUri, { size: true });
    if (!info?.exists) {
      throw new Error("Selected file could not be read");
    }
    totalSize = Math.trunc(Number(info.size || 0));
    localFile = new File(fileUri);
  } catch (e) {
    if (cleanupUri) {
      deleteAsync(cleanupUri, { idempotent: true }).catch(() => {});
    }
    throw e;
  }
  if (!Number.isFinite(totalSize) || totalSize <= 0) {
    if (cleanupUri) {
      deleteAsync(cleanupUri, { idempotent: true }).catch(() => {});
    }
    throw new Error("File is empty or unreadable");
  }

  let initRes;
  try {
    initRes = await apiClient.post(
      "/api/uploads/init",
      {
        fileName: cleanName,
        size: totalSize,
        mimeType: safeContentType,
        conversationType,
        conversationId: toId(conversationId),
      },
      { timeout: UPLOAD_TIMEOUT_MS, signal }
    );
  } catch (e) {
    if (cleanupUri) {
      deleteAsync(cleanupUri, { idempotent: true }).catch(() => {});
    }
    throw e;
  }

  const {
    mode,
    uploadId,
    key,
    partSize,
    putUrl,
    parts = [],
    headers: signedHeaders,
    contentType: signedContentType,
  } = initRes.data || {};
  if (!uploadId || !key) {
    if (cleanupUri) {
      deleteAsync(cleanupUri, { idempotent: true }).catch(() => {});
    }
    throw new Error("Invalid upload initialization response");
  }

  const activeXhrs = new Set();
  const registerXhr = (xhr) => activeXhrs.add(xhr);
  let slotReleased = false;

  const abortOnServer = () => {
    for (const xhr of activeXhrs) {
      try {
        xhr.abort();
      } catch {
        // ignore
      }
    }
    activeXhrs.clear();
    if (!slotReleased) {
      slotReleased = true;
      apiClient.post("/api/uploads/abort", { key, uploadId }).catch(() => {});
    }
  };

  signal?.addEventListener("abort", abortOnServer, { once: true });

  try {
    if (mode === "single") {
      const token = await getToken();
      const backendDataUrl = `${API_URL}/api/uploads/${encodeURIComponent(uploadId)}/data`;
      const putHeaders = {
        "Content-Type": "application/octet-stream",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      await uploadSingleWithTask({
        fileUri,
        url: backendDataUrl,
        headers: putHeaders,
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
        { timeout: COMPLETE_TIMEOUT_MS, signal }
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
      { timeout: COMPLETE_TIMEOUT_MS, signal }
    );
    onProgress?.({ loaded: totalSize, total: totalSize, percent: 100 });
    return compRes.data?.file || { key, uploadId };
  } catch (err) {
    abortOnServer();
    throw err;
  } finally {
    signal?.removeEventListener("abort", abortOnServer);
    if (cleanupUri) {
      deleteAsync(cleanupUri, { idempotent: true }).catch(() => {});
    }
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

  try {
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
        { timeout: COMPLETE_TIMEOUT_MS, signal }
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
        { timeout: COMPLETE_TIMEOUT_MS, signal }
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
      { timeout: COMPLETE_TIMEOUT_MS, signal }
    );
    return res.data?.data || null;
  } catch (err) {
    const status = err?.response?.status ?? err?.status ?? "none";
    const msg = String(
      err?.response?.data?.message || err?.response?.data?.msg || err?.message || "send failed"
    ).slice(0, 80);
    console.warn(`[media] sendFileMessage status=${status} error=${msg}`);
    throw err;
  }
}
