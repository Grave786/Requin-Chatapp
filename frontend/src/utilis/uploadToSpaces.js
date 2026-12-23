import axios from "axios";
import { getStoredToken } from "./authStorage";
import {
  uploadsConfigRoute,
  uploadsInitRoute,
  uploadsCompleteRoute,
  uploadsAbortRoute,
} from "./APIRoutes";

export const FALLBACK_MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB
const PART_CONCURRENCY = 3;
const MAX_PART_RETRIES = 3;

let cachedMaxUploadBytes = null;

export async function fetchUploadConfig() {
  if (cachedMaxUploadBytes) return cachedMaxUploadBytes;
  try {
    const res = await axios.get(uploadsConfigRoute);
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

function uploadBlobWithXhr({
  url,
  blob,
  contentType,
  authHeader,
  onProgress,
  signal,
  registerXhr,
}) {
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
    if (authHeader) {
      xhr.setRequestHeader("Authorization", authHeader);
    }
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
        reject(new Error(`Upload failed with status ${xhr.status}`));
      }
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

export async function uploadFileDirectToSpaces(
  file,
  { conversationType, conversationId, onProgress, signal } = {}
) {
  const initRes = await axios.post(
    uploadsInitRoute,
    {
      fileName: file.name,
      size: file.size,
      mimeType: file.type || "application/octet-stream",
      conversationType,
      conversationId,
    },
    { signal }
  );

  const { mode, uploadId, key, partSize, putUrl, parts = [] } = initRes.data || {};
  if (!uploadId || !key) {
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
      axios.post(uploadsAbortRoute, { key, uploadId }).catch(() => {});
    }
  };

  signal?.addEventListener("abort", abortOnServer, { once: true });

  try {
    if (mode === "single") {
      const dataUrl = uploadsInitRoute.replace(
        /\/init$/,
        `/${encodeURIComponent(uploadId)}/data`
      );
      const token = getStoredToken();
      const authHeader =
        axios.defaults.headers.common?.Authorization ||
        (token ? `Bearer ${token}` : "");

      await uploadBlobWithXhr({
        url: dataUrl,
        blob: file,
        contentType: "application/octet-stream",
        authHeader,
        onProgress: (loaded) => {
          onProgress?.({
            loaded,
            total: file.size,
            percent: file.size > 0 ? Math.min(99, Math.round((loaded * 100) / file.size)) : 0,
          });
        },
        signal,
        registerXhr,
      });

      const compRes = await axios.post(
        uploadsCompleteRoute,
        { key, uploadId, parts: [] },
        { signal }
      );
      onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
      return compRes.data?.file;
    }

    const partLoaded = new Array(parts.length).fill(0);
    const emitTotalProgress = () => {
      const loaded = partLoaded.reduce((sum, n) => sum + n, 0);
      const percent = file.size > 0 ? Math.min(99, Math.round((loaded * 100) / file.size)) : 0;
      onProgress?.({ loaded, total: file.size, percent });
    };

    const completedParts = new Array(parts.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < parts.length) {
        const idx = cursor++;
        const part = parts[idx];
        const start = (part.partNumber - 1) * partSize;
        const end = Math.min(file.size, start + partSize);
        const blob = file.slice(start, end);

        const result = await uploadPartWithRetry({
          partNumber: part.partNumber,
          url: part.url,
          blob,
          onPartProgress: (loadedBytes) => {
            partLoaded[idx] = Math.min(blob.size, loadedBytes);
            emitTotalProgress();
          },
          signal,
          registerXhr,
        });
        partLoaded[idx] = blob.size;
        emitTotalProgress();
        completedParts[idx] = result;
      }
    };

    const workers = Array.from(
      { length: Math.min(PART_CONCURRENCY, parts.length) },
      () => worker()
    );
    await Promise.all(workers);

    const compRes = await axios.post(
      uploadsCompleteRoute,
      { key, uploadId, parts: completedParts },
      { signal }
    );
    onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
    return compRes.data?.file;
  } catch (err) {
    abortOnServer();
    throw err;
  } finally {
    signal?.removeEventListener("abort", abortOnServer);
  }
}
