import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoomMessage, initialsFor, roomMessageKind } from "../apps/frontend/web/src/components/room-message";

type MessageProps = Parameters<typeof RoomMessage>[0];

function render(overrides: Partial<MessageProps> = {}) {
  const props: MessageProps = { kind: "member", name: "Priya Sharma", includeWeb: false, text: "Hello group", ...overrides };
  return renderToStaticMarkup(createElement(RoomMessage, props));
}

describe("roomMessageKind", () => {
  it("labels Medeula's answers as Medeula", () => {
    expect(roomMessageKind({ role: "assistant", senderId: "medeula" }, "viewer-1")).toBe("medeula");
  });

  it("labels a user message as mine only when its sender is this viewer", () => {
    expect(roomMessageKind({ role: "user", senderId: "viewer-1" }, "viewer-1")).toBe("mine");
    expect(roomMessageKind({ role: "user", senderId: "member-2" }, "viewer-1")).toBe("member");
  });

  it("labels a message this browser just sent as mine before the server has answered", () => {
    expect(roomMessageKind({ role: "user" }, null)).toBe("mine");
  });

  it("keeps other members on the left while the viewer ID is still unknown", () => {
    expect(roomMessageKind({ role: "user", senderId: "member-2" }, null)).toBe("member");
  });
});

describe("initialsFor", () => {
  it("uses the first letter of the first and last names", () => {
    expect(initialsFor("Priya Sharma")).toBe("PS");
    expect(initialsFor("  ana   maria lopez ")).toBe("AL");
  });

  it("uses one letter for a single name and a placeholder for an empty name", () => {
    expect(initialsFor("priya")).toBe("P");
    expect(initialsFor("   ")).toBe("?");
  });

  it("keeps whole characters for names that start with an accented letter", () => {
    expect(initialsFor("Élodie Ng")).toBe("ÉN");
  });
});

describe("RoomMessage", () => {
  it("puts the viewer's own messages on the right, labelled YOU, with no avatar", () => {
    const html = render({ kind: "mine", name: "Biswa", includeWeb: true, text: "My question" });

    expect(html).toContain('class="room-message room-message-mine"');
    expect(html).not.toContain("room-avatar");
    expect(html).toContain("YOU");
    expect(html).not.toContain("Books + web");
    expect(html).not.toContain(">Books<");
    expect(html).toContain("My question");
  });

  it("shows another member's message on the left with their initials and name", () => {
    const html = render({ kind: "member", name: "Priya Sharma", includeWeb: false, text: "Shared a note" });

    expect(html).toContain('class="room-message room-message-member"');
    expect(html).toContain('class="room-avatar" aria-hidden="true">PS</span>');
    expect(html).toContain("PRIYA SHARMA");
    expect(html).toContain(">Books<");
  });

  it("uses the member's picture when there is one, without sending a referrer", () => {
    const picture = "https://lh3.googleusercontent.com/a/priya=s96-c";
    const html = render({ kind: "member", name: "Priya", picture });

    expect(html).toContain(`<img src="${picture}" alt=""`);
    expect(html).toMatch(/referrerPolicy="no-referrer"/);
    expect(html).not.toContain(">P</span>");
  });

  it("escapes the message text", () => {
    const html = render({ text: "<img src=x onerror=alert(1)>" });

    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("<img src=x");
  });

  it("highlights the @name of each member the message mentions", () => {
    const html = render({ kind: "member", name: "Ravi Kumar", text: "Hi @Priya Shah, see this", mentionLabels: ["Priya Shah"] });

    expect(html).toContain('<span class="mention-highlight">@Priya Shah</span>');
    expect(html).toContain("<span>Hi </span>");
  });

  it("highlights a mention in the viewer's own message too", () => {
    const html = render({ kind: "mine", text: "Thanks @Ravi Kumar", mentionLabels: ["Ravi Kumar"] });

    expect(html).toContain('<span class="mention-highlight">@Ravi Kumar</span>');
  });

  it("leaves an @name plain when the message does not mention that member", () => {
    const html = render({ text: "Hi @Priya Shah" });

    expect(html).not.toContain("mention-highlight");
    expect(html).toContain("Hi @Priya Shah");
  });
});
