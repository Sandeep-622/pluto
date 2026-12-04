"use client";

import { useTheme } from "@/lib/theme";
import { Icon } from "./icon";

export function ThemeToggle() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      onClick={toggleTheme}
    >
      <Icon name={isDark ? "sun" : "moon"} size={14} />
      <span>{isDark ? "Light" : "Dark"}</span>
    </button>
  );
}
