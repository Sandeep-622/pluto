// demo-user is on the Android phone and the web, demo-rohan on the iPhone, and demo-new has no profile yet.
export const demoUsers = {
  "demo-user": { email: "demo@medeula.test", name: "Demo Doctor" },
  "demo-rohan": { email: "demo-rohan@medeula.test", name: "Rohan Iyer" },
  "demo-new": { email: "demo-new@medeula.test", name: "New Demo User" }
};

/** An unsigned token that only the local test host accepts. */
export function demoToken(sub) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  return `${encode({ alg: "none", typ: "JWT" })}.${encode({ sub, ...demoUsers[sub], email_verified: true, exp })}.pluto-test-sig`;
}
