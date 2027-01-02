import { expect, test, type Page } from "@playwright/test";
import { installGoogleStub, makeTestJwt } from "./room-fake";

async function holdProfile(page: Page) {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await installGoogleStub(page, makeTestJwt());
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok", webAvailable: true } }));
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/conversations", (route) => route.fulfill({ json: { available: false, conversations: [] } }));
  await page.route("**/api/profile", async (route) => {
    await pending;
    await route.fulfill({ json: { completed: true, role: "doctor", ageBand: "25_34" } });
  });
  return release;
}

test("branding stays static; the compact loader animates only until the profile is ready", async ({ page }) => {
  await page.clock.install();
  const release = await holdProfile(page);
  await page.goto("/");
  const mark = page.locator(".landing-header .medeula-mark img");
  await expect(mark).toHaveAttribute("src", "/brand/medeula-symbol.svg");
  await expect.poll(() => mark.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("status", { name: "Loading Medeula" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sign in with Google" }).click();

  const loader = page.getByRole("status", { name: "Loading Medeula" });
  await expect(loader).toBeVisible();
  await expect(loader.locator("[data-node]")).toHaveCount(7);
  await expect(loader).toHaveText("");
  const box = (await loader.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.width).toBeLessThanOrEqual(180);
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(2);
  const positions = () => loader.locator("[data-node]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("transform")));
  const initial = await positions();
  await page.clock.runFor(1900);
  const orbiting = await positions();
  expect(orbiting.every((position, index) => position !== initial[index])).toBe(true);
  await page.clock.runFor(1500);
  const network = await positions();
  await page.clock.runFor(350);
  expect(await positions()).toEqual(network);
  await page.clock.runFor(2500);
  expect(await positions()).toEqual(initial);

  const detachedSvg = await loader.locator("svg").first().elementHandle();
  release();
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
  await expect(loader).toHaveCount(0);
  const afterCleanup = await detachedSvg!.evaluate((svg) => svg.innerHTML);
  await page.clock.runFor(2500);
  expect(await detachedSvg!.evaluate((svg) => svg.innerHTML)).toBe(afterCleanup);
  await expect(page.locator(".head-mark .medeula-mark img")).toHaveAttribute("src", "/brand/medeula-symbol.svg");
});

test("the loading symbol is centered, small and static with reduced motion on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const release = await holdProfile(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  const loader = page.getByRole("status", { name: "Loading Medeula" });
  await expect(loader.locator("[data-node]")).toHaveCount(7);
  const initial = await loader.locator("svg").first().innerHTML();
  await page.clock.install();
  await page.clock.runFor(6500);
  expect(await loader.locator("svg").first().innerHTML()).toBe(initial);
  const box = (await loader.boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(180);
  expect(Math.abs(box.x + box.width / 2 - 195)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - 422)).toBeLessThan(2);
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  expect(await page.locator(".medeula-loading-screen").evaluate((node) => getComputedStyle(node).backgroundImage)).not.toBe("none");
  release();
  await expect(loader).toHaveCount(0);
});

test("a returning session gets a compact logo-only fallback before hydration", async ({ page }) => {
  const token = makeTestJwt();
  await page.addInitScript((session) => {
    localStorage.setItem("pluto-google-auth-v1", JSON.stringify(session));
  }, { token, email: "reader@example.com", name: "Reader", exp: Math.floor(Date.now() / 1000) + 3600 });
  await page.route("**/_next/static/chunks/**", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.continue());
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const loader = page.getByRole("status", { name: "Loading Medeula" });
  await expect(loader).toBeVisible();
  await expect(page.locator(".session-restore-landing")).toBeHidden();
  await expect(loader.locator("[data-hexagon]")).toHaveCount(7);
  expect((await loader.boundingBox())!.width).toBeLessThanOrEqual(180);
});
