/**
 * Calculators opened inside a chat. Each sits in the conversation after the message that was last when it was opened,
 * keeps its inputs, and counts as done once it produces a result. Kept per conversation in this browser.
 */
export type CalcItem = { id: string; toolId: string; state: Record<string, string>; afterId: string | null; at: number; result: string | null };
export type CalcHistory = Record<string, CalcItem[]>;

const storageKey = "medeula.chatCalculators.v1";
const maxPerConversation = 50;

export function loadCalcHistory(): CalcHistory {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as CalcHistory : {};
  } catch { return {}; }
}

export function saveCalcHistory(history: CalcHistory) {
  try { localStorage.setItem(storageKey, JSON.stringify(history)); } catch { /* storage full or blocked: keep it in memory only */ }
}

export function addCalcItem(history: CalcHistory, key: string, item: Omit<CalcItem, "state" | "result"> & { state?: Record<string, string> }): CalcHistory {
  const list = [...(history[key] ?? []), { ...item, state: item.state ?? {}, result: null }];
  return { ...history, [key]: list.slice(-maxPerConversation) };
}

export function updateCalcItem(history: CalcHistory, key: string, id: string, patch: Pick<CalcItem, "state" | "result">): CalcHistory {
  const list = history[key];
  if (!list?.some((i) => i.id === id)) return history;
  return { ...history, [key]: list.map((i) => i.id === id ? { ...i, ...patch } : i) };
}

export function removeCalcItem(history: CalcHistory, key: string, id: string): CalcHistory {
  const list = history[key];
  if (!list) return history;
  return { ...history, [key]: list.filter((i) => i.id !== id) };
}

/** A new conversation gets its id on the first message: carry its calculators over. */
export function moveCalcItems(history: CalcHistory, from: string, to: string): CalcHistory {
  if (!history[from]?.length) return history;
  const { [from]: moved, ...rest } = history;
  return { ...rest, [to]: [...(rest[to] ?? []), ...moved].slice(-maxPerConversation) };
}
