// Pure helpers for the history list: date sections and optimistic list updates.
// No React Native or `@/` imports, so vitest can cover them.

type RecencyItem = { id: string; updatedAt: number };

type SectionKey = "today" | "yesterday" | "previous7" | "older";

export type RecencySection<T> = { key: SectionKey; title: string; data: T[] };

const sectionOrder: readonly SectionKey[] = ["today", "yesterday", "previous7", "older"];

const sectionTitles: Record<SectionKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  previous7: "Previous 7 days",
  older: "Older"
};

// Midnight at the start of the local calendar day that falls `daysBack` days before `now`.
function startOfLocalDay(now: number, daysBack: number): number {
  const day = new Date(now);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - daysBack).getTime();
}

// "Previous 7 days" reaches seven days back but skips today and yesterday, which have their own sections.
function sectionKeyFor(updatedAt: number, now: number): SectionKey {
  if (updatedAt >= startOfLocalDay(now, 0)) return "today";
  if (updatedAt >= startOfLocalDay(now, 1)) return "yesterday";
  if (updatedAt >= startOfLocalDay(now, 7)) return "previous7";
  return "older";
}

/** Groups items by when they were last updated, newest first. Empty sections are left out. */
export function groupByRecency<T extends RecencyItem>(items: readonly T[], now: number): RecencySection<T>[] {
  const buckets: Record<SectionKey, T[]> = { today: [], yesterday: [], previous7: [], older: [] };
  const newestFirst = [...items].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const item of newestFirst) buckets[sectionKeyFor(item.updatedAt, now)].push(item);
  return sectionOrder
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, title: sectionTitles[key], data: buckets[key] }));
}

/** Removes one item by id. Used for the optimistic delete. */
export function withoutItem<T extends RecencyItem>(items: readonly T[], id: string): T[] {
  return items.filter((item) => item.id !== id);
}

/** Puts back an item whose delete failed. Grouping sorts by recency, so the array position does not matter. */
export function restoreItem<T extends RecencyItem>(items: readonly T[], item: T): T[] {
  return [...withoutItem(items, item.id), item];
}

/** Applies a rename locally. Recency is left alone, as on the web, so the chat keeps its place until the next load. */
export function retitleItem<T extends RecencyItem & { title: string }>(items: readonly T[], id: string, title: string): T[] {
  return items.map((item) => (item.id === id ? { ...item, title } : item));
}
