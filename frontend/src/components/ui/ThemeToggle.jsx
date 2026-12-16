import React, { useState } from "react";
import { Sun, Moon } from "lucide-react";
import { getTheme, toggleTheme } from "../../utilis/theme";
import { IconButton } from "./IconButton";

export function ThemeToggle({ className = "" }) {
  const [theme, setThemeState] = useState(() => getTheme());

  const handleToggle = () => {
    const next = toggleTheme();
    setThemeState(next);
  };

  return (
    <IconButton
      icon={theme === "dark" ? Sun : Moon}
      label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      onClick={handleToggle}
      className={className}
    />
  );
}
