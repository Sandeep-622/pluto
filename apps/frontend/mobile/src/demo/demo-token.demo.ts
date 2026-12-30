import { Platform } from "react-native";

type Person = { sub: string; email: string; name: string };

// The demo server has sample chats for both, in the same study groups (scripts/demo-users.mjs). One per platform, so an
// Android phone and an iPhone can message each other.
const doctor: Person = { sub: "demo-user", email: "demo@medeula.test", name: "Demo Doctor" };
const rohan: Person = { sub: "demo-rohan", email: "demo-rohan@medeula.test", name: "Rohan Iyer" };
export const demoPerson = Platform.OS === "ios" ? rohan : doctor;

const newPrefix = "demo-new";

// Someone the server has never seen, so onboarding appears every time.
export function newPerson(): Person {
  const sub = `${newPrefix}-${Date.now().toString(36)}`;
  return { sub, email: `${sub}@medeula.test`, name: "New Demo User" };
}

export function personFor(email: string): Person {
  return email.startsWith(newPrefix) ? { sub: email.split("@")[0], email, name: "New Demo User" } : demoPerson;
}

function base64Url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// An unsigned token that only the local demo server accepts. Same shape as makeTestJwt in tests/browser/room-fake.ts.
export function createDemoToken(person: Person, nowMs = Date.now()): string {
  const claims = { ...person, email_verified: true, exp: Math.floor(nowMs / 1000) + 3600 };
  return `${base64Url({ alg: "none", typ: "JWT" })}.${base64Url(claims)}.pluto-test-sig`;
}
