import * as SecureStore from "expo-secure-store";
import { authStorageKey, restoreAuthSession, type AuthSession } from "@pluto/shared/auth";

// Readable after the first unlock, so a renewal that fires while the phone is locked can still save. Never copied to another device by backup.
const storeOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY
};

export type StoredSession = {
  session: AuthSession | null;
  // Set when the saved token has expired but its account can still be renewed silently.
  expired: AuthSession | null;
};

const nothingStored: StoredSession = { session: null, expired: null };

// An unreadable or malformed value counts as signed out and is removed.
export async function loadStoredSession(): Promise<StoredSession> {
  const raw = await SecureStore.getItemAsync(authStorageKey, storeOptions).catch(() => null);
  if (raw === null) return nothingStored;
  const session = restoreAuthSession(raw);
  if (session) return { session, expired: null };
  // Validated as of the epoch, so only the expiry check is skipped.
  const expired = restoreAuthSession(raw, 0);
  if (!expired) await clearStoredSession();
  return { session: null, expired };
}

// Throws when the value cannot be stored, so sign-in or renewal can report the failure.
export async function saveStoredSession(session: AuthSession): Promise<void> {
  await SecureStore.setItemAsync(authStorageKey, JSON.stringify(session), storeOptions);
}

// Best effort. If the delete fails, restore still rejects the value once its token has expired.
export async function clearStoredSession(): Promise<void> {
  await SecureStore.deleteItemAsync(authStorageKey, storeOptions).catch(() => undefined);
}
