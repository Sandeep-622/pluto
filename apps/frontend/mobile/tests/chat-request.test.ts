import { chatRequestSchema, type AnswerSection, type ChatEvent } from "@pluto/shared/contract";
import { describe, expect, it } from "vitest";
import { createAnswerMessage, createUserMessage } from "../src/chat/messages";
import { requestHistory, utf8ByteLength } from "../src/chat/history";
import { buildChatRequest } from "../src/chat/request";
import { applyStreamEvent } from "../src/chat/stream-reducer";
import type { ChatMessage } from "../src/chat/types";

const ids = {
  userMessageId: "user-message-0001",
  messageId: "answer-message-0001",
  conversationId: "conversation-0001",
  sessionId: "session-0001"
};

function completedAnswer(id: string, text: string, includeWeb: boolean): ChatMessage {
  const sections: AnswerSection[] = [{
    kind: includeWeb ? "combined" : "books",
    text,
    sources: [{ kind: "books", id: "B1", title: "Guide" }],
    status: "complete"
  }];
  return { ...createAnswerMessage(id, includeWeb), sections, status: "complete" };
}

describe("buildChatRequest", () => {
  it("sends only the keys the chat endpoint accepts, with combined answers", () => {
    const body = buildChatRequest({
      question: "  Dose of enoxaparin?  ",
      includeWeb: true,
      history: [],
      ...ids
    });

    expect(Object.keys(body).sort()).toEqual([
      "answerFormat", "conversationId", "history", "includeWeb", "messageId", "question", "sessionId", "userMessageId"
    ]);
    expect(body.question).toBe("Dose of enoxaparin?");
    expect(body.answerFormat).toBe("combined");
  });

  it("keeps the largest allowed request under 64 KiB", () => {
    const messages: ChatMessage[] = [];
    for (let index = 0; index < 3; index++) {
      messages.push(createUserMessage(`user-${index}`, "\u00e9".repeat(2000), true));
      messages.push(completedAnswer(`answer-${index}`, "\u{1F600}".repeat(2000), true));
    }
    const body = buildChatRequest({
      question: "\u4e2d".repeat(2000),
      includeWeb: true,
      history: requestHistory(messages),
      ...ids
    });

    expect(chatRequestSchema.safeParse(body).success).toBe(true);
    expect(utf8ByteLength(JSON.stringify(body))).toBeLessThan(64 * 1024);
  });

  it("rejects a question over 2000 characters", () => {
    expect(() => buildChatRequest({ question: "a".repeat(2001), includeWeb: true, history: [], ...ids })).toThrow();
  });
});

describe("requestHistory", () => {
  it("returns nothing before the first question", () => {
    expect(requestHistory([])).toEqual([]);
  });

  it("keeps the last three questions with their completed answers", () => {
    const messages: ChatMessage[] = [];
    for (let index = 1; index <= 4; index++) {
      messages.push(createUserMessage(`user-${index}`, `Question ${index}`, true));
      messages.push(completedAnswer(`answer-${index}`, `Answer ${index}`, true));
    }

    const history = requestHistory(messages);

    expect(history.map((turn) => turn.content)).toEqual([
      "Question 2", "Answer 2", "Question 3", "Answer 3", "Question 4", "Answer 4"
    ]);
    expect(history.at(-1)).toEqual({ role: "assistant", content: "Answer 4", includeWeb: true });
  });

  it("skips answers that were stopped or have no sources", () => {
    const stopped: ChatMessage = { ...completedAnswer("answer-x", "Partial", true), status: "stopped" };
    const noSources: ChatMessage = {
      ...createAnswerMessage("answer-y", true),
      sections: [{ kind: "combined", text: "No sources", sources: [], status: "complete" }],
      status: "complete"
    };
    const messages = [createUserMessage("user-1", "Q", true), stopped, noSources];

    expect(requestHistory(messages)).toEqual([{ role: "user", content: "Q", includeWeb: true }]);
  });

  it("drops case analysis messages", () => {
    const caseNote: ChatMessage = { ...createUserMessage("case-1", "Case analysis", true), isCaseReference: true };
    const messages = [caseNote, createUserMessage("user-1", "Q", false)];

    expect(requestHistory(messages)).toEqual([{ role: "user", content: "Q", includeWeb: false }]);
  });

  it("trims to the 50,000 byte cap and never starts with an answer", () => {
    const messages: ChatMessage[] = [];
    for (let index = 0; index < 3; index++) {
      messages.push(createUserMessage(`user-${index}`, "\u4e2d".repeat(2000), true));
      messages.push(completedAnswer(`answer-${index}`, "\u4e2d".repeat(4000), true));
    }

    const history = requestHistory(messages);

    expect(utf8ByteLength(JSON.stringify(history))).toBeLessThanOrEqual(50_000);
    expect(history.map((turn) => turn.role)).toEqual(["user", "assistant", "user", "assistant"]);
  });
});

describe("utf8ByteLength", () => {
  it("counts one to four bytes per code point", () => {
    expect(utf8ByteLength("a")).toBe(1);
    expect(utf8ByteLength("\u00e9")).toBe(2);
    expect(utf8ByteLength("\u20ac")).toBe(3);
    expect(utf8ByteLength("\u{1F600}")).toBe(4);
  });

  it("matches TextEncoder for mixed text", () => {
    const sample = "Dose: 5 mg/kg \u00b1 \u20ac \u{1F600}\n\"quoted\"";
    expect(utf8ByteLength(sample)).toBe(new TextEncoder().encode(sample).length);
  });
});

describe("answers built from stream events", () => {
  it("become history once the stream is done", () => {
    const events: ChatEvent[] = [
      { type: "start", section: "combined" },
      { type: "delta", section: "combined", text: "Answer text" },
      { type: "sources", section: "combined", sources: [{ kind: "books", id: "B1", title: "Guide" }] },
      { type: "section-done", section: "combined" },
      { type: "done" }
    ];
    const finished = events.reduce(applyStreamEvent, createAnswerMessage("answer-z", true));

    expect(requestHistory([createUserMessage("user-z", "Q", true), finished])).toEqual([
      { role: "user", content: "Q", includeWeb: true },
      { role: "assistant", content: "Answer text", includeWeb: true }
    ]);
  });
});
