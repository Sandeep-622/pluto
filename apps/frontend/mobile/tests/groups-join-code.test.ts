import { describe, expect, it } from "vitest";
import { createPendingJoin, joinCodeFrom } from "../src/groups/join-code";
import { inviteLink } from "../src/groups/room-roster";

function memoryStorage() {
  const entries = new Map<string, string>();
  return { get: (key: string) => entries.get(key) ?? null, set: (key: string, value: string) => { entries.set(key, value); return true; }, remove: (key: string) => void entries.delete(key) };
}

describe("invite links", () => {
  it.each([
    ["https://medeula.example/join?code=abc-123", "abc-123"],
    ["https://medeula.example/join/?utm=x&code=abc-123#top", "abc-123"],
    ["medeula://join?code=abc-123", "abc-123"],
    ["/join?code=a%2Fb%2Bc", "a/b+c"],
    ["join?code=%20abc-123%20", "abc-123"]
  ])("reads the code of %s", (path, code) => expect(joinCodeFrom(path)).toBe(code));

  it.each(["/join", "/join?code=", "/chat/abc?code=abc-123", "/rejoin?code=abc-123", "/"])("finds none in %s", (path) => expect(joinCodeFrom(path)).toBeNull());

  it("makes the link the website opens", () => {
    const link = inviteLink("https://medeula.example", "a/b+c");
    expect(link).toBe("https://medeula.example/join?code=a%2Fb%2Bc");
    expect(joinCodeFrom(link)).toBe("a/b+c");
  });
});

const nobody = () => null;

describe("a waiting invite", () => {
  it("survives a restart while the person signs in, until it is used", () => {
    const storage = memoryStorage();
    createPendingJoin(storage, nobody, () => 1000).keep("abc-123");
    const later = createPendingJoin(storage, nobody, () => 60_000);
    expect(later.code.get()).toBe("abc-123");
    later.clear();
    expect(later.code.get()).toBeNull();
    expect(createPendingJoin(storage, nobody, () => 60_000).code.get()).toBeNull();
  });

  it("is dropped after an hour", () => {
    const storage = memoryStorage();
    createPendingJoin(storage, nobody, () => 0).keep("abc-123");
    expect(createPendingJoin(storage, nobody, () => 61 * 60 * 1000).code.get()).toBeNull();
  });

  it("ignores saved data it cannot read", () => {
    const storage = memoryStorage();
    storage.set("pending-join-code", "{");
    expect(createPendingJoin(storage, nobody).code.get()).toBeNull();
  });
});
