import { describe, expect, it } from "vitest";
import { isNearBottom } from "../apps/frontend/web/src/components/chat-app";

describe("isNearBottom", () => {
  it("returns true when scrolled to the exact bottom", () => {
    expect(isNearBottom({ scrollHeight: 2000, scrollTop: 1400, clientHeight: 600 })).toBe(true);
  });

  it("returns true within the default 80px threshold", () => {
    expect(isNearBottom({ scrollHeight: 2000, scrollTop: 1320, clientHeight: 600 })).toBe(true);
  });

  it("returns false when scrolled above the threshold", () => {
    expect(isNearBottom({ scrollHeight: 2000, scrollTop: 1319, clientHeight: 600 })).toBe(false);
    expect(isNearBottom({ scrollHeight: 2000, scrollTop: 320, clientHeight: 600 })).toBe(false);
  });

  it("respects a custom threshold", () => {
    expect(isNearBottom({ scrollHeight: 2000, scrollTop: 1350, clientHeight: 600 }, 40)).toBe(false);
    expect(isNearBottom({ scrollHeight: 2000, scrollTop: 1360, clientHeight: 600 }, 40)).toBe(true);
  });
});
