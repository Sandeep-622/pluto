import { describe, expect, it } from "vitest";
import * as registry from "@pluto/shared/calculators/registry";
import { createCatalog, matchParts } from "../src/tools/catalog-index";

const catalog = createCatalog(registry);
const ids = (tools: { id: string }[]) => tools.map((tool) => tool.id);

describe("tools catalog", () => {
  it("lists every tool in the web's order", () => {
    expect(catalog.count()).toBe(3612);
    expect(ids(catalog.list())).toEqual(ids(registry.sortByName(registry.TOOLS)));
    expect(ids(catalog.list({ kind: "score", specialty: "Cardiology" }))).toEqual(
      ids(registry.sortByName(registry.TOOLS.filter((tool) => tool.kind === "score" && tool.specialty === "Cardiology")))
    );
  });

  it.each(["", "  ", "bmi", "BMI", "wells dvt", "s", "score", "heart failure", "sjögren", "Sjogren", "cha₂ds₂", "cha2ds2", "m²", "(edd)", "zzzz"])("finds the same tools as the web for %j", (query) => {
    expect(ids(catalog.search(query))).toEqual(ids(registry.searchTools(query)));
    const pool = registry.TOOLS.filter((tool) => tool.kind === "calculator" && tool.specialty === "Nephrology");
    expect(ids(catalog.search(query, { kind: "calculator", specialty: "Nephrology" }))).toEqual(ids(registry.searchTools(query, pool)));
  });

  it("counts tools per department", () => {
    const scores = catalog.departments("score");
    expect(scores.reduce((sum, department) => sum + department.count, 0)).toBe(catalog.count({ kind: "score" }));
    expect(catalog.departments()).toHaveLength(registry.SPECIALTIES.length);
  });

  it("finds departments by alias", () => {
    expect(catalog.searchDepartments("eye").map((department) => department.name)).toEqual(["Ophthalmology"]);
    expect(catalog.searchDepartments("zzz")).toEqual([]);
  });

  it("finds a tool by id", () => {
    expect(catalog.find("bmi-bsa")?.number).toBe(1);
    expect(catalog.find("missing")).toBeUndefined();
  });
});

describe("matchParts", () => {
  it("marks every typed word, ignoring case and accents", () => {
    expect(matchParts("Wells Score for DVT", "dvt wells")).toEqual([
      { text: "Wells", match: true },
      { text: " Score for ", match: false },
      { text: "DVT", match: true }
    ]);
    expect(matchParts("Sjögren", "jog")[1]).toEqual({ text: "jög", match: true });
  });

  it("leaves the label whole without a match", () => {
    expect(matchParts("BMI", "")).toEqual([{ text: "BMI", match: false }]);
    expect(matchParts("BMI", "x")).toEqual([{ text: "BMI", match: false }]);
  });
});
