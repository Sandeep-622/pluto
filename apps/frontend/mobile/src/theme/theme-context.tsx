import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, useColorScheme } from "react-native";
import * as SystemUI from "expo-system-ui";
import { deviceStore } from "@/storage/local-store";
import { resolveScheme, themePreferenceOf, themeStorageKey, type ColorScheme, type ThemePreference } from "./preference";
import { palettes, type ThemeColors, type ThemeShadows } from "./tokens";

export type Theme = {
  scheme: ColorScheme;
  colors: ThemeColors;
  shadows: ThemeShadows;
  statusBarStyle: "light" | "dark";
};

type ThemePreferenceValue = {
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
  // Switches to the opposite of what is on screen, like the web toggle.
  toggle: () => void;
};

const themes: Record<ColorScheme, Theme> = {
  light: { scheme: "light", ...palettes.light, statusBarStyle: "dark" },
  dark: { scheme: "dark", ...palettes.dark, statusBarStyle: "light" }
};

const ThemeContext = createContext<Theme>(themes.light);
const PreferenceContext = createContext<ThemePreferenceValue | null>(null);

// Keeps native surfaces (keyboard, text selection, system dialogs) on the same theme as the app.
function applyToNative(preference: ThemePreference): void {
  Appearance.setColorScheme(preference === "system" ? "unspecified" : preference);
}

function readInitialPreference(): ThemePreference {
  const stored = themePreferenceOf(deviceStore.get(themeStorageKey));
  if (stored !== "system") applyToNative(stored);
  return stored;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemDark = useColorScheme() === "dark";
  const [preference, setStored] = useState<ThemePreference>(readInitialPreference);
  const scheme = resolveScheme(preference, systemDark);
  const theme = themes[scheme];

  const setPreference = useCallback((next: ThemePreference) => {
    setStored(next);
    deviceStore.set(themeStorageKey, next);
    applyToNative(next);
  }, []);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.colors.canvas);
  }, [theme]);

  const value = useMemo<ThemePreferenceValue>(
    () => ({ preference, setPreference, toggle: () => setPreference(scheme === "dark" ? "light" : "dark") }),
    [preference, scheme, setPreference]
  );

  return (
    <PreferenceContext.Provider value={value}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </PreferenceContext.Provider>
  );
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export function useThemePreference(): ThemePreferenceValue {
  const value = useContext(PreferenceContext);
  if (!value) throw new Error("useThemePreference must be used inside ThemeProvider.");
  return value;
}
