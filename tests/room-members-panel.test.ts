import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RoomMembersPanel, canRemoveMember } from "../apps/frontend/web/src/components/room-members-panel";

type PanelProps = Parameters<typeof RoomMembersPanel>[0];

const owner = { userId: "user-owner-0001", displayName: "Owner", role: "owner" as const, joinedAt: 1 };
const bob = { userId: "user-bob-0001", displayName: "Bob", role: "member" as const, joinedAt: 2 };
const removedCarol = { userId: "user-carol-0001", displayName: "Carol", blockedAt: 5 };

function render(overrides: Partial<PanelProps> = {}) {
  const props: PanelProps = {
    members: [owner, bob],
    removed: [],
    viewerIsOwner: true,
    busyUserId: null,
    notice: "",
    error: "",
    onRemove: () => undefined,
    onUnblock: () => undefined,
    onLeave: () => undefined,
    ...overrides
  };
  return renderToStaticMarkup(createElement(RoomMembersPanel, props));
}

describe("canRemoveMember", () => {
  it("lets only the owner remove other members, never the owner's own entry", () => {
    expect(canRemoveMember(true, bob)).toBe(true);
    expect(canRemoveMember(true, owner)).toBe(false);
    expect(canRemoveMember(false, bob)).toBe(false);
  });
});

describe("RoomMembersPanel", () => {
  it("shows Remove to the owner for other members only", () => {
    const html = render();

    expect(html).toContain('aria-label="Remove Bob from this study group"');
    expect(html).not.toContain("Remove Owner");
  });

  it("hides every removal control from members", () => {
    const html = render({ viewerIsOwner: false, removed: [removedCarol] });

    expect(html).not.toContain("Remove Bob");
    expect(html).not.toContain("Unblock");
    expect(html).not.toContain('aria-label="Removed members"');
  });

  it("lists removed members with Unblock for the owner", () => {
    const html = render({ removed: [removedCarol] });

    expect(html).toContain('aria-label="Removed members"');
    expect(html).toContain('aria-label="Unblock Carol so they can join again"');
  });

  it("disables every action while one is in flight", () => {
    const html = render({ busyUserId: "user-bob-0001" });

    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Remove Bob/);
  });

  it("announces the status and errors in live regions", () => {
    const html = render({ notice: "Removed Bob.", error: "Could not remove this member. Please retry." });

    expect(html).toContain('role="status">Removed Bob.<');
    expect(html).toContain('role="alert">Could not remove this member. Please retry.<');
  });

  it("always offers Leave group, including to members", () => {
    expect(render({ viewerIsOwner: false })).toContain("Leave group");
  });
});
