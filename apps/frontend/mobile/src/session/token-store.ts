import * as SecureStore from "expo-secure-store";
import { authStorageKey, restoreAuthSession, type AuthSession } from "@pluto/shared/auth";
import { deviceStore } from "../storage/local-store";
import type { EndReason, StoredSession } from "./session-controller";

// Readable after the first unlock, so a renewal that fires while the phone is locked can still save. Never copied to another device by backup.
const storeOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY
};

// Written before a session is deleted and removed only when a new one is saved. If the delete fails, the next launch still
// knows that the stored session is over.
const endedKey = "session-ended";

// Reads, writes and deletes run one after another in the order they were asked for, so the last request decides what is stored.
let queue: Promise<unknown> = Promise.resolve();
let endings = 0;

function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
}

// Resolves to whether the stored session is gone.
async function deleteSession(): Promise<boolean> {
  try {
    await SecureStore.deleteItemAsync(authStorageKey, storeOptions);
    return true;
  } catch {
    return false;
  }
}

export function loadStoredSession(): Promise<StoredSession> {
  return inOrder(async () => {
    const ended = deviceStore.get(endedKey);
    if (ended !== null) {
      await deleteSession();
      return { session: null, expired: null, signedOut: ended === "signedOut" };
    }
    const raw = await SecureStore.getItemAsync(authStorageKey, storeOptions).catch(() => null);
    const session = raw === null ? null : restoreAuthSession(raw);
    // Validated as of the epoch, so only the expiry check is skipped.
    const expired = raw === null || session ? null : restoreAuthSession(raw, 0);
    // A malformed value counts as signed out and is removed.
    if (raw !== null && !session && !expired) await deleteSession();
    return { session, expired, signedOut: false };
  });
}

// Throws when the value cannot be stored, so sign-in or renewal can report the failure.
export function saveStoredSession(session: AuthSession): Promise<void> {
  const startedAt = endings;
  return inOrder(async () => {
    if (startedAt !== endings) return;
    await SecureStore.setItemAsync(authStorageKey, JSON.stringify(session), storeOptions);
    // A session that ended during the write keeps its mark, and the delete that follows removes this value.
    if (startedAt !== endings) return;
    deviceStore.remove(endedKey);
    if (deviceStore.get(endedKey) !== null) throw new Error("The stored session is still marked as ended.");
  });
}

// Resolves to whether the session cannot come back: it was deleted, or at least marked as ended.
export function clearStoredSession(reason: EndReason): Promise<boolean> {
  endings += 1;
  const marked = deviceStore.set(endedKey, reason);
  return inOrder(async () => (await deleteSession()) || marked);
}
