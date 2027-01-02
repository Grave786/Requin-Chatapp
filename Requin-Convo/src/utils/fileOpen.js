import {
  cacheDirectory,
  createDownloadResumable,
  deleteAsync,
  downloadAsync,
} from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { sanitizeFileName } from "../api/upload";

export async function downloadToCache(url, name, onProgress) {
  try {
    const targetUrl = String(url || "").trim();
    if (!targetUrl) {
      return { ok: false, uri: "", error: "Download link unavailable" };
    }
    if (!cacheDirectory) {
      return { ok: false, uri: "", error: "Cache directory unavailable" };
    }

    const safeName = sanitizeFileName(name || "file");
    const localUri = `${cacheDirectory}${Date.now()}-${safeName}`;

    let result = null;
    if (typeof onProgress === "function") {
      const resumable = createDownloadResumable(
        targetUrl,
        localUri,
        {},
        (progressEvent) => {
          try {
            const written = Number(progressEvent?.totalBytesWritten || 0);
            const expected = Number(
              progressEvent?.totalBytesExpectedToWrite || 0
            );
            if (expected > 0) {
              onProgress(Math.min(100, Math.round((written * 100) / expected)));
            }
          } catch {
            // ignore progress callback errors
          }
        }
      );
      result = await resumable.downloadAsync();
    } else {
      result = await downloadAsync(targetUrl, localUri);
    }

    if (!result?.uri) {
      return { ok: false, uri: "", error: "Could not download file" };
    }

    return { ok: true, uri: result.uri, error: "" };
  } catch (err) {
    return {
      ok: false,
      uri: "",
      error: err?.message || "Could not download file",
    };
  }
}

export async function openOrShare(localUri, mime) {
  try {
    const uri = String(localUri || "").trim();
    if (!uri) {
      return { ok: false, error: "File location unavailable" };
    }
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      return { ok: false, error: "Sharing is not available on this device" };
    }
    const options = mime ? { mimeType: String(mime) } : undefined;
    await Sharing.shareAsync(uri, options);
    return { ok: true, error: "" };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || "Could not open this file",
    };
  }
}

export async function cleanupCachedFile(localUri) {
  try {
    if (localUri) {
      await deleteAsync(localUri, { idempotent: true });
    }
    return { ok: true, error: "" };
  } catch (err) {
    return { ok: false, error: err?.message || "" };
  }
}
