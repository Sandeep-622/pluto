import { describe, expect, it } from "vitest";
import { makeValues } from "@pluto/shared/calculators/values";
import { datePartOrder, datePartsOf, dateValueOf, emptyDate, isPartFull } from "../src/tools/date-value";

describe("date field", () => {
  it("gives the web date input's format", () => {
    expect(dateValueOf({ day: "4", month: "6", year: "2026" })).toBe("2026-06-04");
    expect(dateValueOf({ day: "29", month: "02", year: "2024" })).toBe("2024-02-29");
  });

  it("gives nothing for unfinished or impossible dates", () => {
    for (const parts of [emptyDate, { day: "4", month: "6", year: "26" }, { day: "31", month: "4", year: "2026" }, { day: "29", month: "2", year: "2026" }, { day: "0", month: "1", year: "2026" }, { day: "1", month: "13", year: "2026" }, { day: "1", month: "1", year: "0000" }]) {
      expect(dateValueOf(parts)).toBe("");
    }
  });

  it("reads a saved value back", () => {
    expect(datePartsOf("2026-06-04")).toEqual({ day: "04", month: "06", year: "2026" });
    expect(datePartsOf("")).toEqual(emptyDate);
    expect(datePartsOf("04/06/2026")).toEqual(emptyDate);
  });

  it("is understood by the calculators", () => {
    const values = makeValues([{ type: "date", key: "date", label: "Date" }], { date: dateValueOf({ day: "4", month: "6", year: "2026" }) });
    expect(values.d("date")).toBe(new Date(2026, 5, 4).getTime());
  });

  it("follows the phone's order", () => {
    expect(datePartOrder("en-IN")).toEqual(["day", "month", "year"]);
    expect(datePartOrder("en-US")).toEqual(["month", "day", "year"]);
    expect(datePartOrder("sv-SE")).toEqual(["year", "month", "day"]);
  });

  it("moves on once a part cannot take another digit", () => {
    expect([isPartFull("day", "3"), isPartFull("day", "4"), isPartFull("month", "1"), isPartFull("month", "2"), isPartFull("year", "202"), isPartFull("year", "2026")]).toEqual([false, true, false, true, false, true]);
  });
});
