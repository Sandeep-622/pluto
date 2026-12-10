import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

/*
 * Owner flow across two browsers: the owner removes a member, the member loses the study group without reloading, and
 * the owner can unblock them. The room API is a small in-memory fake shared by both pages. Realtime is disabled, so the
 * client's polling fallback is the path under test.
 */

const APP = "http://127.0.0.1:3100";
const ROOM_ID = "room-cardiology01";
const ROOM_TITLE = "Cardiology rounds";
const USER_IDS: Record<string, string> = { "google-owner-1": "user-owner-0001", "google-priya-1": "user-priya-0001" };

type RoomState = {
  members: { userId: string; displayName: string; role: "owner" | "member"; joinedAt: number }[];
  blocks: { userId: string; displayName: string; blockedAt: number }[];
};

function newRoomState(): RoomState {
  return {
    members: [
      { userId: "user-owner-0001", displayName: "Biswa", role: "owner", joinedAt: 1000 },
      { userId: "user-priya-0001", displayName: "Priya", role: "member", joinedAt: 2000 }
    ],
    blocks: []
  };
}

function makeTestJwt(overrides: Record<string, unknown> = {}) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify({
    sub: "google-reader-1",
    email: "reader@example.com",
    name: "Medeula Reader",
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides
  })).toString("base64url");
  return `${header}.${payload}.pluto-test-sig`;
}

async function installGoogleStub(page: Page, credential: string) {
  await page.addInitScript((token: string) => {
    let onCredential: ((response: { credential?: string }) => void) | undefined;
    (window as unknown as { google: unknown }).google = {
      accounts: {
        id: {
          initialize(config: { callback: (response: { credential?: string }) => void }) {
            onCredential = config.callback;
          },
          renderButton(parent: HTMLElement) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Sign in with Google";
            button.addEventListener("click", () => onCredential?.({ credential: token }));
            parent.appendChild(button);
          },
          disableAutoSelect() {}
        }
      }
    };
  }, credential);
}

async function signIn(page: Page) {
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
}

/** The fake server reads the caller from the (unsigned) test token's subject, the same way the real API reads the Google identity. */
function caller(route: Route, state: RoomState) {
  const token = (route.request().headers().authorization ?? "").replace(/^Bearer /, "");
  const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub?: string };
  return state.members.find((member) => member.userId === USER_IDS[payload.sub ?? ""]);
}

function targetOf(route: Route) {
  return decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop() ?? "");
}

async function serveRoomApi(page: Page, state: RoomState) {
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok", webAvailable: true } }));
  await page.route("**/api/profile", (route) => route.fulfill({ json: { completed: true, role: "doctor", ageBand: "25_34" } }));
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/realtime/negotiate", (route) => route.fulfill({ json: { enabled: false } }));

  await page.route("**/api/conversations", (route) => {
    const me = caller(route, state);
    const conversations = me
      ? [{ id: ROOM_ID, type: "group", title: ROOM_TITLE, role: me.role, createdAt: 1000, updatedAt: 3000, memberCount: state.members.length }]
      : [];
    return route.fulfill({ json: { available: true, conversations } });
  });
  await page.route("**/api/conversations/*/messages*", (route) => {
    if (!caller(route, state)) return route.fulfill({ status: 404, json: { error: "Conversation not found." } });
    return route.fulfill({ json: { messages: [] } });
  });

  await page.route("**/api/rooms/*/members", (route) => {
    if (!caller(route, state)) return route.fulfill({ status: 404, json: { error: "Group room not found." } });
    return route.fulfill({ json: { members: state.members } });
  });
  await page.route("**/api/rooms/*/members/*", (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    const me = caller(route, state);
    if (!me) return route.fulfill({ status: 404, json: { error: "Group room not found." } });
    if (me.role !== "owner") return route.fulfill({ status: 403, json: { error: "Only the group owner can remove other members." } });
    const target = state.members.find((member) => member.userId === targetOf(route));
    if (!target || target.role === "owner") return route.fulfill({ status: 404, json: { error: "That person is not in this group." } });
    state.members = state.members.filter((member) => member.userId !== target.userId);
    state.blocks.push({ userId: target.userId, displayName: target.displayName, blockedAt: Date.now() });
    return route.fulfill({ json: { ok: true } });
  });

  await page.route("**/api/rooms/*/blocks", (route) => {
    const me = caller(route, state);
    if (!me) return route.fulfill({ status: 404, json: { error: "Group room not found." } });
    if (me.role !== "owner") return route.fulfill({ status: 403, json: { error: "Only the group owner can see removed members." } });
    return route.fulfill({ json: { blocks: state.blocks } });
  });
  await page.route("**/api/rooms/*/blocks/*", (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    const me = caller(route, state);
    if (!me || me.role !== "owner") return route.fulfill({ status: 403, json: { error: "Only the group owner can unblock members." } });
    state.blocks = state.blocks.filter((block) => block.userId !== targetOf(route));
    return route.fulfill({ json: { ok: true } });
  });
}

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
    await expect(owner.getByRole("button", { name: ROOM_TITLE })).toBeVisible();
    await owner.getByRole("button", { name: "Members (2)" }).click();
    await expect(owner.getByRole("button", { name: "Remove Biswa from this study group" })).toHaveCount(0);
    owner.once("dialog", (dialog) => dialog.accept());
    await owner.getByRole("button", { name: "Remove Priya from this study group" }).click();
    await expect(owner.getByRole("status").filter({ hasText: "Removed Priya." })).toBeVisible();
    await expect(owner.getByRole("button", { name: "Unblock Priya so they can join again" })).toBeVisible();

    // Priya's open room closes on its next poll, with an explanation, and it leaves the sidebar.
    await expect(priya.getByRole("alert").filter({ hasText: "You no longer have access to this study group." })).toBeVisible({ timeout: 15_000 });
    await expect(priya.getByRole("button", { name: ROOM_TITLE })).toHaveCount(0);

    // The group stays gone after a reload, so the cached copy cannot bring it back.
    await priya.reload();
    await expect(priya.getByLabel("Your medical book question")).toBeVisible();
    await expect(priya.getByRole("button", { name: ROOM_TITLE })).toHaveCount(0);

    // Unblocking lets Priya use an invite link again.
    await owner.getByRole("button", { name: "Unblock Priya so they can join again" }).click();
    await expect(owner.getByRole("status").filter({ hasText: "Priya can join with an invite link again." })).toBeVisible();
    await expect(owner.getByRole("button", { name: "Unblock Priya so they can join again" })).toHaveCount(0);
    expect(state.blocks).toEqual([]);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
