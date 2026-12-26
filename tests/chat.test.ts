import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatEvent, ChatRequest } from "@pluto/shared/contract";
import type { VisualCandidate } from "@api/server/book-supplements";

const mocks = vi.hoisted(() => ({ retrieve: vi.fn(), model: vi.fn(), combined: vi.fn() }));
vi.mock("@api/server/search", () => ({ retrieveBooks: mocks.retrieve }));
vi.mock("@api/server/openai", () => ({ streamModel: mocks.model, streamCombinedModel: mocks.combined }));
vi.mock("@api/server/config", () => ({ getConfig: () => ({ ENABLE_WEB_SEARCH: "true" }) }));
import { runChat } from "@api/server/chat";

const request: ChatRequest = { question: "What causes headache?", includeWeb: false, history: [] };
const evidence = [{ id: "B1", title: "Verified book", text: "Readable source" }];
beforeEach(() => { vi.resetAllMocks(); mocks.retrieve.mockResolvedValue({ evidence, plan: { needsClarification: false } }); mocks.model.mockResolvedValue(undefined); });

describe("book and web orchestration", () => {
  it.each([
    { combined: false, selected: true },
    { combined: true, selected: true },
    { combined: false, selected: false }
  ])("informs final synthesis of the actual gallery, without passing captions as evidence: %j", async ({ combined, selected }) => {
    const visual: VisualCandidate = {
      assetId: "a".repeat(64), releaseId: "b".repeat(64), sourceSha256: "c".repeat(64),
      bookId: "khanna-dermatology-std", title: "Synthetic fixture", edition: "unknown",
      physicalPage: 25, kind: "figure", caption: "Discovery-only caption, not clinical answer evidence"
    };
    mocks.retrieve.mockResolvedValueOnce({ evidence, plan: { needsClarification: false }, bookVisuals: selected ? [visual] : [] });
    if (combined) mocks.model.mockResolvedValueOnce({ text: "Verified web text", sources: [], images: [] });
    const events: ChatEvent[] = [];
    await runChat({ ...request, includeWeb: combined, ...(combined ? { answerFormat: "combined" as const } : {}) },
      (event) => events.push(event), new AbortController().signal);
    const finalCall = (combined ? mocks.combined : mocks.model).mock.calls[0];
    expect(finalCall[1]).toEqual(evidence);
    expect(finalCall[7]).toBe(selected);
    expect(JSON.stringify(finalCall.slice(0, 3))).not.toContain(visual.caption);
    if (combined) expect(mocks.model.mock.calls[0][7]).toBeUndefined();
    const gallery = events.find((event) => event.type === "sources" && event.bookVisuals?.length);
    if (selected) expect(gallery).toMatchObject({ bookVisuals: [{ ...visual, sourceId: "B2" }] });
    else expect(gallery).toBeUndefined();
  });

  it("does not invoke the web branch when off", async () => {
    const events: ChatEvent[] = [];
    await runChat(request, (event) => events.push(event), new AbortController().signal);
    expect(mocks.model).toHaveBeenCalledTimes(1);
    expect(mocks.model.mock.calls[0][2]).toBe(false);
    expect(events.some((event) => "section" in event && event.section === "web")).toBe(false);
  });

  describe("combined book and web answers", () => {
    const combinedRequest: ChatRequest = { ...request, includeWeb: true, answerFormat: "combined" };
    const research = { text: "Verified web finding.", sources: [{ kind: "web" as const, id: "W1", title: "Website", url: "https://education.example.org/topic" }], images: [] };
    beforeEach(() => { mocks.model.mockResolvedValue(research); });

    it("streams only the final synthesis, keeps book text out of research and counts every model's usage", async () => {
      mocks.retrieve.mockImplementationOnce(async (_request, _signal, usage) => {
        usage({ inputTokens: 20, outputTokens: 8 });
        return { evidence, plan: { needsClarification: false } };
      });
      mocks.model.mockImplementationOnce(async (_request, _evidence, _web, emit, _signal, usage) => {
        emit({ type: "delta", section: "web", text: "Internal research draft, not the final answer" });
        usage({ inputTokens: 30, outputTokens: 12 });
        return research;
      });
      mocks.combined.mockImplementationOnce(async (_request, _evidence, _research, emit, _signal, usage) => {
        emit({ type: "delta", section: "combined", text: "One supported answer. [B1] [W1]" });
        usage({ inputTokens: 70, outputTokens: 22 });
      });
      const metrics = vi.fn();
      const events: ChatEvent[] = [];
      await runChat(combinedRequest, (event) => events.push(event), new AbortController().signal, metrics);
      expect(mocks.model).toHaveBeenCalledTimes(1);
      expect(mocks.model.mock.calls[0][1]).toEqual([]);
      expect(mocks.model.mock.calls[0][2]).toBe(true);
      expect(mocks.combined).toHaveBeenCalledTimes(1);
      expect(mocks.combined.mock.calls[0].slice(0, 3)).toEqual([combinedRequest, evidence, research]);
      expect(events).toEqual([
        { type: "start", section: "combined" },
        { type: "delta", section: "combined", text: "One supported answer. [B1] [W1]" },
        { type: "section-done", section: "combined" },
        { type: "done" }
      ]);
      expect(metrics).toHaveBeenLastCalledWith({ inputTokens: 120, outputTokens: 42 });
    });

    it.each(["web", "books", "empty books"])("uses available evidence with an explicit warning when %s are unavailable", async (unavailable) => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        if (unavailable === "web") mocks.model.mockRejectedValueOnce(new Error("Sensitive provider details"));
        else if (unavailable === "books") mocks.retrieve.mockRejectedValueOnce(new Error("Sensitive query details"));
        else mocks.retrieve.mockResolvedValueOnce({ evidence: [], plan: { needsClarification: false } });
        const events: ChatEvent[] = [];
        await runChat(combinedRequest, (event) => events.push(event), new AbortController().signal);
        expect(mocks.combined).toHaveBeenCalledTimes(1);
        expect(mocks.combined.mock.calls[0][1]).toEqual(unavailable === "web" ? evidence : []);
        expect(mocks.combined.mock.calls[0][2]).toEqual(unavailable === "web" ? undefined : research);
        expect(events).toContainEqual({ type: "notice", section: "combined", message: expect.stringContaining(unavailable === "web" ? "book passages only" : "web sources only") });
        expect(events).toContainEqual({ type: "section-done", section: "combined" });
        expect(events.some((event) => event.type === "error")).toBe(false);
        expect(JSON.stringify([...events, ...logged.mock.calls])).not.toContain("Sensitive");
      } finally { logged.mockRestore(); }
    });

    it("does not generate an answer from memory when neither source succeeds", async () => {
      mocks.retrieve.mockRejectedValueOnce(new Error("Book service unavailable"));
      mocks.model.mockRejectedValueOnce(new Error("Web service unavailable"));
      const events: ChatEvent[] = [];
      await runChat(combinedRequest, (event) => events.push(event), new AbortController().signal);
      expect(mocks.combined).not.toHaveBeenCalled();
      expect(events).toContainEqual({ type: "error", section: "combined", message: expect.stringContaining("No verified book or web evidence") });
      expect(events.some((event) => event.type === "section-done")).toBe(false);
      expect(events.at(-1)).toEqual({ type: "done" });
    });

    it("marks a failed final synthesis incomplete without releasing an internal web draft", async () => {
      mocks.combined.mockImplementationOnce(async (_request, _evidence, _research, emit) => {
        emit({ type: "delta", section: "combined", text: "Partial synthesis" });
        throw new Error("Private provider details");
      });
      const events: ChatEvent[] = [];
      await runChat(combinedRequest, (event) => events.push(event), new AbortController().signal);
      expect(events).toContainEqual({ type: "error", section: "combined", message: expect.stringContaining("partial answer is incomplete") });
      expect(events.some((event) => event.type === "section-done")).toBe(false);
      expect(events.filter((event) => event.type === "delta")).toEqual([{ type: "delta", section: "combined", text: "Partial synthesis" }]);
    });

    it("emits clarification before slow web research finishes, then cancels and drains its reported usage", async () => {
      mocks.retrieve.mockImplementationOnce(async (_request, _signal, usage) => {
        usage({ inputTokens: 20, outputTokens: 8 });
        return { evidence: [], plan: { needsClarification: true, clarificationQuestion: "Which condition do you mean?" } };
      });
      const cleanup = Promise.withResolvers<void>();
      const aborted = vi.fn();
      mocks.model.mockImplementationOnce(async (_request, _evidence, _web, _emit, signal, usage) => {
        signal.addEventListener("abort", aborted, { once: true });
        await cleanup.promise;
        usage({ inputTokens: 30, outputTokens: 12 });
        signal.throwIfAborted();
        return research;
      });
      const metrics = vi.fn();
      const events: ChatEvent[] = [];
      let finished = false;
      const running = runChat(combinedRequest, (event) => events.push(event), new AbortController().signal, metrics).then(() => { finished = true; });
      try {
        await vi.waitFor(() => {
          expect(events).toContainEqual({ type: "delta", section: "combined", text: "Which condition do you mean?" });
        });
        expect(events.at(-1)).toEqual({ type: "done" });
        expect(aborted).toHaveBeenCalledOnce();
        expect(finished).toBe(false);
        expect(metrics).toHaveBeenCalledWith({ inputTokens: 20, outputTokens: 8 });
        expect(metrics).not.toHaveBeenCalledWith({ inputTokens: 50, outputTokens: 20 });
      } finally {
        cleanup.resolve();
        await running;
      }
      expect(finished).toBe(true);
      expect(metrics).toHaveBeenLastCalledWith({ inputTokens: 50, outputTokens: 20 });
      expect(mocks.combined).not.toHaveBeenCalled();
      expect(events).toEqual([
        { type: "start", section: "combined" },
        { type: "delta", section: "combined", text: "Which condition do you mean?" },
        { type: "section-done", section: "combined" },
        { type: "done" }
      ]);
    });

    it("keeps book-only requests unchanged even when the new client requests combined formatting", async () => {
      await runChat({ ...combinedRequest, includeWeb: false }, () => {}, new AbortController().signal);
      expect(mocks.combined).not.toHaveBeenCalled();
      expect(mocks.model).toHaveBeenCalledTimes(1);
      expect(mocks.model.mock.calls[0][2]).toBe(false);
    });

    it("does not start final generation after cancellation", async () => {
      const controller = new AbortController();
      controller.abort();
      await expect(runChat(combinedRequest, () => {}, controller.signal)).rejects.toThrow();
      expect(mocks.combined).not.toHaveBeenCalled();
    });
  });
  it("emits web first and never passes book evidence into that branch", async () => {
    const events: ChatEvent[] = [];
    await runChat({ ...request, includeWeb: true }, (event) => events.push(event), new AbortController().signal);
    expect(mocks.model.mock.calls[0][1]).toEqual([]);
    expect(mocks.model.mock.calls[0][2]).toBe(true);
    expect(mocks.model.mock.calls[1][1]).toEqual(evidence);
    expect(events.filter((event) => event.type === "start")).toEqual([{ type: "start", section: "web" }, { type: "start", section: "books" }]);
  });
  it("reports web failure but still completes the independent book section", async () => {
    mocks.model.mockRejectedValueOnce(new Error("Upstream failure"));
    const events: ChatEvent[] = [];
    await runChat({ ...request, includeWeb: true }, (event) => events.push(event), new AbortController().signal);
    expect(events.some((event) => event.type === "error" && event.section === "web")).toBe(true);
    expect(events).toContainEqual({ type: "section-done", section: "books" });
    expect(events.at(-1)).toEqual({ type: "done" });
  });
  it.each(["retrieval", "generation"])("identifies %s failures in logs without recording sensitive error text", async (stage) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      if (stage === "retrieval") mocks.retrieve.mockRejectedValueOnce(new Error("Sensitive query details"));
      else mocks.model.mockRejectedValueOnce(new Error("Sensitive source details"));
      const events: ChatEvent[] = [];
      await runChat(request, (event) => events.push(event), new AbortController().signal);
      expect(logged).toHaveBeenCalledWith("Book section failed", { stage, type: "Error" });
      expect(events).toContainEqual(expect.objectContaining({ type: "error", section: "books" }));
      expect(JSON.stringify(logged.mock.calls)).not.toContain("Sensitive");
      expect(JSON.stringify(events)).not.toContain("Sensitive");
    } finally { logged.mockRestore(); }
  });
  it("does not call the book model with empty evidence", async () => {
    mocks.retrieve.mockResolvedValue({ evidence: [], plan: { needsClarification: false } });
    const events: ChatEvent[] = [];
    await runChat(request, (event) => events.push(event), new AbortController().signal);
    expect(mocks.model).not.toHaveBeenCalled();
    expect(events).toContainEqual(expect.objectContaining({ type: "delta", section: "books", text: expect.stringContaining("couldn't find readable") }));
  });
  it("returns a planner clarification without a search-backed answer and counts planner usage", async () => {
    mocks.retrieve.mockImplementationOnce(async (_request, _signal, usage) => {
      usage({ inputTokens: 30, outputTokens: 10 });
      return { evidence: [], plan: { needsClarification: true, clarificationQuestion: "Which condition do you mean?" } };
    });
    const metrics = vi.fn();
    const events: ChatEvent[] = [];
    await runChat(request, (event) => events.push(event), new AbortController().signal, metrics);
    expect(mocks.model).not.toHaveBeenCalled();
    expect(events).toContainEqual({ type: "delta", section: "books", text: "Which condition do you mean?" });
    expect(metrics).toHaveBeenCalledWith({ inputTokens: 30, outputTokens: 10 });
  });
});
