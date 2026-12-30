import { toLocalMessage } from "@pluto/shared/chats-api";
import type { RoomRealtimeEvent } from "@pluto/shared/contract";
import type { Message } from "@pluto/shared/history";

/*
 * A group's messages arrive three ways: live events, the server's list, and the answer this phone is streaming. They can
 * overlap in any order, so each message keeps its newest copy.
 */

const sameContent = (a: Message, b: Message) => a === b || JSON.stringify(a) === JSON.stringify(b);
const byId = (messages: Message[]) => new Map(messages.map((message) => [message.id, message]));

// The server stores an empty answer first and fills it in at the end, and stamps every calculator change.
function isOlder(copy: Message, current: Message): boolean {
  if (copy.status === "loading") return current.status !== "loading" || (current.sections.length > 0 && copy.sections.length === 0);
  return (copy.calc?.updatedAt ?? 0) < (current.calc?.updatedAt ?? 0);
}

// `streamingId` is the answer this phone is reading. Its text comes from the stream alone: the server's copies run ahead
// or behind, so mixing them would repeat or skip words.
function newest(current: Message | undefined, copy: Message, streamingId: string | null): Message {
  if (!current) return copy;
  if (current.id !== streamingId && !isOlder(copy, current)) return sameContent(copy, current) ? current : copy;
  return current.seq ? current : { ...current, seq: copy.seq };
}

// The server's order. A message it has not stored stays right after the one it followed.
function inOrder(messages: Message[]): Message[] {
  let last = "";
  return messages
    .map((message) => ({ message, key: (last = message.seq ?? last) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map((item) => item.message);
}

const unchanged = (next: Message[], before: Message[]) => next.length === before.length && next.every((message, index) => message === before[index]);

export function addMessage(messages: Message[], message: Message, streamingId: string | null): Message[] {
  const known = messages.some((item) => item.id === message.id);
  const next = known ? messages.map((item) => (item.id === message.id ? newest(item, message, streamingId) : item)) : [...messages, message];
  const sorted = inOrder(next);
  return unchanged(sorted, messages) ? messages : sorted;
}

/*
 * Replaces the list with the server's newest messages. What the server no longer lists was deleted, except messages that
 * arrived live after the request started (`recent`) and those not sent yet.
 */
export function mergePage(messages: Message[], page: Message[], recent: ReadonlySet<string>, streamingId: string | null): Message[] {
  const listed = byId(page);
  const kept = messages.flatMap((message) => {
    const copy = listed.get(message.id);
    if (copy) return [newest(message, copy, streamingId)];
    return !message.seq || recent.has(message.id) || message.id === streamingId ? [message] : [];
  });
  const known = byId(kept);
  const next = inOrder([...kept, ...page.filter((message) => !known.has(message.id))]);
  return unchanged(next, messages) ? messages : next;
}

/*
 * The chat store loads a group by itself when it opens. That list can land after live events, so anything it turned back
 * is restored. `before` is the list as last seen here, `live` the messages this phone heard about since connecting, and
 * `settled` those the server has given in full, so a copy that is still loading must be old.
 */
export function restoreNewer(before: Message[], after: Message[], live: ReadonlySet<string>, settled: ReadonlySet<string>): Message[] {
  const previous = byId(before);
  const present = byId(after);
  const next = after.map((message) => {
    const known = live.has(message.id) || settled.has(message.id) ? previous.get(message.id) : undefined;
    return known && known !== message && isOlder(message, known) ? newest(known, message, null) : message;
  });
  const lost = before.filter((message) => live.has(message.id) && !present.has(message.id));
  return !lost.length && unchanged(next, after) ? after : inOrder([...next, ...lost]);
}

export type BotDone = Extract<RoomRealtimeEvent, { type: "bot.done" }>;
export type MessageEvent = Exclude<RoomRealtimeEvent, { type: "members.changed" | "case.deleted" }>;

// Ends the answers whose end came before the answer itself. Each ending is used once.
export function applyEndings(messages: Message[], endings: Map<string, BotDone>, streamingId: string | null): Message[] {
  if (!endings.size) return messages;
  return messages.reduce((list, { id }) => {
    const ending = endings.get(id);
    if (!ending) return list;
    endings.delete(id);
    return applyRoomEvent(list, ending, streamingId);
  }, messages);
}

export function applyRoomEvent(messages: Message[], event: MessageEvent, streamingId: string | null): Message[] {
  if (event.type === "message.created") return addMessage(messages, toLocalMessage(event.message), streamingId);
  const id = event.type === "message.updated" ? event.message.id : event.messageId;
  const current = messages.find((message) => message.id === id);
  if (!current) return messages;
  if (event.type === "message.updated") return addMessage(messages, toLocalMessage(event.message), streamingId);
  if (event.type === "message.deleted") return messages.filter((message) => message !== current);
  if (id === streamingId) return messages;
  const sections = event.sections.length ? event.sections : current.sections;
  if (event.type === "bot.delta") {
    // One sent before the end can arrive after it.
    if (current.status !== "loading") return messages;
    return messages.map((message) => (message === current ? { ...current, sections } : message));
  }
  return messages.map((message) => (message === current ? { ...current, sections, status: event.status } : message));
}
