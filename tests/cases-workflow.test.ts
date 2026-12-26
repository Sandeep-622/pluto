import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { caseFixture, caseOwner, fixtureCasePlan, fixtureCaseProviders, fixtureCaseServices, fixtureDocumentAnswer } from "./fixtures/cases";
import { CaseError } from "../apps/api/src/server/case-domain";
import { CaseModelFailure, runCaseModel } from "../apps/api/src/server/case-model";
import { CaseWebFailure } from "../apps/api/src/server/case-research";

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("durable clinical case workflow", () => {
  it.each(["duplicate", "unknown"] as const)("handles %s planning references through the real model adapter and durable document workflow", async (failure) => {
    const answer = { ...fixtureDocumentAnswer, answer: [...fixtureDocumentAnswer.answer,
      { text: "More information would help clarify your question.", caseRefs: [], evidenceRefs: [] }
    ] };
    const fetch = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      const request = JSON.parse(String(init?.body)) as { text: { format: { name: string } } };
      const value = request.text.format.name === "case_plan_v1"
        ? { ...fixtureCasePlan, factRefs: failure === "duplicate" ? ["C1", "C1"] : ["C1", "C99"] }
        : answer;
      return Response.json({
        id: "fixture-response", object: "response", created_at: 1, status: "completed",
        output: [{ type: "message", id: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(value), annotations: [] }] }],
        usage: { input_tokens: 123, output_tokens: 45, total_tokens: 168 }
      });
    });
    vi.stubGlobal("fetch", fetch);
    const model = vi.fn(runCaseModel), web = vi.fn(fixtureCaseServices.web), books = vi.fn(fixtureCaseServices.books);
    const submitOcr = vi.fn(fixtureCaseServices.submitOcr), f = caseFixture({ model, web, books, submitOcr });
    const id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the reported findings.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("synthetic original"));
    await f.service.work(id, fileId);
    const analysisJob = (await f.backend.get(id))!.record.job?.id;
    if (analysisJob) {
      await f.service.work(id, analysisJob); await f.service.work(id, analysisJob); await f.service.work(id, analysisJob);
    }
    const saved = await f.store.view(id, caseOwner);
    expect(submitOcr).toHaveBeenCalledTimes(1);
    expect((await f.backend.get(id))!.record.job).toBeUndefined();
    if (failure === "duplicate") {
      expect(saved.summary).toMatchObject({ status: "complete", reportCount: 1 });
      expect(saved.plan?.factRefs).toEqual(["C1"]);
      expect(saved.reports[0]).toMatchObject({ report: answer, complete: true, inputTokens: 446, outputTokens: 240 });
      expect((await f.store.view(id, caseOwner)).reports).toEqual(saved.reports);
      expect(model.mock.calls.map(([request]) => request.kind)).toEqual(["plan", "answer"]);
      expect(fetch).toHaveBeenCalledTimes(2); expect(books).toHaveBeenCalledTimes(1); expect(web).toHaveBeenCalledTimes(1);
    } else {
      expect(saved.summary).toMatchObject({ status: "failed", reportCount: 0, notice: expect.stringContaining("plan-unknown-refs") });
      expect(saved.summary.notice).toContain("1 invalid case references");
      expect(saved.summary.notice).not.toContain("C99");
      expect((await f.backend.get(id))!.record.allowance).toMatchObject({ inputTokens: 123, outputTokens: 45 });
      expect(model).toHaveBeenCalledTimes(1); expect(fetch).toHaveBeenCalledTimes(1);
      expect(books).not.toHaveBeenCalled(); expect(web).not.toHaveBeenCalled();
    }
  });
  it.each([false, true])("processes uploads and five web calls with money enforcement off (legacy financial metadata: %s)", async (legacyMetadata) => {
    const web = vi.fn(async (...args: Parameters<typeof fixtureCaseServices.web>) => {
      const result = await fixtureCaseServices.web(...args);
      return { ...result, usage: { ...result.usage, searches: 5 } };
    });
    const f = caseFixture({ web, providers: () => ({ ...fixtureCaseServices.providers(),
      CASE_ENFORCE_BUDGETS: "false", CASE_DAILY_ALLOWANCE_INR: undefined, CASE_USER_DAILY_ALLOWANCE_INR: undefined, rates: undefined
    }) });
    const reserve = vi.spyOn(f.backend, "reserve").mockImplementation(async () => { throw new Error("Monetary reservations must not be used."); });
    const id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the relevant findings.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    if (legacyMetadata) {
      await f.store.mutate(id, (record) => {
        record.allowance!.reservedInr = .01;
        record.allowance!.rates = { ...fixtureCaseProviders.rates, validUntil: "2000-01-01T00:00:00Z" };
      });
    }
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId);
    const view = await f.store.view(id, caseOwner);
    expect(view.summary.status).toBe("complete");
    expect(view.reports[0]).toMatchObject({ budgetEnforced: false, searches: 5 });
    expect(view.reports[0].estimatedInr).toBe(legacyMetadata ? .01 : undefined);
    expect(web.mock.calls[0][3]).toMatchObject({ searchLimit: 5 });
    expect(reserve).not.toHaveBeenCalled();
  });
  it("automatically answers a private document question without retaining original bytes or claiming human OCR review", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr), model = vi.fn(fixtureCaseServices.model), web = vi.fn(fixtureCaseServices.web);
    const f = caseFixture({ submitOcr: submit, model, web });
    const enqueue = f.backend.enqueue.bind(f.backend);
    vi.spyOn(f.backend, "enqueue").mockImplementation(async (...args) => {
      expect(f.backend.slot).toBeUndefined();
      await enqueue(...args);
    });
    const id = randomUUID(), fileId = randomUUID(), question = "Which findings on this sheet need further assessment?";
    const input = { requestId: id, conversationId: randomUUID(), question, includeWeb: true };
    await f.service.createDocumentChat(caseOwner, input);
    await expect(f.service.createDocumentChat(caseOwner, { ...input, question: "Changed question" })).rejects.toThrow("different content");
    const source = Buffer.from("PRIVATE ORIGINAL BYTES - not an OCR transcript");
    await f.service.extractDocumentChat(id, caseOwner, fileId, source);
    const extracted = await f.store.view(id, caseOwner);
    expect(extracted.revision?.confirmed).toBe(false);
    expect(extracted.question).toBe(question);
    expect(extracted.summary).toMatchObject({ extractedTextOnly: true, status: "planning" });
    expect(extracted.ocr[0].handwritten).toBe(true);
    expect([...f.backend.blobs.keys()].some((key) => key.includes("/files/"))).toBe(false);
    expect([...f.backend.blobs.values()].some((bytes) => Buffer.from(bytes).includes(source))).toBe(false);
    await f.service.work(id, fileId);
    const analysisJob = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, analysisJob); await f.service.work(id, analysisJob);
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("complete");
    expect(model.mock.calls.map(([request]) => [request.kind, request.question, request.revision.confirmed])).toEqual([
      ["plan", question, false], ["answer", question, false]
    ]);
    expect(web.mock.calls[0][0]).toBe("anemia evaluation");
    expect(web.mock.calls[0][3]).toMatchObject({ searchLimit: 5 });
    expect(JSON.stringify(web.mock.calls)).not.toContain(question);
    expect(JSON.stringify(web.mock.calls)).not.toContain("Hb 8.5");
    expect(f.backend.queued.every((message) => Object.keys(message).sort().join() === "caseId,jobId")).toBe(true);
    expect(f.backend.queued).toHaveLength(3);
    await expect(f.service.extractDocumentChat(id, caseOwner, randomUUID(), source)).rejects.toThrow("already has a source");
    await expect(f.service.upload(id, caseOwner, randomUUID(), source)).rejects.toThrow("retain extracted text only");
    await expect(f.store.share(id, caseOwner, "group-1", true)).rejects.toThrow("cannot be shared");
    await expect(f.store.share(id, caseOwner, "review", true)).rejects.toThrow("cannot be shared");
    expect(submit).toHaveBeenCalledTimes(1);
    await f.store.remove(id, caseOwner);
    expect([...f.backend.blobs.keys()]).toEqual([]);
  });
  it("honors book-only document consent without invoking web research", async () => {
    const web = vi.fn(fixtureCaseServices.web), f = caseFixture({ web });
    const id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the reported findings.", includeWeb: false });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId);
    expect(web).not.toHaveBeenCalled();
    const view = await f.store.view(id, caseOwner);
    expect(view.summary.status).toBe("complete");
    expect(view.reports[0].searches).toBe(0);
    expect(view.reports[0].evidence.every((item) => item.kind === "book")).toBe(true);
  });
  it.each(["partial", "rejected"] as const)("persists and reloads a %s answer outcome after numerical validation without repeating providers", async (outcome) => {
    const raw = { ...fixtureDocumentAnswer, answer: [
      ...(outcome === "partial" ? fixtureDocumentAnswer.answer : []),
      { text: "Hb 15 g/dL is reported.", caseRefs: ["C1"], evidenceRefs: [] }
    ] };
    const fetch = vi.fn(async () => Response.json({
      id: "fixture-response", object: "response", created_at: 1, status: "completed",
      output: [{ type: "message", id: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(raw), annotations: [] }] }],
      usage: { input_tokens: 123, output_tokens: 45, total_tokens: 168 }
    }));
    vi.stubGlobal("fetch", fetch);
    const model = vi.fn(async (...args: Parameters<typeof runCaseModel>) =>
      args[0].kind === "answer" ? runCaseModel(...args) : fixtureCaseServices.model(...args));
    const web = vi.fn(fixtureCaseServices.web), submitOcr = vi.fn(fixtureCaseServices.submitOcr);
    const f = caseFixture({ model, web, submitOcr }), id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the reported value.", includeWeb: outcome === "partial" });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("synthetic original"));
    await f.service.work(id, fileId);
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId); await f.service.work(id, jobId);
    const saved = await f.store.view(id, caseOwner);
    if (outcome === "partial") {
      expect(saved.summary).toMatchObject({ status: "incomplete", reportCount: 1 });
      expect(saved.reports[0]).toMatchObject({
        report: fixtureDocumentAnswer, complete: false, inputTokens: 523, outputTokens: 345,
        sourceWarnings: [expect.stringContaining("statements were withheld")]
      });
    } else {
      expect(saved.summary).toMatchObject({ status: "incomplete", reportCount: 0 });
      expect(saved.summary.notice).toContain("1 contained numerical content absent from their cited text");
      expect(saved.summary.notice).toContain("unsupported-answer");
      expect(saved.summary.notice).not.toContain("Hb 15");
      expect((await f.backend.get(id))!.record.allowance).toMatchObject({ inputTokens: 323, outputTokens: 195, searches: 0 });
      expect((await f.store.view(id, caseOwner)).summary.notice).toBe(saved.summary.notice);
    }
    expect((await f.store.view(id, caseOwner)).reports).toEqual(saved.reports);
    expect(model.mock.calls.map(([request]) => request.kind)).toEqual(["plan", "answer"]);
    expect(fetch).toHaveBeenCalledTimes(1); expect(submitOcr).toHaveBeenCalledTimes(1);
    expect(web).toHaveBeenCalledTimes(outcome === "partial" ? 1 : 0);
  });
  it("finishes a document answer from books after a known-receipt web overrun without repeating OCR or web", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr), model = vi.fn(fixtureCaseServices.model);
    const web = vi.fn(async () => { throw new CaseWebFailure("web-search-budget", "Web allowance exceeded.", { inputTokens: 123, outputTokens: 45, searches: 6 }); });
    const f = caseFixture({ submitOcr: submit, model, web }), id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the relevant findings.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId); await f.service.work(id, jobId);
    const view = await f.store.view(id, caseOwner);
    expect(view.summary.status).toBe("incomplete");
    expect(view.reports).toHaveLength(1);
    expect(view.reports[0]).toMatchObject({ complete: false, searches: 6, inputTokens: 523, outputTokens: 345 });
    expect(view.reports[0].sourceWarnings?.[0]).toContain("book evidence only");
    expect(view.reports[0].evidence.every((item) => item.kind === "book")).toBe(true);
    expect(model.mock.calls[1][0].plan?.missingInformation[0]).toContain("book evidence only");
    expect(model.mock.calls[1][0].revision.spans.map((span) => span.id)).toEqual(["C1"]);
    expect(model.mock.calls[1][0].outputRemaining).toBe(8000);
    expect(submit).toHaveBeenCalledTimes(1); expect(web).toHaveBeenCalledTimes(1); expect(model).toHaveBeenCalledTimes(2);
  });
  it("uses available web evidence with a visible limitation when document book retrieval fails", async () => {
    const f = caseFixture({ books: async () => { throw new CaseError(502, "books-failed", "Books unavailable."); } });
    const id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the relevant findings.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId);
    const report = (await f.store.view(id, caseOwner)).reports[0];
    expect(report.complete).toBe(false);
    expect(report.sourceWarnings?.[0]).toContain("web evidence only");
    expect(report.evidence.every((item) => item.kind === "web")).toBe(true);
  });
  it("keeps a fresh output allowance for research and answering after earlier document stages", async () => {
    const web = vi.fn(fixtureCaseServices.web), f = caseFixture({ web });
    const id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the relevant findings.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    await f.store.mutate(id, (record) => { record.allowance!.outputTokens = 5000; });
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId);
    const report = (await f.store.view(id, caseOwner)).reports[0];
    expect(report.complete).toBe(true); expect(report.searches).toBe(1);
    expect(web).toHaveBeenCalledTimes(1);
  });
  it("uses a disclosed subset of retrieved passages when the full evidence cannot fit the remaining document context", async () => {
    const model = vi.fn(async (...args: Parameters<typeof fixtureCaseServices.model>) => {
      const result = await fixtureCaseServices.model(...args);
      return args[0].kind === "plan" ? { ...result, value: { ...fixtureCasePlan, factRefs: ["C1", "C2"] } } : result;
    });
    const f = caseFixture({
      model, providers: () => ({ ...fixtureCaseProviders, CASE_ENFORCE_BUDGETS: "false" }),
      pollOcr: async (_operation, file) => [{
        id: `${file.id}:1`, fileId: file.id, page: 1, text: `Hb 8.5 g/dL\n${"synthetic ".repeat(380)}`, handwritten: false, words: []
      }],
      web: async (...args) => {
        const result = await fixtureCaseServices.web(...args);
        return { ...result, evidence: result.evidence.map((source) => ({ ...source, text: "w".repeat(4000) })) };
      },
      books: async () => Array.from({ length: 5 }, (_, i) => ({
        id: `B${i + 1}`, kind: "book" as const, title: "Synthetic reference", text: "x".repeat(4000)
      }))
    }), id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the relevant findings.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    await f.store.mutate(id, (record) => { record.allowance!.inputTokens = 18000; });
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId);
    const report = (await f.store.view(id, caseOwner)).reports[0];
    expect(report.complete).toBe(false);
    expect(report.sourceWarnings?.some((warning) => warning.includes("passages were omitted"))).toBe(true);
    expect(report.evidence.length).toBeLessThan(6);
    expect(report.evidence.map((source) => source.id)).toEqual(expect.arrayContaining(["B1", "W1"]));
    expect(model).toHaveBeenCalledTimes(2);
  });
  it("keeps a full per-call answer allowance after five searches without dropping selected OCR facts", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const lines = ["Hb 8.5 g/dL", ...Array.from({ length: 25 }, (_, i) => `Synthetic finding ${i + 1}.`)];
    const model = vi.fn(async (...args: Parameters<typeof fixtureCaseServices.model>) => {
      const result = await fixtureCaseServices.model(...args);
      return args[0].kind === "plan" ? { ...result, value: {
        ...fixtureCasePlan, factRefs: lines.map((_, i) => `C${i + 1}`)
      } } : result;
    });
    const web = vi.fn(async (...args: Parameters<typeof fixtureCaseServices.web>) => ({
      ...await fixtureCaseServices.web(...args), usage: { inputTokens: 21294, outputTokens: 2122, searches: 5 }
    }));
    const f = caseFixture({
      model, web, providers: () => ({ ...fixtureCaseProviders, CASE_ENFORCE_BUDGETS: "false" }),
      pollOcr: async (_operation, file) => [{
        id: `${file.id}:1`, fileId: file.id, page: 1, text: lines.join("\n"), handwritten: true, words: []
      }],
      books: async () => Array.from({ length: 5 }, (_, i) => ({
        id: `B${i + 1}`, kind: "book" as const, title: "Synthetic reference", text: "x".repeat(2200),
        sourceSha256: "a".repeat(64), bookId: "synthetic-book"
      }))
    }), id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, {
      requestId: id, conversationId: randomUUID(), question: "Synthetic medical question. ".repeat(12), includeWeb: true
    });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("synthetic original"));
    await f.service.work(id, fileId);
    await f.store.mutate(id, (record) => { record.notice = "Previous final-answer failure."; });
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId);
    const view = await f.store.view(id, caseOwner);
    expect(view.reports).toHaveLength(1);
    expect(view.reports[0]).toMatchObject({ complete: true, searches: 5 });
    expect(view.summary.notice).toBeUndefined();
    expect(view.reports[0].evidence).toHaveLength(6);
    expect(model.mock.calls[1][0].revision.spans.map((span) => span.text)).toEqual(lines);
    expect(model.mock.calls[1][0]).toMatchObject({ inputRemaining: 32000, outputRemaining: 8000 });
    expect(model).toHaveBeenCalledTimes(2); expect(web).toHaveBeenCalledTimes(1);
  });
  it.each(["no-evidence", "unknown-web-usage", "exhausted-tokens"] as const)("does not invent a document answer or exceed the remaining allowance for %s", async (failure) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const model = vi.fn(fixtureCaseServices.model);
    const web = vi.fn(async () => {
      throw new CaseWebFailure("web-usage", "Reconcile web usage.", {
        inputTokens: failure === "exhausted-tokens" ? 32001 : 123,
        outputTokens: 45, ...(failure === "unknown-web-usage" ? {} : { searches: 6 })
      });
    });
    const f = caseFixture({ model, web,
      ...(failure === "no-evidence" ? { books: async () => { throw new CaseError(502, "books-failed", "Books unavailable."); } } : {})
    }), id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Explain the relevant findings.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    const jobId = (await f.backend.get(id))!.record.job!.id;
    await f.service.work(id, jobId); await f.service.work(id, jobId);
    expect((await f.store.view(id, caseOwner)).reports).toEqual([]);
    expect((await f.backend.get(id))!.record.allowance).toMatchObject({
      inputTokens: failure === "exhausted-tokens" ? 32201 : 323, outputTokens: 195,
      searches: failure === "unknown-web-usage" ? 0 : 6
    });
    expect(model).toHaveBeenCalledTimes(1); expect(web).toHaveBeenCalledTimes(1);
  });
  it("fails partial document OCR without planning, retaining the original or repeating the paid attempt", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr), model = vi.fn(fixtureCaseServices.model);
    const f = caseFixture({ submitOcr: submit, model, pollOcr: async () => [] }), id = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Assess this sheet.", includeWeb: true });
    await expect(f.service.extractDocumentChat(id, caseOwner, randomUUID(), Buffer.from("private original"))).rejects.toThrow("every document page");
    await expect(f.service.extractDocumentChat(id, caseOwner, randomUUID(), Buffer.from("private original"))).rejects.toThrow();
    expect(submit).toHaveBeenCalledTimes(1); expect(model).not.toHaveBeenCalled();
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("failed");
    expect([...f.backend.blobs.keys()]).toEqual([`${id}/question.json`]);
  });
  it("fences an OCR result arriving after document cancellation before saving text or starting reasoning", async () => {
    const model = vi.fn(fixtureCaseServices.model), id = randomUUID();
    const f = caseFixture({ model, pollOcr: async (...args) => {
      await f.service.cancel(id, caseOwner);
      return fixtureCaseServices.pollOcr(...args);
    } });
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Assess this sheet.", includeWeb: true });
    await expect(f.service.extractDocumentChat(id, caseOwner, randomUUID(), Buffer.from("private original"))).rejects.toThrow("stopped");
    const view = await f.store.view(id, caseOwner);
    expect(view.summary.status).toBe("cancelled"); expect(view.ocr).toEqual([]);
    expect([...f.backend.blobs.keys()]).toEqual([`${id}/question.json`]);
    expect(model).not.toHaveBeenCalled(); expect(f.backend.queued).toEqual([]);
  });
  it("does not pass unsafe automatically planned queries to books or web", async () => {
    const books = vi.fn(fixtureCaseServices.books), web = vi.fn(fixtureCaseServices.web);
    const f = caseFixture({ books, web, model: async (...args) => {
      const result = await fixtureCaseServices.model(...args);
      return { ...result, value: { factRefs: ["C1"], bookQueries: ["anemia assessment"], webQuery: "patient name: Synthetic Name", missingInformation: [] } };
    } }), id = randomUUID(), fileId = randomUUID();
    await f.service.createDocumentChat(caseOwner, { requestId: id, conversationId: randomUUID(), question: "Assess this sheet.", includeWeb: true });
    await f.service.extractDocumentChat(id, caseOwner, fileId, Buffer.from("private original"));
    await f.service.work(id, fileId);
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("failed");
    expect(books).not.toHaveBeenCalled(); expect(web).not.toHaveBeenCalled();
  });
  it("persists OCR, gates planning on all-page review and analysis on query approval, and reuses OCR for follow-ups", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr), model = vi.fn(fixtureCaseServices.model), web = vi.fn(fixtureCaseServices.web);
    const f = caseFixture({ submitOcr: submit, model, web });
    const id = await f.create();
    await expect(f.service.analyze(id, caseOwner, { requestId: randomUUID(), query: "anemia", question: "" })).rejects.toThrow("Confirm OCR");
    await f.ocr(id);
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("review");
    expect(model).not.toHaveBeenCalled(); expect(web).not.toHaveBeenCalled();
    await f.plan(id);
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("query-review");
    expect(web).not.toHaveBeenCalled();
    await f.analyze(id);
    await f.analyze(id);
    const view = await f.store.view(id, caseOwner);
    expect(view.summary.status).toBe("complete"); expect(view.reports).toHaveLength(2);
    expect(submit).toHaveBeenCalledTimes(1); expect(model).toHaveBeenCalledTimes(3); expect(web).toHaveBeenCalledTimes(2);
    expect(f.backend.reservations.size).toBe(2);
    expect(f.backend.queued.every((m) => Object.keys(m).sort().join() === "caseId,jobId")).toBe(true);
  });
  it("does not submit paid work twice for duplicate requests or simultaneous queue delivery", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr);
    const f = caseFixture({ submitOcr: submit });
    const id = await f.create(), jobId = randomUUID();
    await f.service.startOcr(id, caseOwner, jobId);
    await f.service.startOcr(id, caseOwner, jobId);
    await Promise.all([f.service.work(id, jobId), f.service.work(id, jobId)]);
    await f.service.work(id, jobId);
    expect(submit).toHaveBeenCalledTimes(1); expect(f.backend.reservations.size).toBe(1);
  });
  it("polls a persisted OCR operation without submitting it again", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr);
    let polls = 0;
    const f = caseFixture({ submitOcr: submit, pollOcr: async (...args) => ++polls === 1 ? undefined : fixtureCaseServices.pollOcr(...args) });
    const id = await f.create(), jobId = randomUUID();
    await f.service.startOcr(id, caseOwner, jobId); await f.service.work(id, jobId); await f.service.work(id, jobId);
    expect(submit).toHaveBeenCalledTimes(1); expect(polls).toBe(2);
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("review");
  });
  it("rejects a changed model binding before any external call", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr);
    const f = caseFixture({ submitOcr: submit }), id = await f.create(), jobId = randomUUID();
    await f.service.startOcr(id, caseOwner, jobId);
    f.service.services.providers = () => ({ ...fixtureCaseServices.providers(), CASE_REASONING_DEPLOYMENT: "changed-deployment" });
    await f.service.work(id, jobId);
    expect(submit).not.toHaveBeenCalled();
    expect((await f.store.view(id, caseOwner)).summary.notice).toContain("configuration changed");
  });
  it("does not let a stale worker write through a replacement lease", async () => {
    const f = caseFixture(), id = await f.create(), jobId = randomUUID();
    f.service.services.pollOcr = async (...args) => {
      await f.store.mutate(id, (record) => { record.job!.leaseId = "replacement-lease"; });
      f.backend.slot = { jobId: "replacement-lease", until: Date.now() + 200000 };
      return fixtureCaseServices.pollOcr(...args);
    };
    await f.service.startOcr(id, caseOwner, jobId); await f.service.work(id, jobId);
    const record = (await f.backend.get(id))!.record;
    expect(record.ocrKeys).toEqual([]); expect(record.job?.leaseId).toBe("replacement-lease");
    expect(f.backend.slot?.jobId).toBe("replacement-lease");
  });
  it("retains reported usage when model validation fails", async () => {
    const f = caseFixture({ model: async () => { throw new CaseModelFailure({ inputTokens: 123, outputTokens: 45 }); } }), id = await f.create();
    await f.ocr(id); await f.plan(id);
    expect((await f.backend.get(id))!.record.allowance).toMatchObject({ inputTokens: 123, outputTokens: 45 });
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("failed");
  });
  it("reconciles identical upload retries but refuses changed input under an existing identifier", async () => {
    const f = caseFixture(), id = await f.create();
    const file = (await f.store.view(id, caseOwner)).files[0];
    await expect(f.service.upload(id, caseOwner, file.id, Buffer.from("synthetic image"))).resolves.toBeDefined();
    await expect(f.service.upload(id, caseOwner, file.id, Buffer.from("different image"))).rejects.toThrow("different content");
  });
  it("recovers a failed queue enqueue from the persistent outbox", async () => {
    const f = caseFixture(), id = await f.create(), jobId = randomUUID();
    f.backend.enqueueFails = true;
    await expect(f.service.startOcr(id, caseOwner, jobId)).rejects.toThrow("Queue unavailable");
    f.backend.enqueueFails = false;
    await f.service.maintenance();
    expect(f.backend.queued).toContainEqual({ caseId: id, jobId });
    await f.service.work(id, jobId);
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("review");
  });
  it("never repeats a provider operation after an unknown crashed submission", async () => {
    const submit = vi.fn(fixtureCaseServices.submitOcr);
    const f = caseFixture({ submitOcr: submit }), id = await f.create(), jobId = randomUUID();
    await f.service.startOcr(id, caseOwner, jobId);
    await f.store.mutate(id, (r) => { r.job!.intent = "ocr-submit"; r.job!.leaseUntil = 0; });
    await f.service.work(id, jobId);
    expect(submit).not.toHaveBeenCalled();
    expect((await f.store.view(id, caseOwner)).summary.notice).toContain("unknown");
  });
  it("does not allow a partially successful OCR result to bypass full-page confirmation", async () => {
    const f = caseFixture(), id = await f.create();
    await f.ocr(id);
    await f.store.mutate(id, (r) => {
      r.files.push({ ...r.files[0], id: randomUUID() }); r.status = "failed";
    });
    const view = await f.store.view(id, caseOwner);
    await expect(f.service.confirm(id, caseOwner, { requestId: randomUUID(), pages: view.ocr })).rejects.toThrow("every source page");
  });
  it("surfaces partial evidence failure instead of synthesizing an unsupported success", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const model = vi.fn(fixtureCaseServices.model);
    const f = caseFixture({ model, web: async () => { throw new CaseError(502, "web-failed", "Trusted web unavailable"); } }), id = await f.create();
    await f.ocr(id); await f.plan(id); await f.analyze(id);
    const view = await f.store.view(id, caseOwner);
    expect(view.summary.status).toBe("incomplete"); expect(view.reports).toHaveLength(0);
    expect(model).toHaveBeenCalledTimes(1);
  });
  it("accounts for all three model steps and supplies only the approved query to web research", async () => {
    const model = vi.fn(fixtureCaseServices.model), web = vi.fn(fixtureCaseServices.web);
    const f = caseFixture({ model, web }), id = await f.create();
    await f.ocr(id); await f.plan(id);
    const requestId = randomUUID();
    await f.service.analyze(id, caseOwner, { requestId, query: "anemia evaluation", question: "Private follow-up, not a search query." });
    await f.service.work(id, requestId);
    expect(web).toHaveBeenCalledTimes(1);
    expect(web.mock.calls[0][0]).toBe("anemia evaluation");
    expect(JSON.stringify(web.mock.calls[0])).not.toContain("Private follow-up");
    expect(JSON.stringify(web.mock.calls[0])).not.toContain("Hb 8.5");
    await f.service.work(id, requestId);
    const report = (await f.store.view(id, caseOwner)).reports[0];
    expect(report).toMatchObject({ inputTokens: 600, outputTokens: 450, searches: 1 });
    expect(model.mock.calls[1][0]).toMatchObject({ kind: "report", inputRemaining: 31600, outputRemaining: 7700 });
    expect((await f.backend.get(id))!.record.allowance).toMatchObject({ searchAttempts: 1, searches: 1 });
  });
  it("retains successful web usage when parallel book retrieval fails", async () => {
    const model = vi.fn(fixtureCaseServices.model);
    const f = caseFixture({ model, books: async () => { throw new CaseError(502, "books-failed", "Books unavailable"); } }), id = await f.create();
    await f.ocr(id); await f.plan(id); await f.analyze(id);
    expect((await f.backend.get(id))!.record.allowance).toMatchObject({ inputTokens: 400, outputTokens: 300, searches: 1, searchAttempts: 1 });
    const view = await f.store.view(id, caseOwner);
    expect(view.summary.status).toBe("incomplete"); expect(view.reports).toEqual([]);
    expect(model).toHaveBeenCalledTimes(1);
  });
  it.each([2, undefined])("stops reporting and retains available receipts for unexpected billable searches: %s", async (searches) => {
    const model = vi.fn(fixtureCaseServices.model);
    const f = caseFixture({ model, web: async () => { throw new CaseWebFailure("web-usage", "Reconcile web usage.", { inputTokens: 123, outputTokens: 45, searches }); } }), id = await f.create();
    await f.ocr(id); await f.plan(id); await f.analyze(id);
    expect((await f.backend.get(id))!.record.allowance).toMatchObject({
      inputTokens: 323, outputTokens: 195, searches: searches ?? 0, searchAttempts: 1, webUsageUncertain: searches === undefined
    });
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("incomplete");
    expect(model).toHaveBeenCalledTimes(1);
  });
  it("preflights the research/report output allowance before any research provider call", async () => {
    const web = vi.fn(fixtureCaseServices.web), books = vi.fn(fixtureCaseServices.books);
    const f = caseFixture({ web, books }), id = await f.create();
    await f.ocr(id); await f.plan(id);
    await f.store.mutate(id, (record) => { record.allowance!.outputTokens = 7800; });
    await f.analyze(id);
    expect(web).not.toHaveBeenCalled(); expect(books).not.toHaveBeenCalled();
    expect((await f.store.view(id, caseOwner)).summary.notice).toContain("complete report");
  });
  it("does not repeat a zero-billable research invocation on duplicate job delivery", async () => {
    const web = vi.fn(async (...args: Parameters<typeof fixtureCaseServices.web>) => {
      const result = await fixtureCaseServices.web(...args);
      return { ...result, usage: { ...result.usage, searches: 0 } };
    });
    const f = caseFixture({ web }), id = await f.create();
    await f.ocr(id); await f.plan(id);
    const requestId = await f.analyze(id);
    await f.service.work(id, requestId);
    expect(web).toHaveBeenCalledTimes(1);
    expect((await f.backend.get(id))!.record.allowance).toMatchObject({ searches: 0, searchAttempts: 1 });
    expect((await f.store.view(id, caseOwner)).summary.status).toBe("complete");
  });
  it("does not resurrect a case deleted while OCR submission was in flight", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const f = caseFixture(), id = await f.create();
    f.service.services.submitOcr = async (...args) => {
      await f.store.remove(id, caseOwner);
      return fixtureCaseServices.submitOcr(...args);
    };
    const jobId = randomUUID(); await f.service.startOcr(id, caseOwner, jobId); await f.service.work(id, jobId);
    await expect(f.store.view(id, caseOwner)).rejects.toThrow("unavailable");
    expect(f.backend.blobs.size).toBe(0);
    expect((await f.backend.get(id))!.record.pendingOcr).toHaveLength(1);
    await f.service.maintenance();
    expect((await f.backend.get(id))!.record.pendingOcr).toHaveLength(0);
  });
});
describe("case ownership and exact-revision consent", () => {
  it("grants current and future group members access only while their membership remains active", async () => {
    const f = caseFixture(), id = await f.create(), groupId = randomUUID(), other = { id: "other", reviewer: false };
    await f.ocr(id); await f.plan(id); await f.analyze(id);
    await expect(f.store.view(id, other)).rejects.toThrow("private");
    await f.store.share(id, caseOwner, groupId, true);
    f.members.add(other.id);
    const view = await f.store.view(id, other, { groupId });
    expect(view.ocr).toHaveLength(0); expect(view.plan).toBeUndefined(); expect(view.reports).toHaveLength(1);
    await expect(f.service.cancel(id, other)).rejects.toThrow("uploader");
    f.members.delete(other.id);
    await expect(f.store.view(id, other, { groupId })).rejects.toThrow("membership");
  });
  it("does not silently publish later private follow-ups and requires a role plus live case consent for reviewers", async () => {
    const f = caseFixture(), id = await f.create(), reviewer = { id: "reviewer", reviewer: true };
    await f.ocr(id); await f.plan(id); await f.analyze(id);
    await expect(f.store.view(id, reviewer, { review: true })).rejects.toThrow("shared");
    await f.store.share(id, caseOwner, "review", true);
    await expect(f.store.view(id, { ...reviewer, reviewer: false }, { review: true })).rejects.toThrow("shared");
    const shared = await f.store.view(id, reviewer, { review: true });
    expect(shared.ocr).toHaveLength(1);
    expect([...f.backend.blobs.keys()].some((key) => key.startsWith(`${id}/audit/`))).toBe(true);
    await f.analyze(id);
    expect((await f.store.view(id, reviewer, { review: true })).reports).toHaveLength(1);
    const original = JSON.stringify(shared.reports);
    await f.store.note(id, reviewer, { reportId: shared.reports[0].id, label: "useful", note: "Synthetic review fixture." });
    expect(JSON.stringify((await f.store.view(id, reviewer, { review: true })).reports)).toBe(original);
    await f.store.share(id, caseOwner, "review", false);
    await expect(f.store.view(id, reviewer, { review: true })).rejects.toThrow("shared");
  });
  it("expires all retained content after 30 days even when processing is disabled", async () => {
    const f = caseFixture(), id = await f.create();
    f.advance(31 * 86400000);
    f.service.services.enabled = () => false;
    await f.service.maintenance();
    await expect(f.store.view(id, caseOwner)).rejects.toThrow("expired");
    expect(f.backend.blobs.size).toBe(0);
  });
  it("denies reviewer reads and consent changes when their private audit cannot persist", async () => {
    const f = caseFixture(), id = await f.create(), reviewer = { id: "reviewer", reviewer: true };
    await f.ocr(id); await f.plan(id); await f.analyze(id);
    await f.store.share(id, caseOwner, "review", true);
    const put = f.backend.put.bind(f.backend);
    f.backend.put = async (key, value) => {
      if (key.startsWith(`${id}/audit/`)) throw new Error("Audit storage unavailable");
      return put(key, value);
    };
    await expect(f.store.view(id, reviewer, { review: true })).rejects.toThrow("Audit storage unavailable");
    await expect(f.store.share(id, caseOwner, "review", false)).rejects.toThrow("Audit storage unavailable");
    expect((await f.backend.get(id))!.record.review).toBeDefined();
  });
  it("keeps purging later expired cases when one deletion fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const f = caseFixture(), first = await f.create(), second = await f.create();
    const remove = f.backend.remove.bind(f.backend);
    f.backend.remove = async (key) => { if (key.startsWith(first)) throw new Error("Storage unavailable"); await remove(key); };
    f.advance(31 * 86400000);
    await expect(f.service.maintenance()).rejects.toThrow("cleanup or dispatch");
    expect((await f.backend.get(first))!.record.purged).not.toBe(true);
    expect((await f.backend.get(second))!.record.purged).toBe(true);
  });
});
