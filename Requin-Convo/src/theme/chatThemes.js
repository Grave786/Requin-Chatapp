export const CHAT_COLOR_THEMES = [
  { id: "default", label: "Default", swatch: "#00A884" },
  { id: "emerald", label: "Emerald", swatch: "#0F766E", darkBg: "#0B1D1B", lightBg: "#E6F4F1" },
  { id: "ocean", label: "Ocean", swatch: "#0284C7", darkBg: "#0B1926", lightBg: "#E8F3FC" },
  { id: "indigo", label: "Indigo", swatch: "#4F46E5", darkBg: "#121329", lightBg: "#EEF0FF" },
  { id: "rose", label: "Rose", swatch: "#BE123C", darkBg: "#241019", lightBg: "#FCEBF0" },
  { id: "amber", label: "Amber", swatch: "#B45309", darkBg: "#21190D", lightBg: "#FDF4E6" },
];

// Static require map for assets/wallpapers (add require("../../assets/wallpapers/<file>") when image files are present)
export const CHAT_WALLPAPERS = [
  { id: "none", label: "None", tintDark: null, tintLight: null, image: null },
  { id: "midnight", label: "Midnight", tintDark: "#0B141A", tintLight: "#E5DDD5", image: null },
  { id: "forest", label: "Forest", tintDark: "#0D1F1A", tintLight: "#E3EFE9", image: null },
  { id: "dusk", label: "Dusk", tintDark: "#1B1526", tintLight: "#EFEAF6", image: null },
  { id: "carbon", label: "Carbon", tintDark: "#12161A", tintLight: "#E9ECEF", image: null },
];

export function resolveChatTheme({ colorId = "", wallpaperId = "", baseTheme }) {
  const isDark = baseTheme?.mode === "dark";
  const colorObj =
    CHAT_COLOR_THEMES.find((c) => c.id === colorId) || CHAT_COLOR_THEMES[0];
  const wallObj =
    CHAT_WALLPAPERS.find((w) => w.id === wallpaperId) || CHAT_WALLPAPERS[0];

  const colorBg = colorObj?.id !== "default"
    ? isDark
      ? colorObj.darkBg
      : colorObj.lightBg
    : null;
  const wallBg = wallObj?.id !== "none"
    ? isDark
      ? wallObj.tintDark
      : wallObj.tintLight
    : null;

  return {
    colorId: colorObj.id,
    wallpaperId: wallObj.id,
    chatBg: wallBg || colorBg || baseTheme?.chatBg || "#0B141A",
    wallpaperImage: wallObj?.image || null,
    accent: colorObj?.id !== "default" ? colorObj.swatch : baseTheme?.primary,
  };
}
