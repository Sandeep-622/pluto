import type { Tokens } from "marked";
import { describe, expect, it } from "vitest";
import { citedIds, columnWidths, contentBlocks, gapBetween, parseAnswer, plainText, splitCitations } from "../src/answer/blocks";

const answer = [
  "## Title", "Intro with **bold** and a note. [B1]", "- **One:** first [B2]\n- Two", "| Finding | Value |\n| --- | --- |\n| Ferritin | Low |",
  "1. Step one\n2. Step two", "> Quoted", "```\ncode\n```", "Closing [W1]"
].join("\n\n");
const shape = (text: string, previous?: ReturnType<typeof parseAnswer>) => contentBlocks(parseAnswer(text, previous)).map((block) => block.type);

describe("parseAnswer", () => {
  it("finds each kind of block, including tables", () => {
    expect(shape(answer)).toEqual(["heading", "paragraph", "list", "table", "list", "blockquote", "code", "paragraph"]);
  });

  it("gives the same blocks when the text arrives in pieces", () => {
    let parsed = parseAnswer("");
    for (let end = 3; end < answer.length + 3; end += 3) parsed = parseAnswer(answer.slice(0, end), parsed);
    expect(contentBlocks(parsed).map((block) => block.raw.trim())).toEqual(contentBlocks(parseAnswer(answer)).map((block) => block.raw.trim()));
  });

  it("keeps finished blocks as the same objects while text is added", () => {
    const before = parseAnswer(answer);
    const after = parseAnswer(`${answer} and more`, before);
    expect(after.blocks[0]).toBe(before.blocks[0]);
    expect(after.blocks.at(-1)?.raw).toContain("and more");
  });

  it("starts over when the text was replaced", () => {
    expect(shape("Other", parseAnswer(answer))).toEqual(["paragraph"]);
  });

  it("leaves struck-through text and bare addresses as typed, like the web", () => {
    const [block] = contentBlocks(parseAnswer("~~old~~ https://example.com"));
    expect((block as Tokens.Paragraph).tokens.map((token) => token.type)).toEqual(["text"]);
  });
});

describe("citations", () => {
  it("splits markers from the text around them", () => {
    expect(splitCitations("Low iron. [B1][W12] End [B0]")).toEqual([
      { type: "text", text: "Low iron. " }, { type: "citation", id: "B1" }, { type: "citation", id: "W12" }, { type: "text", text: " End [B0]" }
    ]);
  });

  it("lists the cited sources once", () => {
    expect([...citedIds("[B1] and [B2], again [B1]")]).toEqual(["B1", "B2"]);
  });
});

it("decodes HTML entities", () => {
  expect(plainText("pH &lt; 7.35 &amp; CO&#8322;")).toBe("pH < 7.35 & CO₂");
});

it("uses the larger of two neighbouring margins and none above the first block", () => {
  const [heading, paragraph, list] = contentBlocks(parseAnswer(answer));
  expect(gapBetween(undefined, heading)).toBe(0);
  expect(gapBetween(heading, paragraph)).toBe(10);
  expect(gapBetween(paragraph, heading)).toBe(22);
  expect(gapBetween(paragraph, list)).toBe(12);
});

it("keeps table columns between a narrow and a wide limit", () => {
  const [table] = contentBlocks(parseAnswer(`| A | ${"long ".repeat(30)} |\n| --- | --- |\n| b | c |`));
  expect(columnWidths(table as Tokens.Table)).toEqual([72, 220]);
});
