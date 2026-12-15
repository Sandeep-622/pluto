import { expect, test, type Page } from "@playwright/test";
import type { CloudMessage } from "../../src/lib/contract";
import { APP, installGoogleStub, makeTestJwt, newRoomState, serveRoomApi, signIn, type RoomState } from "./room-fake";

const plain = { includeWeb: false, sections: [], status: "complete" as const };

function makeMessages(count: number): CloudMessage[] {
  return Array.from({ length: count }, (_, index) => {
    const n = index + 1;
    const fromOwner = n % 3 === 1;
    const fromPriya = n % 3 === 2;
    return {
      ...plain,
      id: `msg-${String(n).padStart(4, "0")}`,
      seq: String(n).padStart(16, "0"),
      role: "user",
      senderType: "user",
      senderId: fromOwner ? "user-owner-0001" : fromPriya ? "user-priya-0001" : "user-ravi-0001",
      senderName: fromOwner ? "Biswa" : fromPriya ? "Priya Sharma" : "Ravi Kumar",
      text: `Study note #${n}: reviewing clinical pearl and pathophysiology details for cardiology rounds.`,
      createdAt: 1000 + n * 100
    };
  });
}

function scrollMetrics(page: Page) {
  return page.locator(".chat-scroll").evaluate((el) => ({
    scrollTop: el.scrollTop,
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    distanceFromBottom: el.scrollHeight - el.scrollTop - el.clientHeight
  }));
}

async function setScrollTop(page: Page, top: number) {
  await page.locator(".chat-scroll").evaluate((el, targetTop) => {
    el.scrollTo({ top: targetTop, behavior: "instant" });
    el.dispatchEvent(new Event("scroll"));
  }, top);
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

test("group chat stays pinned when scrolled up during background refresh and incoming messages, and auto-scrolls when at bottom", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: { width: 1280, height: 800 }
  });
  const page = await context.newPage();

  try {
    const state: RoomState = newRoomState();
    state.members = [
      { userId: "user-owner-0001", displayName: "Biswa", role: "owner", joinedAt: 1000 },
      { userId: "user-priya-0001", displayName: "Priya Sharma", role: "member", joinedAt: 2000 },
      { userId: "user-ravi-0001", displayName: "Ravi Kumar", role: "member", joinedAt: 3000 }
    ];
    state.messages = makeMessages(30);

    let conversationsRefreshes = 0;
    page.on("response", (response) => {
      if (new URL(response.url()).pathname.endsWith("/api/conversations") && response.request().method() === "GET") {
        conversationsRefreshes += 1;
      }
    });

    await installGoogleStub(page, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
    await serveRoomApi(page, state);
    await page.goto("/");
    await signIn(page);

    await expect(page.locator(".room-message")).toHaveCount(30);
    await expect.poll(async () => (await scrollMetrics(page)).distanceFromBottom).toBeLessThanOrEqual(2);
    const initial = await scrollMetrics(page);
    expect(initial.scrollHeight).toBeGreaterThan(initial.clientHeight + 400);

    // Scroll up to read older messages, then adjust slightly downward while still well above the bottom.
    await setScrollTop(page, 200);
    await setScrollTop(page, 320);
    const beforeIncomingWhileUp = await scrollMetrics(page);
    expect(Math.abs(beforeIncomingWhileUp.scrollTop - 320)).toBeLessThanOrEqual(2);
    expect(beforeIncomingWhileUp.distanceFromBottom).toBeGreaterThan(300);

    // Deliver both an incoming member message and a conversations list refresh via visibilitychange catch-up.
    const refreshesBefore = conversationsRefreshes;
    state.messages.push({
      ...plain,
      id: "msg-0031",
      seq: String(31).padStart(16, "0"),
      role: "user",
      senderType: "user",
      senderId: "user-priya-0001",
      senderName: "Priya Sharma",
      text: "Incoming message #31 while reading older notes.",
      createdAt: 5000
    });

    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText("Incoming message #31 while reading older notes.")).toBeVisible({ timeout: 10000 });
    await expect.poll(() => conversationsRefreshes, { timeout: 10000 }).toBeGreaterThan(refreshesBefore);
    await page.waitForTimeout(200);

    const afterIncomingWhileUp = await scrollMetrics(page);
    expect(Math.abs(afterIncomingWhileUp.scrollTop - 320)).toBeLessThanOrEqual(5);

    // Floating "New message" button appears while scrolled up; clicking it jumps to the bottom and hides the button.
    const newMessageBtn = page.getByRole("button", { name: "New message" });
    await expect(newMessageBtn).toBeVisible();
    await newMessageBtn.click();
    await expect.poll(async () => (await scrollMetrics(page)).distanceFromBottom).toBeLessThanOrEqual(1);
    await expect(newMessageBtn).toHaveCount(0);
    const atBottomBefore = await scrollMetrics(page);

    // Deliver another incoming message while at the bottom and verify auto-scroll keeps it at the bottom without showing the button.
    state.messages.push({
      ...plain,
      id: "msg-0032",
      seq: String(32).padStart(16, "0"),
      role: "user",
      senderType: "user",
      senderId: "user-ravi-0001",
      senderName: "Ravi Kumar",
      text: "Incoming message #32 while pinned at the bottom.",
      createdAt: 6000
    });

    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByText("Incoming message #32 while pinned at the bottom.")).toBeVisible({ timeout: 10000 });
    await expect.poll(async () => (await scrollMetrics(page)).distanceFromBottom).toBeLessThanOrEqual(2);
    const atBottomAfter = await scrollMetrics(page);
    expect(atBottomAfter.scrollTop).toBeGreaterThan(atBottomBefore.scrollTop);
    await expect(page.getByRole("button", { name: /new message/i })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
