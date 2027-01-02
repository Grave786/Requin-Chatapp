import * as Clipboard from "expo-clipboard";
import {
  cacheDirectory,
  EncodingType,
  getInfoAsync,
  writeAsStringAsync,
} from "expo-file-system/legacy";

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
