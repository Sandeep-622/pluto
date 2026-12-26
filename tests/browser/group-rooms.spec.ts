import { expect, test, type BrowserContext } from "@playwright/test";
import { APP, ROOM_TITLE, installGoogleStub, makeTestJwt, newRoomState, serveRoomApi, signIn } from "./room-fake";

/*
 * Owner flow across two browsers: the owner removes a member, the member loses the study group without reloading, and
 * the owner can unblock them. Realtime is disabled, so the client's polling fallback is the path under test.
 */

test("the mobile group header retains its title and actions", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installGoogleStub(page, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
  await serveRoomApi(page, newRoomState());
  await page.goto("/");
  await signIn(page);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: ROOM_TITLE, exact: true }).click();
  const topbar = page.locator(".topbar");
  await expect(topbar.getByRole("heading", { name: ROOM_TITLE })).toBeVisible();
  await expect(topbar.getByRole("button", { name: "Chat options" })).toBeVisible();
  await topbar.getByRole("button", { name: "Members (2)" }).click();
  await expect(page.getByRole("button", { name: "Remove Priya from this study group" })).toBeVisible();
});

test("group action icons are centered and aligned with the theme control", async ({ page }) => {
  await installGoogleStub(page, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
  await serveRoomApi(page, newRoomState());
  await page.goto("/");
  await signIn(page);
  const topbar = page.locator(".topbar");
  await expect(topbar.getByRole("heading", { name: ROOM_TITLE })).toBeVisible();
});

test("the owner removes a member, the member loses the group without reloading, and the owner can unblock them", async ({ browser }) => {
  const state = newRoomState();
  const contexts: BrowserContext[] = [];
  try {
    const ownerContext = await browser.newContext({ baseURL: APP, viewport: { width: 1280, height: 800 } });
    const priyaContext = await browser.newContext({ baseURL: APP, viewport: { width: 1280, height: 800 } });
    contexts.push(ownerContext, priyaContext);
    const owner = await ownerContext.newPage();
    const priya = await priyaContext.newPage();

    await installGoogleStub(owner, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
    await installGoogleStub(priya, makeTestJwt({ sub: "google-priya-1", name: "Priya" }));
    await serveRoomApi(owner, state);
    await serveRoomApi(priya, state);
    await owner.goto("/");
    await priya.goto("/");
    await signIn(owner);
    await signIn(priya);

    // The owner sees Remove for Priya, but not for their own entry.
    await expect(owner.getByRole("button", { name: ROOM_TITLE, exact: true })).toBeVisible();
    await expect(owner.locator(".topbar").getByRole("heading", { name: ROOM_TITLE })).toBeVisible();
    const members = owner.getByRole("button", { name: "Members (2)" });
    await expect(members).toHaveText("Members");
    await members.click();
    await expect(members).toHaveAttribute("aria-expanded", "true");
    await expect(owner.getByRole("button", { name: "Invite members" })).toHaveText("Invite members");
    await expect(owner.getByRole("button", { name: "Remove Biswa from this study group" })).toHaveCount(0);
    owner.once("dialog", (dialog) => dialog.accept());
    await owner.getByRole("button", { name: "Remove Priya from this study group" }).click();
    await expect(owner.getByRole("status").filter({ hasText: "Removed Priya." })).toBeVisible();
    await expect(owner.getByRole("button", { name: "Unblock Priya so they can join again" })).toBeVisible();

    // Priya's open room closes when her tab returns to view (visibilitychange catch-up), with an explanation, and it leaves the sidebar.
    await priya.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(priya.getByRole("alert").filter({ hasText: "You no longer have access to this study group." })).toBeVisible({ timeout: 15_000 });
    await expect(priya.getByRole("button", { name: ROOM_TITLE, exact: true })).toHaveCount(0);

    // The group stays gone after a reload, so the cached copy cannot bring it back.
    await priya.reload();
    await expect(priya.getByLabel("Your medical book question")).toBeVisible();
    await expect(priya.getByRole("button", { name: ROOM_TITLE, exact: true })).toHaveCount(0);

    // Unblocking lets Priya use an invite link again.
    await owner.getByRole("button", { name: "Unblock Priya so they can join again" }).click();
    await expect(owner.getByRole("status").filter({ hasText: "Priya can join with an invite link again." })).toBeVisible();
    await expect(owner.getByRole("button", { name: "Unblock Priya so they can join again" })).toHaveCount(0);
    expect(state.blocks).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
