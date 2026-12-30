import { applyChatEventToSections, bookVisualSchema, type AnswerSection, type ChatEvent } from "./contract";
import type { Message } from "./history";

/** Applies one event of an answer stream. `done` decides the status of the whole message. */
export function applyEvent(message: Message, event: ChatEvent): Message {
  if (event.type === "done") return { ...message, status: message.sections.some((section) => section.status === "error") ? "error" : "complete" };
  return { ...message, sections: applyChatEventToSections(message.sections, event) };
}

/** A viewer's own calculator save keeps the card's revision, so the open card is not remounted while they type. */
export function keepOwnCalcRevision(current: Message, incoming: Message, viewerId: string | null): Message {
  if (!incoming.calc || !current.calc || incoming.calc.updatedBy !== viewerId) return incoming;
  return { ...incoming, calc: { ...incoming.calc, updatedAt: current.calc.updatedAt } };
}

export function mergeRoomMessages(existing: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) byId.set(item.id, item);
  const merged = [...byId.values()];
  merged.sort((a, b) => {
    if (a.seq && b.seq) return a.seq.localeCompare(b.seq);
    return 0;
  });
  return merged;
}

/** At most three visuals per answer. Book figures come first, then web images fill what is left. */
export function boundedVisualSections(sections: AnswerSection[]): AnswerSection[] {
  let remaining = 3;
  const books = sections.map((section) => {
    const visuals = (section.bookVisuals ?? []).flatMap((visual) => {
      const parsed = bookVisualSchema.safeParse(visual);
      return parsed.success ? [parsed.data] : [];
    }).slice(0, remaining);
    remaining -= visuals.length;
    return visuals;
  });
  return sections.map((section, index) => {
    const images = (section.images ?? []).slice(0, remaining);
    remaining -= images.length;
    return { ...section, bookVisuals: books[index], images };
  });
}
