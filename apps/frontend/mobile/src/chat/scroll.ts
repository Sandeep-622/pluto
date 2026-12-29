export type ScrollPosition = { offset: number; viewport: number; content: number };

// A reader within this many points of the end counts as being at the end.
const endThreshold = 80;

export function distanceToEnd({ offset, viewport, content }: ScrollPosition): number {
  return Math.max(0, content - viewport - offset);
}

// Whether to keep following new text. Only moving up stops it: when an answer or the keyboard changes the layout, the end
// moves away for a moment while the offset stays, and that must not count as scrolling away.
export function nextFollowing(following: boolean, position: ScrollPosition, previousOffset: number): boolean {
  if (distanceToEnd(position) <= endThreshold) return true;
  return position.offset < previousOffset ? false : following;
}
