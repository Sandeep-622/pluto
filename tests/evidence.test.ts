import { describe, expect, it } from "vitest";
import { citedBookSources, hasUnknownBookCitations, isReadable, selectEvidence } from "@api/server/evidence";
import { safeUrl } from "@/lib/contract";
import { bookCatalog, bookMetadata } from "@api/server/book-catalog";

const readable = "A headache can have several causes. This passage contains readable medical text and preserves symbols such as α, β, µ and ≥ for educational study. ";
describe("book evidence", () => {
  it("rejects the private-use glyph corruption seen in the indexed PDF without rejecting medical Unicode", () => {
    expect(isReadable("\uF0B7\uF0AE\uF0B1\uF0B3 ".repeat(80))).toBe(false);
    expect(isReadable(readable)).toBe(true);
    expect(isReadable(" ")).toBe(false);
  });
  it("deduplicates and bounds context, retaining real source identities", () => {
    const chunks = Array.from({ length: 10 }, (_, index) => ({ chunk_id: `${index}`, title: `Book ${index}`, chunk: Array.from({ length: 500 }, (_, word) => `topic${index}word${word} educational text`).join(" ") }));
    const selected = selectEvidence([chunks[0], chunks[0], ...chunks.slice(1)]);
    expect(selected).toHaveLength(8);
    expect(selected.reduce((sum, item) => sum + item.text.length, 0)).toBeLessThanOrEqual(32000);
    expect(selected.every((item) => item.text.length <= 4000)).toBe(true);
    expect(selected[0].title).toBe("Book 0");
    expect(new Set(selected.map((item) => item.text)).size).toBe(selected.length);
  });
  it("prefers applicable source scope over a pediatric-only book and labels narrow evidence", () => {
    const pediatric = bookCatalog.find((book) => book.bookId === "ghai-pediatrics")!.filename;
    const general = bookCatalog.find((book) => book.bookId === "harrison-internal-medicine")!.filename;
    const chunks = [
      { chunk_id: "child", title: pediatric, chunk: `${readable} This describes children and infants.` },
      { chunk_id: "adult", title: general, chunk: `${readable} This describes adult clinical presentations.` }
    ];
    expect(selectEvidence(chunks, "adult")[0].bookId).toBe("harrison-internal-medicine");
    expect(selectEvidence(chunks)[0].bookId).toBe("harrison-internal-medicine");
    expect(selectEvidence([chunks[0]])[0]).toMatchObject({ populationScope: "pediatric", passagePopulation: "pediatric" });
    expect(bookMetadata("A different pediatrics book.pdf")).toBeUndefined();
  });
  it("removes overlapping excerpts and prevents one book from occupying all evidence slots", () => {
    const chunks = Array.from({ length: 10 }, (_, index) => ({ chunk_id: `${index}`, title: index < 8 ? "Dominant book.pdf" : `Other ${index}.pdf`, chunk: Array.from({ length: 100 }, (_, word) => `subject${index}term${word} information`).join(" ") }));
    const selected = selectEvidence(chunks);
    expect(selected.filter((item) => item.title === "Dominant book.pdf")).toHaveLength(3);
    expect(selected.some((item) => item.title === "Other 8.pdf")).toBe(true);
    const overlap = `${readable.repeat(5)} ${chunks[0].chunk}`;
    expect(selectEvidence([{ ...chunks[0], chunk: overlap }, { ...chunks[1], chunk: `${overlap} Additional short phrase.` }])).toHaveLength(1);
  });
  it("lists only cited real books and flags invented identifiers", () => {
    const evidence = [{ id: "B1", title: "A real book", text: readable }];
    expect(citedBookSources("Supported [B1]. Invented [B99].", evidence)).toEqual([{ kind: "books", id: "B1", title: "A real book" }]);
    expect(hasUnknownBookCitations("[B99]", evidence)).toBe(true);
  });
  it("rejects executable citation URL schemes", () => {
    expect(safeUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeUrl("https://www.nhs.uk/conditions/headaches/")).toBe("https://www.nhs.uk/conditions/headaches/");
  });
});
