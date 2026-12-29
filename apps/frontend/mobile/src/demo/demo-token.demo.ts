import { Platform } from "react-native";

// One person per platform, so the Android and iPhone demos can talk to each other in a group.
const people = {
  android: { sub: "google-demo-asha", email: "asha.demo@example.com", name: "Asha Menon" },
  ios: { sub: "google-demo-rohan", email: "rohan.demo@example.com", name: "Rohan Iyer" }
} as const;

function base64Url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// An unsigned token that only the local demo server accepts. Same shape as makeTestJwt in tests/browser/room-fake.ts.
export function createDemoToken(nowMs = Date.now()): string {
  const person = Platform.OS === "ios" ? people.ios : people.android;
  const claims = { ...person, email_verified: true, exp: Math.floor(nowMs / 1000) + 3600 };
  return `${base64Url({ alg: "none", typ: "JWT" })}.${base64Url(claims)}.pluto-test-sig`;
}
