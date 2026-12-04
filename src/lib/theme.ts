"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "pluto-theme-v1";
const DARK_QUERY = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();

export const themeScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});var d=t==="dark"||(t!=="light"&&matchMedia(${JSON.stringify(DARK_QUERY)}).matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){}})();`;

export function themeOf(value: unknown): ThemePreference {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): ResolvedTheme {
  return preference === "dark" || (preference === "system" && prefersDark) ? "dark" : "light";
}

function readStoredPreference(): ThemePreference {
  try {
    return themeOf(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function readSystemDark(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia(DARK_QUERY).matches;
  } catch {
    return false;
  }
}

function readResolved(): ResolvedTheme {
  if (typeof document !== "undefined") {
    const attr = document.documentElement.dataset.theme;
    if (attr === "dark" || attr === "light") return attr;
  }
  return resolveTheme(readStoredPreference(), readSystemDark());
}

function applyResolved(resolved: ResolvedTheme) {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme(): {
  resolvedTheme: ResolvedTheme;
  toggleTheme: () => void;
  setTheme: (next: ThemePreference) => void;
} {
  const resolvedTheme = useSyncExternalStore(subscribe, readResolved, () => "light" as const);

  useEffect(() => {
    const preference = readStoredPreference();
    const initial = resolveTheme(preference, readSystemDark());
    if (document.documentElement.dataset.theme !== initial) {
      applyResolved(initial);
      listeners.forEach((listener) => listener());
    }
    if (preference !== "system") return;
    const media = window.matchMedia(DARK_QUERY);
    const onChange = () => {
      applyResolved(media.matches ? "dark" : "light");
      listeners.forEach((listener) => listener());
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [resolvedTheme]);

  const setTheme = useCallback((next: ThemePreference) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
    applyResolved(resolveTheme(next, readSystemDark()));
    listeners.forEach((listener) => listener());
  }, []);

  const toggleTheme = useCallback(() => {
    const current = readResolved();
    setTheme(current === "dark" ? "light" : "dark");
  }, [setTheme]);

  return { resolvedTheme, toggleTheme, setTheme };
}
