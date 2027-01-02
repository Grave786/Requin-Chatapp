import * as Clipboard from "expo-clipboard";
import {
  cacheDirectory,
  copyAsync,
  EncodingType,
  getInfoAsync,
  writeAsStringAsync,
} from "expo-file-system/legacy";

export async function preparePastedImageUris(uris = []) {
  if (!Array.isArray(uris) || uris.length === 0) return [];
  const results = [];
  for (let i = 0; i < uris.length; i += 1) {
    const rawUri = String(uris[i] || "").trim();
    if (!rawUri) continue;
    try {
      const lower = rawUri.split("?")[0].toLowerCase();
      const isGif = lower.endsWith(".gif");
      const isWebp = lower.endsWith(".webp");
      const isPng = lower.endsWith(".png");
      const ext = isGif ? "gif" : isWebp ? "webp" : isPng ? "png" : "jpg";
      const mime = isGif
        ? "image/gif"
        : isWebp
        ? "image/webp"
        : isPng
        ? "image/png"
        : "image/jpeg";
      const name = `pasted-${Date.now()}-${i}.${ext}`;
      let finalUri = rawUri;
      if (cacheDirectory) {
        const destUri = `${cacheDirectory}${name}`;
        try {
          await copyAsync({ from: rawUri, to: destUri });
          finalUri = destUri;
        } catch {
          finalUri = rawUri;
        }
      }
      const info = await getInfoAsync(finalUri, { size: true }).catch(() => null);
      results.push({
        uri: finalUri,
        name,
        mime,
        type: mime,
        kind: "image",
        size: Number(info?.size || 0),
      });
    } catch {
      // skip unreadable uri
    }
  }
  return results;
}

export async function hasClipboardImage() {
  try {
    if (typeof Clipboard.hasImageAsync !== "function") return false;
    return Boolean(await Clipboard.hasImageAsync());
  } catch {
    return false;
  }
}

export async function getClipboardImage() {
  try {
    const hasImg = await hasClipboardImage();
    if (!hasImg) return null;

    if (typeof Clipboard.getImageAsync !== "function") return null;
    const img = await Clipboard.getImageAsync({ format: "png" });
    if (!img || !img.data || typeof img.data !== "string") return null;
    if (!cacheDirectory) return null;

    const base64 = img.data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "");
    if (!base64) return null;

    const ts = Date.now();
    const name = `pasted-${ts}.png`;
    const uri = `${cacheDirectory}${name}`;

    await writeAsStringAsync(uri, base64, {
      encoding: EncodingType.Base64,
    });

    const info = await getInfoAsync(uri, { size: true });
    const byteSize = Number(info?.size || 0);
    const fingerprint = `${byteSize}:${base64.slice(0, 64)}`;

    return {
      uri,
      name,
      mime: "image/png",
      type: "image/png",
      kind: "image",
      size: byteSize,
      width: Number(img?.size?.width || 0),
      height: Number(img?.size?.height || 0),
      fingerprint,
    };
  } catch {
    return null;
  }
}
