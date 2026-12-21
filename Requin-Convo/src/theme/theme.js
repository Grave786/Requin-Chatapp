import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const THEME_PREF_KEY = "requin:themePref";

export const THEMES = {
  light: {
    id: "light",
    mode: "light",
    statusBarStyle: "dark",
    // New design tokens
    primary: "#008069",
    accent: "#25D366",
    background: "#FFFFFF",
    surface: "#FFFFFF",
    surfaceAlt: "#F0F2F5",
    text: "#111B21",
    textSecondary: "#667781",
    border: "#E9EDEF",
    header: "#FFFFFF",
    headerText: "#008069",
    tabBar: "#FFFFFF",
    tabActive: "#008069",
    tabInactive: "#667781",
    bubbleOut: "#D9FDD3",
    bubbleIn: "#FFFFFF",
    bubbleOutText: "#111B21",
    bubbleInText: "#111B21",
    chatBg: "#EFEAE2",
    tickSeen: "#53BDEB",
    composerInput: "#FFFFFF",
    systemPill: "rgba(255, 255, 255, 0.90)",
    danger: "#D93025",
    success: "#1E8E3E",
    warning: "#E37400",
    overlay: "rgba(0, 0, 0, 0.45)",
    // Backward-compatible keys
    bg: "#FFFFFF",
    sidebar: "#FFFFFF",
    panel: "#F0F2F5",
    muted: "#667781",
    accentHover: "#006B58",
    accentSoft: "rgba(0, 128, 105, 0.12)",
    white: "#FFFFFF",
  },
  dark: {
    id: "dark",
    mode: "dark",
    statusBarStyle: "light",
    primary: "#00A884",
    accent: "#00A884",
    background: "#111B21",
    surface: "#111B21",
    surfaceAlt: "#202C33",
    text: "#E9EDEF",
    textSecondary: "#8696A0",
    border: "#222D34",
    header: "#202C33",
    headerText: "#E9EDEF",
    tabBar: "#111B21",
    tabActive: "#00A884",
    tabInactive: "#8696A0",
    bubbleOut: "#005C4B",
    bubbleIn: "#202C33",
    bubbleOutText: "#E9EDEF",
    bubbleInText: "#E9EDEF",
    chatBg: "#0B141A",
    tickSeen: "#53BDEB",
    composerInput: "#202C33",
    systemPill: "#182229",
    danger: "#F15C6D",
    success: "#25D366",
    warning: "#F59E0B",
    overlay: "rgba(0, 0, 0, 0.65)",
    // Backward-compatible keys
    bg: "#111B21",
    sidebar: "#202C33",
    panel: "#202C33",
    muted: "#8696A0",
    accentHover: "#008F70",
    accentSoft: "rgba(0, 168, 132, 0.16)",
    white: "#FFFFFF",
  },
  navy: {
    id: "navy",
    mode: "dark",
    statusBarStyle: "light",
    primary: "#3B82F6",
    accent: "#60A5FA",
    background: "#0A1628",
    surface: "#0F1F38",
    surfaceAlt: "#162A4A",
    text: "#E8EEF9",
    textSecondary: "#8FA3C4",
    border: "#1E3357",
    header: "#0F1F38",
    headerText: "#E8EEF9",
    tabBar: "#0F1F38",
    tabActive: "#60A5FA",
    tabInactive: "#8FA3C4",
    bubbleOut: "#1D4ED8",
    bubbleIn: "#162A4A",
    bubbleOutText: "#FFFFFF",
    bubbleInText: "#E8EEF9",
    chatBg: "#081120",
    tickSeen: "#7DD3FC",
    composerInput: "#162A4A",
    systemPill: "#0F1F38",
    danger: "#F87171",
    success: "#34D399",
    warning: "#FBBF24",
    overlay: "rgba(4, 10, 22, 0.72)",
    // Backward-compatible keys
    bg: "#0A1628",
    sidebar: "#0F1F38",
    panel: "#162A4A",
    muted: "#8FA3C4",
    accentHover: "#2563EB",
    accentSoft: "rgba(96, 165, 250, 0.16)",
    white: "#FFFFFF",
  },
  black: {
    id: "black",
    mode: "dark",
    statusBarStyle: "light",
    primary: "#00A884",
    accent: "#00A884",
    background: "#000000",
    surface: "#000000",
    surfaceAlt: "#121212",
    text: "#F2F2F2",
    textSecondary: "#8A8A8A",
    border: "#1F1F1F",
    header: "#000000",
    headerText: "#F2F2F2",
    tabBar: "#000000",
    tabActive: "#00A884",
    tabInactive: "#8A8A8A",
    bubbleOut: "#004D40",
    bubbleIn: "#1A1A1A",
    bubbleOutText: "#F2F2F2",
    bubbleInText: "#F2F2F2",
    chatBg: "#000000",
    tickSeen: "#53BDEB",
    composerInput: "#1A1A1A",
    systemPill: "#121212",
    danger: "#FF6B6B",
    success: "#25D366",
    warning: "#FBBF24",
    overlay: "rgba(0, 0, 0, 0.78)",
    // Backward-compatible keys
    bg: "#000000",
    sidebar: "#000000",
    panel: "#121212",
    muted: "#8A8A8A",
    accentHover: "#008F70",
    accentSoft: "rgba(0, 168, 132, 0.16)",
    white: "#FFFFFF",
  },
};

export const availableThemes = [
  {
    id: "light",
    label: "Light",
    preview: ["#FFFFFF", "#008069", "#EFEAE2"],
  },
  {
    id: "dark",
    label: "Dark",
    preview: ["#111B21", "#00A884", "#0B141A"],
  },
  {
    id: "navy",
    label: "Navy",
    preview: ["#0A1628", "#3B82F6", "#081120"],
  },
  {
    id: "black",
    label: "Black (AMOLED)",
    preview: ["#000000", "#00A884", "#121212"],
  },
];

const VALID_PREFS = new Set(["system", "light", "dark", "navy", "black"]);

const ThemeContext = createContext({
  theme: THEMES.dark,
  colors: THEMES.dark,
  themeId: "dark",
  preference: "dark",
  setPreference: () => {},
  isDark: true,
  availableThemes,
});

export function ThemeProvider({ children }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState("dark");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(THEME_PREF_KEY);
        if (mounted && saved && VALID_PREFS.has(saved)) {
          setPreferenceState(saved);
        }
      } catch {
        // ignore storage errors
      } finally {
        if (mounted) setHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const setPreference = useCallback(async (nextPref) => {
    if (!VALID_PREFS.has(nextPref)) return;
    setPreferenceState(nextPref);
    try {
      await AsyncStorage.setItem(THEME_PREF_KEY, nextPref);
    } catch {
      // ignore storage errors
    }
  }, []);

  const themeId =
    preference === "system"
      ? systemScheme === "dark"
        ? "dark"
        : "light"
      : preference;

  const theme = THEMES[themeId] || THEMES.light;
  const isDark = theme.mode === "dark";

  const value = useMemo(
    () => ({
      theme,
      colors: theme,
      themeId,
      preference,
      setPreference,
      isDark,
      availableThemes,
    }),
    [theme, themeId, preference, setPreference, isDark]
  );

  if (!hydrated) {
    return null;
  }

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
