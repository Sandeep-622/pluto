import { createObservable } from "./observable";

type KeyValueStore = { get: (key: string) => string | null; set: (key: string, value: string) => boolean; remove: (key: string) => void };

const pendingKey = "pending-join-code";
// Long enough to sign in and answer the profile questions. An older link is not followed by surprise.
const keptForMs = 60 * 60 * 1000;

// The code in an invite link, /join?code=<code>, on the website or with the app's own scheme.
export function joinCodeFrom(path: string): string | null {
  const query = /(?:^|\/)join\/?\?([^#]*)/.exec(path)?.[1];
  return query === undefined ? null : new URLSearchParams(query).get("code")?.trim() || null;
}

/*
 * An invite that waits until this person is signed in and their chats have loaded. It is kept on the phone, because the
 * system can close the app while the sign-in window is open.
 */
export function createPendingJoin(storage: KeyValueStore, now: () => number = Date.now) {
  function read(): string | null {
    try {
      const saved = JSON.parse(storage.get(pendingKey) ?? "null") as { code?: unknown; at?: unknown } | null;
      const fresh = typeof saved?.at === "number" && Math.abs(now() - saved.at) < keptForMs;
      return fresh && typeof saved?.code === "string" ? saved.code : null;
    } catch {
      return null;
    }
  }

  const code = createObservable(read());
  return {
    code,
    keep(next: string): void {
      storage.set(pendingKey, JSON.stringify({ code: next, at: now() }));
      code.set(next);
    },
    clear(): void {
      storage.remove(pendingKey);
      code.set(null);
    }
  };
}
