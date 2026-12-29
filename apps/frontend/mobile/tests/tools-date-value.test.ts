import { describe, expect, it } from "vitest";
import { makeValues } from "@pluto/shared/calculators/values";
import { dateHint, datePartOrder, dateTextOf, dateValueOf, formatDateText } from "../src/tools/date-value";

const india = datePartOrder("en-IN");
const america = datePartOrder("en-US");

// What the box shows after each key, as the phone reports it.
function typeKeys(keys: string, order = india): string {
  return [...keys].reduce((text, key) => formatDateText(text + key, text, order), "");
}

describe("date value", () => {
  it("has the web date input's format", () => {
    expect(dateValueOf("04/06/2026", india)).toBe("2026-06-04");
    expect(dateValueOf("4/6/2026", india)).toBe("2026-06-04");
    expect(dateValueOf("06/04/2026", america)).toBe("2026-06-04");
    expect(dateValueOf("29/02/2024", india)).toBe("2024-02-29");
  });

  it.each(["", "04", "04/06/", "04/06/26", "31/04/2026", "29/02/2026", "00/01/2026", "01/13/2026", "01/01/0000", "04/06/20261"])("is empty for %j", (text) => {
    expect(dateValueOf(text, india)).toBe("");
  });

  it("reads a saved value back", () => {
    expect(dateTextOf("2026-06-04", india)).toBe("04/06/2026");
    expect(dateTextOf("2026-06-04", america)).toBe("06/04/2026");
    expect(dateTextOf("", india)).toBe("");
  });

  it("is understood by the calculators", () => {
    const values = makeValues([{ type: "date", key: "date", label: "Date" }], { date: dateValueOf("04/06/2026", india) });
    expect(values.d("date")).toBe(new Date(2026, 5, 4).getTime());
  });

  it("follows the phone's order", () => {
    expect(dateHint(india)).toBe("dd/mm/yyyy");
    expect(dateHint(america)).toBe("mm/dd/yyyy");
    expect(dateHint(datePartOrder("sv-SE"))).toBe("yyyy/mm/dd");
  });
});

describe("date typing", () => {
  it.each([["01092026", "01/09/2026"], ["492026", "04/09/2026"], ["1/9/2026", "01/09/2026"], ["010920267", "01/09/2026"], ["12", "12/"], ["1", "1"], ["/", ""]])("turns the keys %j into %j", (keys, text) => {
    expect(typeKeys(keys)).toBe(text);
  });

  it("types month first where the phone does", () => expect(typeKeys("9152026", america)).toBe("09/15/2026"));

  it.each(["01092026", "01/09/2026", "1-9-2026", "2026-09-01"])("accepts %j pasted in one go", (text) => {
    expect(dateValueOf(formatDateText(text, "", india), india)).toBe("2026-09-01");
  });

  it("keeps up when keys arrive before the slashes are drawn", () => {
    const keys = "01092026";
    const shown = [...keys].reduce((text, _key, index) => formatDateText(keys.slice(0, index + 1), text, india), "");
    expect(shown).toBe("01/09/2026");
  });

  it("lets the slashes be deleted", () => {
    expect(formatDateText("01", "01/", india)).toBe("01");
    expect(formatDateText("01/0", "01/09", india)).toBe("01/0");
  });

  it("corrects one part without moving the others", () => {
    expect(formatDateText("3/09/2026", "31/09/2026", india)).toBe("3/09/2026");
    expect(formatDateText("30/09/2026", "3/09/2026", india)).toBe("30/09/2026");
    expect(formatDateText("012/09/2026", "01/09/2026", india)).toBe("01/09/2026");
  });
});
