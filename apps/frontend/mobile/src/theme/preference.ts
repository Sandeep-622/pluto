export type ThemePreference = "system" | "light" | "dark";
export type ColorScheme = "light" | "dark";

// Same key and values as the web app's localStorage entry.
export const themeStorageKey = "pluto-theme-v1";

export function themePreferenceOf(value: unknown): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function resolveScheme(preference: ThemePreference, systemDark: boolean): ColorScheme {
  if (preference !== "system") return preference;
  return systemDark ? "dark" : "light";
}
