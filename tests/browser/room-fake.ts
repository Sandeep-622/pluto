import { expect, type Page, type Route } from "@playwright/test";
import type { CloudMessage } from "../../src/lib/contract";

/*
 * A small in-memory study group API for browser tests. Pages share one RoomState, the caller is read from the (unsigned)
 * test token's subject, and realtime is disabled so the client's polling fallback is the path under test.
 */

export const APP = "http://127.0.0.1:3100";
export const ROOM_ID = "room-cardiology01";
export const ROOM_TITLE = "Cardiology rounds";
export const USER_IDS: Record<string, string> = {
  "google-owner-1": "user-owner-0001",
  "google-priya-1": "user-priya-0001",
  "google-ravi-1": "user-ravi-0001"
};

/** A message body the composer posted, as the server received it. */
export type SentMessage = { text: string; includeWeb: boolean; clientMessageId?: string; mentions?: string[] };

export type RoomState = {
  members: { userId: string; displayName: string; role: "owner" | "member"; joinedAt: number; picture?: string }[];
  blocks: { userId: string; displayName: string; blockedAt: number }[];
  messages: CloudMessage[];
  /** Every message body POSTed to the room, in order, so a test can check what the composer sent. */
  sent: SentMessage[];
};

export function newRoomState(): RoomState {
  return {
    members: [
      { userId: "user-owner-0001", displayName: "Biswa", role: "owner", joinedAt: 1000 },
      { userId: "user-priya-0001", displayName: "Priya", role: "member", joinedAt: 2000 }
    ],
    blocks: [],
    messages: [],
    sent: []
  };
}

export function makeTestJwt(overrides: Record<string, unknown> = {}) {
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

export async function installGoogleStub(page: Page, credential: string) {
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

export async function signIn(page: Page) {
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

export async function serveRoomApi(page: Page, state: RoomState) {
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok", webAvailable: true } }));
  await page.route("**/api/profile", (route) => route.fulfill({ json: { completed: true, role: "doctor", ageBand: "25_34" } }));
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/realtime/negotiate", (route) => route.fulfill({ json: { enabled: false } }));

  await page.route("**/api/conversations", (route) => {
    const me = caller(route, state);
    const conversations = me
      ? [{ id: ROOM_ID, type: "group", title: ROOM_TITLE, role: me.role, createdAt: 1000, updatedAt: 3000, memberCount: state.members.length }]
      : [];
    return route.fulfill({ json: { available: true, conversations, viewerId: me?.userId } });
  });
  await page.route("**/api/conversations/*/messages*", (route) => {
    if (!caller(route, state)) return route.fulfill({ status: 404, json: { error: "Conversation not found." } });
    return route.fulfill({ json: { messages: state.messages } });
  });

  await page.route("**/api/rooms/*/members", (route) => {
    if (!caller(route, state)) return route.fulfill({ status: 404, json: { error: "Group room not found." } });
    return route.fulfill({ json: { members: state.members } });
  });
  // Sending a group message. The reply is the stored message, with the member IDs it mentions.
  await page.route("**/api/rooms/*/messages", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const me = caller(route, state);
    if (!me) return route.fulfill({ status: 404, json: { error: "Group room not found." } });
    const body = route.request().postDataJSON() as SentMessage;
    state.sent.push(body);
    const message: CloudMessage = {
      id: body.clientMessageId ?? `msg-${state.sent.length}`,
      seq: String(state.messages.length + 1).padStart(16, "0"),
      role: "user",
      senderType: "user",
      senderId: me.userId,
      senderName: me.displayName,
      text: body.text,
      includeWeb: body.includeWeb,
      sections: [],
      status: "complete",
      mentions: body.mentions,
      createdAt: Date.now()
    };
    state.messages.push(message);
    return route.fulfill({ json: { message, shouldInvokeBot: /(?:^|\s)@medeula(?:\b|$)/i.test(body.text) } });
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