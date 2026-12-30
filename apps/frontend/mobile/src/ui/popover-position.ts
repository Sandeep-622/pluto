export type AnchorBox = { x: number; y: number; width: number; height: number };
export type PopoverSide = "top" | "bottom";
export type PopoverAlign = "start" | "end";

type Placement = {
  anchor: AnchorBox;
  size: { width: number; height: number };
  side: PopoverSide;
  align: PopoverAlign;
  screen: { width: number; height: number };
  insets: { top: number; bottom: number };
};

const gap = 4;
const margin = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)));
}

// Keeps the panel on the preferred side unless only the other side has room, and always inside the safe area.
export function placePopover({ anchor, size, side, align, screen, insets }: Placement): { left: number; top: number } {
  const above = anchor.y - gap - size.height;
  const below = anchor.y + anchor.height + gap;
  const minTop = insets.top + gap;
  const maxTop = screen.height - insets.bottom - gap - size.height;
  const fitsAbove = above >= minTop;
  const fitsBelow = below <= maxTop;
  const openAbove = side === "top" ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;
  const left = align === "start" ? anchor.x : anchor.x + anchor.width - size.width;
  return {
    left: clamp(left, margin, screen.width - margin - size.width),
    top: clamp(openAbove ? above : below, minTop, maxTop)
  };
}
