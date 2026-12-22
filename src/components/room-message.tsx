"use client";

import { useState } from "react";
import { splitMentions } from "@/lib/mentions";

export type RoomMessageKind = "mine" | "member" | "medeula";

/** A study group message comes from this viewer, another member, or Medeula (the assistant). */
export function roomMessageKind(message: { role: "user" | "assistant"; senderId?: string }, viewerId: string | null): RoomMessageKind {
  if (message.role === "assistant") return "medeula";
  // A user message with no sender ID is one this browser just sent and has not heard back on yet.
  if (!message.senderId) return "mine";
  return viewerId !== null && message.senderId === viewerId ? "mine" : "member";
}

/** Initials for a member without a picture: first letter of the first and last word, or one letter for a single word. */
export function initialsFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "?";
  if (words.length === 1) return first.toUpperCase();
  const last = Array.from(words[words.length - 1])[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

export function RoomMessage({ kind, name, picture, includeWeb, text, mentionLabels = [] }: {
  kind: "mine" | "member";
  name: string;
  picture?: string;
  includeWeb: boolean;
  text: string;
  /** Display names of the members this message mentions. Each @name is highlighted in the text. */
  mentionLabels?: string[];
}) {
  const own = kind === "mine";
  return <div className={`room-message room-message-${kind}`}>
    {!own && <RoomAvatar name={name} picture={picture} />}
    <div className="room-message-body">
    {!own && <div className="room-message-sender">{name}</div>}
    <div className="room-message-bubble">
      <div className="user-label">{own ? "YOU" : name.toUpperCase()}<span>{includeWeb ? "Books + web" : "Book only"}</span></div>
      <p>{splitMentions(text, mentionLabels).map((segment, index) => segment.mention
        ? <span className="mention-highlight" key={index}>{segment.text}</span>
        : <span key={index}>{segment.text}</span>)}</p>
    </div>
    </div>
  </div>;
}

export function RoomAvatar({ name, picture }: { name: string; picture?: string }) {
  // The name is printed beside the avatar, so the picture is decorative. It falls back to initials if the image fails.
  const [failedPicture, setFailedPicture] = useState<string | null>(null);
  const showPicture = Boolean(picture) && picture !== failedPicture;
  return <span className="room-avatar" aria-hidden="true">
    {showPicture ? (
      // eslint-disable-next-line @next/next/no-img-element -- Remote profile pictures are rendered directly, as in answer.tsx.
      <img src={picture} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailedPicture(picture ?? null)} />
    ) : initialsFor(name)}
  </span>;
}
