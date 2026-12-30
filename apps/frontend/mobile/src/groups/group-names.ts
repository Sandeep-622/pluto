import type { RoomMember } from "@pluto/shared/contract";
import type { Message } from "@pluto/shared/history";

export type GroupMessageKind = "mine" | "member" | "medeula";

export function groupMessageKind({ role, senderId }: Pick<Message, "role" | "senderId">, viewerId: string | null): GroupMessageKind {
  if (role === "assistant") return "medeula";
  // Without a sender it was just sent from this phone.
  return !senderId || senderId === viewerId ? "mine" : "member";
}

// The first letter of the first and last word.
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return letters.map((word) => Array.from(word)[0]).join("").toUpperCase() || "?";
}

// Current names by ID, so a renamed member is still highlighted. Someone who has left is not.
export function mentionLabels(mentions: string[] | undefined, members: RoomMember[]): string[] {
  return (mentions ?? []).flatMap((id) => members.find((member) => member.userId === id)?.displayName ?? []);
}
