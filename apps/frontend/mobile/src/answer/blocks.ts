import { decode } from "html-entities";
import { Marked, type Token, type Tokens } from "marked";

// The web reads plain CommonMark. Tables are the one addition here, so struck-through text and bare addresses stay as typed.
const markdown = new Marked({ gfm: true, tokenizer: { del: () => undefined, url: () => undefined } });

const isContent = (token: Token) => token.type !== "space" && token.type !== "def";

export type ParsedAnswer = { text: string; blocks: Token[] };

// While an answer grows, only its last blocks can still change, so finished blocks are kept as they are. A list can
// continue after a blank line, and its next number looks like a paragraph until the dot arrives. That makes three blocks
// to read again: the list, the blank line and the number.
const reread = 3;

export function parseAnswer(text: string, previous?: ParsedAnswer): ParsedAnswer {
  if (previous?.text === text) return previous;
  if (previous && previous.blocks.length > reread && text.startsWith(previous.text)) {
    const kept = previous.blocks.slice(0, -reread);
    const from = kept.reduce((length, block) => length + block.raw.length, 0);
    return { text, blocks: [...kept, ...markdown.lexer(text.slice(from))] };
  }
  return { text, blocks: markdown.lexer(text) };
}

export const contentBlocks = (answer: ParsedAnswer) => answer.blocks.filter(isContent);

export type TextPart = { type: "text"; text: string } | { type: "citation"; id: string };

export function splitCitations(text: string): TextPart[] {
  return text.split(/(\[[BW][1-9]\d*\])/g).filter(Boolean).map((part): TextPart => {
    const id = /^\[([BW][1-9]\d*)\]$/.exec(part)?.[1];
    return id ? { type: "citation", id } : { type: "text", text: part };
  });
}

export const citedIds = (text: string) => new Set([...text.matchAll(/\[([BW][1-9]\d*)\]/g)].map((match) => match[1]));

export const plainText = (text: string) => decode(text, { level: "html5", scope: "strict" });

// The web's block margins as [above, below]. Neighbouring margins overlap there, so the larger one wins.
const margins: Record<string, readonly [number, number]> = { heading: [22, 9], list: [12, 12], blockquote: [14, 14], code: [12, 12], table: [12, 12], hr: [12, 12] };
const textMargins = [10, 10] as const;
const marginsOf = (token: Token) => margins[token.type] ?? textMargins;

export function gapBetween(previous: Token | undefined, next: Token): number {
  return previous ? Math.max(marginsOf(previous)[1], marginsOf(next)[0]) : 0;
}

const characterWidth = 6.4;
const cellPadding = 20;
const narrowest = 72;
const widest = 220;

// Columns are as wide as their longest text, within limits. Longer text wraps, and the whole table scrolls sideways.
export function columnWidths(table: Tokens.Table): number[] {
  return table.header.map((head, column) => {
    const longest = Math.max(head.text.length, ...table.rows.map((row) => row[column]?.text.length ?? 0));
    return Math.round(Math.min(widest, Math.max(narrowest, longest * characterWidth + cellPadding)));
  });
}
