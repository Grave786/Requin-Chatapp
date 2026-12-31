export const CHAT_COLOR_THEMES = [
  { id: "default", label: "Default", swatch: "#00A884", darkBg: "", lightBg: "" },
  { id: "emerald", label: "Emerald", swatch: "#0F766E", darkBg: "#0B1D1B", lightBg: "#E6F4F1" },
  { id: "ocean", label: "Ocean", swatch: "#0284C7", darkBg: "#0B1926", lightBg: "#E8F3FC" },
  { id: "indigo", label: "Indigo", swatch: "#4F46E5", darkBg: "#121329", lightBg: "#EEF0FF" },
  { id: "rose", label: "Rose", swatch: "#BE123C", darkBg: "#241019", lightBg: "#FCEBF0" },
  { id: "amber", label: "Amber", swatch: "#B45309", darkBg: "#21190D", lightBg: "#FDF4E6" },
];

export const CHAT_WALLPAPERS = [
  { id: "none", label: "None", src: "", tintDark: "", tintLight: "" },
  { id: "midnight", label: "Midnight", src: "/wallpapers/midnight.png", tintDark: "#0B141A", tintLight: "#E5DDD5" },
  { id: "forest", label: "Forest", src: "/wallpapers/forest.png", tintDark: "#0D1F1A", tintLight: "#E3EFE9" },
  { id: "dusk", label: "Dusk", src: "/wallpapers/dusk.png", tintDark: "#1B1526", tintLight: "#EFEAF6" },
  { id: "carbon", label: "Carbon", src: "/wallpapers/carbon.png", tintDark: "#12161A", tintLight: "#E9ECEF" },
];

export function resolveChatTheme({ colorId = "default", wallpaperId = "none", isDark = true } = {}) {
  const colorObj = CHAT_COLOR_THEMES.find((c) => c.id === colorId) || CHAT_COLOR_THEMES[0];
  const wallObj = CHAT_WALLPAPERS.find((w) => w.id === wallpaperId) || CHAT_WALLPAPERS[0];
  const colorBg = colorObj.id !== "default" ? (isDark ? colorObj.darkBg : colorObj.lightBg) : "";
  const wallBg = wallObj.id !== "none" ? (isDark ? wallObj.tintDark : wallObj.tintLight) : "";
  return {
    colorId: colorObj.id,
    wallpaperId: wallObj.id,
    backgroundColor: wallBg || colorBg || "",
    wallpaperUrl: wallObj.src || "",
  };
}
