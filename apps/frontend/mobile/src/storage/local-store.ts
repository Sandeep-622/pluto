import Storage from "expo-sqlite/kv-store";

const userPrefix = "user:";

type LocalStore = {
  get: (key: string) => string | null;
  set: (key: string, value: string) => boolean;
  remove: (key: string) => void;
};

// Reads and writes are synchronous, so saved state is there on the first render. A failure never throws: reads count as
// empty, and `set` returns false.
function createStore(prefix: string): LocalStore {
  return {
    get(key) {
      try {
        return Storage.getItemSync(prefix + key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        Storage.setItemSync(prefix + key, value);
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        Storage.removeItemSync(prefix + key);
      } catch {
        // Nothing to undo: an unreadable store already counts as empty.
      }
    }
  };
}

// Settings that belong to the phone and survive sign-out, such as the theme.
export const deviceStore = createStore("");

// Anything about the signed-in person: chats, pins, profile. Signing out erases all of it.
export const userStore = createStore(userPrefix);

const clearListeners = new Set<() => void>();

// Runs `listener` after the store is erased, so copies in memory and other caches can be dropped too.
export function onUserStoreCleared(listener: () => void): void {
  clearListeners.add(listener);
}

export function clearUserStore(): boolean {
  try {
    for (const key of Storage.getAllKeysSync()) if (key.startsWith(userPrefix)) Storage.removeItemSync(key);
  } catch {
    // Nothing more can be done on this device; the session itself is stored separately.
  }
  clearListeners.forEach((notify) => notify());
  return true;
}

const ownerKey = "owner";

// A session can end without signing out. If someone else signs in next, the previous person's chats must not be there.
export function claimUserStore(owner: string): boolean {
  if (userStore.get(ownerKey) !== owner) clearUserStore();
  return userStore.set(ownerKey, owner);
}
