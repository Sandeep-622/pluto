import type { Conversation } from "@pluto/shared/history";

type KeyValueStore = { get: (key: string) => string | null; set: (key: string, value: string) => boolean };
type SeenTimes = Record<string, number>;

const seenKey = "group-seen-v1";

function parseSeen(raw: string | null): SeenTimes {
  try {
    const parsed: unknown = JSON.parse(raw ?? "{}");
    if (!parsed || typeof parsed !== "object") return {};
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, number] => Number.isFinite(entry[1])));
  } catch {
    return {};
  }
}

// When this person last looked at each study group on this phone. Zero, or no entry, means never.
export function createSeenGroups(storage: KeyValueStore) {
  let times: SeenTimes | null = null;
  const listeners = new Set<() => void>();
  const read = () => (times ??= parseSeen(storage.get(seenKey)));

  function write(id: string, at: number): void {
    times = { ...read(), [id]: at };
    storage.set(seenKey, JSON.stringify(times));
    listeners.forEach((notify) => notify());
  }

  return {
    read,
    markSeen(id: string, at: number): void {
      if ((read()[id] ?? 0) < at) write(id, at);
    },
    markUnread(id: string): void {
      if (read()[id] !== 0) write(id, 0);
    },
    // The stored copy is already gone; this drops the one in memory.
    reset(): void {
      times = null;
      listeners.forEach((notify) => notify());
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }
  };
}

// Groups with activity after they were last seen. The open group is never unread.
export function findUnreadGroups(conversations: Conversation[], activeId: string | null, seen: SeenTimes): ReadonlySet<string> {
  return new Set(conversations
    .filter((item) => item.type === "group" && item.id !== activeId && item.updatedAt > (seen[item.id] ?? 0))
    .map((item) => item.id));
}

export function sameGroups(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}
