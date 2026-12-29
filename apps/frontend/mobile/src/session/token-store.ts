import * as SecureStore from "expo-secure-store";
import { authStorageKey, restoreAuthSession, type AuthSession } from "@pluto/shared/auth";

// Readable after the first unlock, so a renewal that fires while the phone is locked can still save. Never copied to another device by backup.
const storeOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY
};

// Returns the stored session only if it still validates. An unreadable or invalid value counts as signed out, and invalid values are removed.
export async function loadStoredSession(): Promise<AuthSession | null> {
  const raw = await SecureStore.getItemAsync(authStorageKey, storeOptions).catch(() => null);
  if (raw === null) return null;
  const session = restoreAuthSession(raw);
  if (!session) await clearStoredSession();
  return session;
}

// Throws when the value cannot be stored, so sign-in or renewal can report the failure.
export async function saveStoredSession(session: AuthSession): Promise<void> {
  await SecureStore.setItemAsync(authStorageKey, JSON.stringify(session), storeOptions);
}

// Best effort. If the delete fails, restore still rejects the value once its token has expired.
export async function clearStoredSession(): Promise<void> {
  await SecureStore.deleteItemAsync(authStorageKey, storeOptions).catch(() => undefined);
}
