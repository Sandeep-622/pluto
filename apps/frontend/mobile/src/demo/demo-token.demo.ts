// The person the demo server's sample chats belong to (scripts/demo-users.mjs).
const person = { sub: "demo-user", email: "demo@medeula.test", name: "Demo Doctor" };

function base64Url(value: object): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// An unsigned token that only the local demo server accepts. Same shape as makeTestJwt in tests/browser/room-fake.ts.
export function createDemoToken(nowMs = Date.now()): string {
  const claims = { ...person, email_verified: true, exp: Math.floor(nowMs / 1000) + 3600 };
  return `${base64Url({ alg: "none", typ: "JWT" })}.${base64Url(claims)}.pluto-test-sig`;
}
