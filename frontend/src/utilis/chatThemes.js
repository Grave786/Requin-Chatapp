export const CHAT_COLOR_THEMES = [
  { id: "default", label: "Default", swatch: "#00A884", darkBg: "", lightBg: "" },
  { id: "emerald", label: "Emerald", swatch: "#0F766E", darkBg: "#0B1D1B", lightBg: "#E6F4F1" },
  { id: "ocean", label: "Ocean", swatch: "#0284C7", darkBg: "#0B1926", lightBg: "#E8F3FC" },
  { id: "indigo", label: "Indigo", swatch: "#4F46E5", darkBg: "#121329", lightBg: "#EEF0FF" },
  { id: "rose", label: "Rose", swatch: "#BE123C", darkBg: "#241019", lightBg: "#FCEBF0" },
  { id: "amber", label: "Amber", swatch: "#B45309", darkBg: "#21190D", lightBg: "#FDF4E6" },
];

export const CHAT_WALLPAPERS = [
  { id: "none", label: "None", src: "" },
  { id: "wallpaper_1", label: "Wallpaper 1", src: "/wallpapers/wallpaper_1.png" },
  { id: "wallpaper_2", label: "Wallpaper 2", src: "/wallpapers/wallpaper_2.jpg" },
  { id: "wallpaper_3", label: "Wallpaper 3", src: "/wallpapers/wallpaper_3.jpg" },
  { id: "wallpaper_4", label: "Wallpaper 4", src: "/wallpapers/wallpaper_4.png" },
  { id: "wallpaper_5", label: "Wallpaper 5", src: "/wallpapers/wallpaper_5.jpg" },
];

export function getContrastTextColor(hex) {
  const m = String(hex || "").trim().match(/^#([0-9a-fA-F]{6})$/);
  if (!m) return "#FFFFFF";
  const intVal = parseInt(m[1], 16);
  const r = ((intVal >> 16) & 255) / 255;
  const g = ((intVal >> 8) & 255) / 255;
  const b = (intVal & 255) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.6 ? "#111B21" : "#FFFFFF";
}

export function resolveChatTheme({
  colorId = "default",
  wallpaperId = "none",
  customColor = "",
  customWallpaperUrl = "",
  dimStrength = null,
  isDark = true,
} = {}) {
  const colorObj = CHAT_COLOR_THEMES.find((c) => c.id === colorId) || CHAT_COLOR_THEMES[0];
  const wallObj = CHAT_WALLPAPERS.find((w) => w.id === wallpaperId) || CHAT_WALLPAPERS[0];
  const validCustomColor = /^#[0-9a-fA-F]{6}$/.test(String(customColor || "").trim())
    ? String(customColor).trim()
    : "";
  const colorBg = !validCustomColor && colorObj.id !== "default"
    ? isDark
      ? colorObj.darkBg
      : colorObj.lightBg
    : "";
  const bubbleOut = validCustomColor || (colorObj.id !== "default" ? colorObj.swatch : "");
  const bubbleOutText = bubbleOut ? getContrastTextColor(bubbleOut) : "";
  const wallpaperUrl =
    wallpaperId === "custom" && customWallpaperUrl
      ? customWallpaperUrl
      : wallObj.src || "";
  const defaultDim = isDark ? 50 : 42;
  const dimPct =
    typeof dimStrength === "number" && Number.isFinite(dimStrength)
      ? Math.max(0, Math.min(90, dimStrength))
      : defaultDim;

  return {
    colorId: colorObj.id,
    wallpaperId: wallpaperId === "custom" && customWallpaperUrl ? "custom" : wallObj.id,
    backgroundColor: colorBg || "",
    wallpaperUrl,
    dimOpacity: dimPct / 100,
    dimStrength: dimPct,
    bubbleOut,
    bubbleOutText,
  };
}

export async function resizeWallpaperImage(file, maxDim = 1920) {
  if (!file || typeof document === "undefined") return file;
  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = imgUrl;
    });
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    if (!w || !h || (w <= maxDim && h <= maxDim && file.size <= 4 * 1024 * 1024)) {
      return file;
    }
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime =
      file.type === "image/png" || file.type === "image/webp"
        ? file.type
        : "image/jpeg";
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, outMime, 0.85)
    );
    if (!blob) return file;
    const ext = outMime === "image/png" ? "png" : outMime === "image/webp" ? "webp" : "jpg";
    return new File([blob], `wallpaper.${ext}`, { type: outMime });
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}
