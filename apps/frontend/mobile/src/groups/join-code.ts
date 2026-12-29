import { createObservable } from "./observable";

export type KeyValueStore = { get: (key: string) => string | null; set: (key: string, value: string) => boolean; remove: (key: string) => void };

type Invite = { code: string; at: number; owner: string | null };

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
 * system can close the app while the sign-in window is open. An invite opened while signed out belongs to the first
 * person who signs in; one opened while signed in belongs to that person.
 */
export function createPendingJoin(storage: KeyValueStore, signedInEmail: () => string | null, now: () => number = () => Date.now()) {
  const isFresh = ({ at }: Invite) => Math.abs(now() - at) < keptForMs;

  function read(): Invite | null {
    try {
      const saved = JSON.parse(storage.get(pendingKey) ?? "null") as Partial<Invite> | null;
      if (typeof saved?.code !== "string" || typeof saved.at !== "number") return null;
      return { code: saved.code, at: saved.at, owner: typeof saved.owner === "string" ? saved.owner : null };
    } catch {
      return null;
    }
  }

  const saved = read();
  let invite = saved && isFresh(saved) ? saved : null;
  const code = createObservable(invite?.code ?? null);

  function set(next: Invite | null): void {
    invite = next;
    if (next) storage.set(pendingKey, JSON.stringify(next));
    else storage.remove(pendingKey);
    code.set(next?.code ?? null);
  }

  return {
    code,
    keep: (next: string) => set({ code: next, at: now(), owner: signedInEmail() }),
    clear: () => set(null),
    // The code to join with now, or null when it is too old or someone else's.
    codeFor(email: string): string | null {
      if (invite && (!isFresh(invite) || (invite.owner !== null && invite.owner !== email))) set(null);
      return invite?.code ?? null;
    },
    // Call when someone signs in.
    claim(email: string): void {
      if (!invite || invite.owner === email) return;
      set(invite.owner === null ? { ...invite, owner: email } : null);
    },
    // Call on sign-out.
    dropClaimed(): void {
      if (invite && invite.owner !== null) set(null);
    }
  };
}
