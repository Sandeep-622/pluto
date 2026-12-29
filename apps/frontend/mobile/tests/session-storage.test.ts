import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseGoogleCredential, type AuthSession } from "@pluto/shared/auth";

const { disk, secure } = vi.hoisted(() => ({
  disk: { items: new Map<string, string>(), failing: new Set<string>() },
  secure: { value: null as string | null, failDelete: false }
}));

vi.mock("expo-sqlite/kv-store", () => {
  const check = (key: string) => { if (disk.failing.has(key) || disk.failing.has("*")) throw new Error("disk I/O error"); };
  return {
    default: {
      getItemSync: (key: string) => { check(key); return disk.items.get(key) ?? null; },
      setItemSync: (key: string, value: string) => { check(key); disk.items.set(key, value); },
      removeItemSync: (key: string) => { check(key); return disk.items.delete(key); },
      getAllKeysSync: () => { check("*"); return [...disk.items.keys()]; }
    }
  };
});

vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
  getItemAsync: async () => secure.value,
  setItemAsync: async (_key: string, value: string) => { secure.value = value; },
  deleteItemAsync: async () => { if (secure.failDelete) throw new Error("keychain busy"); secure.value = null; }
}));

const { claimUserStore, clearUserStore, onUserStoreCleared } = await import("../src/storage/local-store");
const { clearStoredSession, loadStoredSession, saveStoredSession } = await import("../src/session/token-store");

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const session: AuthSession = parseGoogleCredential(`${encode({})}.${encode({ email: "asha@example.com", exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`);
const forgotten = vi.fn();
onUserStoreCleared(forgotten);

beforeEach(() => {
  disk.items.clear();
  disk.failing.clear();
  Object.assign(secure, { value: null, failDelete: false });
  forgotten.mockClear();
});

describe("erasing a person's data", () => {
  it("keeps the phone's own settings", () => {
    disk.items = new Map([["theme", "dark"], ["user:pins", "[]"], ["user:owner", "asha@example.com"]]);
    expect(clearUserStore()).toBe(true);
    expect([...disk.items.keys()]).toEqual(["theme"]);
  });

  it("goes on after a key that cannot be erased, and reports it", () => {
    disk.items = new Map([["user:a", "1"], ["user:b", "2"], ["user:c", "3"]]);
    disk.failing.add("user:a");
    expect(clearUserStore()).toBe(false);
    expect([...disk.items.keys()]).toEqual(["user:a"]);
  });

  it("drops the copies in memory even when the disk fails", () => {
    disk.failing.add("*");
    expect(clearUserStore()).toBe(false);
    expect(forgotten).toHaveBeenCalledTimes(1);
  });
});

describe("claiming the data", () => {
  it("keeps the data of the same person, including from before this check", () => {
    disk.items = new Map([["user:owner", "asha@example.com"], ["user:chats", "hers"]]);
    expect(claimUserStore("asha@example.com")).toBe(true);
    expect(disk.items.get("user:chats")).toBe("hers");
    expect(forgotten).not.toHaveBeenCalled();
  });

  it("erases another person's data, and data without an owner", () => {
    for (const owner of [[["user:owner", "asha@example.com"]], []] as [string, string][][]) {
      disk.items = new Map([...owner, ["user:chats", "hers"]]);
      expect(claimUserStore("rohan@example.com")).toBe(true);
      expect([...disk.items]).toEqual([["user:owner", "rohan@example.com"]]);
    }
  });

  it("does not hand over data that could not be erased", () => {
    disk.items = new Map([["user:owner", "asha@example.com"], ["user:chats", "hers"]]);
    disk.failing.add("user:chats");
    expect(claimUserStore("rohan@example.com")).toBe(false);
    expect(disk.items.get("user:owner")).not.toBe("rohan@example.com");
  });

  it("does not erase the same person's data when the owner cannot be read", () => {
    disk.items = new Map([["user:owner", "asha@example.com"], ["user:chats", "hers"]]);
    disk.failing.add("user:owner");
    expect(claimUserStore("asha@example.com")).toBe(false);
    expect(disk.items.get("user:chats")).toBe("hers");
  });
});

describe("the stored session", () => {
  it("comes back on the next launch", async () => {
    await saveStoredSession(session);
    expect((await loadStoredSession()).session?.email).toBe(session.email);
  });

  it("stays gone after a sign-out whose delete failed, and is deleted on a later launch", async () => {
    await saveStoredSession(session);
    secure.failDelete = true;
    await clearStoredSession("signedOut");
    expect(await loadStoredSession()).toEqual({ session: null, expired: null, signedOut: true });
    secure.failDelete = false;
    await loadStoredSession();
    expect(secure.value).toBeNull();
  });

  it("keeps a sign-in that follows a sign-out straight away", async () => {
    await saveStoredSession(session);
    await Promise.all([clearStoredSession("signedOut"), saveStoredSession(session)]);
    expect((await loadStoredSession()).session?.token).toBe(session.token);
  });

  it("tells an ended session from a sign-out", async () => {
    await clearStoredSession("ended");
    expect((await loadStoredSession()).signedOut).toBe(false);
  });

  it("can be stored again after such a sign-out", async () => {
    secure.failDelete = true;
    await clearStoredSession("signedOut");
    await saveStoredSession(session);
    expect((await loadStoredSession()).session?.token).toBe(session.token);
  });

  it("stays gone when it was still being written as the person signed out", async () => {
    secure.failDelete = true;
    const writing = saveStoredSession(session);
    const deleting = clearStoredSession("signedOut");
    await Promise.all([writing, deleting]);
    expect((await loadStoredSession()).session).toBeNull();
  });

  it("reports a sign-out that could be neither done nor remembered", async () => {
    await saveStoredSession(session);
    secure.failDelete = true;
    disk.failing.add("*");
    expect(await clearStoredSession("signedOut")).toBe(false);
    expect(secure.value).toContain(session.token);
  });
});
