import { describe, expect, it } from "vitest";
import type { RoomMember } from "@pluto/shared/contract";
import { groupMessageKind, initialsFor, mentionLabels } from "../src/groups/group-names";
import { canRemoveMember } from "../src/groups/room-roster";

const member = (userId: string, displayName: string, role: "owner" | "member" = "member"): RoomMember => ({ userId, displayName, role, joinedAt: 1 });

describe("group names", () => {
  it("tells this person's messages, other members' and Medeula's apart", () => {
    expect(groupMessageKind({ role: "assistant", senderId: "medeula" }, "me")).toBe("medeula");
    expect(groupMessageKind({ role: "user", senderId: "me" }, "me")).toBe("mine");
    expect(groupMessageKind({ role: "user" }, null)).toBe("mine");
    expect(groupMessageKind({ role: "user", senderId: "other" }, null)).toBe("member");
  });

  it.each([["Asha Menon", "AM"], ["asha", "A"], ["  Dr Asha  Menon ", "DM"], ["", "?"]])("shortens %j to %s", (name, initials) => expect(initialsFor(name)).toBe(initials));

  it("highlights current members only, by their current name", () => {
    expect(mentionLabels(["a", "gone"], [member("a", "Asha Menon")])).toEqual(["Asha Menon"]);
    expect(mentionLabels(undefined, [])).toEqual([]);
  });

  it("lets only the owner remove, and never the owner", () => {
    expect(canRemoveMember(true, member("a", "A"))).toBe(true);
    expect(canRemoveMember(true, member("a", "A", "owner"))).toBe(false);
    expect(canRemoveMember(false, member("a", "A"))).toBe(false);
  });
});
