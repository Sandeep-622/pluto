const windowMs = 60000;
const visitors = new Map<string, { started: number; count: number }>();
let active = 0;

const messageLimit = 30;
const messageVisitors = new Map<string, { started: number; count: number }>();

/** Per-reader cap on plain room messages (they cost no model call, so this is looser than reserveRequest). */
export function allowRoomMessage(visitor: string): boolean {
  const now = Date.now();
  for (const [key, value] of messageVisitors) {
    if (now - value.started >= windowMs) messageVisitors.delete(key);
  }
  const current = messageVisitors.get(visitor) ?? { started: now, count: 0 };
  if (current.count >= messageLimit || (!messageVisitors.has(visitor) && messageVisitors.size >= 1000)) return false;
  current.count += 1;
  messageVisitors.set(visitor, current);
  return true;
}

export function reserveRequest(visitor = "shared"): (() => void) | undefined {
  const now = Date.now();
  for (const [key, value] of visitors) {
    if (now - value.started >= windowMs) visitors.delete(key);
  }
  const current = visitors.get(visitor) ?? { started: now, count: 0 };
  if (active >= 4 || current.count >= 8 || (!visitors.has(visitor) && visitors.size >= 1000)) return undefined;
  current.count += 1;
  visitors.set(visitor, current);
  active += 1;
  let released = false;
  return () => {
    if (!released) { active -= 1; released = true; }
  };
}
