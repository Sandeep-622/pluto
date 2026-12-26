import { describe, expect, it } from "vitest";
import { resolveTheme, THEME_STORAGE_KEY, themeOf, themeScript } from "../apps/frontend/web/src/lib/theme";

describe("theme helpers", () => {
  it("normalizes unknown preferences to system", () => {
    expect(themeOf("light")).toBe("light");
    expect(themeOf("dark")).toBe("dark");
    expect(themeOf("system")).toBe("system");
    expect(themeOf("sepia")).toBe("system");
    expect(themeOf(null)).toBe("system");
    expect(themeOf(undefined)).toBe("system");
  });

  it("resolves light, dark, and system preferences accurately", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("light", false)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("dark", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("system", true)).toBe("dark");
  });

  it("embeds the storage key in the pre-paint head script", () => {
    expect(themeScript).toContain(THEME_STORAGE_KEY);
    expect(themeScript).toContain("dataset.theme");
  });
});
