import type { AnswerSection, CloudMessage } from "@pluto/shared/contract";
import { GENERIC_FAILURE } from "./errors";
import type { ChatMessage } from "./types";

export function createUserMessage(id: string, text: string, includeWeb: boolean): ChatMessage {
  return { id, role: "user", text, includeWeb, sections: [], status: "complete", isCaseReference: false };
}

export function createAnswerMessage(id: string, includeWeb: boolean): ChatMessage {
  return { id, role: "assistant", text: "", includeWeb, sections: [], status: "loading", isCaseReference: false };
}

// A reload can find a message still marked loading from an interrupted answer. It is shown as stopped, as the web does.
// A failed answer that kept no text gets the generic notice, since the server does not store the failure reason.
export function toChatMessage(message: CloudMessage): ChatMessage {
  const failedEmpty = message.status === "error" && message.sections.length === 0;
  return {
    id: message.id,
    role: message.role,
    text: message.text,
    includeWeb: message.includeWeb,
    sections: message.sections.map((section): AnswerSection => (section.status === "loading" ? { ...section, status: "stopped" } : section)),
    status: message.status === "loading" ? "stopped" : message.status,
    notice: failedEmpty ? GENERIC_FAILURE : undefined,
    feedback: message.feedback,
    isCaseReference: message.caseReference !== undefined
  };
}

export function updateMessageById(messages: ChatMessage[], id: string, update: (message: ChatMessage) => ChatMessage): ChatMessage[] {
  return messages.map((message) => (message.id === id ? update(message) : message));
}

// Older pages arrive before the messages already shown. Anything already shown is kept once.
export function mergeOlderMessages(current: ChatMessage[], older: ChatMessage[]): ChatMessage[] {
  const known = new Set(current.map((message) => message.id));
  return [...older.filter((message) => !known.has(message.id)), ...current];
}

export function answerText(message: ChatMessage): string {
  return message.sections.map((section) => section.text.trim()).filter(Boolean).join("\n\n");
}
