import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { installGoogleStub, makeTestJwt, newRoomState, ROOM_TITLE, serveRoomApi, signIn } from "./room-fake";

/*
 * Accessibility gate. axe must find no serious or critical WCAG 2.0, 2.1 or 2.2 A/AA violations on the main screens.
 * Moderate and minor findings are attached to the test report but do not fail the run.
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

// Scans must read settled colours. Reduced motion turns off the app's colour transitions, and the pointer moves away so
// hover styles from the last click do not count as the page state.
test.use({ reducedMotion: "reduce" });

async function expectNoBlockingViolations(page: Page, testInfo: TestInfo) {
  await page.mouse.move(0, 0);
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  await testInfo.attach("axe-violations.json", {
    body: JSON.stringify(results.violations, null, 2),
    contentType: "application/json"
  });
  const blocking = results.violations
    .filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ""))
    .map((violation) => `${violation.id} (${violation.impact}): ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`);
  expect(blocking).toEqual([]);
}

// Signed-in screens wait for a completed profile; seeding one lands sign-in on the chat screen, as in chat and cases specs.
async function seedProfile(page: Page) {
  await page.addInitScript(() => localStorage.setItem("pluto-profile-v1:reader@example.com", JSON.stringify({ role: "other", ageBand: "18_24" })));
}

// The same synthetic reviewer session that cases.spec.ts uses for /review/.
function reviewerCredential() {
  const payload = { sub: "reviewer", email: "reviewer@example.test", email_verified: true, exp: Math.floor(Date.now() / 1000) + 3600 };
  const token = `${Buffer.from('{"alg":"RS256"}').toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.pluto-test-sig`;
  return JSON.stringify({ token, email: payload.email, exp: payload.exp });
}

test("signed-out landing page", async ({ page }, testInfo) => {
  await installGoogleStub(page, makeTestJwt());
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeVisible();
  await expectNoBlockingViolations(page, testInfo);
});

test("chat after sign-in", async ({ page }, testInfo) => {
  await seedProfile(page);
  await installGoogleStub(page, makeTestJwt());
  await page.goto("/");
  await signIn(page);
  await expectNoBlockingViolations(page, testInfo);
});

test("case intake", async ({ page }, testInfo) => {
  await seedProfile(page);
  await installGoogleStub(page, makeTestJwt());
  await page.goto("/");
  await signIn(page);
  await page.getByRole("button", { name: "New case", exact: false }).click();
  await expect(page.getByRole("button", { name: "Attach document", exact: true })).toBeVisible();
  await expectNoBlockingViolations(page, testInfo);
});

test("study group room", async ({ page }, testInfo) => {
  await seedProfile(page);
  await installGoogleStub(page, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
  await serveRoomApi(page, newRoomState());
  await page.goto("/");
  await signIn(page);
  await page.getByRole("button", { name: ROOM_TITLE, exact: true }).click();
  await expect(page.locator(".topbar").getByRole("heading", { name: ROOM_TITLE })).toBeVisible();
  await expectNoBlockingViolations(page, testInfo);
});

test("chat on a phone-sized screen", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedProfile(page);
  await installGoogleStub(page, makeTestJwt());
  await page.goto("/");
  await signIn(page);
  await expectNoBlockingViolations(page, testInfo);
});

test("developer review portal", async ({ page }, testInfo) => {
  await page.addInitScript((raw: string) => localStorage.setItem("pluto-google-auth-v1", raw), reviewerCredential());
  await page.goto("/review/");
  await expect(page.getByRole("heading", { name: "Consented developer review" })).toBeVisible();
  await expectNoBlockingViolations(page, testInfo);
});
