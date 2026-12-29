import { describe, expect, it } from "vitest";
import { placePopover } from "../src/ui/popover-position";

const screen = { width: 400, height: 800 };
const insets = { top: 50, bottom: 30 };
const size = { width: 160, height: 120 };

describe("placePopover", () => {
  it("opens under its button, lined up with the chosen edge", () => {
    const anchor = { x: 200, y: 100, width: 44, height: 44 };
    expect(placePopover({ anchor, size, side: "bottom", align: "start", screen, insets })).toEqual({ left: 200, top: 148 });
    expect(placePopover({ anchor, size, side: "bottom", align: "end", screen, insets })).toEqual({ left: 84, top: 148 });
  });

  it("flips to the side that has room", () => {
    const low = { x: 20, y: 700, width: 200, height: 48 };
    expect(placePopover({ anchor: low, size, side: "bottom", align: "start", screen, insets }).top).toBe(576);
    const high = { x: 20, y: 60, width: 200, height: 48 };
    expect(placePopover({ anchor: high, size, side: "top", align: "start", screen, insets }).top).toBe(112);
  });

  it("never leaves the screen", () => {
    const anchor = { x: 380, y: 100, width: 20, height: 20 };
    expect(placePopover({ anchor, size, side: "bottom", align: "start", screen, insets }).left).toBe(228);
    const tall = { width: 160, height: 900 };
    expect(placePopover({ anchor, size: tall, side: "bottom", align: "start", screen, insets }).top).toBe(54);
  });
});
