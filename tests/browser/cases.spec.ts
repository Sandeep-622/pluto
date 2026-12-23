import { expect, test } from "@playwright/test";
import { inflateSync } from "node:zlib";
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, StandardFonts } from "pdf-lib";
import { installGoogleStub, makeTestJwt, newRoomState, ROOM_ID, ROOM_TITLE, serveRoomApi, signIn } from "./room-fake";

function syntheticCredential(sub = "test-user") {
  const payload = { sub, email: `${sub}@example.test`, email_verified: true, exp: Math.floor(Date.now() / 1000) + 3600 };
  const token = `${Buffer.from('{"alg":"RS256"}').toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.pluto-test-sig`;
  return JSON.stringify({ token, email: payload.email, exp: payload.exp });
}
function apiHeaders(credential: string) {
  const { token }: { token: string } = JSON.parse(credential);
  return { origin: "http://127.0.0.1:3100", authorization: `Bearer ${token}` };
}
test("main chat automatically answers a PDF question inline with text-only retention, reload, private context and early deletion", async ({ page }) => {
  test.setTimeout(120000);
  const token = makeTestJwt({ sub: "document-user-without-enrollment" });
  await installGoogleStub(page, token);
  await page.addInitScript(() => localStorage.setItem("pluto-profile-v1:reader@example.com", JSON.stringify({ role: "other", ageBand: "18_24" })));
  const ordinaryRequests: string[] = [];
  page.on("request", (request) => { if (new URL(request.url()).pathname === "/api/chat") ordinaryRequests.push(request.postData() ?? ""); });
  await page.goto("/"); await signIn(page);
  await page.getByRole("button", { name: "New case", exact: false }).click();
  await expect(page.getByRole("link", { name: /^(?:My cases|Group cases)$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Attach document", exact: true })).toBeEnabled();
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let index = 0; index < 2; index++) pdf.addPage([300, 200]).drawText("Synthetic sheet for offline UI checks only.", { x: 20, y: 120, size: 10, font });
  const source = { name: "synthetic-private-original.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) };
  await page.getByLabel("Attach PDF or image").setInputFiles(source);
  await expect(page.getByText(source.name, { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /permission|consent/i })).toHaveCount(0);
  await expect(page.getByText("Upload details", { exact: true })).toHaveCount(0);
  await expect(page.getByText("By sending, you confirm", { exact: false })).toHaveCount(0);
  const question = "Which findings in this sheet need further assessment, and what information is missing?";
  await page.getByLabel("Your medical book question").fill(question);
  const send = page.getByRole("button", { name: "Send question", exact: true });
  await expect(send).toBeEnabled();
  await page.getByRole("checkbox", { name: "Only books", exact: true }).check();
  await expect(send).toBeEnabled();
  await page.getByRole("checkbox", { name: "Only books", exact: true }).uncheck();
  await expect(send).toBeEnabled();
  const createdResponse = page.waitForResponse((response) => response.url().endsWith("/api/cases/chat") && response.request().method() === "POST");
  await send.click();
  const createdHttp = await createdResponse;
  expect(createdHttp.request().postDataJSON()).toMatchObject({ processingConsent: true, lawfulUpload: true, includeWeb: true });
  const created = await createdHttp.json() as { case: { summary: { id: string }; question: string } };
  expect(created.case.question).toBe(question);
  const answer = page.getByRole("region", { name: "Answer", exact: true }).filter({ hasText: "More information would help clarify your question." });
  await expect(answer).toBeVisible({ timeout: 60000 });
  await expect(page.locator(".user-message p").filter({ hasText: question })).toHaveCount(1);
  await expect(answer.locator("..")).toHaveClass("assistant-answer");
  await expect(answer.locator("..")).toHaveCSS("border-top-width", "0px");
  await expect(page.locator(".case-workspace.document-answer")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Answer to your question" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Possible differentials", exact: true })).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "Partial answer:" })).toHaveCount(0);
  await expect(answer.getByText("More information would help clarify your question.", { exact: true })).toBeVisible();
  await expect(answer.getByText("General reference information: More information would help clarify your question.", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete document answer", exact: true, includeHidden: true })).toHaveCount(0);
  await expect(answer.getByText("Unreviewed extracted text cited in this report", { exact: true })).toHaveCount(0);
  await expect(answer.getByText("No fever reported", { exact: false })).toHaveCount(0);
  await expect(answer.getByText("C1", { exact: true })).toHaveCount(0);
  // Same rendering as ordinary chat answers: inline citation chips, Markdown limitations, no Sources disclosure.
  await expect(answer.locator("details")).toHaveCount(0);
  await expect(answer.locator(".citation-chip")).toHaveText(["B1", "W1"]);
  await expect(answer.getByRole("heading", { name: "Limitations", exact: true })).toBeVisible();
  await expect(answer.getByText("This is not a definitive diagnosis. Urgent illness cannot be ruled out conclusively.", { exact: true })).toBeVisible();
  await expect(page.getByText("Monetary budget enforcement disabled; Azure charges apply.", { exact: false })).toHaveCount(0);
  await expect(page.getByText("PRIVATE DOCUMENT", { exact: false })).toHaveCount(0);
  const savedUrl = page.url(), caseId = created.case.summary.id;
  expect(savedUrl).toContain("/chat/"); expect(savedUrl).not.toContain("/cases");
  expect(ordinaryRequests).toEqual([]);
  await answer.getByRole("button", { name: "Reference B1: Synthetic book fixture", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Reference B1" }).getByText("Synthetic assessment reference.", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await answer.getByRole("button", { name: "Reference W1: Synthetic NHS reference", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Reference W1" }).getByRole("link", { name: "Open source" })).toHaveAttribute("href", "https://www.nhs.uk/conditions/iron-deficiency-anaemia/");
  await page.keyboard.press("Escape");
  await expect(page.getByText("The extracted text has not been human-reviewed.", { exact: false })).toHaveCount(0);
  const headers = { origin: "http://127.0.0.1:3100", authorization: `Bearer ${token}` };
  const retainedResponse = await page.request.get(`http://localhost:7071/api/cases/${caseId}`, { headers });
  const retained = await retainedResponse.json() as { case: { revision: { confirmed: boolean }; plan: { factRefs: string[] }; files: { id: string; pages: number }[] } };
  expect(retained.case.revision.confirmed).toBe(false); expect(retained.case.files[0].pages).toBe(2);
  expect(retained.case.plan.factRefs).toEqual(["C1"]);
  expect((await page.request.get(`http://localhost:7071/api/cases/${caseId}/files/${retained.case.files[0].id}`, { headers })).status()).toBe(404);
  const cache = await page.evaluate(() => [...Object.values(localStorage), ...Object.values(sessionStorage)].join("\n"));
  for (const privateValue of [question, "Hb 8.5", source.name, "Synthetic assessment reference."]) expect(cache).not.toContain(privateValue);
  await page.reload();
  await expect(answer).toBeVisible();
  await expect(answer.getByText("More information would help clarify your question.", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Only books", exact: true })).not.toBeChecked();
  await page.getByLabel("Your medical book question").fill("Explain anemia in general.");
  await page.getByRole("button", { name: "Send question", exact: true }).click();
  await expect(page.getByText("Local Functions streaming is working.", { exact: false })).toBeVisible();
  expect(ordinaryRequests).toHaveLength(1);
  expect(ordinaryRequests[0]).not.toContain(question); expect(ordinaryRequests[0]).not.toContain("Hb 8.5");
  await page.getByLabel("Attach PDF or image").setInputFiles(source);
  await page.getByLabel("Your medical book question").fill("Unsaved private document question canary.");
  await page.getByRole("button", { name: "New case", exact: false }).click();
  await expect(page.getByText(source.name, { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Your medical book question")).toHaveValue("");
  await page.goto(savedUrl);
  await expect(answer).toBeVisible();
  await page.getByRole("button", { name: /^Account menu for / }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(answer).toHaveCount(0);
  await signIn(page); await page.goto(savedUrl);
  await expect(answer).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete document answer", exact: true, includeHidden: true })).toHaveCount(0);
  expect((await page.request.delete(`http://localhost:7071/api/cases/${caseId}`, { headers })).ok()).toBe(true);
  await page.reload();
  await expect(answer).toHaveCount(0);
  expect((await page.request.get(`http://localhost:7071/api/cases/${caseId}`, { headers })).status()).toBe(404);
  const groupResponse = await page.request.post("http://localhost:7071/api/rooms", { headers, data: { title: "Synthetic document privacy group" } });
  expect(groupResponse.status()).toBe(201);
  const { conversation: group } = await groupResponse.json() as { conversation: { id: string } };
  await page.goto(`/chat/${group.id}`);
  await expect(page.getByLabel("Your medical book question")).toHaveAttribute("placeholder", /Message the group/);
  await expect(page.getByRole("button", { name: "Attach document", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Attach PDF or image")).toHaveCount(0);
});
test("a web-limit failure still renders a clearly labeled book-supported document answer after reload", async ({ page }) => {
  test.setTimeout(120000);
  const token = makeTestJwt({ sub: "document-web-fallback-user" });
  await installGoogleStub(page, token);
  await page.addInitScript(() => localStorage.setItem("pluto-profile-v1:reader@example.com", JSON.stringify({ role: "other", ageBand: "18_24" })));
  await page.goto("/"); await signIn(page);
  await page.getByRole("button", { name: "New case", exact: false }).click();
  await expect(page.getByRole("button", { name: "Attach document", exact: true })).toBeEnabled();
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 200]).drawText("Synthetic fallback check only.");
  await page.getByLabel("Attach PDF or image").setInputFiles({
    name: "synthetic-fallback.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save())
  });
  await expect(page.getByRole("checkbox", { name: /permission|consent/i })).toHaveCount(0);
  await page.getByLabel("Your medical book question").fill("Synthetic web-limit fallback question.");
  const createdResponse = page.waitForResponse((response) => response.url().endsWith("/api/cases/chat") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Send question", exact: true }).click();
  const created = await (await createdResponse).json() as { case: { summary: { id: string } } };
  const answer = page.getByRole("region", { name: "Answer", exact: true }).filter({ hasText: "The sheet reports Hb 8.5 g/dL." });
  await expect(answer).toBeVisible({ timeout: 60000 });
  await expect(answer.locator("details")).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "Partial answer:" })).toHaveCount(0);
  await expect(page.getByText("Provider-reported billable web searches:", { exact: false })).toHaveCount(0);
  await expect(answer.getByRole("status").filter({ hasText: "book evidence only" })).toBeVisible();
  await expect(answer.getByRole("status").filter({ hasText: "statements were withheld" })).toBeVisible();
  await expect(page.getByText("The sheet reports Hb 15 g/dL.", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Provider-reported billable web searches:", { exact: false })).toHaveCount(0);
  await expect(page.getByText("The sheet reports Hb 8.5 g/dL.", { exact: false })).toBeVisible();
  await page.reload();
  await expect(answer).toBeVisible();
  await expect(answer.getByRole("status").filter({ hasText: "book evidence only" })).toBeVisible();
  await expect(answer.getByRole("status").filter({ hasText: "statements were withheld" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete document answer", exact: true, includeHidden: true })).toHaveCount(0);
  const headers = { origin: "http://127.0.0.1:3100", authorization: `Bearer ${token}` };
  const retained = await (await page.request.get(`http://localhost:7071/api/cases/${created.case.summary.id}`, { headers })).json() as { case: { reports: { searches: number }[] } };
  expect(retained.case.reports.at(-1)?.searches).toBe(6);
  expect((await page.request.delete(`http://localhost:7071/api/cases/${created.case.summary.id}`, { headers })).ok()).toBe(true);
  await page.reload();
  await expect(answer).toHaveCount(0);
});
test("the chat-bar Stop button cancels background document processing after upload and reload", async ({ page }) => {
  test.setTimeout(120000);
  const token = makeTestJwt({ sub: "document-composer-cancel-user" });
  await installGoogleStub(page, token);
  await page.addInitScript(() => localStorage.setItem("pluto-profile-v1:reader@example.com", JSON.stringify({ role: "other", ageBand: "18_24" })));
  await page.goto("/"); await signIn(page);
  await page.getByRole("button", { name: "New case", exact: false }).click();
  await expect(page.getByRole("button", { name: "Attach document", exact: true })).toBeEnabled();
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 200]).drawText("Synthetic cancellation check only.");
  await page.getByLabel("Attach PDF or image").setInputFiles({
    name: "synthetic-cancel.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save())
  });
  await page.getByLabel("Your medical book question").fill("Synthetic composer cancellation question.");
  const createdResponse = page.waitForResponse((response) => response.url().endsWith("/api/cases/chat") && response.request().method() === "POST");
  const extractedResponse = page.waitForResponse((response) => /\/api\/cases\/[^/]+\/extract\/[^/]+$/u.test(response.url()) && response.request().method() === "PUT");
  await page.getByRole("button", { name: "Send question", exact: true }).click();
  const created = await (await createdResponse).json() as { case: { summary: { id: string } } };
  expect((await extractedResponse).ok()).toBe(true);
  await expect(page.getByText("Finding supporting sources...", { exact: true })).toBeVisible();
  const stop = page.getByRole("button", { name: "Stop response", exact: true });
  await expect(stop).toHaveCount(1);
  await expect(page.locator(".composer").getByRole("button", { name: "Stop response", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send question", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete document answer", exact: true, includeHidden: true })).toHaveCount(0);
  await expect(page.getByText("Unreviewed extracted text", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Finding supporting sources...", { exact: true })).toBeVisible();
  await expect(stop).toHaveCount(1);
  let cancelRequests = 0;
  const cancelUrl = `http://localhost:7071/api/cases/${created.case.summary.id}/cancel`;
  await page.route(cancelUrl, async (route) => {
    if (route.request().method() !== "POST") { await route.continue(); return; }
    cancelRequests++;
    if (cancelRequests === 1) {
      await route.fulfill({ status: 503, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "http://127.0.0.1:3100" },
        body: JSON.stringify({ error: "Cancellation temporarily unavailable." }) });
    } else await route.continue();
  });
  await stop.click();
  await expect(page.getByRole("alert").filter({ hasText: "Cancellation temporarily unavailable." })).toBeVisible();
  await expect(stop).toBeEnabled();
  const cancelledResponse = page.waitForResponse((response) => response.url() === cancelUrl && response.status() === 200);
  await stop.click();
  const cancelled = await (await cancelledResponse).json() as { case: { summary: { status: string }; reports: unknown[] } };
  expect(cancelled.case.summary.status).toBe("cancelled"); expect(cancelled.case.reports).toEqual([]);
  expect(cancelRequests).toBe(2);
  await expect(page.getByText("Response stopped.", { exact: true })).toBeVisible();
  await expect(stop).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send question", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Your medical book question")).toBeEnabled();
  await page.reload();
  await expect(page.getByText("Response stopped.", { exact: true })).toBeVisible();
  await expect(stop).toHaveCount(0);
  await page.getByLabel("Your medical book question").fill("Explain anemia in general.");
  await page.getByRole("button", { name: "Send question", exact: true }).click();
  await expect(page.getByText("Local Functions streaming is working.", { exact: false })).toBeVisible();
  const headers = { origin: "http://127.0.0.1:3100", authorization: `Bearer ${token}` };
  expect((await page.request.delete(`http://localhost:7071/api/cases/${created.case.summary.id}`, { headers })).ok()).toBe(true);
  // Cancellation clears the UI before the in-flight provider releases its shared slot.
  await expect.poll(async () => {
    const health = await page.request.get("http://localhost:7071/api/health");
    expect(health.ok()).toBe(true);
    return health.headers()["x-pluto-case-workers"];
  }, { timeout: 20000 }).toBe("0");
});
test("case upload, mandatory review, retained report, reviewer revocation and sign-out stay outside browser chat storage", async ({ page, browser }) => {
  test.setTimeout(120000);
  const credential = syntheticCredential();
  await page.addInitScript((raw) => {
    localStorage.setItem("pluto-google-auth-v1", raw);
    const state = { created: [] as string[], revoked: [] as string[] };
    Object.assign(window, { caseTestUrls: state });
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = create(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = (url) => { state.revoked.push(url); revoke(url); };
  }, credential);
  await page.goto("/cases/");
  await expect(page.getByRole("heading", { name: "My cases", exact: true })).toBeVisible();
  await page.getByRole("checkbox", { name: "I have permission and consent to send the original", exact: false }).check();
  const createdResponse = page.waitForResponse((response) => response.url().endsWith("/api/cases") && response.request().method() === "POST");
  await page.getByRole("button", { name: "New private case" }).click();
  const created = await (await createdResponse).json() as { case: { summary: { id: string } } };
  const id = created.case.summary.id;
  const image = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 80; canvas.height = 100;
    const context = canvas.getContext("2d")!; context.fillStyle = "white"; context.fillRect(0, 0, 80, 100);
    return canvas.toDataURL("image/png").split(",")[1];
  }), "base64");
  await page.getByLabel("Upload case-sheet files").setInputFiles({ name: "synthetic-sheet.png", mimeType: "image/png", buffer: image });
  await page.getByRole("checkbox", { name: "I inspected this entire redacted page", exact: false }).check();
  await page.getByRole("button", { name: "Save reviewed redacted copy only" }).click();
  const start = page.getByRole("button", { name: "Start OCR", exact: false });
  await expect(start).toBeEnabled(); await start.click();
  const ocr = page.getByLabel("Corrected OCR page 1");
  await expect(ocr).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole("button", { name: "Confirm all pages", exact: false })).toBeDisabled();
  await ocr.fill("Hb 8.5 g/dL\nNo fever reported\nBP not recorded");
  await page.getByRole("checkbox", { name: "I checked this entire page", exact: false }).check();
  await page.getByRole("button", { name: "Confirm all pages", exact: false }).click();
  const query = page.getByLabel("Generic medical search");
  await expect(query).toBeVisible({ timeout: 60000 });
  const analyze = page.getByRole("button", { name: "Analyze using books", exact: false });
  await expect(analyze).toBeDisabled();
  await query.fill("anemia assessment medical guidance");
  await expect(page.getByText("One search-tool invocation is allowed", { exact: false })).toBeVisible();
  await page.getByRole("checkbox", { name: "I approve this de-identified query", exact: false }).check();
  await analyze.click();
  await expect(page.getByRole("heading", { name: "Clinical observations and possible differentials" })).toBeVisible({ timeout: 60000 });
  await expect(page.getByText("The sheet reports Hb 8.5 g/dL.", { exact: false })).toBeVisible();
  await page.getByText("Synthetic web fixture", { exact: false }).click();
  await expect(page.getByText("AI-generated web-search summary, not a verbatim source excerpt.", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Synthetic NHS reference", exact: true })).toHaveAttribute("href", "https://www.nhs.uk/conditions/iron-deficiency-anaemia/");
  await expect(page.getByText("Provider-reported billable web searches: 1.", { exact: false })).toBeVisible();
  await page.reload();
  await page.getByRole("navigation", { name: "Retained cases" }).getByRole("button", { name: `Case ${id.slice(0, 8)}`, exact: false }).click();
  await expect(page.getByRole("heading", { name: "Clinical observations and possible differentials" })).toBeVisible();
  const cache = await page.evaluate(() => ({ local: Object.values(localStorage).join("\n"), session: Object.values(sessionStorage).join("\n") }));
  for (const raw of [cache.local, cache.session]) {
    expect(raw).not.toContain("Hb 8.5"); expect(raw).not.toContain("BP not recorded");
    expect(raw).not.toContain("anemia assessment medical guidance"); expect(raw).not.toContain("blob:");
  }
  const reviewerContext = await browser.newContext();
  try {
    await reviewerContext.addInitScript((raw) => localStorage.setItem("pluto-google-auth-v1", raw), syntheticCredential("reviewer"));
    const reviewer = await reviewerContext.newPage();
    await reviewer.goto("/review/");
    await expect(reviewer.getByRole("heading", { name: "Consented developer review" })).toBeVisible();
    await expect(reviewer.getByRole("navigation", { name: "Retained cases" }).getByRole("button")).toHaveCount(0);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Opt in to developer review" }).click();
    await expect(page.getByRole("button", { name: "Withdraw developer review consent" })).toBeEnabled();
    await reviewer.getByRole("button", { name: "Refresh case list" }).click();
    await reviewer.getByRole("navigation", { name: "Retained cases" }).getByRole("button", { name: `Case ${id.slice(0, 8)}`, exact: false }).click();
    await expect(reviewer.getByRole("heading", { name: "Saved-copy OCR versus confirmed text" })).toBeVisible();
    await expect(reviewer.getByRole("heading", { name: "Saved-copy OCR versus confirmed text" }).locator("..")).toContainText("BP not recorded");
    await reviewer.getByLabel("Developer review note").fill("Unsaved synthetic review note.");
    await page.getByRole("button", { name: "Withdraw developer review consent" }).click();
    await expect(page.getByRole("button", { name: "Opt in to developer review" })).toBeEnabled();
    await reviewer.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(reviewer.getByText("Access was lost.", { exact: false })).toBeVisible();
    await expect(reviewer.getByRole("heading", { name: "Clinical observations and possible differentials" })).toHaveCount(0);
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Opt in to developer review" }).click();
    await expect(page.getByRole("button", { name: "Withdraw developer review consent" })).toBeEnabled();
    await reviewer.getByRole("button", { name: "Refresh case list" }).click();
    await reviewer.getByRole("navigation", { name: "Retained cases" }).getByRole("button", { name: `Case ${id.slice(0, 8)}`, exact: false }).click();
    await expect(reviewer.getByLabel("Developer review note")).toHaveValue("");
    await page.getByRole("button", { name: "Withdraw developer review consent" }).click();
    await expect(page.getByRole("button", { name: "Opt in to developer review" })).toBeEnabled();
  } finally { await reviewerContext.close(); }
  const base = "http://localhost:7071/api", ownerHeaders = apiHeaders(credential);
  const groupResponse = await page.request.post(`${base}/rooms`, { headers: ownerHeaders, data: { title: "Synthetic case sharing" } });
  expect(groupResponse.status()).toBe(201);
  const { conversation: group } = await groupResponse.json() as { conversation: { id: string } };
  const ordinaryMessage = "Synthetic study discussion remains after case deletion.";
  expect((await page.request.post(`${base}/rooms/${group.id}/messages`, {
    headers: ownerHeaders, data: { text: ordinaryMessage, includeWeb: false, clientMessageId: crypto.randomUUID() }
  })).status()).toBe(200);
  await page.goto(`/cases/?groupId=${group.id}`);
  await page.getByRole("button", { name: "Choose my private case to publish to this group" }).click();
  await page.getByRole("navigation", { name: "Retained cases" }).getByRole("button", { name: `Case ${id.slice(0, 8)}`, exact: false }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Publish current revision to this group" }).click();
  await expect(page.getByRole("button", { name: `Withdraw group ${group.id.slice(0, 8)} access` })).toBeVisible();
  const inviteResponse = await page.request.post(`${base}/rooms/${group.id}/invites`, { headers: ownerHeaders });
  expect(inviteResponse.status()).toBe(200);
  const invite = await inviteResponse.json() as { code: string };
  const memberCredential = syntheticCredential("case-member"), memberHeaders = apiHeaders(memberCredential);
  const memberContext = await browser.newContext();
  try {
    await memberContext.addInitScript((raw) => localStorage.setItem("pluto-google-auth-v1", raw), memberCredential);
    const member = await memberContext.newPage();
    const joined = await member.request.post(`${base}/rooms/join`, { headers: memberHeaders, data: { code: invite.code } });
    expect(joined.status()).toBe(200);
    await member.goto(`/cases/?groupId=${group.id}&caseId=${id}`);
    await expect(member.getByRole("heading", { name: "Clinical observations and possible differentials" })).toBeVisible();
    await expect(member.getByLabel("Corrected OCR page 1")).toHaveCount(0);
    page.once("dialog", (dialog) => { expect(dialog.message()).toContain("neutral link"); return dialog.accept(); });
    const referenceResponse = page.waitForResponse((response) => response.url().endsWith(`/cases/${id}/reference`) && response.request().method() === "POST");
    await page.getByRole("button", { name: "Add neutral case link to this conversation" }).click();
    expect((await referenceResponse).status()).toBe(200);
    const messagesResponse = await page.request.get(`${base}/conversations/${group.id}/messages`, { headers: ownerHeaders });
    expect(messagesResponse.status()).toBe(200);
    const savedMessages = await messagesResponse.json() as { messages: { caseReference?: { id: string; groupId?: string }; text: string }[] };
    expect(savedMessages.messages.some((message) => message.caseReference?.id === id && message.caseReference.groupId === group.id)).toBe(true);
    expect(JSON.stringify(savedMessages)).not.toContain("Hb 8.5");
    const removed = await member.request.delete(`${base}/rooms/${group.id}/members/me`, { headers: memberHeaders });
    expect(removed.status()).toBe(200);
    await member.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(member.getByText("Access was lost.", { exact: false })).toBeVisible();
    await expect(member.getByRole("heading", { name: "Clinical observations and possible differentials" })).toHaveCount(0);
    await page.getByRole("button", { name: `Withdraw group ${group.id.slice(0, 8)} access` }).click();
    await expect(page.getByRole("button", { name: `Withdraw group ${group.id.slice(0, 8)} access` })).toHaveCount(0);
  } finally { await memberContext.close(); }
  const chat = await page.context().newPage();
  try {
    expect((await page.request.post(`${base}/profile`, {
      headers: ownerHeaders, data: { role: "doctor", ageBand: "25_34" }
    })).status()).toBe(200);
    await chat.goto(`/chat/${group.id}`);
    await expect(chat.getByRole("link", { name: "Open case", exact: true })).toBeVisible();
    await expect(chat.getByText(ordinaryMessage, { exact: true })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    const deleted = page.waitForResponse((response) => response.url().endsWith(`/api/cases/${id}`) && response.request().method() === "DELETE");
    await page.getByRole("button", { name: "Delete this case early" }).click();
    expect((await deleted).status()).toBe(204);
    await expect(page.getByRole("heading", { name: "Clinical observations and possible differentials" })).toHaveCount(0);
    const messages = await page.request.get(`${base}/conversations/${group.id}/messages`, { headers: ownerHeaders });
    const stored = await messages.json() as { messages: { caseReference?: { id: string }; text: string }[]; deletedCaseIds?: string[] };
    expect(stored.messages.some((message) => message.caseReference?.id === id)).toBe(false);
    expect(stored.messages.some((message) => message.text === ordinaryMessage)).toBe(true);
    expect(stored.deletedCaseIds).toContain(id);
    await chat.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(chat.getByRole("link", { name: "Open case", exact: true })).toHaveCount(0);
    await expect(chat.getByText(ordinaryMessage, { exact: true })).toBeVisible();
  } finally { await chat.close(); }
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Sign in to Medeula first" })).toBeVisible();
  await expect(page.getByText("The sheet reports Hb 8.5 g/dL.", { exact: false })).toHaveCount(0);
  expect(await page.evaluate(() => {
    const state = (window as unknown as { caseTestUrls: { created: string[]; revoked: string[] } }).caseTestUrls;
    return state.created.length > 0 && state.created.every((url) => state.revoked.includes(url));
  })).toBe(true);
});

test("multipage PDF redaction burns masks into a new image-only PDF before application storage", async ({ page }) => {
  test.setTimeout(120000);
  const credential = syntheticCredential("case-pdf-user");
  await page.addInitScript((raw) => localStorage.setItem("pluto-google-auth-v1", raw), credential);
  const violations: string[] = [];
  await page.exposeFunction("recordCaseCspViolation", (value: string) => violations.push(value));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (event) => {
    void (window as unknown as { recordCaseCspViolation: (value: string) => Promise<void> }).recordCaseCspViolation(`${event.violatedDirective}:${event.blockedURI}`);
  }));
  const original = await PDFDocument.create(), font = await original.embedFont(StandardFonts.Helvetica);
  original.setTitle("Synthetic private identity");
  for (let i = 0; i < 2; i++) {
    const sheet = original.addPage([612, 792]);
    sheet.drawText("Synthetic identity to mask", { x: 30, y: 740, size: 16, font });
    sheet.drawText("Hb 8.5 g/dL", { x: 30, y: 600, size: 16, font });
  }
  const navigationResponse = await page.goto("/cases/");
  expect(navigationResponse!.headers()["content-security-policy"]).toContain("worker-src 'self'");
  await page.getByRole("checkbox", { name: "I have permission and consent to send the original", exact: false }).check();
  await page.getByRole("button", { name: "New private case" }).click();
  const previewResponse = page.waitForResponse((response) => response.url().includes("/redaction/"));
  await page.getByLabel("Upload case-sheet files").setInputFiles({
    name: "synthetic-two-pages.pdf", mimeType: "application/pdf", buffer: Buffer.from(await original.save())
  });
  const previewHttp = await previewResponse;
  expect(previewHttp.status()).toBe(200);
  const preview = await previewHttp.json() as { preview: { file: { id: string }; pages: unknown[] } };
  expect(preview.preview.pages).toHaveLength(2);
  const save = page.getByRole("button", { name: "Save reviewed redacted copy only" });
  for (let i = 1; i <= 2; i++) {
    const approval = page.getByRole("checkbox", { name: "I inspected this entire redacted page", exact: false });
    await expect(approval).toBeEnabled({ timeout: 30000 });
    const canvas = page.getByLabel(`Redaction canvas page ${i}`);
    await canvas.evaluate((element) => element.scrollIntoView({ block: "start" }));
    const bounds = await canvas.boundingBox();
    expect(bounds).toBeTruthy();
    await page.mouse.move(bounds!.x + 2, bounds!.y + 2);
    await page.mouse.down();
    await page.mouse.move(bounds!.x + bounds!.width * .95, bounds!.y + bounds!.height * .15);
    await page.mouse.up();
    await expect(approval).toBeEnabled();
    expect(await canvas.evaluate((element) => {
      const sheet = element as HTMLCanvasElement;
      return [...sheet.getContext("2d")!.getImageData(Math.floor(sheet.width * .1), Math.floor(sheet.height * .05), 1, 1).data];
    })).toEqual([0, 0, 0, 255]);
    await approval.check();
    if (i === 1) { await expect(save).toBeDisabled(); await page.getByLabel("Redaction page", { exact: true }).selectOption("2"); }
  }
  const savedResponse = page.waitForResponse((response) => response.url().includes("/files/") && response.request().method() === "PUT");
  await save.click();
  const saved = await savedResponse, json = await saved.json() as { case: { summary: { id: string } } };
  expect(saved.status()).toBe(200);
  const source = await page.request.get(`http://localhost:7071/api/cases/${json.case.summary.id}/files/${preview.preview.file.id}`, { headers: apiHeaders(credential) });
  expect(source.status()).toBe(200); expect(source.headers()["cache-control"]).toContain("no-store");
  const flattened = await PDFDocument.load(await source.body());
  expect(flattened.getPageCount()).toBe(2); expect(flattened.getTitle()).not.toContain("Synthetic private identity");
  for (const sheet of flattened.getPages()) {
    const resources = sheet.node.Resources()!;
    expect(resources.lookup(PDFName.of("Font"), PDFDict).keys()).toHaveLength(0);
    const images = resources.lookup(PDFName.of("XObject"), PDFDict);
    expect(images.keys()).toHaveLength(1);
    const raster = images.lookup(images.keys()[0]);
    if (!(raster instanceof PDFRawStream)) throw new Error("The flattened page is not a raster image stream.");
    expect(raster.dict.get(PDFName.of("Filter"))).toEqual(PDFName.of("FlateDecode"));
    expect(raster.dict.get(PDFName.of("ColorSpace"))).toEqual(PDFName.of("DeviceRGB"));
    const width = raster.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber();
    const height = raster.dict.lookup(PDFName.of("Height"), PDFNumber).asNumber();
    const pixels = inflateSync(raster.getContents());
    const pixel = (x: number, y: number) => {
      const offset = (Math.floor(height * y) * width + Math.floor(width * x)) * 3;
      return [...pixels.subarray(offset, offset + 3)];
    };
    expect(pixel(.1, .05)).toEqual([0, 0, 0]);
    expect(pixel(.9, .9)).toEqual([255, 255, 255]);
    let clinicalTextRemains = false;
    for (let y = Math.floor(height * .2); y < height * .3; y++) {
      for (let x = Math.floor(width * .03); x < width * .6; x++) {
        if (pixels[(y * width + x) * 3] < 100) clinicalTextRemains = true;
      }
    }
    expect(clinicalTextRemains).toBe(true);
    expect(sheet.node.Annots()).toBeUndefined();
  }
  expect(violations).toEqual([]);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByLabel("Redaction canvas page 2")).toHaveCount(0);
});

test("unsaved original previews disappear on reload and sign-out without source storage", async ({ page }) => {
  test.setTimeout(60000);
  const credential = syntheticCredential("case-preview-user");
  await page.addInitScript((raw) => localStorage.setItem("pluto-google-auth-v1", raw), credential);
  await page.goto("/cases/");
  await page.getByRole("checkbox", { name: "I have permission and consent to send the original", exact: false }).check();
  const createdResponse = page.waitForResponse((response) => response.url().endsWith("/api/cases") && response.request().method() === "POST");
  await page.getByRole("button", { name: "New private case" }).click();
  const created = await (await createdResponse).json() as { case: { summary: { id: string } } };
  const id = created.case.summary.id;
  const image = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement("canvas"); canvas.width = 80; canvas.height = 100;
    canvas.getContext("2d")!.fillRect(0, 0, 80, 100);
    return canvas.toDataURL("image/png").split(",")[1];
  }), "base64");
  for (const action of ["reload", "sign-out"]) {
    const previewResponse = page.waitForResponse((response) => response.url().includes("/redaction/"));
    await page.getByLabel("Upload case-sheet files").setInputFiles({ name: "synthetic-private-original.png", mimeType: "image/png", buffer: image });
    const preview = await (await previewResponse).json() as { preview: { file: { id: string } } };
    await expect(page.getByRole("checkbox", { name: "I inspected this entire redacted page", exact: false })).toBeEnabled();
    const original = await page.request.get(`http://localhost:7071/api/cases/${id}/files/${preview.preview.file.id}`, { headers: apiHeaders(credential) });
    expect(original.status()).toBe(404);
    if (action === "reload") {
      await page.reload();
      await page.getByRole("navigation", { name: "Retained cases" }).getByRole("button", { name: `Case ${id.slice(0, 8)}`, exact: false }).click();
      await expect(page.getByLabel("Upload case-sheet files")).toBeEnabled();
    } else await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByLabel("Redaction canvas page 1")).toHaveCount(0);
    await expect(page.getByText("Hb 8.5 g/dL", { exact: false })).toHaveCount(0);
  }
  const retained = await page.request.get(`http://localhost:7071/api/cases/${id}`, { headers: apiHeaders(credential) });
  const view = await retained.json() as { case: { files: unknown[]; ocr: unknown[] } };
  expect(view.case.files).toEqual([]); expect(view.case.ocr).toEqual([]);
});

for (const type of ["direct", "group"] as const) {
  test(`${type} catch-up removes a cached case card even without new messages`, async ({ page }) => {
    const state = newRoomState(), caseId = "8078b54f-bdbd-43e0-875a-274ea2f7af8e";
    state.messages = [{
      id: "ordinary", seq: "0000000000000001", role: "user", senderType: "user",
      senderId: "user-owner-0001", text: "Ordinary study note.", includeWeb: false, sections: [], status: "complete", createdAt: 1000
    }, {
      id: "case-card", seq: "0000000000000002", role: "user", senderType: "system",
      senderId: "user-owner-0001", text: "Case analysis link.", caseReference: { id: caseId },
      includeWeb: false, sections: [], status: "complete", createdAt: 2000
    }];
    await installGoogleStub(page, makeTestJwt({ sub: "google-owner-1", name: "Biswa" }));
    await serveRoomApi(page, state);
    await page.route("**/api/conversations", (route) => route.fulfill({ json: {
      available: true, viewerId: "user-owner-0001",
      conversations: [{ id: ROOM_ID, type, title: ROOM_TITLE, role: "owner", createdAt: 1000, updatedAt: 2000, memberCount: 2 }]
    } }));
    let deleted = false;
    await page.route("**/api/conversations/*/messages*", (route) => route.fulfill({ json: deleted
      ? { messages: [], deletedCaseIds: [caseId] } : { messages: state.messages }
    }));
    await page.goto("/");
    await signIn(page);
    await expect(page.getByRole("link", { name: "Open case", exact: true })).toBeVisible();
    deleted = true;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("link", { name: "Open case", exact: true })).toHaveCount(0);
    await expect(page.getByText("Ordinary study note.", { exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("pluto-chats-v1") ?? "")).not.toContain(caseId);
  });
}

test("developer review rejects an account without a backend reviewer role", async ({ page }) => {
  await page.addInitScript((credential) => localStorage.setItem("pluto-google-auth-v1", credential), syntheticCredential("outsider"));
  await page.goto("/review/");
  await expect(page.getByRole("alert").filter({ hasText: "server-authorized reviewer role" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Clinical observations and possible differentials" })).toHaveCount(0);
});
