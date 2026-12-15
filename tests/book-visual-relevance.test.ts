import { expect, it, vi } from "vitest";
import { supplementSchema } from "@api/server/book-supplements";
import { bookCatalog, indexedMetadata } from "@api/server/book-catalog";
import { judgeVisualRelevance, validateVisualMatches, visualRelevanceRequest } from "@api/server/book-visual-relevance";

const book = bookCatalog.find((book) => book.bookId === "khanna-dermatology-std")!;
const config = { AZURE_OPENAI_ENDPOINT: "https://model.example.test", AZURE_OPENAI_API_KEY: "synthetic",
  AZURE_OPENAI_CHAT_DEPLOYMENT: "fixture" };
function candidate(id = "a", cosine = 0.46) {
  return supplementSchema.parse({
    ...indexedMetadata(book), id: id.repeat(64), release_id: "b".repeat(64), source_sha256: "c".repeat(64),
    title: "Synthetic fixture", edition: "unknown", physical_page: 1, record_type: "visual",
    review_status: "retrieval-approved", allowed_audience: "all_authenticated",
    kind: "figure", caption: "Figure 1. Synthetic alpha diagram.", retrieval_text: "Reviewed fictional alpha context.",
    "@search.documentDebugInfo": { vectors: { subscores: { vectors: [{ text_vector: { vectorSimilarity: cosine } }] } } }
  });
}
const match = (id: string, ref = "caption:0") => ({ id, source_refs: [ref] });
function provider(matches: unknown[], status = "completed") {
  return { status, usage: { input_tokens: 80, output_tokens: 24 },
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ matches }) }] }] };
}
const signal = () => new AbortController().signal;

it("selects exact source references without copying or rewriting PDF line-break hyphens", async () => {
  const record = candidate();
  record.retrieval_text = "Synthetic pel-\nvic diagram with cer-\nvical labels.";
  const original = structuredClone(record);
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    const input = JSON.parse(request.input);
    expect(input.candidates[0].spans).toContainEqual({ ref: "retrieval_text:0", text: record.retrieval_text });
    expect(input.candidates[0]).not.toHaveProperty("retrieval_text");
    return Response.json(provider([{ id: record.id, source_refs: ["retrieval_text:0"] }]));
  });
  expect(await judgeVisualRelevance("Show the fictional diagram", [record], config, signal(), undefined, fetcher)).toEqual([original]);
  expect(record).toEqual(original);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("makes bounded deterministic source spans without losing whitespace or splitting Unicode characters", () => {
  const record = candidate();
  record.retrieval_text = "x".repeat(399) + "\u{1f52c}" + "\r\npel-\nvic " + "y".repeat(600);
  const request = visualRelevanceRequest("Alpha?", [record], "fixture");
  const spans: { ref: string; text: string }[] = JSON.parse(request.input).candidates[0].spans;
  const context = spans.filter((span) => span.ref.startsWith("retrieval_text:"));
  expect(context.map((span) => span.text).join("")).toBe(record.retrieval_text);
  expect(context.every((span) => span.text.length <= 400 && span.text.isWellFormed())).toBe(true);
  expect(visualRelevanceRequest("Alpha?", [record], "fixture")).toEqual(request);
  expect(validateVisualMatches({ matches: [{ id: record.id, source_refs: [context[1].ref] }] }, [record])).toEqual([record]);
});

it("uses query-specific metadata rather than a score cutoff, accounts usage and preserves hybrid order", async () => {
  const records = [candidate("a", 0.46), candidate("d", 0.9), candidate("e", 0.6)];
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(provider([match(records[2].id), match(records[0].id)])));
  const usage = vi.fn(), receipt = vi.fn();
  const result = await judgeVisualRelevance("Show the fictional alpha diagram", records, config, signal(), usage, fetcher, receipt);
  expect(result.map((record) => record.id)).toEqual([records[0].id, records[2].id]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const request = JSON.parse(String(fetcher.mock.calls[0][1]?.body));
  expect(request).toMatchObject({ store: false, max_output_tokens: 2400, text: { format: { strict: true } } });
  expect(request.input).not.toContain("vectorSimilarity");
  expect(JSON.parse(request.input).question).toBe("Show the fictional alpha diagram");
  expect(request).not.toHaveProperty("tools");
  expect(usage).toHaveBeenCalledWith({ inputTokens: 80, outputTokens: 24 });
  expect(receipt).toHaveBeenCalledBefore(usage);
});

it.each([
  { matches: [match("f".repeat(64))] },
  { matches: [match("a".repeat(64), "invented finding")] },
  { matches: [match("a".repeat(64), " ")] },
  { matches: [match("a".repeat(64)), match("a".repeat(64))] },
  { matches: [{ id: "a".repeat(64), source_refs: [] }] },
  { matches: [{ id: "a".repeat(64), source_refs: ["caption:0", "caption:0"] }] },
  { matches: [{ id: "a".repeat(64), source_refs: ["caption:0", "retrieval_text:0", "caption:400", "caption:800"] }] },
  { matches: [match("a".repeat(64), "caption:400")] },
  { matches: [match("a".repeat(64), "title:0")] },
  { matches: [{ id: "a".repeat(64), source_refs: ["caption:0"], quote: "invented text" }] },
  { matches: [{ id: "a".repeat(64), field: "caption", quote: "Synthetic alpha diagram." }] }
])("rejects unknown, duplicate or ungrounded model selections", async ({ matches }) => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(provider(matches)));
  await expect(judgeVisualRelevance("Alpha?", [candidate()], config, signal(), undefined, fetcher)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("accepts an empty decision without filling a quota and skips calls for null-only candidates", async () => {
  const fetcher = vi.fn<typeof fetch>(async () => Response.json(provider([])));
  expect(await judgeVisualRelevance("Unrepresented subject", [candidate()], config, signal(), undefined, fetcher)).toEqual([]);
  const record = candidate();
  record["@search.documentDebugInfo"] = { vectors: { subscores: { vectors: [{ text_vector: null }] } } };
  expect(await judgeVisualRelevance("Alpha?", [record], config, signal(), undefined, fetcher)).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("does not accept another candidate's source reference or empty metadata as supporting evidence", () => {
  const first = candidate(), second = candidate("d");
  first.retrieval_text = undefined;
  expect(() => validateVisualMatches({ matches: [match(first.id, "retrieval_text:0")] }, [first, second])).toThrow("source reference");
  first.caption = " ";
  expect(() => validateVisualMatches({ matches: [match(first.id)] }, [first])).toThrow("source reference");
});

it("counts incomplete response usage, fails closed without retries and preserves cancellation", async () => {
  const usage = vi.fn(), fetcher = vi.fn<typeof fetch>(async () => Response.json(provider([], "incomplete")));
  await expect(judgeVisualRelevance("Alpha?", [candidate()], config, signal(), usage, fetcher)).rejects.toThrow("did not complete");
  expect(usage).toHaveBeenCalledWith({ inputTokens: 80, outputTokens: 24 });
  const controller = new AbortController(); controller.abort(new Error("Cancelled"));
  await expect(judgeVisualRelevance("Alpha?", [candidate()], config, controller.signal, undefined, fetcher)).rejects.toThrow("Cancelled");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("bounds input, output and candidate identities without allowing a fourth match", async () => {
  expect(() => visualRelevanceRequest("Alpha?", [candidate(), candidate()], "fixture")).toThrow("Duplicate");
  const records = ["a", "d", "e", "f"].map((id) => candidate(id));
  expect(() => validateVisualMatches({ matches: records.map((record) => match(record.id)) }, records)).toThrow();
  const oversized = records.concat(Array.from({ length: 8 }, (_value, index) => candidate(String(index))));
  for (const record of oversized) record.retrieval_text = "\u4e00".repeat(10000);
  expect(() => visualRelevanceRequest("Alpha?", oversized, "fixture")).toThrow("byte bound");
  const fetcher = vi.fn<typeof fetch>(async () => new Response(" ".repeat(65537)));
  await expect(judgeVisualRelevance("Alpha?", [candidate()], config, signal(), undefined, fetcher)).rejects.toThrow("byte bound");
});
