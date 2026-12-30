type KeyValueStore = { get: (key: string) => string | null; set: (key: string, value: string) => boolean };

// Same key and format as the web app's localStorage entry.
export const pinnedKey = "pluto-pinned-v1";

function parsePins(raw: string | null): string[] {
  try {
    const saved: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export const allPinned = (ids: string[], pinned: string[]) => ids.every((id) => pinned.includes(id));

export function createPins(storage: KeyValueStore) {
  let pinned: string[] | null = null;
  const listeners = new Set<() => void>();
  const read = () => (pinned ??= parsePins(storage.get(pinnedKey)));

  return {
    read,
    // Unpins when every chat is already pinned. Otherwise pins the ones that are not.
    toggle(ids: string[]): void {
      const current = read();
      pinned = allPinned(ids, current) ? current.filter((id) => !ids.includes(id)) : [...ids.filter((id) => !current.includes(id)), ...current];
      storage.set(pinnedKey, JSON.stringify(pinned));
      listeners.forEach((notify) => notify());
    },
    // The stored copy is already gone; this drops the one in memory.
    reset(): void {
      pinned = null;
      listeners.forEach((notify) => notify());
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }
  };
}
