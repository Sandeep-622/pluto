import { describe, expect, it } from "vitest";
import type { Tokens } from "marked";
import { contentBlocks, parseAnswer, type ParsedAnswer } from "../src/answer/blocks";

// An answer is parsed again and again while it arrives. The result must be the same as parsing the finished text once.

function streamed(text: string, step: number): ParsedAnswer {
  let parsed = parseAnswer("");
  for (let end = step; end < text.length + step; end += step) parsed = parseAnswer(text.slice(0, end), parsed);
  return parsed;
}
const outline = (parsed: ParsedAnswer) => contentBlocks(parsed).map((block) => [block.type, block.raw.trim()]);
const listSizes = (parsed: ParsedAnswer) => contentBlocks(parsed).filter((block) => block.type === "list").map((block) => (block as Tokens.List).items.length);

const steps = [1, 2, 3, 7, 20, 60];
const examples: Record<string, string> = {
  "close numbered steps": "Management:\n\n1. Give iron.\n2. Recheck ferritin.\n3. Refer.\n\nDone.",
  "bullets with blank lines": "Management:\n\n- Give iron.\n\n- Recheck ferritin.\n\n- Refer.\n\nDone.",
  "nested bullets": "Causes:\n\n- Loss\n  - Gut\n  - Menses\n- Intake\n\nDone.",
  "a table between paragraphs": "Values:\n\n| Test | Value |\n| --- | --- |\n| Ferritin | Low |\n\nDone. [B1]",
  "a code block with a blank line": "Formula:\n\n```\na = b\n\nc = d\n```\n\nDone.",
  "a quote and a rule": "Intro\n\n> Quoted\n> text\n\n***\n\n## Next\n\nDone."
};

describe("an answer that arrives in pieces", () => {
  it.each(Object.entries(examples))("ends the same as in one go: %s", (_name, text) => {
    for (const step of steps) expect(outline(streamed(text, step)), `pieces of ${step}`).toEqual(outline(parseAnswer(text)));
  });

  it("ends the same as in one go for many mixed answers", () => {
    const parts = [
      ...Object.values(examples), "1. **Iron**\n\n   - oral\n   - IV\n\n2. **B12**", "1. x\n\n   more\n\n2. y", "- a\n\n- b\n\n  more", "* star", "text\n- list after", "***"
    ];
    let seed = 7;
    const next = (limit: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff, (seed >> 8) % limit);
    for (let run = 0; run < 150; run += 1) {
      const text = Array.from({ length: 2 + next(4) }, () => parts[next(parts.length)]).join("\n\n");
      for (const step of [1, 7, 60]) if (JSON.stringify(outline(streamed(text, step))) !== JSON.stringify(outline(parseAnswer(text)))) expect.fail(`Pieces of ${step} differ for:\n${text}`);
    }
  });

  it("never loses or repeats text", () => {
    const text = Object.values(examples).join("\n\n");
    for (const step of steps) expect(streamed(text, step).blocks.map((block) => block.raw).join("")).toBe(text);
  });

  it("keeps the numbers of steps with blank lines between them", () => {
    const lists = contentBlocks(streamed("Plan:\n\n1. Iron\n\n2. B12\n\n3. Folate\n\nDone.", 1)).filter((block) => block.type === "list") as Tokens.List[];
    expect(lists.flatMap((list) => list.items.map((_item, index) => Number(list.start) + index))).toEqual([1, 2, 3]);
  });

  // "2" looks like a new paragraph until its dot arrives.
  it("keeps numbered steps with blank lines between them in one list", () => {
    expect(listSizes(streamed("Plan:\n\n1. Iron\n\n2. B12\n\n3. Folate\n\nDone.", 1))).toEqual([3]);
  });

  it("counts on when every step is written as 1.", () => {
    const lists = contentBlocks(streamed("Plan:\n\n1. Iron\n\n1. B12\n\n1. Folate\n\nDone.", 1)).filter((block) => block.type === "list") as Tokens.List[];
    expect(lists.flatMap((list) => list.items.map((_item, index) => Number(list.start) + index))).toEqual([1, 2, 3]);
  });
});
