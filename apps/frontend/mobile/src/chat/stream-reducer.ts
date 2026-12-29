import { applyChatEventToSections, type AnswerSection, type ChatEvent } from "@pluto/shared/contract";
import type { ChatMessage } from "./types";

// Same rules as the web's applyEvent: sections follow the shared reducer, and `done` decides the message status.
export function applyStreamEvent(message: ChatMessage, event: ChatEvent): ChatMessage {
  if (event.type === "done") {
    const failed = message.sections.some((section) => section.status === "error");
    return { ...message, status: failed ? "error" : "complete" };
  }
  return { ...message, sections: applyChatEventToSections(message.sections, event) };
}

export function stopMessage(message: ChatMessage): ChatMessage {
  return { ...message, status: "stopped", sections: message.sections.map(settleSection("stopped")) };
}

export function failMessage(message: ChatMessage, notice: string): ChatMessage {
  return { ...message, status: "error", notice, sections: message.sections.map(settleSection("error")) };
}

function settleSection(status: "stopped" | "error") {
  return (section: AnswerSection): AnswerSection => (section.status === "loading" ? { ...section, status } : section);
}
