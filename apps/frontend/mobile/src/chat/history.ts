import { answerHistoryTurn, type ChatRequest } from "@pluto/shared/contract";
import type { ChatMessage } from "./types";

const HISTORY_TURN_LIMIT = 6;
const HISTORY_BYTE_LIMIT = 50_000;

// Ports the web's requestHistory: the last three questions with their answers, capped by turn count and UTF-8 bytes.
export function requestHistory(messages: ChatMessage[]): ChatRequest["history"] {
  const visible = messages.filter((message) => !message.isCaseReference);
  const userIndexes = visible.flatMap((message, index) => (message.role === "user" ? [index] : []));
  const start = userIndexes.slice(-3)[0];
  if (start === undefined) return [];
  const turns = visible.slice(start).flatMap((message): ChatRequest["history"] => {
    if (message.role === "user") return [{ role: "user", content: message.text.slice(0, 2000), includeWeb: message.includeWeb }];
    const turn = answerHistoryTurn(message.sections, message.status);
    return turn ? [turn] : [];
  }).slice(-HISTORY_TURN_LIMIT);
  while (turns[0]?.role === "assistant" || utf8ByteLength(JSON.stringify(turns)) > HISTORY_BYTE_LIMIT) turns.shift();
  return turns;
}

// Counts bytes without TextEncoder, so the count does not depend on the runtime's globals.
export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}
