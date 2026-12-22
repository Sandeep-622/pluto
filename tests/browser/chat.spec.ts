import { expect, test, type Page } from "@playwright/test";
import type { BookVisual, ChatEvent, ChatRequest } from "../../src/lib/contract";

const bookEvents: ChatEvent[] = [
  { type: "start", section: "books" },
  { type: "delta", section: "books", text: "This is a supported book explanation of headache. [B1]" },
  { type: "sources", section: "books", sources: [{ kind: "books", id: "B1", title: "Clinical Medicine.pdf" }] },
  { type: "section-done", section: "books" },
  { type: "done" }
];
const encode = (events: ChatEvent[]) => events.map((event) => JSON.stringify(event)).join("\n") + "\n";

const syntheticBookVisual: BookVisual = {
  assetId: "c".repeat(64), releaseId: "a".repeat(64), sourceSha256: "b".repeat(64),
  sourceId: "B2", bookId: "khanna-dermatology-std", title: "Synthetic engineering fixture",
  edition: "unknown", physicalPage: 25, kind: "figure", caption: "Synthetic source visual"
};
const bookVisualEvents: ChatEvent[] = bookEvents.map((event) => event.type === "sources"
  ? { ...event, bookVisuals: [syntheticBookVisual], sources: [...event.sources,
    { kind: "books", id: "B2", title: syntheticBookVisual.title, physicalPage: 25 }] }
  : event);

test("book-only protected images survive reload and close in-page with object URL cleanup", async ({ page, context }) => {
  await page.addInitScript(() => {
    const urls = { created: [] as string[], revoked: [] as string[] };
    Object.assign(window, { bookTestUrls: urls });
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = create(blob); urls.created.push(url); return url; };
    URL.revokeObjectURL = (url) => { urls.revoked.push(url); revoke(url); };
  });
  const assetRequests: { url: string; authorization?: string }[] = [];
  let jpeg = Buffer.alloc(0);
  await page.route("**/api/book-assets/**", (route) => {
    assetRequests.push({ url: route.request().url(), authorization: route.request().headers().authorization });
    return route.fulfill({ contentType: "image/jpeg", body: jpeg });
  });
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode(bookVisualEvents) }));
  await page.goto("/");
  await signIn(page);
  jpeg = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 120; canvas.height = 80;
    const drawing = canvas.getContext("2d")!;
    drawing.fillStyle = "#226688"; drawing.fillRect(0, 0, 120, 80);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  }), "base64");
  await page.getByRole("checkbox", { name: "Include web" }).uncheck();
  await page.getByLabel("Your medical book question").fill("Show the synthetic source figure");
  await page.getByRole("button", { name: "Send question" }).click();
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    const gallery = page.getByRole("region", { name: "Book figures, tables and flowcharts", exact: true });
    const preview = gallery.getByRole("button", { name: "Enlarge book visual 1", exact: true });
    await expect(preview).toBeVisible();
    await expect(gallery).toContainText("Physical PDF page 25");
    await expect(gallery.getByRole("img")).toHaveAttribute("src", /^blob:/);
    const size = await gallery.getByRole("img").boundingBox();
    expect(size!.width).toBeLessThanOrEqual(210);
    expect(size!.height).toBeLessThanOrEqual(140);
    await preview.click();
    const dialog = page.getByRole("dialog", { name: "Image preview", exact: true });
    await expect(dialog.getByRole("img")).toHaveAttribute("src", /^blob:/);
    expect(context.pages()).toHaveLength(1);
    await expect(dialog.getByRole("button", { name: "Close image preview" })).toBeFocused();
    await page.mouse.click(2, 2);
    await expect(dialog).toHaveCount(0);
    await expect(preview).toBeFocused();
    await expect.poll(() => page.evaluate(() => (window as unknown as { bookTestUrls: { revoked: string[] } }).bookTestUrls.revoked.length)).toBe(1);
    await preview.press("Enter");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    const saved = await page.evaluate(() => localStorage.getItem("pluto-chats-v1") ?? "");
    expect(saved).toContain('"bookVisuals"');
    expect(saved).not.toContain("blob:");
    expect(saved).not.toContain("Bearer ");
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("region", { name: "Book figures, tables and flowcharts", exact: true })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => {
    const state = (window as unknown as { bookTestUrls: { created: string[]; revoked: string[] } }).bookTestUrls;
    return state.created.every((url) => state.revoked.includes(url));
  })).toBe(true);
  expect(assetRequests.length).toBeGreaterThanOrEqual(4);
  for (const request of assetRequests) {
    expect(request.authorization).toMatch(/^Bearer /);
    expect(new URL(request.url).search).toBe("");
  }
});

test("an expired asset response shows a visible error without removing cited book text", async ({ page }) => {
  await page.route("**/api/book-assets/**", (route) => route.fulfill({ status: 401, json: { error: "Expired" } }));
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode(bookVisualEvents) }));
  await page.goto("/");
  await signIn(page);
  await page.getByRole("checkbox", { name: "Include web" }).uncheck();
  await page.getByLabel("Your medical book question").fill("Show the synthetic source figure");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("This book visual is unavailable or your session expired.")).toBeVisible();
  await expect(page.getByText("This is a supported book explanation", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enlarge book visual 1", exact: true })).toHaveCount(0);
});

test("different book releases load independently, survive history and retire without hiding the other visual", async ({ page }) => {
  const other: BookVisual = { ...syntheticBookVisual, assetId: "4".repeat(64), releaseId: "1".repeat(64),
    sourceSha256: "2".repeat(64), bookId: "pathoma-pathology", sourceId: "B3",
    title: "Other synthetic book", physicalPage: 17, caption: "Other reviewed synthetic visual" };
  const events: ChatEvent[] = bookVisualEvents.map((event) => event.type === "sources" ? {
    ...event, bookVisuals: [syntheticBookVisual, other],
    sources: [...event.sources, { kind: "books", id: other.sourceId, title: other.title, physicalPage: other.physicalPage }]
  } : event);
  let retired = false, jpeg = Buffer.alloc(0);
  const assetRequests: string[] = [];
  await page.route("**/api/book-assets/**", (route) => {
    assetRequests.push(route.request().url());
    if (retired && route.request().url().includes(other.releaseId)) return route.fulfill({ status: 404, json: { error: "Retired" } });
    return route.fulfill({ contentType: "image/jpeg", body: jpeg });
  });
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode(events) }));
  await page.goto("/");
  await signIn(page);
  jpeg = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 120; canvas.height = 80;
    canvas.getContext("2d")!.fillRect(0, 0, 120, 80);
    return canvas.toDataURL("image/jpeg").split(",")[1];
  }), "base64");
  await page.getByRole("checkbox", { name: "Include web" }).uncheck();
  await page.getByLabel("Your medical book question").fill("Compare the two synthetic source figures");
  await page.getByRole("button", { name: "Send question" }).click();
  const gallery = page.getByRole("region", { name: "Book figures, tables and flowcharts", exact: true });
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(gallery.getByRole("img")).toHaveCount(2);
    await expect(gallery.getByRole("img").nth(0)).toHaveAttribute("src", /^blob:/);
    await expect(gallery.getByRole("img").nth(1)).toHaveAttribute("src", /^blob:/);
    await expect(gallery).toContainText("Physical PDF page 17");
    await gallery.getByRole("button", { name: "Enlarge book visual 2", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Image preview", exact: true })).toContainText(other.caption);
    await page.keyboard.press("Escape");
  }
  expect(assetRequests.some((url) => url.includes(`/${syntheticBookVisual.releaseId}/${syntheticBookVisual.assetId}/thumbnail`))).toBe(true);
  expect(assetRequests.some((url) => url.includes(`/${other.releaseId}/${other.assetId}/display`))).toBe(true);
  retired = true;
  await page.reload();
  await expect(gallery.getByRole("img")).toHaveCount(1);
  await expect(page.getByText("This book visual is unavailable or your session expired.")).toBeVisible();
  await expect(page.getByText("This is a supported book explanation", { exact: false })).toBeVisible();
});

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
  expect(chat.chat).toMatchObject({ question: "What causes headache?", includeWeb: true });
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
  await expect(page.getByRole("checkbox", { name: "Include web" })).toBeChecked();
  await page.getByRole("checkbox", { name: "Include web" }).uncheck();
  await page.getByLabel("Your medical book question").fill("What causes headache?");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByText("This is a supported book explanation", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Book citations")).toContainText("Clinical Medicine");
  expect(includeWeb).toBe(false);
  expect(authHeader).toMatch(/^Bearer /);
  await page.reload();
  await expect(page.getByLabel("Book citations")).toContainText("Clinical Medicine");
  await expect(page.getByRole("checkbox", { name: "Include web" })).not.toBeChecked();
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await expect(page.getByRole("checkbox", { name: "Include web" })).toBeChecked();
  await page.getByRole("button", { name: "What causes headache?", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Include web" })).not.toBeChecked();
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await expect(page.getByRole("heading", { name: "A question is a good place to start." })).toBeVisible();
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Clear history" }).click();
  await page.reload();
  await expect(page.getByText("Your conversations will live here.", { exact: false })).toBeVisible();
});

test("legacy separate web and book answers remain readable and restore with their mode", async ({ page }) => {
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
  await expect(page.getByRole("checkbox", { name: "Include web" })).toBeChecked();
  await page.getByLabel("Your medical book question").fill("Explain headache");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("link", { name: /NHS headache information/ })).toHaveAttribute("href", "https://www.nhs.uk/conditions/headaches/");
  const sections = page.locator(".answer-section");
  await expect(sections.nth(0)).toHaveAttribute("aria-label", "Web findings");
  await expect(sections.nth(1)).toHaveAttribute("aria-label", "From the books");
  await page.reload();
  await expect(page.getByLabel("Website citations")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Include web" })).toBeChecked();
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await expect(page.getByRole("checkbox", { name: "Include web" })).toBeChecked();
});

for (const warning of [undefined, "Web research is unavailable. This answer uses indexed book passages only."]) {
  test(`combined answers use one source list and preserve ${warning ? "source-failure warnings" : "mixed context"} after reload`, async ({ page }) => {
    const text = warning ? "A book-supported explanation. [B1]" : "One explanation combining both sources. [B1] [W1]\n\n## Important distinctions\n\n- A supported comparison. [B1] [W1]";
    const requests: ChatRequest[] = [];
    await page.route("**/api/chat", (route) => {
      requests.push(route.request().postDataJSON());
      const events: ChatEvent[] = [
        { type: "start", section: "combined" },
        ...(warning ? [{ type: "notice" as const, section: "combined" as const, message: warning }] : []),
        { type: "delta", section: "combined", text },
        { type: "sources", section: "combined", sources: [
          { kind: "books", id: "B1", title: "Clinical Medicine.pdf" },
          ...(warning ? [] : [{ kind: "web" as const, id: "W1", title: "Public medical source", url: "https://education.example.org/topic" }])
        ] },
        { type: "section-done", section: "combined" },
        { type: "done" }
      ];
      return route.fulfill({ contentType: "application/x-ndjson", body: encode(events) });
    });
    await page.goto("/");
    await signIn(page);
    await page.getByLabel("Your medical book question").fill("Explain the topic");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect(page.getByLabel("Sources", { exact: true })).toBeVisible();
    expect(requests[0]).toMatchObject({ answerFormat: "combined", includeWeb: true });
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await expect(page.locator(".answer-section")).toHaveCount(1);
      await expect(page.getByLabel("Sources", { exact: true })).toContainText("Clinical Medicine");
      await expect(page.getByRole("heading", { name: "Web findings", exact: true })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "From the books", exact: true })).toHaveCount(0);
      if (warning) await expect(page.getByText(warning, { exact: true })).toBeVisible();
      else {
        await expect(page.getByRole("heading", { name: "Important distinctions" })).toBeVisible();
        await expect(page.getByRole("link", { name: /Public medical source/ })).toHaveAttribute("href", "https://education.example.org/topic");
      }
    }
    await page.getByLabel("Your medical book question").fill("Explain the first point");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
    expect(requests[1].history).toEqual([
      { role: "user", content: "Explain the topic", includeWeb: true },
      ...(warning ? [] : [{ role: "assistant", content: text, includeWeb: true }])
    ]);
  });
}

for (const viewport of [{ name: "desktop", width: 1280, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
  test(`structured answers render headings, lists and citations after reload on ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const url = "https://rehab-notes.example.org/headache";
    const explanation = (citation: string) => `A direct, focused answer with supporting context. ${citation}\n\n## Key distinctions\n\n- **First category:** a short explanation of its significance. ${citation}\n- **Second category:** another relevant distinction. ${citation}\n\n### Study sequence\n\n1. Read the supporting explanation. ${citation}\n2. Compare the categories. ${citation}`;
    const events: ChatEvent[] = [
      { type: "start", section: "web" },
      { type: "delta", section: "web", text: explanation(`[Public source](${url})`) },
      { type: "sources", section: "web", sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url }] },
      { type: "section-done", section: "web" },
      { type: "start", section: "books" },
      { type: "delta", section: "books", text: "A direct, focused answer" },
      { type: "delta", section: "books", text: explanation("[B1]").slice("A direct, focused answer".length) },
      ...bookEvents.filter((event) => event.type !== "start" && event.type !== "delta")
    ];
    await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode(events) }));
    await page.goto("/");
    await signIn(page);
    await page.getByLabel("Your medical book question").fill("Explain the key distinctions and study sequence");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect(page.getByLabel("Book citations")).toBeVisible();

    for (const reload of [false, true]) {
      if (reload) await page.reload();
      const sections = page.locator(".answer-section");
      await expect(sections).toHaveCount(2);
      for (const section of [sections.nth(0), sections.nth(1)]) {
        const heading = section.getByRole("heading", { level: 2, name: "Key distinctions" });
        await expect(heading).toBeVisible();
        await expect(section.getByRole("heading", { level: 3, name: "Study sequence" })).toBeVisible();
        await expect(section.locator(".prose ul > li")).toHaveCount(2);
        await expect(section.locator(".prose ol > li")).toHaveCount(2);
        await expect(section.locator(".prose strong").first()).toHaveText("First category:");
        await expect(section.locator(".prose ul")).toHaveCSS("list-style-type", "disc");
        await expect(section.locator(".prose ol")).toHaveCSS("list-style-type", "decimal");
        const readableHierarchy = await section.locator(".prose").evaluate((element) => {
          const heading = element.querySelector("h2");
          return heading !== null && parseFloat(getComputedStyle(heading).fontSize) > parseFloat(getComputedStyle(element).fontSize);
        });
        expect(readableHierarchy).toBe(true);
      }
      await expect(sections.nth(0).locator(".prose a").first()).toHaveAttribute("href", url);
      await expect(sections.nth(1).locator(".prose li").first()).toContainText("[B1]");
      await expect(page.getByLabel("Book citations")).toContainText("Clinical Medicine");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
}

for (const viewport of [{ name: "desktop", width: 1280, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
  test(`compact images open a dismissible in-page viewer and restore on ${viewport.name}`, async ({ page, context }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const diagram = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720"><rect width="1200" height="720" fill="white"/><circle cx="260" cy="300" r="100" fill="#eef2f8" stroke="#2f6bff" stroke-width="8"/><path d="M360 300H600V550H750V220H1000" fill="none" stroke="#2f6bff" stroke-width="20"/><text x="50" y="100" font-size="48">Illustrative nephron diagram</text><text x="80" y="480" font-size="36">Glomerulus</text><text x="800" y="160" font-size="36">Tubules</text></svg>';
    const flowchart = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="720" viewBox="0 0 1200 720"><rect width="1200" height="720" fill="white"/><text x="60" y="70" font-size="40">Synthetic source pathway: not medical guidance</text><g fill="#eef2f8" stroke="#2f6bff" stroke-width="6"><rect x="400" y="120" width="400" height="110"/><path d="M600 230V340M250 340H950M250 340V440M950 340V440"/><rect x="80" y="440" width="340" height="120"/><rect x="780" y="440" width="340" height="120"/></g><g font-size="36" text-anchor="middle"><text x="600" y="185">Source decision</text><text x="250" y="510">Source option A</text><text x="950" y="510">Source option B</text></g></svg>';
    let inventedImageRequests = 0;
    await page.route("https://images.example.org/nephron.svg", (route) => route.fulfill({ contentType: "image/svg+xml", body: diagram }));
    await page.route("https://images.example.org/preview.svg", (route) => route.fulfill({ contentType: "image/svg+xml", body: flowchart }));
    await page.route("https://images.example.org/broken.png", (route) => route.fulfill({ status: 404, body: "Image unavailable" }));
    await page.route("https://images.example.org/unavailable.png", (route) => route.fulfill({ status: 404, body: "Image unavailable" }));
    await page.route("https://untrusted.example.org/invented.png", (route) => { inventedImageRequests++; return route.abort(); });
    const events: ChatEvent[] = [
      { type: "start", section: "combined" },
      { type: "delta", section: "combined", text: "An educational explanation. [B1] [W1] ![Invented image](https://untrusted.example.org/invented.png)" },
      { type: "sources", section: "combined", sources: [], images: [
        { url: "https://images.example.org/nephron.svg", sourceUrl: "https://education.example.org/nephron", caption: "Labeled nephron diagram" },
        { url: "https://images.example.org/broken.png", thumbnailUrl: "https://images.example.org/preview.svg", sourceUrl: "https://education.example.org/management-algorithm", caption: "Published management flowchart (synthetic fixture)" },
        { url: "https://images.example.org/unavailable.png", sourceUrl: "https://education.example.org/original", caption: "Unavailable illustration" }
      ] },
      { type: "sources", section: "combined", sources: [
        { kind: "books", id: "B1", title: "Clinical Medicine.pdf" },
        { kind: "web", id: "W1", title: "Nephron educational notes", url: "https://education.example.org/nephron" }
      ] },
      { type: "section-done", section: "combined" }, { type: "done" }
    ];
    await page.route("**/api/chat", (route) => {
      expect(route.request().postDataJSON().includeWeb).toBe(true);
      return route.fulfill({ contentType: "application/x-ndjson", body: encode(events) });
    });
    await page.goto("/");
    await signIn(page);
    await page.getByLabel("Your medical book question").fill("Show a nephron diagram and a published management flowchart");
    await page.getByRole("button", { name: "Send question" }).click();
    await expect(page.getByLabel("Sources", { exact: true })).toBeVisible();
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      const gallery = page.getByRole("region", { name: "Web images and flowcharts", exact: true });
      await expect(gallery.locator("figure")).toHaveCount(3);
      const image = gallery.getByRole("img", { name: "Labeled nephron diagram", exact: true });
      await image.scrollIntoViewIfNeeded();
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth === 1200)).toBe(true);
      await expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
      await expect(image).toHaveCSS("object-fit", "contain");
      const size = await image.boundingBox();
      expect(size!.width).toBeGreaterThan(80);
      expect(size!.width).toBeLessThanOrEqual(210);
      expect(size!.height).toBeLessThanOrEqual(140);
      expect(await gallery.locator(".web-image-list").evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ").length)).toBe(viewport.name === "desktop" ? 3 : 2);
      const preview = gallery.getByRole("button", { name: "Enlarge image 1", exact: true });
      await preview.click();
      const modal = page.getByRole("dialog", { name: "Image preview", exact: true });
      await expect(modal).toBeVisible();
      await expect(modal.getByRole("img")).toHaveAttribute("src", "https://images.example.org/nephron.svg");
      await expect(modal.getByRole("button", { name: "Close image preview" })).toBeFocused();
      expect(context.pages()).toHaveLength(1);
      const modalSize = await modal.boundingBox();
      expect(modalSize!.width).toBeLessThanOrEqual(viewport.width);
      expect(modalSize!.height).toBeLessThanOrEqual(viewport.height);
      await modal.getByRole("img").click();
      await expect(modal).toBeVisible();
      await page.mouse.click(2, 2);
      await expect(modal).toHaveCount(0);
      await expect(preview).toBeFocused();
      await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe("hidden");
      await preview.press("Enter");
      await expect(modal).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(modal).toHaveCount(0);
      await expect(preview).toBeFocused();
      await expect(gallery.getByRole("link", { name: "View source: education.example.org" }).first()).toHaveAttribute("href", "https://education.example.org/nephron");
      await gallery.locator("figure").nth(1).scrollIntoViewIfNeeded();
      await expect(gallery.getByText("Showing a smaller preview", { exact: false })).toBeVisible();
      const chart = gallery.getByRole("img", { name: "Published management flowchart (synthetic fixture)" });
      await expect(chart).toHaveAttribute("src", "https://images.example.org/preview.svg");
      await expect.poll(() => chart.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth === 1200)).toBe(true);
      await expect(chart).toHaveCSS("object-fit", "contain");
      const chartSize = await chart.boundingBox();
      expect(chartSize!.width).toBeLessThanOrEqual(210);
      expect(chartSize!.height).toBeLessThanOrEqual(140);
      await gallery.getByRole("button", { name: "Enlarge image 2", exact: true }).click();
      await expect(modal.getByRole("img")).toHaveAttribute("src", "https://images.example.org/preview.svg");
      await modal.getByRole("button", { name: "Close image preview" }).click();
      await expect(modal).toHaveCount(0);
      expect(context.pages()).toHaveLength(1);
      await expect(gallery.locator("figure").nth(1).getByRole("link", { name: "View source:", exact: false })).toHaveAttribute("href", "https://education.example.org/management-algorithm");
      await gallery.locator("figure").nth(2).scrollIntoViewIfNeeded();
      await expect(gallery.getByText("This image could not be loaded.", { exact: false })).toBeVisible();
      await expect(gallery.locator("figure").nth(2).getByRole("link", { name: "View source:", exact: false })).toHaveAttribute("href", "https://education.example.org/original");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(inventedImageRequests).toBe(0);
    }
  });
}

test("no-image web results retain cited text and hide empty galleries and legacy notices, including after reload", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode([
    { type: "start", section: "web" },
    { type: "delta", section: "web", text: "The searched text still answers the question." },
    { type: "sources", section: "web", sources: [], images: [], imageNotice: "No suitable web images were returned for this question." },
    { type: "sources", section: "web", sources: [{ kind: "web", id: "W1", title: "Educational notes", url: "https://education.example.org/topic" }] },
    { type: "section-done", section: "web" }, ...bookEvents
  ]) }));
  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Your medical book question").fill("Explain a medical term");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByLabel("Website citations")).toBeVisible();
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page.getByText("The searched text still answers the question.")).toBeVisible();
    await expect(page.getByLabel("Website citations")).toBeVisible();
    await expect(page.getByText("No suitable web images were returned for this question.")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Web images and flowcharts", exact: true })).toHaveCount(0);
    await expect(page.locator(".web-image-card")).toHaveCount(0);
    await expect(page.locator(".section-notice.error")).toHaveCount(0);
  }
});

test("administrator-disabled web stays off for requests and new conversations", async ({ page }) => {
  await page.route("**/api/health", (route) => route.fulfill({ json: { status: "ok", webAvailable: false } }));
  const requests: ChatRequest[] = [];
  await page.route("**/api/chat", (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ contentType: "application/x-ndjson", body: encode(bookEvents) });
  });
  await page.goto("/");
  await signIn(page);
  const toggle = page.getByRole("checkbox", { name: "Include web" });
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeDisabled();
  await expect(page.getByText("Web search is currently disabled by the administrator.", { exact: false })).toBeVisible();
  await page.getByLabel("Your medical book question").fill("Headache");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByLabel("Book citations")).toBeVisible();
  expect(requests[0].includeWeb).toBe(false);
  await page.getByRole("button", { name: "New conversation", exact: false }).click();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeDisabled();
});

test("a late capability check does not override the reader's Book only choice", async ({ page }) => {
  let releaseHealth = () => {};
  const ready = new Promise<void>((resolve) => { releaseHealth = resolve; });
  await page.route("**/api/health", async (route) => {
    await ready;
    await route.fulfill({ json: { status: "ok", webAvailable: true } });
  });
  await page.goto("/");
  await signIn(page);
  const toggle = page.getByRole("checkbox", { name: "Include web" });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  const healthResponse = page.waitForResponse("**/api/health");
  releaseHealth();
  await healthResponse;
  await expect(toggle).not.toBeChecked();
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

test("interrupted combined responses stay incomplete and retain their source-availability warning", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.fulfill({ contentType: "application/x-ndjson", body: encode([
    { type: "start", section: "combined" },
    { type: "notice", section: "combined", message: "Web research unavailable; using books only." },
    { type: "delta", section: "combined", text: "Partial answer" }
  ]) }));
  await page.goto("/");
  await signIn(page);
  await page.getByLabel("Your medical book question").fill("Headache");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "before the answer finished" })).toBeVisible();
  await expect(page.locator(".section-notice.error")).toContainText("Web research unavailable; using books only.");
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
  await expect(page.getByLabel("Sources", { exact: true })).toContainText("Local mock book");
  await expect(page.getByLabel("Sources", { exact: true })).toContainText("Mock website");
  await expect(page.locator(".answer-section")).toHaveCount(1);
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

test("sidebar Tools opens a search pop-up and runs a calculator inside it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.getByRole("button", { name: "Tools", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Tools" });
  await expect(dialog.getByRole("tab", { name: "All" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Departments" })).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/palette-home.png` });
  await dialog.getByRole("searchbox").fill("maintenance fluids");
  await dialog.getByRole("searchbox").press("Enter");
  await expect(dialog.getByRole("button", { name: "Back" })).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/palette-tool.png` });
  await dialog.getByRole("button", { name: "Back" }).click();
  await expect(dialog.getByRole("heading", { name: "Recents" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
