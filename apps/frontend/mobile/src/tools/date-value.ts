export type DatePart = "day" | "month" | "year";
export type DateParts = Record<DatePart, string>;

export const partLength: Record<DatePart, number> = { day: 2, month: 2, year: 4 };
export const emptyDate: DateParts = { day: "", month: "", year: "" };

// Same value as the web's date input: "YYYY-MM-DD", or "" until the date is complete and real.
export function dateValueOf({ day, month, year }: DateParts): string {
  if (!day || !month || year.length !== partLength.year) return "";
  const [y, m, d] = [Number(year), Number(month), Number(day)];
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  if (y < 1 || date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "";
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

export function datePartsOf(value: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? { year: match[1], month: match[2], day: match[3] } : emptyDate;
}

// True once no further digit can belong to this part, so typing can move on to the next one.
export function isPartFull(part: DatePart, digits: string): boolean {
  if (digits.length >= partLength[part]) return true;
  return (part === "day" && Number(digits) > 3) || (part === "month" && Number(digits) > 1);
}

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
