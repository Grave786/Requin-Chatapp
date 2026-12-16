import { useState, useEffect } from "react";

const THEME_KEY = "rq-theme";

export function getTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch (e) {
    // Ignore storage access errors
  }
  return "dark";
}

export function setTheme(theme) {
  const nextTheme = theme === "light" ? "light" : "dark";
  try {
    localStorage.setItem(THEME_KEY, nextTheme);
  } catch (e) {
    // Ignore storage access errors
  }
  if (typeof document !== "undefined" && document.documentElement) {
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("rq-theme-change", { detail: nextTheme }));
  }
  return nextTheme;
}

export function toggleTheme() {
  const current = getTheme();
  const next = current === "dark" ? "light" : "dark";
  return setTheme(next);
}

export function initTheme() {
  return setTheme(getTheme());
}

export function useTheme() {
  const [theme, setThemeState] = useState(() => getTheme());

  useEffect(() => {
    const onThemeChange = (e) => {
      setThemeState(e?.detail === "light" || e?.detail === "dark" ? e.detail : getTheme());
    };
    const onStorage = (e) => {
      if (e.key === THEME_KEY) {
        setThemeState(getTheme());
      }
    };
    window.addEventListener("rq-theme-change", onThemeChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("rq-theme-change", onThemeChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return theme;
}
