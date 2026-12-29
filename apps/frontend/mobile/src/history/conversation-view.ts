// Pure view models for history rows. No React Native or `@/` imports, so vitest can cover them.
import { updateConversationRequestSchema, type ConversationSummary } from "@pluto/shared/contract";
import { groupByRecency, type RecencySection } from "./conversation-list";
import { titleRule } from "./history-messages";

export type ConversationRow = {
  id: string;
  title: string;
  updatedAt: number;
  isGroup: boolean;
  canRename: boolean;
  subtitle: string;
};

export type HistorySection = RecencySection<ConversationRow>;

type TitleCheck = { ok: true; title: string } | { ok: false; message: string };

const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function isSameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function clockLabel(date: Date): string {
  const hours = date.getHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hour12}:${minutes} ${hours < 12 ? "AM" : "PM"}`;
}

// Clock time for today, otherwise the date. The year is shown only when it differs from this year.
function whenLabel(updatedAt: number, now: number): string {
  if (updatedAt <= 0) return "Date unknown";
  const when = new Date(updatedAt);
  const current = new Date(now);
  if (isSameLocalDay(when, current)) return clockLabel(when);
  const day = `${monthNames[when.getMonth()]} ${when.getDate()}`;
  return when.getFullYear() === current.getFullYear() ? day : `${day}, ${when.getFullYear()}`;
}

function memberLabel(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

export function toConversationRow(item: ConversationSummary, now: number): ConversationRow {
  const isGroup = item.type === "group";
  const when = whenLabel(item.updatedAt, now);
  return {
    id: item.id,
    title: item.title,
    updatedAt: item.updatedAt,
    isGroup,
    // Group titles are shared by every member, and the web offers no rename for groups, so only direct chats can be renamed.
    canRename: !isGroup,
    subtitle: isGroup ? `Study group · ${memberLabel(item.memberCount)} · ${when}` : when
  };
}

export function buildHistorySections(items: readonly ConversationSummary[], now: number): HistorySection[] {
  return groupByRecency(items.map((item) => toConversationRow(item, now)), now);
}

/** Same rule the API enforces: the trimmed title must be 1 to 100 characters. */
export function validateConversationTitle(input: string): TitleCheck {
  const parsed = updateConversationRequestSchema.safeParse({ title: input });
  return parsed.success ? { ok: true, title: parsed.data.title } : { ok: false, message: titleRule };
}
