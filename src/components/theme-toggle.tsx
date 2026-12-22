"use client";

import { useRef, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "@/lib/theme";
import { Icon } from "./icon";

export function ThemeToggle() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const activeTransition = useRef<ViewTransition | null>(null);
  const isDark = resolvedTheme === "dark";
  const label = isDark ? "Switch to light mode" : "Switch to dark mode";

  function handleToggle(event: MouseEvent<HTMLButtonElement>) {
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      toggleTheme();
      return;
    }

    activeTransition.current?.skipTransition();
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const root = document.documentElement;
    root.style.setProperty("--theme-origin-x", `${x}px`);
    root.style.setProperty("--theme-origin-y", `${y}px`);
    root.style.setProperty("--theme-radius", `${Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))}px`);
    root.dataset.themeTransition = "active";
    const transition = document.startViewTransition(() => flushSync(toggleTheme));
    activeTransition.current = transition;
    const cleanup = () => {
      if (activeTransition.current !== transition) return;
      activeTransition.current = null;
      delete root.dataset.themeTransition;
      root.style.removeProperty("--theme-origin-x");
      root.style.removeProperty("--theme-origin-y");
      root.style.removeProperty("--theme-radius");
    };
    void transition.finished.then(cleanup, cleanup);
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={label}
      title={label}
      onClick={handleToggle}
    >
      <span className="theme-icon theme-icon-sun"><Icon name="sun" size={18} /></span>
      <span className="theme-icon theme-icon-moon"><Icon name="moon" size={18} /></span>
    </button>
  );
}
