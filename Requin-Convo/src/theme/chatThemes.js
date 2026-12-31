export const CHAT_COLOR_THEMES = [
  { id: "default", label: "Default", swatch: "#00A884", darkBg: "", lightBg: "" },
  { id: "emerald", label: "Emerald", swatch: "#0F766E", darkBg: "#0B1D1B", lightBg: "#E6F4F1" },
  { id: "ocean", label: "Ocean", swatch: "#0284C7", darkBg: "#0B1926", lightBg: "#E8F3FC" },
  { id: "indigo", label: "Indigo", swatch: "#4F46E5", darkBg: "#121329", lightBg: "#EEF0FF" },
  { id: "rose", label: "Rose", swatch: "#BE123C", darkBg: "#241019", lightBg: "#FCEBF0" },
  { id: "amber", label: "Amber", swatch: "#B45309", darkBg: "#21190D", lightBg: "#FDF4E6" },
];

export const CHAT_WALLPAPERS = [
  { id: "none", label: "None", image: null },
  { id: "wallpaper_1", label: "1", image: require("../../assets/wallpapers/wallpaper_1.png") },
  { id: "wallpaper_2", label: "2", image: require("../../assets/wallpapers/wallpaper_2.jpg") },
  { id: "wallpaper_3", label: "3", image: require("../../assets/wallpapers/wallpaper_3.jpg") },
  { id: "wallpaper_4", label: "4", image: require("../../assets/wallpapers/wallpaper_4.png") },
  { id: "wallpaper_5", label: "5", image: require("../../assets/wallpapers/wallpaper_5.jpg") },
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
  baseTheme,
}) {
  const isDark = baseTheme?.mode === "dark";
  const colorObj =
    CHAT_COLOR_THEMES.find((c) => c.id === colorId) || CHAT_COLOR_THEMES[0];
  const wallObj =
    CHAT_WALLPAPERS.find((w) => w.id === wallpaperId) || CHAT_WALLPAPERS[0];

  const validCustomColor = /^#[0-9a-fA-F]{6}$/.test(String(customColor || "").trim())
    ? String(customColor).trim()
    : "";

  const colorBg =
    !validCustomColor && colorObj.id !== "default"
      ? isDark
        ? colorObj.darkBg
        : colorObj.lightBg
      : null;

  const isCustomColor = Boolean(validCustomColor || colorObj.id !== "default");
  const bubbleOut = validCustomColor
    ? validCustomColor
    : colorObj.id !== "default"
    ? colorObj.swatch
    : baseTheme?.bubbleOut;
  const bubbleOutText = isCustomColor
    ? getContrastTextColor(bubbleOut)
    : baseTheme?.bubbleOutText;

  const wallpaperImage =
    wallpaperId === "custom" && customWallpaperUrl
      ? { uri: customWallpaperUrl }
      : wallObj.image || null;

  const defaultDim = isDark ? 48 : 42;
  const dimPct =
    typeof dimStrength === "number" && Number.isFinite(dimStrength)
      ? Math.max(0, Math.min(90, dimStrength))
      : defaultDim;

  return {
    colorId: colorObj.id,
    wallpaperId: wallpaperId === "custom" && customWallpaperUrl ? "custom" : wallObj.id,
    chatBg: colorBg || baseTheme?.chatBg || "#0B141A",
    wallpaperImage,
    dimOpacity: dimPct / 100,
    dimStrength: dimPct,
    accent: isCustomColor ? bubbleOut : baseTheme?.primary,
    bubbleOut,
    bubbleOutText,
  };
}
