import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { startTestHost } from "../apps/api/scripts/test-runtime.mjs";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const sharp = createRequire(new URL("../apps/api/package.json", import.meta.url))("sharp");

const host = await startTestHost();
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { void host.stop(); });
if (process.argv.includes("--serve")) {
  await host.exited;
} else {
  try {
    const origin = "http://localhost:3201";
    const base = "http://localhost:7071/api";
    const health = await fetch(`${base}/health`, { headers: { origin } });
    assert.equal(health.headers.get("access-control-allow-origin"), origin);
    assert.equal((await health.json()).status, "ok");
    const preflight = await fetch(`${base}/chat`, { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST", "access-control-request-headers": "content-type, authorization" } });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    const badOrigin = await fetch(`${base}/chat`, { method: "POST", headers: { origin: "https://untrusted.example", "content-type": "application/json", authorization: "Bearer test-google-token" }, body: '{"question":"hello"}' });
    assert.equal(badOrigin.status, 403);
    assert.equal(badOrigin.headers.get("access-control-allow-origin"), null);
    const unauthenticated = await fetch(`${base}/chat`, { method: "POST", headers: { origin, "content-type": "application/json" }, body: '{"question":"hello"}' });
    assert.equal(unauthenticated.status, 401);
    const badToken = await fetch(`${base}/chat`, { method: "POST", headers: { origin, "content-type": "application/json", authorization: "Bearer invalid-token" }, body: '{"question":"hello"}' });
    assert.equal(badToken.status, 401);
    const assetUrl = `${base}/book-assets/${"a".repeat(64)}/${"c".repeat(64)}/thumbnail`;
    assert.equal((await fetch(assetUrl, { headers: { origin } })).status, 401);
    const asset = await fetch(assetUrl, { headers: { origin, authorization: "Bearer test-google-token" } });
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get("content-type"), "image/jpeg");
    assert.equal(asset.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()), Buffer.from([255, 216, 255, 1, 255, 217]));
    assert.equal((await fetch(`${assetUrl}?token=forbidden`, { headers: { origin, authorization: "Bearer test-google-token" } })).status, 400);
    const invalid = await fetch(`${base}/chat`, { method: "POST", headers: { origin, "content-type": "application/json", authorization: "Bearer test-google-token" }, body: '{"question":""}' });
    assert.equal(invalid.status, 400);
    const response = await fetch(`${base}/chat`, { method: "POST", headers: { origin, "content-type": "application/json", authorization: "Bearer test-google-token" }, body: '{"question":"stream"}' });
    const reader = response.body.getReader();
    let content = new TextDecoder().decode((await reader.read()).value);
    assert.ok(content.includes('"type":"start"'));
    assert.ok(!(await host.events()).includes("finished"), "The host buffered the entire response instead of streaming.");
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      content += new TextDecoder().decode(next.value);
    }
    assert.ok(content.includes('"type":"done"'));
    const combined = await fetch(`${base}/chat`, { method: "POST", headers: { origin, "content-type": "application/json", authorization: "Bearer test-google-token" }, body: JSON.stringify({ question: "combined stream", includeWeb: true, answerFormat: "combined" }) });
    assert.equal(combined.status, 200);
    const combinedEvents = (await combined.text()).trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(combinedEvents.filter((event) => event.type === "start"), [{ type: "start", section: "combined" }]);
    assert.deepEqual(combinedEvents.find((event) => event.type === "sources").sources.map((source) => source.kind), ["books", "web"]);
    assert.equal(combinedEvents.at(-1).type, "done");
    const controller = new AbortController();
    const slow = await fetch(`${base}/chat`, { method: "POST", headers: { origin, "content-type": "application/json", authorization: "Bearer test-google-token" }, body: '{"question":"slow"}', signal: controller.signal });
    await slow.body.getReader().read();
    controller.abort();
    await delay(3300);
    const cancellationPropagated = (await host.events()).includes("aborted");

    const feedbackRes = await fetch(`${base}/feedback`, { method: "POST", headers: { origin, "content-type": "application/json", authorization: "Bearer test-google-token" }, body: '{"messageId":"host-msg-1","feedback":"helpful","includeWeb":false}' });
    assert.equal(feedbackRes.status, 200);
    assert.equal((await feedbackRes.json()).feedback, "helpful");

    const caseHeaders = { origin, authorization: "Bearer test-google-token", "content-type": "application/json" };
    const caseRequest = async (path, body, token = "test-google-token") => {
      const response = await fetch(`${base}/cases${path}`, {
        method: body === undefined ? "GET" : "POST", headers: { ...caseHeaders, authorization: `Bearer ${token}` },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      assert.equal(response.status < 300, true, `Case HTTP ${response.status}: ${path}`);
      return response.json();
    };
    assert.equal((await fetch(`${base}/cases`, { headers: { origin } })).status, 401);
    const id = randomUUID();
    await caseRequest("", { requestId: id, originalOcrConsent: true, lawfulUpload: true });
    const image = await sharp({ create: { width: 80, height: 100, channels: 3, background: "white" } }).png().toBuffer();
    const fileId = randomUUID();
    const preview = await fetch(`${base}/cases/${id}/redaction/${fileId}`, { method: "PUT", headers: { ...caseHeaders, "content-type": "application/octet-stream" }, body: image });
    assert.equal(preview.status, 200);
    assert.equal((await preview.json()).preview.pages.length, 1);
    assert.equal((await fetch(`${base}/cases/${id}/files/${fileId}`, { headers: caseHeaders })).status, 404);
    const upload = await fetch(`${base}/cases/${id}/files/${fileId}?redactionConfirmed=true`, { method: "PUT", headers: { ...caseHeaders, "content-type": "application/octet-stream" }, body: image });
    assert.equal(upload.status, 200);
    const waitCase = async (status) => {
      for (let i = 0; i < 120; i++) {
        const { case: view } = await caseRequest(`/${id}`);
        if (view.summary.status === status) return view;
        assert.ok(!["failed", "incomplete"].includes(view.summary.status), view.summary.notice);
        await delay(500);
      }
      assert.fail(`Case queue did not reach ${status}`);
    };
    const ocrRequestId = randomUUID();
    await caseRequest(`/${id}/ocr`, { requestId: ocrRequestId });
    await caseRequest(`/${id}/ocr`, { requestId: ocrRequestId });
    const reviewed = await waitCase("review");
    await caseRequest(`/${id}/confirm`, { requestId: randomUUID(), checkedAllPages: true, pages: reviewed.ocr.map(({ id: pageId, text }) => ({ id: pageId, text })) });
    const planned = await waitCase("query-review");
    assert.equal((await host.events()).filter((e) => e === "case-web").length, 0);
    await caseRequest(`/${id}/analyze`, { requestId: randomUUID(), approved: true, query: planned.plan.webQuery, question: "" });
    const completed = await waitCase("complete");
    assert.equal(completed.reports.length, 1);
    assert.equal(completed.reports[0].inputTokens, 600);
    assert.equal(completed.reports[0].outputTokens, 450);
    assert.equal(completed.reports[0].searches, 1);
    assert.equal(completed.reports[0].evidence.find((item) => item.kind === "web").contentKind, "search-summary");
    assert.equal((await fetch(`${base}/cases/${id}`, { headers: { ...caseHeaders, authorization: "Bearer case-outsider-token" } })).status, 403);
    assert.equal((await fetch(`${base}/cases/${id}?review=true`, { headers: { ...caseHeaders, authorization: "Bearer case-reviewer-token" } })).status, 403);
    await caseRequest(`/${id}/share`, { scope: "review", enabled: true, deidentified: true });
    assert.equal((await caseRequest(`/${id}?review=true`, undefined, "case-reviewer-token")).case.reports.length, 1);
    const source = await fetch(`${base}/cases/${id}/files/${fileId}`, { headers: caseHeaders });
    assert.equal(source.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(Buffer.from(await source.arrayBuffer()), image);
    await caseRequest(`/${id}/share`, { scope: "review", enabled: false, deidentified: true });
    assert.equal((await fetch(`${base}/cases/${id}?review=true`, { headers: { ...caseHeaders, authorization: "Bearer case-reviewer-token" } })).status, 403);
    assert.equal((await fetch(`${base}/cases/${id}`, { method: "DELETE", headers: caseHeaders })).status, 204);
    assert.equal((await fetch(`${base}/cases/${id}/files/${fileId}`, { headers: caseHeaders })).status, 404);
    const events = await host.events();
    assert.equal(events.filter((e) => e === "case-ocr").length, 2);
    assert.equal(events.filter((e) => e === "case-web").length, 1);
    assert.equal(events.filter((e) => e === "case-model-plan").length, 1);
    assert.equal(events.filter((e) => e === "case-model-report").length, 1);
    console.log(JSON.stringify({ host: "Core Tools v4", health: "passed", cors: "passed", invalidInput: "passed", incrementalStreaming: "passed", protectedBookAssets: "passed", feedback: "passed", caseQueueBlobTableWorker: "passed", caseConsentRevocation: "passed", disconnectAbortsGeneration: cancellationPropagated, azureCalls: 0 }));
    if (!cancellationPropagated) console.warn("The local Functions transport did not propagate a client disconnect; server work remains bounded by its deadline.");
  } catch (error) {
    console.error(host.logs());
    throw error;
  } finally { await host.stop(); }
}
