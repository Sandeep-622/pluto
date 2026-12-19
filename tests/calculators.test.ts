import { describe, expect, it } from "vitest";
import { TOOLS as ALL_TOOLS, findTool, searchSpecialties, toolsIn, groupAlphabetically, searchTools } from "../src/lib/calculators/registry";
const TOOLS = toolsIn("Pediatrics");
import * as f from "../src/lib/calculators/formulas";
import { makeValues } from "../src/components/calculators/calculator-view";

const notSure = [16, 24, 34, 36, 56, 61, 64, 70, 76, 80, 81, 83, 84, 85, 87];

const run = (id: string, state: Record<string, string>) => {
  const tool = findTool(id)!;
  return tool.compute!(makeValues(tool.fields ?? [], state));
};

describe("pediatric calculator registry", () => {
  it("has exactly the 85 approved calculators with unique ids and numbers", () => {
    expect(TOOLS).toHaveLength(85);
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(85);
    const numbers = TOOLS.map((t) => t.number);
    expect(new Set(numbers).size).toBe(85);
    for (const n of notSure) expect(numbers).not.toContain(n);
    for (let n = 1; n <= 100; n++) if (!notSure.includes(n)) expect(numbers).toContain(n);
  });

  it("gives every tool either a working form or a criteria summary", () => {
    for (const t of TOOLS) expect(Boolean(t.compute) || Boolean(t.summary?.length)).toBe(true);
  });

  it("groups tools A–Z", () => {
    const letters = groupAlphabetically(TOOLS).map((g) => g.letter);
    expect(letters).toEqual([...letters].sort());
    expect(groupAlphabetically(TOOLS).flatMap((g) => g.tools)).toHaveLength(85);
  });

  it("searches names, purposes and keywords", () => {
    const ids = (q: string) => searchTools(q).map((t) => t.number);
    expect(ids("jaundice")).toEqual(expect.arrayContaining([45, 86]));
    expect(ids("APGAR")[0]).toBe(27);
    expect(ids("newborn")).toContain(27);
    expect(ids("strep throat")).toContain(11);
    expect(ids("fluids")).toContain(6);
    expect(ids("zzzz")).toEqual([]);
    expect(searchTools("", TOOLS)).toHaveLength(85);
  });
});

describe("formulas", () => {
  it("computes maintenance fluids with the 4-2-1 rule", () => {
    expect(f.maintenanceFluids(8).perHour).toBe(32);
    expect(f.maintenanceFluids(18).perHour).toBe(56);
    expect(f.maintenanceFluids(30)).toEqual({ perHour: 70, perDay: 1700 });
  });

  it("computes BMI, BSA, Schwartz and corrected values", () => {
    expect(f.round(f.bmi(20, 110))).toBe(16.5);
    expect(f.round(f.bsaMosteller(20, 110), 2)).toBe(0.78);
    expect(f.round(f.bedsideSchwartz(110, 0.5))).toBe(90.9);
    expect(f.correctedCalcium(8, 2)).toBeCloseTo(9.6);
    expect(f.correctedSodium(130, 600)).toBeCloseTo(142);
    expect(f.correctedSodium(130, 600, 1.6)).toBeCloseTo(138);
    expect(f.correctedSodium(130, 90)).toBe(130); // no correction at glucose <= 100
    expect(f.round(f.estimatedAverageGlucose(7), 0)).toBe(154);
  });

  it("matches the acetaminophen 150 treatment line", () => {
    expect(f.acetaminophenTreatmentLine(4)).toBe(150);
    expect(f.acetaminophenTreatmentLine(8)).toBe(75);
  });

  it("computes ETT size and oxygenation index", () => {
    expect(f.ettSize(4)).toEqual({ uncuffed: 5, cuffed: 4.5, depthUncuffed: 15, depthCuffed: 13.5 });
    expect(f.ettSize(3).cuffed).toBe(4.5); // 4.25 rounds to nearest 0.5
    expect(f.oxygenationIndex(100, 20, 50)).toBe(40);
  });
});

describe("scores", () => {
  it("scores APGAR only once every item is chosen", () => {
    expect(run("apgar", { a: "2", p: "2" })).toBeNull();
    expect(run("apgar", { a: "2", p: "2", g: "2", ac: "2", re: "2" })?.value).toBe("10 points");
  });

  it("applies Kocher probabilities", () => {
    expect(run("kocher", { nwb: "1", fev: "1", esr: "1" })?.detail).toContain("93%");
  });

  it("handles negative points in McIsaac", () => {
    expect(run("centor-mcisaac", { age: "2" })?.value).toBe("-1 point");
  });
});

describe("spec sheet double-check", () => {
  it("matches formula worked values", () => {
    expect(f.acetaminophenTreatmentLine(12)).toBeCloseTo(37.5);
    expect(f.acetaminophenTreatmentLine(24)).toBeCloseTo(4.69, 1);
    expect(f.sodiumChangePerLiter(120, 513, 20, 0.6)).toBeCloseTo(30.23, 2); // (513 - 120) / (20 x 0.6 + 1)
    expect(f.sodiumChangePerLiter(120, 154, 20, 0.6, 20)).toBeCloseTo(4.15, 2); // (154 + 20 - 120) / 13
    expect(f.reboundBilirubinScore(true, 48, 2)).toBeCloseTo(43);
    expect(f.oseltamivirDose(20, false)).toBe(45);
    expect(f.oseltamivirDose(5, true)).toBe(15);
    expect(f.ckdStage(50)).toBe("G3a");
    expect(f.round(f.ckidU25Cystatin(18, true, 1), 1)).toBe(77.1);
  });

  it("uses the spec score bands", () => {
    expect(run("westley-croup", { loc: "0", cy: "0", str: "2", air: "1", ret: "2" })?.detail).toMatch(/Moderate/); // 5
    expect(run("westley-croup", { loc: "0", cy: "0", str: "2", air: "2", ret: "3" })?.detail).toMatch(/Moderate/); // 7
    expect(run("feverpain", { fev: "1", pur: "1" })?.detail).toContain("34–40%");
    expect(run("kocher", { nwb: "1", fev: "1", esr: "1", wbc: "1" })?.detail).toContain("99.6%");
    expect(run("pews", { beh: "3", cv: "0", resp: "0" })?.detail).toMatch(/Urgent/);
    expect(run("pews", { beh: "2", cv: "2", resp: "0" })?.detail).toMatch(/physician/);
    expect(run("lansky", { l: "3" })?.detail).toMatch(/Moderate/); // 70
  });

  it("follows the step-by-step order (leukocyturia is high risk)", () => {
    expect(run("step-by-step", { age: "40", ua: "1" })?.value).toBe("High risk");
    expect(run("step-by-step", { age: "40", pct: "0.2", crp: "30", anc: "5000" })?.value).toBe("Intermediate risk");
    expect(run("step-by-step", { age: "40", pct: "0.2", crp: "5", anc: "5000" })?.value).toBe("Low risk");
  });

  it("scores the newly specified tools", () => {
    expect(run("nirudak", { skin: "1", eye: "1", resp: "0", urine: "0", pulse: "0" })?.detail).toMatch(/Some/); // 4
    expect(run("pars", { pa: "1", wac: "1", ew: "1" })?.value).toBe("8 points");
    expect(run("vurx", { sex: "1", time: "2", anom: "1", grade: "1" })?.value).toBe("6 points");
    expect(run("pedsrc", {})?.value).toBe("Very low risk");
    expect(run("pediatric-asthma-score", { band: "0", rr: "40", o2: "0", aus: "0", ret: "0", dys: "0" })?.value).toBe("7 points");
    expect(run("finnegan-nas", Object.fromEntries(["cry", "sleep", "moro", "trem", "temp", "rr", "reg", "stool"].map((k) => [k, "0"])))?.value).toBe("0 points");
  });
});

describe("sports medicine calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 4 sports medicine tools with unique ids overall", () => {
    expect(toolsIn("Sports Medicine")).toHaveLength(4);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("Harris-Benedict BEE and activity factor", () => {
    const res = run("sports-bee", { sex: "0", w: "70", h: "175", age: "30", act: "3" });
    expect(res?.value).toBe("BEE 1702 kcal/day");
    expect(res?.detail).toContain("2638");
  });
  it("NDI needs 8 sections and scales the percentage", () => {
    const eight = Object.fromEntries(["pain", "care", "lift", "read", "head", "conc", "work"].map((k) => [k, "2"]));
    expect(run("ndi", eight)).toBeNull();
    expect(run("ndi", { ...eight, drive: "2" })?.value).toBe("16/40 (40%)");
    expect(run("ndi", { ...eight, drive: "2" })?.detail).toContain("Moderate");
  });
  it("RIP bands and TT-TG/PL helper", () => {
    expect(run("rip-patella", { age: "1", imm: "1", dej: "1" })?.detail).toContain("79.2%");
    expect(run("rip-patella", { age: "1", ttmm: "20", plmm: "40" })?.value).toBe("3 points");
  });
  it("RAPID points", () => {
    expect(run("rapid-hip", { sex: "0", tonnis: "2", alpha: "60" })?.value).toBe("5 points");
    expect(run("rapid-hip", { sex: "1", tonnis: "0" })?.detail).toContain("10.5%");
  });
});

describe("transfusion medicine calculators (PDF worked examples)", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 12 tools", () => expect(toolsIn("Transfusion Medicine")).toHaveLength(12));
  it("blood volume: adult male 180 cm 70 kg Hct 25", () => {
    const res = run("blood-volume", { cat: "4", w: "70", sex: "0", h: "180", hct: "25" });
    expect(res?.value).toBe("TBV 5 L (4,997 mL)");
    expect(res?.detail).toContain("1,249");
    expect(res?.detail).toContain("3,748");
  });
  it("units to screen: 2 units anti-K + anti-E = 4", () => expect(run("rbc-units-screen", { n: "2", K: "1", E: "1" })?.value).toBe("Screen 4 units"));
  it("RhIG: 1.2% x 5000 = 3 vials", () => expect(run("rhig-dose", { fc: "1.2" })?.value).toBe("3 vials of 300 µg RhIG"));
  it("IUT: 1000 g, 20 -> 30, 85 = 16.5 mL", () => expect(run("iut-volume", { efw: "1000", hi: "20", hg: "30", ht: "85" })?.value).toBe("16.5 mL donor RBCs"));
  it("partial exchange: 3 kg, 70 -> 55 = 55 mL", () => expect(run("neonatal-partial-exchange", { w: "3", ho: "70", hd: "55" })?.value).toBe("Exchange 55 mL"));
  it("plasmapheresis: 1 PV removes 63.2%", () => expect(run("plasmapheresis", { pvx: "1", n: "1" })?.value).toBe("63.2% removed"));
  it("CCI, plasma, cryo, PBSC, DLI", () => {
    expect(run("cci-platelets", { pre: "10", post: "40", time: "0", bsa: "1.8", dose: "3" })?.value).toBe("CCI 18,000");
    expect(run("plasma-dose", { w: "70" })?.value).toBe("1,050 mL (5 units)");
    expect(run("cryo-fibrinogen", { pv: "3000", fi: "80", fg: "150" })?.value).toBe("9 units");
    expect(run("pbsc-collection", { w: "70", pb: "20", vol: "15", ce: "50" })?.value).toBe("2.14 ×10⁶ CD34+/kg");
    expect(run("dli-volume", { w: "70", dose: "1", wbc: "6000", lym: "30", cd3: "70" })?.value).toBe("Process 0.1 L");
  });
});

describe("rehabilitation medicine calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 16 tools in PDF order, each with side info", () => {
    const list = toolsIn("Rehabilitation Medicine");
    expect(list.map((t) => t.number)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });
  it("Cockcroft-Gault example: male 60 y 72 kg SCr 1.0 = 80", () => expect(run("cockcroft-gault", { sex: "0", age: "60", w: "72", scr: "1" })?.value).toBe("CrCl 80 mL/min"));
  it("BMI example: 70 kg 175 cm", () => expect(run("rehab-bmi", { w: "70", h: "175" })?.value).toBe("BMI 22.9 kg/m² · BSA 1.84 m²"));
  it("CURB-65, Ottawa, mRS", () => {
    expect(run("curb-65", { c: "1", bun: "25", age: "1" })?.detail).toContain("14.0%");
    expect(run("ottawa-ankle", { mp: "1", wb: "1" })?.value).toBe("Ankle X-ray indicated");
    expect(run("ottawa-ankle", { mp: "1" })?.value).toBe("X-ray not needed");
    expect(run("mrs", { g: "2" })?.detail).toContain("independence");
  });
  it("PAWSS threshold and cut-off", () => {
    expect(run("pawss", { i1: "1" })?.value).toBe("Not at risk");
    expect(run("pawss", { thr: "1", i1: "1", i2: "1", i3: "1", i4: "1" })?.value).toBe("4 points");
  });
  it("DAST-10 reverse item 3", () => {
    expect(run("dast-10", {})?.value).toBe("1 point");
    expect(run("dast-10", { d3: "1" })?.value).toBe("0 points");
  });
  it("GO-FAR, Katz, SINS", () => {
    expect(run("go-far", { neuro: "1", age: "0" })?.value).toBe("-15 points");
    expect(run("katz-adl", { bath: "1", dress: "1", toil: "1", trans: "1", cont: "1", feed: "1" })?.detail).toContain("Full function");
    expect(run("sins", { loc: "0", pain: "0", bone: "0", align: "2", col: "3", post: "2" })?.value).toBe("8 points");
  });
  it("CRAFFT 2.1 part A gate", () => {
    expect(run("rehab-crafft", { da: "0", dm: "0", do: "0", c: "1" })?.value).toBe("CAR positive");
    expect(run("rehab-crafft", { da: "3", dm: "0", do: "0", r: "1", a: "1" })?.value).toBe("CRAFFT 2/6");
  });
});

describe("sleep medicine calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 2 tools", () => expect(toolsIn("Sleep Medicine")).toHaveLength(2));
  it("CAGE cut-off and eye-opener", () => {
    expect(run("cage", { c: "1", a: "1" })?.detail).toContain("Positive");
    expect(run("cage", { e: "1" })?.detail).toContain("Eye-opener");
    expect(run("cage", {})?.detail).toContain("Negative");
  });
  it("Stanford bands", () => {
    expect(run("stanford-sleepiness", { lvl: "2" })?.tone).toBe("ok");
    expect(run("stanford-sleepiness", { lvl: "3" })?.value).toBe("SSS 4");
  });
});

describe("subsection search", () => {
  it("finds subsections by name, prefix and alias", () => {
    expect(searchSpecialties("pedia").map((s) => s.name)).toEqual(["Pediatrics"]);
    expect(searchSpecialties("rehab").map((s) => s.name)).toEqual(["Rehabilitation Medicine"]);
    expect(searchSpecialties("blood bank").map((s) => s.name)).toEqual(["Transfusion Medicine"]);
    expect(searchSpecialties("medicine")).toHaveLength(4);
    expect(searchSpecialties("zzz")).toHaveLength(0);
  });
});
