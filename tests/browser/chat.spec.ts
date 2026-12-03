import { expect, test, type Page } from "@playwright/test";
import type { ChatEvent, ChatRequest } from "../../src/lib/contract";

const bookEvents: ChatEvent[] = [
  { type: "start", section: "books" },
  { type: "delta", section: "books", text: "This is a supported book explanation of headache. [B1]" },
  { type: "sources", section: "books", sources: [{ kind: "books", id: "B1", title: "Clinical Medicine.pdf" }] },
  { type: "section-done", section: "books" },
  { type: "done" }
];
const encode = (events: ChatEvent[]) => events.map((event) => JSON.stringify(event)).join("\n") + "\n";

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

async function signIn(page: Page) {
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  const testToken = makeTestJwt();
  await page.addInitScript((credential: string) => {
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
            button.addEventListener("click", () => onCredential?.({ credential }));
            parent.appendChild(button);
          },
          disableAutoSelect() {}
        }
      }
    };
  }, testToken);
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok", webAvailable: true } }));
  await page.route("**/api/profile", (route) => route.fulfill({ json: { completed: true, role: "doctor", ageBand: "25_34" } }));
  await page.route("**/api/track", (route) => route.fulfill({ status: 204 }));
});

test("requires Google sign-in on the landing page before entering the app, persists session, and supports sign-out", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in to continue" })).toBeVisible();
  await expect(page.getByLabel("Your medical book question")).toHaveCount(0);
  await expect(page.getByLabel("Saved conversations")).toHaveCount(0);

  await signIn(page);
  await expect(page.getByText("reader@example.com")).toBeVisible();
  await expect(page.getByLabel("Saved conversations")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to continue" })).toBeVisible();
  await expect(page.getByLabel("Saved conversations")).toHaveCount(0);
});

test("first sign-in shows role cards once, saves the profile and never asks again", async ({ page }) => {
  let saved: unknown;
  const tracked: unknown[] = [];
  await page.route("**/api/profile", (route) => {
    if (route.request().method() === "POST") { saved = route.request().postDataJSON(); return route.fulfill({ json: { completed: true, ...(saved as object) } }); }
    return route.fulfill({ json: { completed: false } });
  });
  await page.route("**/api/track", (route) => { tracked.push(route.request().postDataJSON()); return route.fulfill({ status: 204 }); });
  await page.route("**/api/chat", (route) => {
    tracked.push({ chat: route.request().postDataJSON() });
    return route.fulfill({ contentType: "application/x-ndjson", body: encode(bookEvents) });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await expect(page.getByRole("heading", { name: "Tell us a little about you" })).toBeVisible();
  await expect(page.getByLabel("Your medical book question")).toHaveCount(0);
  const submit = page.getByRole("button", { name: "Continue to Medeula" });
  await expect(submit).toBeDisabled();
  await page.getByText("MBBS student", { exact: true }).click();
  await expect(submit).toBeDisabled();
  await page.getByLabel("Age range").selectOption("18_24");
  await submit.click();
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
  expect(saved).toEqual({ role: "mbbs_student", ageBand: "18_24" });

  await page.getByLabel("Your medical book question").fill("What causes headache?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByLabel("Book citations")).toBeVisible();
  await page.getByRole("button", { name: "Not helpful" }).click();
  await page.getByRole("button", { name: "Poor sources" }).click();
  await expect(page.getByRole("button", { name: "Poor sources" })).toHaveAttribute("aria-pressed", "true");
  const chat = tracked.find((entry) => typeof entry === "object" && entry && "chat" in entry) as { chat: Record<string, unknown> };
  expect(chat.chat).toMatchObject({ question: "What causes headache?", includeWeb: false });
  for (const key of ["messageId", "sessionId", "conversationId"]) expect(typeof chat.chat[key]).toBe("string");
  expect(tracked).toContainEqual(expect.objectContaining({ type: "session_start", device: "desktop" }));

  await page.reload();
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tell us a little about you" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Poor sources" })).toHaveAttribute("aria-pressed", "true");
});

test("a failing profile service never blocks the app", async ({ page }) => {
  await page.route("**/api/profile", (route) => route.fulfill({ status: 503, json: { error: "down" } }));
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Tell us a little about you" })).toHaveCount(0);
});

test("book-only chat has citations and browser history, and can be cleared", async ({ page }) => {
  let includeWeb: unknown;
  let authHeader: string | undefined;
  await page.route("**/api/chat", (route) => {
    includeWeb = route.request().postDataJSON().includeWeb;
    authHeader = route.request().headers()["authorization"];
    return route.fulfill({ contentType: "application/x-ndjson", body: encode(bookEvents) });
  });
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("checkbox", { name: "Include web" })).not.toBeChecked();
  await page.getByLabel("Your medical book question").fill("What causes headache?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("This is a supported book explanation", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Book citations")).toContainText("Clinical Medicine");
  expect(includeWeb).toBe(false);
  expect(authHeader).toMatch(/^Bearer /);
  await page.reload();
  await expect(page.getByLabel("Book citations")).toContainText("Clinical Medicine");
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await expect(page.getByRole("heading", { name: "A question is a good place to start." })).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Clear history" }).click();
  await page.reload();
  await expect(page.getByText("Your conversations will live here.", { exact: false })).toBeVisible();
});

test("opt-in web content and citations appear before books and restore with their mode", async ({ page }) => {
  const events: ChatEvent[] = [
    { type: "start", section: "web" },
    { type: "delta", section: "web", text: "An official website explains this topic." },
    { type: "sources", section: "web", sources: [{ kind: "web", id: "W1", title: "NHS headache information", url: "https://www.nhs.uk/conditions/headaches/" }] },
    { type: "section-done", section: "web" }, ...bookEvents
  ];
  await page.route("**/api/chat", (route) => {
    expect(route.request().postDataJSON().includeWeb).toBe(true);
    return route.fulfill({ contentType: "application/x-ndjson", body: encode(events) });
  });

  await page.goto("/");
  await signIn(page);
  await page.getByRole("checkbox", { name: "Include web" }).check();
  await page.getByLabel("Your medical book question").fill("Explain headache");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("link", { name: /NHS headache information/ })).toHaveAttribute("href", "https://www.nhs.uk/conditions/headaches/");
  const sections = page.locator(".answer-section");
  await expect(sections.nth(0)).toHaveAttribute("aria-label", "Web findings");
  await expect(sections.nth(1)).toHaveAttribute("aria-label", "From the books");
  await page.reload();
  await expect(page.getByLabel("Website citations")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Include web" })).not.toBeChecked();
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await expect(page.getByRole("checkbox", { name: "Include web" })).not.toBeChecked();
});

test("thread follow-ups retain book context after reload but new conversations remain isolated", async ({ page }) => {
  const requests: ChatRequest[] = [];
  await page.route("**/api/chat", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ contentType: "application/x-ndjson", body: encode([
      { type: "start", section: "web" },
      { type: "delta", section: "web", text: "A previous web finding must not enter conversation context." },
      { type: "section-done", section: "web" }, ...bookEvents
    ]) });
  });
  await page.goto("/");
  await signIn(page);
  await page.getByRole("checkbox", { name: "Include web" }).check();
  await page.getByLabel("Your medical book question").fill("Explain headache in a child");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Book citations")).toBeVisible();
  await page.getByLabel("Your medical book question").fill("Explain the second point");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
  expect(requests[1].history).toEqual([
    { role: "user", content: "Explain headache in a child", includeWeb: true },
    { role: "assistant", content: "This is a supported book explanation of headache. [B1]", includeWeb: false }
  ]);
  expect(JSON.stringify(requests[1])).not.toContain("previous web finding");
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await page.getByLabel("Your medical book question").fill("Explain hypertension");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
  expect(requests[2].history).toEqual([]);
});

test("a failed web section is visible while completed books remain available to follow-ups", async ({ page }) => {
  const requests: ChatRequest[] = [];
  await page.route("**/api/chat", (route) => {
    const request: ChatRequest = route.request().postDataJSON();
    requests.push(request);
    return route.fulfill({ contentType: "application/x-ndjson", body: encode(request.includeWeb ? [
      { type: "start", section: "web" },
      { type: "delta", section: "web", text: "Partial web text must not enter history." },
      { type: "error", section: "web", message: "Web research failed. This section is unverified." },
      ...bookEvents
    ] : bookEvents) });
  });
  await page.goto("/");
  await signIn(page);
  await page.getByRole("checkbox", { name: "Include web" }).check();
  await page.getByLabel("Your medical book question").fill("Headache");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("Web research failed. This section is unverified.")).toBeVisible();
  await expect(page.getByLabel("Book citations")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Book citations")).toBeVisible();
  await page.getByLabel("Your medical book question").fill("Explain the second point");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
  expect(requests[1].history).toEqual([
    { role: "user", content: "Headache", includeWeb: true },
    { role: "assistant", content: "This is a supported book explanation of headache. [B1]", includeWeb: false }
  ]);
});

test("interrupted responses are not presented as complete", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode([
    { type: "start", section: "books" }, { type: "delta", section: "books", text: "Partial answer" }
  ]) }));
  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Your medical book question").fill("Headache");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "before the answer finished" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
});

test("mobile layout keeps the composer accessible and navigation usable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await signIn(page);
  await expect(page.getByLabel("Your medical book question")).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("button", { name: "New conversation", exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Close navigation" }).click({ position: { x: 350, y: 100 } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("static UI streams from the actual cross-origin Functions host", async ({ page }) => {
  await page.unroute("**/api/health");
  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Your medical book question").fill("Local integration");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("Local Functions streaming is working.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Book citations")).toContainText("Local mock book");
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
  await page.getByRole("button", { name: "Helpful", exact: true }).click();
  await expect(page.getByText("Thanks for the feedback.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Helpful", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "Helpful", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("stopping a real cross-origin stream leaves the UI usable", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Your medical book question").fill("slow");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("Local Functions streaming is working.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Stop response" }).click();
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Your medical book question")).toBeEnabled();
});

test("isolates and encrypts saved chats per Google account", async ({ page }) => {
  const tokenA = makeTestJwt({ sub: "google-reader-a", email: "alice@example.com" });
  const tokenB = makeTestJwt({ sub: "google-reader-b", email: "bob@example.com" });
  await page.addInitScript(({ a }: { a: string }) => {
    let activeToken = a;
    (window as unknown as { __setTestToken: (t: string) => void }).__setTestToken = (t: string) => { activeToken = t; };
    let onCredential: ((response: { credential?: string }) => void) | undefined;
    (window as unknown as { google: unknown }).google = {
      accounts: {
        id: {
          initialize(config: { callback: (response: { credential?: string }) => void }) { onCredential = config.callback; },
          renderButton(parent: HTMLElement) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = "Sign in with Google";
            button.addEventListener("click", () => onCredential?.({ credential: activeToken }));
            parent.appendChild(button);
          },
          disableAutoSelect() {}
        }
      }
    };
  }, { a: tokenA });
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode(bookEvents) }));

  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Your medical book question").fill("Alice private headache question");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByLabel("Book citations")).toBeVisible();
  await expect(page.getByLabel("Saved conversations")).toContainText("Alice private headache");

  const chatStorage = await page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith("pluto-chats-")));
  expect(chatStorage.some(([k]) => k.startsWith("pluto-chats-v2:"))).toBe(true);
  expect(JSON.stringify(chatStorage)).not.toContain("Alice private headache");
  expect(chatStorage.some(([k]) => k.includes("google-reader-a") || k.includes("alice@example.com"))).toBe(false);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.evaluate((b) => (window as unknown as { __setTestToken: (t: string) => void }).__setTestToken(b), tokenB);
  await signIn(page);
  await expect(page.getByText("bob@example.com")).toBeVisible();
  await expect(page.getByText("Your conversations will live here.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Saved conversations")).not.toContainText("Alice private headache");

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.evaluate((a) => (window as unknown as { __setTestToken: (t: string) => void }).__setTestToken(a), tokenA);
  await signIn(page);
  await expect(page.getByLabel("Saved conversations")).toContainText("Alice private headache");
});
