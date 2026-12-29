import type { ChatEvent } from "@pluto/shared/contract";
import { describe, expect, it } from "vitest";
import { createAnswerMessage, createUserMessage } from "../src/chat/messages";
import { applyStreamEvent, failMessage, stopMessage } from "../src/chat/stream-reducer";
import type { ChatMessage } from "../src/chat/types";

const sha = "a".repeat(64);

function answer(): ChatMessage {
  return createAnswerMessage("answer-1", true);
}

function apply(message: ChatMessage, events: ChatEvent[]): ChatMessage {
  return events.reduce(applyStreamEvent, message);
}

describe("applyStreamEvent", () => {
  it("creates a loading section on start and appends deltas to it", () => {
    const message = apply(answer(), [
      { type: "start", section: "combined" },
      { type: "delta", section: "combined", text: "Metformin " },
      { type: "delta", section: "combined", text: "is first line." }
    ]);

    expect(message.status).toBe("loading");
    expect(message.sections).toEqual([
      { kind: "combined", text: "Metformin is first line.", sources: [], status: "loading" }
    ]);
  });

  it("replaces the sources of a section and keeps its images", () => {
    const sources = [{ kind: "books" as const, id: "B1", title: "Guide", physicalPage: 12, sourceSha256: sha }];
    const message = apply(answer(), [
      { type: "start", section: "books" },
      { type: "sources", section: "books", sources },
      { type: "sources", section: "books", sources: [{ kind: "books", id: "B2", title: "Other" }] }
    ]);

    expect(message.sections[0]?.sources).toEqual([{ kind: "books", id: "B2", title: "Other" }]);
  });

  it("appends notices and marks a section complete on section-done", () => {
    const message = apply(answer(), [
      { type: "start", section: "web" },
      { type: "notice", section: "web", message: "Some pages were skipped." },
      { type: "notice", section: "web", message: "Images were unavailable." },
      { type: "section-done", section: "web" }
    ]);

    expect(message.sections[0]).toEqual({
      kind: "web",
      text: "",
      sources: [],
      status: "complete",
      notice: "Some pages were skipped.\nImages were unavailable."
    });
  });

  it("marks the section and message as error when a section fails", () => {
    const message = apply(answer(), [
      { type: "start", section: "combined" },
      { type: "delta", section: "combined", text: "Partial" },
      { type: "error", section: "combined", message: "The model timed out." },
      { type: "done" }
    ]);

    expect(message.status).toBe("error");
    expect(message.sections[0]?.status).toBe("error");
    expect(message.sections[0]?.notice).toBe("The model timed out.");
  });

  it("completes the message on done only when no section failed", () => {
    const message = apply(answer(), [
      { type: "start", section: "web" },
      { type: "section-done", section: "web" },
      { type: "done" }
    ]);

    expect(message.status).toBe("complete");
  });

  it("sorts web findings before books", () => {
    const message = apply(answer(), [
      { type: "start", section: "books" },
      { type: "start", section: "web" }
    ]);

    expect(message.sections.map((section) => section.kind)).toEqual(["web", "books"]);
  });
});

describe("stopMessage and failMessage", () => {
  it("stops loading sections and keeps finished ones", () => {
    const message = apply(answer(), [
      { type: "start", section: "web" },
      { type: "section-done", section: "web" },
      { type: "start", section: "books" }
    ]);

    const stopped = stopMessage(message);

    expect(stopped.status).toBe("stopped");
    expect(stopped.notice).toBeUndefined();
    expect(stopped.sections.map((section) => section.status)).toEqual(["complete", "stopped"]);
  });

  it("records one notice on the message and marks loading sections as error", () => {
    const message = apply(answer(), [{ type: "start", section: "combined" }]);

    const failed = failMessage(message, "The answer could not be completed. Please retry.");

    expect(failed.status).toBe("error");
    expect(failed.notice).toBe("The answer could not be completed. Please retry.");
    expect(failed.sections[0]?.status).toBe("error");
  });

  it("works on a user message that has no sections", () => {
    const user = createUserMessage("user-1", "What is sepsis?", false);

    expect(stopMessage(user).sections).toEqual([]);
    expect(failMessage(user, "Failed").notice).toBe("Failed");
  });
});
