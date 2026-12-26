import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatEvent } from "@pluto/shared/contract";
vi.mock("@api/server/config", () => ({ getConfig: () => ({ AZURE_OPENAI_CHAT_DEPLOYMENT: "test-luna", AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "offline-dummy-key" }) }));
import { combinedModelRequest, modelRequest, streamCombinedModel, streamModel, type WebResearch } from "@api/server/openai";

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { vi.unstubAllGlobals(); });

function webReply(searched: boolean, url?: string | string[], results?: unknown[], text = "A specialist educational source explains the topic.") {
  const events = [
    { type: "response.output_text.delta", delta: text },
    { type: "response.completed", response: { id: "resp_offline", object: "response", status: "completed", output: [
      ...(searched ? [{ id: "search_offline", type: "web_search_call", status: "completed", results }] : []),
      { id: "msg_offline", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: url ? (Array.isArray(url) ? url : [url]).map((value) => ({ type: "url_citation", title: "Specialist education notes", url: value, start_index: 0, end_index: text.length })) : [] }] }
    ], usage: { input_tokens: 100, output_tokens: 20 } } }
  ];
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("") + "data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } });
}
describe("model request boundaries", () => {
  it.each([false, true])("passes selected book-visual state to final answers, not web research: %s", (bookVisualsSelected) => {
    const request = { question: "Show the requested figure and explain the topic.", includeWeb: true, history: [] };
    const evidence = [{ id: "B1", title: "Verified book", text: "Clinical text evidence only" }];
    const books = modelRequest(request, evidence, false, undefined, bookVisualsSelected);
    const combined = combinedModelRequest(request, evidence, undefined, undefined, bookVisualsSelected);
    for (const result of [books, combined]) {
      expect(result.input).toContain(`BOOK VISUAL DISPLAY STATUS (application state, not clinical evidence):\n${JSON.stringify({ bookVisualsSelected })}`);
      expect(result.instructions).toContain("do not say images are unavailable");
      expect(result.instructions).toContain("not proof that an image loaded successfully");
      expect(result.instructions).toContain("not evidence for clinical claims");
    }
    expect(String(books.input).split("BOOK EVIDENCE for this answer only:\n")[1]).toBe(JSON.stringify(evidence));
    const web = modelRequest(request, evidence, true, undefined, bookVisualsSelected);
    expect(web.input).not.toContain("BOOK VISUAL DISPLAY STATUS");
    expect(web.input).not.toContain(evidence[0].text);
  });

  it.each(["books", "combined"] as const)("carries selected-visual state through actual %s streaming transport", async (section) => {
    const request = { question: "Show the selected figure.", includeWeb: section === "combined", history: [] };
    const evidence = [{ id: "B1", title: "Verified book", text: "Current native text" }];
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(false, undefined, undefined, "A text-grounded answer. [B1]"));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    if (section === "books") await streamModel(request, evidence, false, () => {}, signal, undefined, undefined, true);
    else await streamCombinedModel(request, evidence, undefined, () => {}, signal, undefined, undefined, true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.input).toContain('{"bookVisualsSelected":true}');
    expect(body.tools).toBeUndefined();
  });

  it("omits tools in book mode and does not inject old assistant web claims", () => {
    const result = modelRequest({ question: "Headache?", includeWeb: false, history: [{ role: "assistant", content: "An unsupported prior web claim", includeWeb: true }] }, [{ id: "B1", title: "Book", text: "Book evidence" }], false);
    expect(result.tools).toBeUndefined();
    expect(result.input).not.toContain("unsupported prior web");
    expect(result.input).toContain("Book evidence");
    expect(result.store).toBe(false);
    expect(result.instructions).toContain("descriptive ## headings");
    expect(result.instructions).toContain("concise bullet lists");
    expect(result.instructions).toContain("numbered lists only for genuinely ordered steps");
    expect(result.instructions).toContain("Cite every supported factual paragraph or list item");
  });

  describe("single combined synthesis", () => {
    const request = { question: "Explain the treatment options", includeWeb: true, history: [] };
    const evidence = [{ id: "B1", title: "Verified book", text: "Current private book evidence" }];
    const research: WebResearch = {
      text: "Current web evidence with a verified website citation.",
      sources: [{ kind: "web", id: "W1", title: "Website", url: "https://education.example.org/treatment" }],
      images: [{ url: "https://images.example.org/treatment.png", sourceUrl: "https://education.example.org/treatment", caption: "Image captions must not become clinical evidence" }]
    };

    it("synthesizes both sources without tools, patient inference, image evidence or a second web search", () => {
      const history = [{ role: "assistant" as const, content: "An earlier mixed answer [W9]", includeWeb: true }];
      const combined = combinedModelRequest({ ...request, history }, evidence, research);
      expect(combined.tools).toBeUndefined();
      expect(combined.store).toBe(false);
      expect(combined.input).toContain(evidence[0].text);
      expect(combined.input).toContain(research.text);
      expect(combined.input).toContain("An earlier mixed answer");
      expect(combined.input).toContain("NOT evidence");
      expect(combined.input).not.toContain(research.images[0].caption);
      expect(combined.instructions).toContain("ONE coherent answer");
      expect(combined.instructions).toContain("do not create separate");
      expect(combined.instructions).toContain("describe the disagreement");
      expect(combined.instructions).toContain("never infer patient facts");
      expect(combined.instructions).toContain("[B1] [W1]");
      const web = modelRequest({ ...request, history }, evidence, true);
      expect(web.input).not.toContain(evidence[0].text);
      expect(web.input).not.toContain("An earlier mixed answer");
      expect(modelRequest({ ...request, includeWeb: false, history }, evidence, false).input).not.toContain("An earlier mixed answer");
    });

    it("preserves user-authored patient facts for combined follow-ups without treating history as clinical evidence", () => {
      const history = [
        { role: "user" as const, content: "Explain asthma in a 6-year-old.", includeWeb: true },
        { role: "assistant" as const, content: "An earlier answer incorrectly assumed an adult patient. [W9]", includeWeb: true }
      ];
      const combined = combinedModelRequest({ ...request, question: "What about treatment?", history }, evidence, research);
      expect(combined.input).toContain(JSON.stringify(history));
      expect(combined.input).toContain("What about treatment?");
      expect(combined.instructions).toContain("Preserve patient facts explicitly supplied in user-authored messages, including earlier user turns");
      expect(combined.instructions).toContain("previous assistant messages are never a source of patient facts");
      expect(combined.instructions).toContain("never as clinical evidence");
      expect(combined.instructions).toContain("A new topic or explicit patient age overrides earlier context");
      expect(combined.instructions).not.toContain("never as evidence or a source of patient facts");
    });

    it.each(["One combined answer. [B1] [W1]", "Unsupported identifier. [B1] [W9]", "An answer with no citation."])("streams and validates citations against actual supplied sources: %s", async (text) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(false, undefined, undefined, text));
      vi.stubGlobal("fetch", fetcher);
      const events: ChatEvent[] = [];
      const usage = vi.fn();
      await streamCombinedModel(request, evidence, research, (event) => events.push(event), new AbortController().signal, usage);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body)).tools).toBeUndefined();
      expect(events[0]).toEqual({ type: "delta", section: "combined", text });
      expect(events).toContainEqual({
        type: "sources", section: "combined",
        sources: text.includes("[B1]") ? [
          { kind: "books", id: "B1", title: "Verified book", excerpt: "Current private book evidence" },
          ...(text.includes("[W1]") ? research.sources : [])
        ] : [],
        images: research.images
      });
      if (!text.includes("[W1]")) expect(events).toContainEqual(expect.objectContaining({ type: "notice", section: "combined" }));
      expect(JSON.stringify(events)).not.toContain('"id":"W9"');
      expect(usage).toHaveBeenCalledWith({ inputTokens: 100, outputTokens: 20 });
    });

    it("keeps stable website identifiers when the provider repeats an annotation", async () => {
      const url = research.sources[0].url;
      vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, [url, url, "https://education.example.org/other", url])));
      const verified = await streamModel(request, [], true, () => {}, new AbortController().signal);
      expect(verified?.sources).toEqual([
        { ...research.sources[0], title: "Specialist education notes" },
        { kind: "web", id: "W2", title: "Specialist education notes", url: "https://education.example.org/other" }
      ]);
      expect(verified?.text).toBe("A specialist educational source explains the topic. [W1] [W2]");
    });
  });
  it("attaches the required real web tool but never includes book text in its input", () => {
    const result = modelRequest({ question: "Headache?", includeWeb: true, history: [] }, [{ id: "B1", title: "Private book", text: "Private excerpt" }], true);
    expect(result.tools).toEqual([{ type: "web_search", search_content_types: ["image", "text"], image_settings: { max_results: 3, caption: true } }]);
    expect(result.include).toEqual(["web_search_call.results"]);
    expect(result.tool_choice).toBe("required");
    expect(result.max_tool_calls).toBe(1);
    expect(result.input).not.toContain("Private excerpt");
  });
  it.each([false, true])("supplies direct-first, evidence-bounded disease context instructions in web=%s mode", (web) => {
    const result = modelRequest({ question: "What is asthma?", includeWeb: web, history: [] }, [{ id: "B1", title: "Book", text: "Current source evidence" }], web);
    expect(result.input).toContain("What is asthma?");
    expect(result.instructions).toContain("Start with a short, direct answer");
    expect(result.instructions).toContain("cure versus long-term control");
    expect(result.instructions).toContain("medicine classes or examples");
    expect(result.instructions).toContain("complications, prevention and warning signs");
    expect(result.instructions).toContain("Do not turn a narrow question");
    expect(result.instructions).toContain("Do not promise a cure");
    expect(result.instructions).toContain("state that evidence gap");
    expect(result.instructions).toContain("not a personalized prescription");
  });
  it("uses book-only assistant turns to understand follow-ups, but never sends them to web search", () => {
    const request = { question: "Explain the second point", includeWeb: true, history: [
      { role: "user" as const, content: "Explain headache in a child", includeWeb: true },
      { role: "assistant" as const, content: "A previous book explanation [B9]", includeWeb: false }
    ] };
    const evidence = [{ id: "B1", title: "Book", text: "Current supporting passage" }];
    const books = modelRequest(request, evidence, false);
    expect(books.input).toContain("A previous book explanation");
    expect(books.input).toContain("NOT evidence");
    expect(books.input).toContain("Current supporting passage");
    expect(books.input).toContain("Explain headache in a child");
    expect(modelRequest(request, evidence, true).input).not.toContain("previous book explanation");
  });

  it("searches without domain filters and accepts an actual citation from a specialist public site", async () => {
    const url = "https://rehab-notes.example.org/headache";
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, url));
    vi.stubGlobal("fetch", fetcher);
    const events: ChatEvent[] = [];
    const usage = vi.fn();
    await streamModel({ question: "Explain rehabilitation approaches", includeWeb: true, history: [] }, [{ id: "B1", title: "Private book", text: "Private excerpt" }], true, (event) => events.push(event), new AbortController().signal, usage);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.tools).toEqual([{ type: "web_search", search_content_types: ["image", "text"], image_settings: { max_results: 3, caption: true } }]);
    expect(body.max_tool_calls).toBe(1);
    expect(body.instructions).toContain("Do not restrict or prefer results by domain or source category");
    expect(body.instructions).toContain("broad source eligibility does not make every claim reliable");
    expect(body.instructions).toContain("descriptive ## headings");
    expect(body.instructions).toContain("concise bullet lists");
    expect(body.instructions).toContain("each factual paragraph or list item");
    expect(body.input).not.toContain("Private excerpt");
    expect(events).toContainEqual(expect.objectContaining({ type: "sources", section: "web", sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url }] }));
    expect(usage).toHaveBeenCalledWith({ inputTokens: 100, outputTokens: 20 });
    expect(events).toContainEqual({ type: "sources", section: "web", images: [], sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url }] });
  });

  it("uses only validated provider image results, deduplicates and caps results even when Azure returns too many", async () => {
    const image = (number: number) => ({
      type: "image_result", image_url: `https://images.example.org/nephron-${number}.png`,
      source_website_url: `https://education.example.org/nephron-${number}`,
      thumbnail_url: `https://preview.example.org/nephron-${number}.jpg`,
      caption: `Labeled nephron ${number}`
    });
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, "https://education.example.org/nephron", [
      { type: "text_result", image_url: "https://images.example.org/not-an-image.png" },
      image(1), image(1), image(2), image(3), image(4)
    ])));
    const events: ChatEvent[] = [];
    await streamModel({ question: "Show a labeled nephron diagram", includeWeb: true, history: [] }, [], true, (event) => events.push(event), new AbortController().signal);
    expect(events).toContainEqual(expect.objectContaining({ type: "sources", section: "web", images: [1, 2, 3].map((number) => ({
      url: `https://images.example.org/nephron-${number}.png`, sourceUrl: `https://education.example.org/nephron-${number}`,
      thumbnailUrl: `https://preview.example.org/nephron-${number}.jpg`, caption: `Labeled nephron ${number}`
    })) }));
  });

  it("requests focused supporting context and published management flowcharts through the same cited web call", async () => {
    const sourceUrl = "https://education.example.org/asthma-management";
    const imageUrl = "https://images.example.org/asthma-management-flowchart.png";
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, sourceUrl, [{
      type: "image_result", image_url: imageUrl, source_website_url: sourceUrl, caption: "Published asthma treatment algorithm"
    }]));
    vi.stubGlobal("fetch", fetcher);
    const events: ChatEvent[] = [];
    const question = "Explain asthma management in children, not adults, with a treatment flowchart";
    await streamModel({ question, includeWeb: true, history: [] }, [{ id: "B1", title: "Private book", text: "Private excerpt" }], true, (event) => events.push(event), new AbortController().signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.input).toContain(question);
    expect(body.input).not.toContain("Private excerpt");
    expect(body.instructions).toContain("up to three closely related evidence-seeking facets");
    expect(body.instructions).toContain("published treatment flowchart");
    expect(body.instructions).toContain("rather than a generic anatomy picture");
    expect(body.instructions).toContain("Do not generate a flowchart");
    expect(body.instructions).toContain("date and population");
    expect(body.max_tool_calls).toBe(1);
    expect(events).toContainEqual(expect.objectContaining({ type: "sources", section: "web",
      images: [{ url: imageUrl, sourceUrl, caption: "Published asthma treatment algorithm" }],
      sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url: sourceUrl }]
    }));
  });

  it("explicitly requests images for a treatment question and accepts a published treatment illustration, not only flowcharts", async () => {
    const sourceUrl = "https://education.example.org/rotator-cuff-treatment";
    const imageUrl = "https://images.example.org/rotator-cuff-repair.png";
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, sourceUrl, [{
      type: "image_result", image_url: imageUrl, source_website_url: sourceUrl, caption: "Published rotator cuff repair illustration"
    }]));
    vi.stubGlobal("fetch", fetcher);
    const events: ChatEvent[] = [];
    const question = "What is the treatment for rotator cuff tear.";
    await streamModel({ question, includeWeb: true, history: [] }, [{ id: "B1", title: "Private book", text: "Private excerpt" }], true, (event) => events.push(event), new AbortController().signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.input).toMatch(/^Answer the current question using cited web text/);
    expect(body.input).toContain("When a visual would help, find relevant published images");
    expect(body.input).toContain("Include explicit visual-search terms");
    expect(body.input).toContain("three is only a maximum, not a target");
    expect(body.input).toContain(`Current question:\n${question}`);
    expect(body.input).not.toContain("Private excerpt");
    expect(body.instructions).toContain("treatment, repair or rehabilitation illustration");
    expect(body.instructions).toContain("not the only acceptable visual");
    expect(body.max_tool_calls).toBe(1);
    expect(events).toContainEqual({
      type: "sources", section: "web",
      sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url: sourceUrl }],
      images: [{ url: imageUrl, sourceUrl, caption: "Published rotator cuff repair illustration" }]
    });
  });

  it.each([0, 2])("preserves %s image results without filling a three-image quota or announcing empty results", async (count) => {
    const sourceUrl = "https://education.example.org/treatment";
    const results = Array.from({ length: count }, (_, index) => ({
      type: "image_result", image_url: `https://images.example.org/treatment-${index}.png`, source_website_url: sourceUrl
    }));
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, sourceUrl, results));
    vi.stubGlobal("fetch", fetcher);
    const events: ChatEvent[] = [];
    await streamModel({ question: "Explain the treatment options", includeWeb: true, history: [] }, [], true, (event) => events.push(event), new AbortController().signal);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(events).toContainEqual({
      type: "sources", section: "web",
      sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url: sourceUrl }],
      images: results.map((result) => ({ url: result.image_url, sourceUrl }))
    });
    const body = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
    expect(body.instructions).toContain("Images are optional and query-dependent");
    expect(body.instructions).toContain("Do not seek images merely to fill the gallery");
    expect(body.instructions).toContain("Do not announce missing images unless the user specifically requested a visual");
  });

  it("rejects malformed or unsafe image metadata without losing a valid text answer, and does not trust an unsafe thumbnail", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, "https://education.example.org/nephron", [
      { type: "image_result", image_url: "javascript:alert(1)", source_website_url: "https://education.example.org/nephron" },
      { type: "image_result", image_url: "https://images.example.org/nephron.png", source_website_url: "https://127.0.0.1/admin" },
      { type: "image_result", image_url: null },
      { type: "image_result", image_url: "https://images.example.org/nephron.png", source_website_url: "https://education.example.org/nephron", caption: null, thumbnail_url: "https://user:password@images.example.org/private" }
    ])));
    const events: ChatEvent[] = [];
    await streamModel({ question: "Show a nephron", includeWeb: true, history: [] }, [], true, (event) => events.push(event), new AbortController().signal);
    expect(events).toContainEqual(expect.objectContaining({ type: "sources", section: "web", images: [{ url: "https://images.example.org/nephron.png", sourceUrl: "https://education.example.org/nephron" }], imageNotice: expect.stringContaining("metadata or URLs were invalid") }));
    expect(events).toContainEqual(expect.objectContaining({ type: "sources", section: "web" }));
    expect(JSON.stringify(events)).not.toContain("password");
  });

  it("keeps image provenance separate and never treats image results as citations for unverified clinical text", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, undefined, [
      { type: "image_result", image_url: "https://images.example.org/nephron.png", source_website_url: "https://education.example.org/nephron" }
    ])));
    const events: ChatEvent[] = [];
    await expect(streamModel({ question: "Show a nephron", includeWeb: true, history: [] }, [], true, (event) => events.push(event), new AbortController().signal)).rejects.toThrow("no completed search with website citations");
    expect(events).toContainEqual({ type: "sources", section: "web", sources: [], images: [{ url: "https://images.example.org/nephron.png", sourceUrl: "https://education.example.org/nephron" }] });
    expect(events.some((event) => event.type === "sources" && event.sources.length > 0)).toBe(false);
  });

  it("drops home.arpa images and source pages and omits local thumbnails without losing safe cited text", async () => {
    const sourceUrl = "https://education.example.org/nephron";
    const imageUrl = "https://images.example.org/nephron.png";
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, sourceUrl, [
      { type: "image_result", image_url: "https://router.home.arpa/image.png", source_website_url: sourceUrl },
      { type: "image_result", image_url: imageUrl, source_website_url: "https://home.arpa/nephron" },
      { type: "image_result", image_url: imageUrl, source_website_url: sourceUrl, thumbnail_url: "https://preview.home.arpa/image.png" }
    ])));
    const events: ChatEvent[] = [];
    await streamModel({ question: "Show a nephron", includeWeb: true, history: [] }, [], true, (event) => events.push(event), new AbortController().signal);
    expect(events).toContainEqual(expect.objectContaining({ type: "sources", section: "web",
      images: [{ url: imageUrl, sourceUrl }],
      sources: [{ kind: "web", id: "W1", title: "Specialist education notes", url: sourceUrl }],
      imageNotice: expect.stringContaining("metadata or URLs were invalid")
    }));
    expect(JSON.stringify(events)).not.toContain("home.arpa");
  });

  it("does not accept image payloads in book mode", async () => {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(true, "https://education.example.org/nephron", [
      { type: "image_result", image_url: "https://images.example.org/nephron.png", source_website_url: "https://education.example.org/nephron" }
    ])));
    const events: ChatEvent[] = [];
    await streamModel({ question: "Nephron?", includeWeb: false, history: [] }, [], false, (event) => events.push(event), new AbortController().signal);
    expect(events.some((event) => event.type === "sources" && event.images)).toBe(false);
  });

  it.each([
    { searched: false, url: "https://rehab-notes.example.org/headache" },
    { searched: true, url: undefined },
    { searched: true, url: "javascript:alert(1)" }
  ])("rejects unverifiable web findings: %j", async ({ searched, url }) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(webReply(searched, url));
    vi.stubGlobal("fetch", fetcher);
    const events: ChatEvent[] = [];
    await expect(streamModel({ question: "Headache?", includeWeb: true, history: [] }, [], true, (event) => events.push(event), new AbortController().signal)).rejects.toThrow("no completed search with website citations");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(events.some((event) => event.type === "sources" && event.sources.length > 0)).toBe(false);
  });
});
