import { describe, expect, it } from "vitest";
import { resolveScheme, themePreferenceOf } from "../src/theme/preference";

describe("theme preference", () => {
  it("treats missing or unknown stored values as system", () => {
    expect(themePreferenceOf(null)).toBe("system");
    expect(themePreferenceOf("sepia")).toBe("system");
    expect(themePreferenceOf("dark")).toBe("dark");
  });

  it("follows the phone only when the preference is system", () => {
    expect(resolveScheme("system", true)).toBe("dark");
    expect(resolveScheme("system", false)).toBe("light");
    expect(resolveScheme("light", true)).toBe("light");
    expect(resolveScheme("dark", false)).toBe("dark");
  });
});
