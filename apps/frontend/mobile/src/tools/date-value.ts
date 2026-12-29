export type DatePart = "day" | "month" | "year";

const partLength: Record<DatePart, number> = { day: 2, month: 2, year: 4 };
const partHint: Record<DatePart, string> = { day: "dd", month: "mm", year: "yyyy" };

// The phone's own order, such as day first in India and month first in the United States.
export function datePartOrder(locale?: string): DatePart[] {
  const fallback: DatePart[] = ["day", "month", "year"];
  try {
    const order = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric" })
      .formatToParts(new Date(2026, 0, 31))
      .map((part) => part.type)
      .filter((type): type is DatePart => type === "day" || type === "month" || type === "year");
    return order.length === 3 ? order : fallback;
  } catch {
    return fallback;
  }
}

export function dateHint(order: DatePart[]): string {
  return order.map((part) => partHint[part]).join("/");
}

// Same value as the web's date input: "YYYY-MM-DD", or "" until the date is complete and real.
export function dateValueOf(text: string, order: DatePart[]): string {
  const typed = text.split("/");
  const [year, month, day] = (["year", "month", "day"] as const).map((part) => typed[order.indexOf(part)] ?? "");
  if (!day || !month || year.length !== partLength.year) return "";
  const [y, m, d] = [Number(year), Number(month), Number(day)];
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  if (y < 1 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "";
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function dateTextOf(value: string, order: DatePart[]): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "";
  const parts: Record<DatePart, string> = { year: match[1], month: match[2], day: match[3] };
  return order.map((part) => parts[part]).join("/");
}

// No further digit can belong to this part: "4" can only be the 4th, and "2" only February.
function isComplete(part: DatePart, digits: string): boolean {
  if (digits.length >= partLength[part]) return true;
  return (part === "day" && Number(digits) > 3) || (part === "month" && Number(digits) > 1);
}

function digitCount(text: string): number {
  return text.replace(/\D/g, "").length;
}

// Adds the slashes while a date is typed or pasted. Deleting never puts anything back.
export function formatDateText(text: string, previous: string, order: DatePart[]): string {
  const pasted = dateTextOf(text.trim(), order);
  if (pasted) return pasted;
  // Digits are counted, not characters: during fast typing the phone reports text that has no slashes yet.
  const added = digitCount(text) - digitCount(previous);
  if (added < 0 || (added === 0 && text.length <= previous.length)) return text.replace(/[^\d/]/g, "");

  const typed = text.replace(/^\D+/, "").split(/\D+/).slice(0, order.length);
  const parts: string[] = [];
  let extra = "";
  for (const [index, part] of order.entries()) {
    // Extra digits run on into the next part, unless that one is already filled in.
    const digits = typed[index] || extra;
    if (!digits) break;
    extra = digits.slice(partLength[part]);
    parts.push(digits.slice(0, partLength[part]));
  }
  const last = parts.length - 1;
  if (last < 0 || last === order.length - 1) return parts.join("/");
  const closed = /\D$/.test(text) || isComplete(order[last], parts[last]);
  if (!closed) return parts.join("/");
  parts[last] = parts[last].padStart(partLength[order[last]], "0");
  return `${parts.join("/")}/`;
}
