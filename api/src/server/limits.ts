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

const calcVisitors = new Map<string, { started: number; count: number }>();
const calcLimit = 240;

/** Group calculator edits: saved a moment after typing stops, so a generous per-minute budget. */
export function allowRoomCalcUpdate(visitor: string): boolean {
  const now = Date.now();
  for (const [key, value] of calcVisitors) {
    if (now - value.started >= windowMs) calcVisitors.delete(key);
  }
  const current = calcVisitors.get(visitor) ?? { started: now, count: 0 };
  if (current.count >= calcLimit || (!calcVisitors.has(visitor) && calcVisitors.size >= 1000)) return false;
  current.count += 1;
  calcVisitors.set(visitor, current);
  return true;
}

const hourWindowMs = 60 * 60 * 1000;
const roomBotBuckets = new Map<string, { started: number; count: number }>();
const userBotBuckets = new Map<string, { started: number; count: number }>();

function positiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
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

export type BotQuotaResult =
  | { allowed: true }
  | { allowed: false; retryAfterSec: number; reason: string };

export function reserveRoomBotQuota(
  roomId: string,
  userId: string,
  nowMs = Date.now(),
  limits?: { roomHourly?: number; userHourly?: number }
): BotQuotaResult {
  const roomLimit = limits?.roomHourly ?? positiveIntEnv("ROOM_BOT_HOURLY_LIMIT", 40);
  const userLimit = limits?.userHourly ?? positiveIntEnv("USER_BOT_HOURLY_LIMIT", 25);

  for (const [key, bucket] of roomBotBuckets) {
    if (nowMs - bucket.started >= hourWindowMs) roomBotBuckets.delete(key);
  }
  for (const [key, bucket] of userBotBuckets) {
    if (nowMs - bucket.started >= hourWindowMs) userBotBuckets.delete(key);
  }

  const roomBucket = roomBotBuckets.get(roomId) ?? { started: nowMs, count: 0 };
  if (roomBucket.count >= roomLimit) {
    const retryAfterSec = Math.max(1, Math.ceil((roomBucket.started + hourWindowMs - nowMs) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      reason: "This study group has reached its hourly @medeula question limit. Please try again shortly."
    };
  }

  const userBucket = userBotBuckets.get(userId) ?? { started: nowMs, count: 0 };
  if (userBucket.count >= userLimit) {
    const retryAfterSec = Math.max(1, Math.ceil((userBucket.started + hourWindowMs - nowMs) / 1000));
    return {
      allowed: false,
      retryAfterSec,
      reason: "You have reached your hourly @medeula study group question limit. Please try again shortly."
    };
  }

  roomBucket.count += 1;
  roomBotBuckets.set(roomId, roomBucket);
  userBucket.count += 1;
  userBotBuckets.set(userId, userBucket);
  return { allowed: true };
}

export function resetRoomBotQuotas(): void {
  roomBotBuckets.clear();
  userBotBuckets.clear();
}
