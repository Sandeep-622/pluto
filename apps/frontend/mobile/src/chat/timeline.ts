import type { CalcItem } from "@pluto/shared/calculators/history";
import type { Message } from "@pluto/shared/history";

export type TimelineItem = { id: string; message: Message; calculator?: undefined } | { id: string; calculator: CalcItem; message?: undefined };

// The web's order: calculators opened before the first message, then each message with the calculators opened after it,
// then calculators whose message is gone.
export function buildTimeline(messages: Message[], calculators: CalcItem[]): TimelineItem[] {
  const asItem = (calculator: CalcItem): TimelineItem => ({ id: calculator.id, calculator });
  const after = (id: string | null) => calculators.filter((item) => item.afterId === id).map(asItem);
  const known = new Set(messages.map((message) => message.id));
  return [
    ...after(null),
    ...messages.flatMap((message): TimelineItem[] => [{ id: message.id, message }, ...after(message.id)]),
    ...calculators.filter((item) => item.afterId !== null && !known.has(item.afterId)).map(asItem)
  ];
}
