import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import type { CloudMessage } from "../../src/lib/contract";
import { APP, installGoogleStub, makeTestJwt, newRoomState, serveRoomApi, signIn, type RoomState } from "./room-fake";

/*
 * Study group messages: the viewer's own messages sit on the right, other members on the left with an avatar, and
 * Medeula's answers use plain text. Set SCREENSHOT_DIR to save PNGs of the group at phone and desktop sizes.
 */

// Priya's picture is an inline SVG, so the test needs no network access.
const PRIYA_PICTURE = `data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' fill='#d97706'/><circle cx='32' cy='25' r='12' fill='#fff'/><path d='M12 60c4-15 36-15 40 0z' fill='#fff'/></svg>")}`;

// Computed colours from the theme tokens in globals.css.
const colors = {
  light: { own: "color(srgb 0.820549 0.872314 1)", ownText: "rgb(11, 13, 18)", member: "rgb(255, 255, 255)" },
  dark: { own: "color(srgb 0.135216 0.194431 0.333176)", ownText: "rgb(232, 234, 239)", member: "rgb(27, 30, 37)" }
} as const;

const plain = { includeWeb: false, sections: [], status: "complete" as const };

function groupMessages(): CloudMessage[] {
  return [
    { ...plain, id: "msg-0001", seq: "0000000001000_0001", role: "user", senderType: "user", senderId: "user-owner-0001", senderName: "Biswa", text: "Does the book say why the murmur gets louder when a patient stands up?", createdAt: 1000 },
    {
      ...plain,
      id: "msg-0002",
      seq: "0000000001100_0002",
      role: "assistant",
      senderType: "assistant",
      senderId: "medeula",
      senderName: "Medeula",
      text: "",
      sections: [{ kind: "books", text: "Standing reduces venous return, so the murmur of hypertrophic cardiomyopathy gets louder.", sources: [{ kind: "books", id: "b1", title: "Cardiology Essentials" }], status: "complete" }],
      createdAt: 1100
    },
    { ...plain, id: "msg-0003", seq: "0000000001200_0003", role: "user", senderType: "user", senderId: "user-priya-0001", senderName: "Priya Sharma", text: "I found the same passage on page 214, under the murmur table.", createdAt: 1200 },
    { ...plain, id: "msg-0004", seq: "0000000001300_0004", role: "user", senderType: "user", senderId: "user-ravi-0001", senderName: "Ravi Kumar", text: "That matches my notes from Tuesday.", createdAt: 1300 },
    { ...plain, id: "msg-0005", seq: "0000000001400_0005", role: "user", senderType: "user", senderId: "user-owner-0001", senderName: "Biswa", text: "Good. I will add it to the summary.", createdAt: 1400 }
  ];
}

function groupState(): RoomState {
  const state = newRoomState();
  state.members = [
    { userId: "user-owner-0001", displayName: "Biswa", role: "owner", joinedAt: 1000 },
    { userId: "user-priya-0001", displayName: "Priya Sharma", role: "member", joinedAt: 2000, picture: PRIYA_PICTURE },
    { userId: "user-ravi-0001", displayName: "Ravi Kumar", role: "member", joinedAt: 3000 }
  ];
  state.messages = groupMessages();
  return state;
}

async function openGroup(browser: Browser, options: { viewport: { width: number; height: number }; isMobile?: boolean; colorScheme?: "light" | "dark" }) {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: options.viewport,
    isMobile: options.isMobile ?? false,
    hasTouch: options.isMobile ?? false,
    colorScheme: options.colorScheme ?? "light"
  });
  const page = await context.newPage();
  await installGoogleStub(page, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
  await serveRoomApi(page, groupState());
  await page.goto("/");
  await signIn(page);
  await expect(page.locator(".room-message-mine")).toHaveCount(2);
  return { context, page };
}

async function savePng(page: Page, name: string) {
  const dir = process.env.SCREENSHOT_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `group-messages-${name}.png`) });
}

async function expectLayout(page: Page, theme: keyof typeof colors) {
  const mine = page.locator(".room-message-mine");
  const members = page.locator(".room-message-member");

  await expect(members).toHaveCount(2);
  await expect(page.locator(".room-message-medeula")).toHaveCount(1);
  await expect(page.locator(".room-message-medeula .answer-byline")).toContainText("Medeula");

  // The viewer's messages: accent-tinted fill with theme text, and no avatar.
  await expect(mine.first().locator(".room-message-bubble")).toHaveCSS("background-color", colors[theme].own);
  await expect(mine.first().locator(".room-message-bubble p")).toHaveCSS("color", colors[theme].ownText);
  await expect(mine.first().locator(".room-avatar")).toHaveCount(0);

  // Your bubbles sit flush with the right edge of the message list; a member's avatar sits flush with the left edge.
  const list = await page.locator(".message-list").boundingBox();
  const mineBubble = await mine.first().locator(".room-message-bubble").boundingBox();
  const avatar = await members.first().locator(".room-avatar").boundingBox();
  expect(Math.abs((mineBubble?.x ?? 0) + (mineBubble?.width ?? 0) - ((list?.x ?? 0) + (list?.width ?? 0)))).toBeLessThan(1);
  expect(Math.abs((avatar?.x ?? 0) - (list?.x ?? 0))).toBeLessThan(1);

  // Other members: a surface bubble, with a picture when they have one and initials when they do not.
  await expect(members.first().locator(".room-message-bubble")).toHaveCSS("background-color", colors[theme].member);
  const pictureAvatar = members.filter({ hasText: "Priya Sharma" }).locator(".room-avatar img");
  await expect(pictureAvatar).toBeVisible();
  await expect.poll(() => pictureAvatar.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(members.filter({ hasText: "Ravi Kumar" }).locator(".room-avatar")).toHaveText("RK");

  await expect(page.locator(".room-message-medeula")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".room-message-medeula")).toHaveCSS("border-left-width", "0px");

  // Nothing overflows the viewport sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
}

test("desktop: your messages on the right, members on the left, Medeula's answer as plain text", async ({ browser }) => {
  const { context, page } = await openGroup(browser, { viewport: { width: 1280, height: 800 } });
  try {
    await expectLayout(page, "light");
    await savePng(page, "desktop-1280");
  } finally {
    await context.close();
  }
});

test("phone: the same group layout at 390px wide", async ({ browser }) => {
  const { context, page } = await openGroup(browser, { viewport: { width: 390, height: 844 }, isMobile: true });
  try {
    await expectLayout(page, "light");
    await savePng(page, "phone-390");
  } finally {
    await context.close();
  }
});

test("dark theme: the same layout with the dark tokens", async ({ browser }) => {
  const { context, page } = await openGroup(browser, { viewport: { width: 1280, height: 800 }, colorScheme: "dark" });
  try {
    await expectLayout(page, "dark");
    await savePng(page, "desktop-dark-1280");
  } finally {
    await context.close();
  }
});
