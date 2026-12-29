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

// Runs `listener` when the store is erased, so copies in memory and other caches can be dropped too.
export function onUserStoreCleared(listener: () => void): void {
  clearListeners.add(listener);
}

const succeeds = (step: () => unknown): boolean => {
  try {
    step();
    return true;
  } catch {
    return false;
  }
};

function eraseUserKeys(): boolean {
  let keys: string[] = [];
  if (!succeeds(() => { keys = Storage.getAllKeysSync(); })) return false;
  // Every key is tried, so one that fails does not keep the rest on the phone.
  return keys.filter((key) => key.startsWith(userPrefix) && !succeeds(() => Storage.removeItemSync(key))).length === 0;
}

// Returns whether everything is gone. The copies in memory are dropped either way.
export function clearUserStore(): boolean {
  const erased = eraseUserKeys();
  const forgotten = [...clearListeners].filter((notify) => !succeeds(notify)).length === 0;
  return erased && forgotten;
}

const ownerKey = `${userPrefix}owner`;

// Makes `owner` the person whose data is on this phone, and erases the data of anyone else first. Returns false when that
// could not be done or checked. The data must not be shown then.
export function claimUserStore(owner: string): boolean {
  try {
    if (Storage.getItemSync(ownerKey) === owner) return true;
    if (!clearUserStore()) return false;
    Storage.setItemSync(ownerKey, owner);
    return Storage.getItemSync(ownerKey) === owner;
  } catch {
    return false;
  }
}
