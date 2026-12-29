import type { CalcItem } from "@pluto/shared/calculators/history";
import type { Message } from "@pluto/shared/history";

export type TimelineItem = { id: string; message: Message; calculator?: undefined } | { id: string; calculator: CalcItem; message?: undefined };

const isText = (value: unknown): value is string => typeof value === "string";

// Calculators are read back from the phone's storage unchecked.
function isCalculator(item: Partial<CalcItem> | null | undefined): item is CalcItem {
  return isText(item?.id) && isText(item.toolId) && (item.afterId === null || isText(item.afterId)) && (item.result === null || isText(item.result))
    && typeof item.state === "object" && item.state !== null && Object.values(item.state).every(isText);
}

// The web's order: calculators opened before the first message, then each message with the calculators opened after it,
// then calculators whose message is gone. Calculators saved in a broken form are left out.
export function buildTimeline(messages: Message[], saved: CalcItem[]): TimelineItem[] {
  const calculators = saved.filter(isCalculator);
  const asItem = (calculator: CalcItem): TimelineItem => ({ id: calculator.id, calculator });
  const after = (id: string | null) => calculators.filter((item) => item.afterId === id).map(asItem);
  const known = new Set(messages.map((message) => message.id));
  return [
    ...after(null),
    ...messages.flatMap((message): TimelineItem[] => [{ id: message.id, message }, ...after(message.id)]),
    ...calculators.filter((item) => item.afterId !== null && !known.has(item.afterId)).map(asItem)
  ];
}
