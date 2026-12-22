import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";
import type { CloudMessage } from "../../src/lib/contract";
import { APP, installGoogleStub, makeTestJwt, newRoomState, serveRoomApi, signIn, type RoomState } from "./room-fake";

/*
 * @mentions in a study group. Typing @ offers the members and Medeula. A pick sends the member's ID with the message, and
 * the name is highlighted wherever the message appears. A name typed by hand is not a mention. Set SCREENSHOT_DIR to save
 * PNGs of the picker open at desktop and phone sizes.
 */

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const COMPOSER = "Your medical book question";
const PICKER = "Mention a member";

function groupState(messages: CloudMessage[] = []): RoomState {
  const state = newRoomState();
  state.members = [
    { userId: "user-owner-0001", displayName: "Biswa", role: "owner", joinedAt: 1000 },
    { userId: "user-priya-0001", displayName: "Priya Sharma", role: "member", joinedAt: 2000 },
    { userId: "user-ravi-0001", displayName: "Ravi Kumar", role: "member", joinedAt: 3000 }
  ];
  state.messages = messages;
  return state;
}

async function openGroup(browser: Browser, options: { viewport: { width: number; height: number }; isMobile?: boolean; messages?: CloudMessage[] }) {
  const context = await browser.newContext({
    baseURL: APP,
    viewport: options.viewport,
    isMobile: options.isMobile ?? false,
    hasTouch: options.isMobile ?? false,
    colorScheme: "light"
  });
  const page = await context.newPage();
  const state = groupState(options.messages);
  await installGoogleStub(page, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
  await serveRoomApi(page, state);
  await page.goto("/");
  await signIn(page);
  await expect(page.getByLabel(COMPOSER)).toHaveAttribute("placeholder", /Message the group/);
  return { context, page, state };
}

async function savePng(page: Page, name: string) {
  const dir = process.env.SCREENSHOT_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `group-mentions-${name}.png`) });
}

test("Only books controls whether group messages include the web", async ({ browser }) => {
  const { context, page, state } = await openGroup(browser, { viewport: DESKTOP });
  try {
    const toggle = page.getByRole("checkbox", { name: "Only books" });
    await expect(toggle).not.toBeChecked();
    await page.getByLabel(COMPOSER).fill("First group message");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect.poll(() => state.sent.length).toBe(1);
    await expect(toggle).toBeEnabled();
    await toggle.check();
    await page.getByLabel(COMPOSER).fill("Second group message");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect.poll(() => state.sent.length).toBe(2);
    expect(state.sent.map((message) => message.includeWeb)).toEqual([true, false]);
  } finally {
    await context.close();
  }
});

test("typing @ offers the members and Medeula, and Enter picks the highlighted name without sending", async ({ browser }) => {
  const { context, page, state } = await openGroup(browser, { viewport: DESKTOP });
  try {
    const composer = page.getByLabel(COMPOSER);
    const picker = page.getByRole("listbox", { name: PICKER });

    await composer.click();
    await page.keyboard.type("Hi @pri");
    await expect(picker.getByRole("option")).toHaveCount(1);
    await expect(picker.getByRole("option", { name: "Priya Sharma" })).toBeVisible();
    await savePng(page, "picker-desktop-1280");

    await page.keyboard.press("Enter");
    await expect(composer).toHaveValue("Hi @Priya Sharma ");
    await expect(picker).toHaveCount(0);
    expect(state.sent).toEqual([]);
  } finally {
    await context.close();
  }
});

test("an empty @ lists every other member, then Medeula; arrow keys wrap, and Escape closes the list until the next @", async ({ browser }) => {
  const { context, page } = await openGroup(browser, { viewport: DESKTOP });
  try {
    const composer = page.getByLabel(COMPOSER);
    const picker = page.getByRole("listbox", { name: PICKER });

    await composer.click();
    await page.keyboard.type("@");
    // The viewer is not offered to themselves. Each member's option also holds its initials, so the names are matched loosely.
    await expect(picker.getByRole("option")).toHaveText([/Priya Sharma/, /Ravi Kumar/, /Medeula/]);
    await expect(composer).toHaveAttribute("aria-activedescendant", "mention-option-0");

    await page.keyboard.press("ArrowDown");
    await expect(composer).toHaveAttribute("aria-activedescendant", "mention-option-1");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(composer).toHaveAttribute("aria-activedescendant", "mention-option-0");
    await page.keyboard.press("ArrowUp");
    await expect(composer).toHaveAttribute("aria-activedescendant", "mention-option-2");

    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(composer).toHaveValue("@");

    // The @ that was closed stays closed while typing continues. A new @ opens the list again.
    await page.keyboard.type(" @");
    await expect(composer).toHaveValue("@ @");
    await expect(picker).toBeVisible();
  } finally {
    await context.close();
  }
});

test("the @medeula pill puts the mention first and does not open the list", async ({ browser }) => {
  const { context, page, state } = await openGroup(browser, { viewport: DESKTOP });
  try {
    const composer = page.getByLabel(COMPOSER);
    await composer.click();
    await page.keyboard.type("what is CPAP");

    await page.getByRole("button", { name: "@medeula" }).click();
    await expect(composer).toHaveValue("@medeula what is CPAP");
    await expect(composer).toBeFocused();
    await expect(page.getByRole("listbox", { name: PICKER })).toHaveCount(0);
    expect(state.sent).toEqual([]);
  } finally {
    await context.close();
  }
});

test("a picked member is sent by ID and highlighted; a name typed by hand is not", async ({ browser }) => {
  const { context, page, state } = await openGroup(browser, { viewport: DESKTOP });
  try {
    const composer = page.getByLabel(COMPOSER);
    await composer.click();
    await page.keyboard.type("Thanks @Pri");
    await page.keyboard.press("Enter");
    await expect(composer).toHaveValue("Thanks @Priya Sharma ");

    // The list stays closed for this @, so typing on and pressing Enter sends the message.
    await page.keyboard.type("see page 12");
    await page.keyboard.press("Enter");
    await expect.poll(() => state.sent.length).toBe(1);
    expect(state.sent[0]).toMatchObject({ text: "Thanks @Priya Sharma see page 12", mentions: ["user-priya-0001"] });

    const mine = page.locator(".room-message-mine");
    await expect(mine.locator(".mention-highlight")).toHaveText("@Priya Sharma");
    await expect(mine.locator(".mention-highlight")).toHaveCSS("background-color", "rgb(31, 70, 166)");

    // Typed by hand: the name matches a member, but nothing was picked, so nothing is mentioned. The composer is
    // disabled while the server answers the first send, which drops focus, so click back in before typing.
    await expect(composer).toBeEnabled();
    await composer.click();
    await page.keyboard.type("And @Ravi Kumar.");
    await page.keyboard.press("Enter");
    await expect.poll(() => state.sent.length).toBe(2);
    expect("mentions" in state.sent[1]).toBe(false);
    await expect(mine.last().locator(".mention-highlight")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("a member's message highlights each name it mentions", async ({ browser }) => {
  const seeded: CloudMessage = {
    id: "msg-0001",
    seq: "0000000001000_0001",
    role: "user",
    senderType: "user",
    senderId: "user-priya-0001",
    senderName: "Priya Sharma",
    text: "Thanks @Biswa, and @Ravi Kumar can check page 12.",
    includeWeb: false,
    sections: [],
    status: "complete",
    createdAt: 1000,
    mentions: ["user-owner-0001", "user-ravi-0001"]
  };
  const { context, page } = await openGroup(browser, { viewport: DESKTOP, messages: [seeded] });
  try {
    const highlights = page.locator(".room-message-member .mention-highlight");
    await expect(highlights).toHaveText(["@Biswa", "@Ravi Kumar"]);
    await expect(page.locator(".room-message-member p").first()).toContainText("page 12.");
    await savePng(page, "highlight-desktop-1280");
  } finally {
    await context.close();
  }
});

test("on a phone, tapping a name picks it and keeps the cursor in the composer", async ({ browser }) => {
  const { context, page, state } = await openGroup(browser, { viewport: PHONE, isMobile: true });
  try {
    const composer = page.getByLabel(COMPOSER);
    const picker = page.getByRole("listbox", { name: PICKER });

    await composer.tap();
    await page.keyboard.type("@ra");
    await expect(picker).toBeVisible();
    await expect(picker).toBeInViewport();
    await savePng(page, "picker-phone-390");

    await page.getByRole("option", { name: "Ravi Kumar" }).tap();
    await expect(composer).toHaveValue("@Ravi Kumar ");
    await expect(composer).toBeFocused();
    await expect(picker).toHaveCount(0);
    expect(state.sent).toEqual([]);
  } finally {
    await context.close();
  }
});
