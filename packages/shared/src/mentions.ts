/*
 * @mentions in study group messages. The composer offers members after an @, and a message stores the IDs of the members
 * it names. These helpers are pure, so the composer, the message view and the tests all share them.
 */

export type MentionQuery = { start: number; query: string };

export type MentionMember = { userId: string; displayName: string; picture?: string };

export type MentionOption =
  | { kind: "member"; userId: string; label: string; picture?: string }
  | { kind: "medeula"; label: string };

export type TextSegment = { text: string; mention: boolean };

const maxMentionQueryLength = 40;
const medeulaLabel = "medeula";
// A name ends where a letter, number or underscore would continue it, so "@Priya" does not match inside "@Priyanka".
const nameEnd = "(?![\\p{L}\\p{N}_])";

/** The @ the caret is in, if any. The @ must start a word, and the typed text must stay short and on one line. */
export function activeMentionQuery(text: string, caret: number): MentionQuery | null {
  const before = text.slice(0, Math.max(0, Math.min(caret, text.length)));
  const start = before.lastIndexOf("@");
  if (start === -1) return null;
  if (start > 0 && !/\s/.test(before.charAt(start - 1))) return null;
  const query = before.slice(start + 1);
  if (query.length > maxMentionQueryLength || /[\r\n]/.test(query)) return null;
  return { start, query };
}

/**
 * Members whose name starts with the query, then members with a word that does, each group alphabetical.
 * Medeula is offered at the end when the query fits it, so the bot stays easy to find.
 */
export function mentionOptions(members: MentionMember[], query: string): MentionOption[] {
  const needle = query.trim().toLowerCase().replace(/\s+/g, " ");
  const ranked: { rank: number; label: string; option: MentionOption }[] = [];
  for (const member of members) {
    const label = member.displayName.trim();
    const rank = label ? matchRank(label, needle) : -1;
    if (rank >= 0) ranked.push({ rank, label, option: { kind: "member", userId: member.userId, label, picture: member.picture } });
  }
  ranked.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
  const options: MentionOption[] = ranked.map((item) => item.option);
  if (!needle || medeulaLabel.startsWith(needle)) options.push({ kind: "medeula", label: medeulaLabel });
  return options;
}

/** 0 when the name starts with the needle, 1 when a word in it does, -1 when neither. An empty needle matches everyone. */
function matchRank(label: string, needle: string): number {
  if (!needle) return 0;
  const lower = label.toLowerCase();
  if (lower.startsWith(needle)) return 0;
  return lower.split(/[\s-]+/).some((word) => word.startsWith(needle)) ? 1 : -1;
}

/**
 * Replaces the @query with @label, followed by a space unless the text already has whitespace there. Returns where the
 * caret goes next, which is just after that space.
 */
export function insertMention(text: string, query: MentionQuery, caret: number, label: string): { text: string; caret: number } {
  const token = `@${label}`;
  const end = Math.max(query.start, Math.min(caret, text.length));
  const after = text.slice(end);
  const space = /^\s/.test(after) ? "" : " ";
  return { text: `${text.slice(0, query.start)}${token}${space}${after}`, caret: query.start + token.length + 1 };
}

/**
 * The member IDs picked from the list whose @name is still in the text. A name deleted after picking, or typed by
 * hand, is not a mention. Each ID is listed once.
 */
export function mentionedUserIds(text: string, picked: { userId: string; label: string }[]): string[] {
  const ids: string[] = [];
  for (const item of picked) {
    if (ids.includes(item.userId)) continue;
    if (new RegExp(`@${escapeRegExp(item.label)}${nameEnd}`, "iu").test(text)) ids.push(item.userId);
  }
  return ids;
}

/** Splits a message into plain and @name segments, so the people it names can be highlighted. Longer names win. */
export function splitMentions(text: string, labels: string[]): TextSegment[] {
  const names = [...new Set(labels.map((label) => label.trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (names.length === 0) return [{ text, mention: false }];
  const pattern = new RegExp(`@(?:${names.map(escapeRegExp).join("|")})${nameEnd}`, "giu");
  const segments: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > last) segments.push({ text: text.slice(last, start), mention: false });
    segments.push({ text: match[0], mention: true });
    last = start + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), mention: false });
  return segments.length > 0 ? segments : [{ text, mention: false }];
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
