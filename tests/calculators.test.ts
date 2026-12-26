import { describe, expect, it } from "vitest";
import { TOOLS as ALL_TOOLS, findTool, searchSpecialties, toolsIn, groupAlphabetically, searchTools } from "../apps/frontend/web/src/lib/calculators/registry";
const TOOLS = toolsIn("Pediatrics");
import * as f from "../apps/frontend/web/src/lib/calculators/formulas";
import { makeValues } from "../apps/frontend/web/src/components/calculators/calculator-view";

const notSure = [16, 24, 34, 36, 56, 61, 64, 70, 76, 80, 81, 83, 84, 85, 87];

const run = (id: string, state: Record<string, string>) => {
  const tool = findTool(id)!;
  return tool.compute!(makeValues(tool.fields ?? [], state));
};

describe("pediatric calculator registry", () => {
  it("has the 85 approved calculators plus 14 critical care and subspecialty tools, with unique ids and numbers", () => {
    expect(TOOLS).toHaveLength(99);
    expect(new Set(TOOLS.map((t) => t.id)).size).toBe(99);
    const numbers = TOOLS.map((t) => t.number);
    expect(new Set(numbers).size).toBe(99);
    for (let n = 101; n <= 114; n++) expect(numbers).toContain(n);
    for (const n of notSure) expect(numbers).not.toContain(n);
    for (let n = 1; n <= 100; n++) if (!notSure.includes(n)) expect(numbers).toContain(n);
  });

  it("gives every tool either a working form or a criteria summary", () => {
    for (const t of TOOLS) expect(Boolean(t.compute) || Boolean(t.summary?.length)).toBe(true);
  });

  it("groups tools A–Z", () => {
    const letters = groupAlphabetically(TOOLS).map((g) => g.letter);
    expect(letters).toEqual([...letters].sort());
    expect(groupAlphabetically(TOOLS).flatMap((g) => g.tools)).toHaveLength(99);
  });

  it("searches names, purposes and keywords", () => {
    const ids = (q: string) => searchTools(q).map((t) => t.number);
    expect(ids("jaundice")).toEqual(expect.arrayContaining([45, 86]));
    expect(ids("APGAR")[0]).toBe(27);
    expect(ids("newborn")).toContain(27);
    expect(ids("strep throat")).toContain(11);
    expect(ids("fluids")).toContain(6);
    expect(ids("zzzz")).toEqual([]);
    expect(searchTools("", TOOLS)).toHaveLength(99);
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

describe("ophthalmology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 4 tools and no OHTS", () => {
    expect(toolsIn("Ophthalmology").map((t) => t.id)).toEqual(["visual-acuity-snellen", "ishihara", "hydroxychloroquine-dose", "sjogren-acr-eular"]);
    expect(searchTools("ohts")).toHaveLength(0);
  });
  it("Snellen: logMAR, conversions, WHO category, partial lines", () => {
    const a = run("visual-acuity-snellen", { dist: "0", odden: "40", osden: "200" })!;
    expect(a.value).toBe("Better eye ≈ 20/40 · logMAR 0.30");
    expect(a.detail).toContain("OD 20/40 (6/12) · decimal 0.5 · logMAR 0.30");
    expect(a.detail).toContain("OS 20/200 (6/60) · decimal 0.1 · logMAR 1.00");
    expect(a.detail).toContain("no impairment");
    expect(a.detail).toContain("≥ 2 lines difference");
    expect(run("visual-acuity-snellen", { dist: "0", odden: "40", odadj: "-2" })!.value).toContain("logMAR 0.34");
    expect(run("visual-acuity-snellen", { dist: "1", odden: "60", osst: "1" })!.detail).toContain("moderate impairment");
    expect(run("visual-acuity-snellen", { dist: "0", odden: "200", osden: "400", corr: "1" })!.detail).toContain("legal blindness");
  });
  it("Ishihara cut-offs by edition", () => {
    expect(run("ishihara", { ed: "0", p1: "0", correct: "17" })!.detail).toContain("Normal");
    expect(run("ishihara", { ed: "0", p1: "0", correct: "15" })!.detail).toContain("Borderline");
    expect(run("ishihara", { ed: "0", p1: "0", correct: "13", cls: "2" })!.detail).toContain("deutan (green), strong");
    expect(run("ishihara", { ed: "1", p1: "0", correct: "12" })!.detail).toContain("Borderline");
    expect(run("ishihara", { ed: "2", p1: "0", correct: "7" })!.detail).toContain("deficiency");
    expect(run("ishihara", { ed: "0", p1: "1", correct: "20" })!.value).toBe("Invalid test");
  });
  it("Hydroxychloroquine 60 kg worked example and flags", () => {
    const h = run("hydroxychloroquine-dose", { w: "60" })!;
    expect(h.value).toBe("Max 300 mg/day");
    expect(h.detail).toContain("≤ 2,100 mg/week");
    expect(h.detail).toContain("10 × 200 mg tablets/week (2 tablets on 3 days and 1 on 4)");
    expect(run("hydroxychloroquine-dose", { w: "100" })!.value).toBe("Max 400 mg/day");
    expect(run("hydroxychloroquine-dose", { w: "60", rx: "400" })!.tone).toBe("danger");
    expect(run("hydroxychloroquine-dose", { w: "60", egfr: "45" })!.detail).toContain("eGFR < 60");
  });
  it("Sjögren 2016 ACR/EULAR", () => {
    expect(run("sjogren-acr-eular", { entry: "1", ssa: "1" })!.detail).toContain("Does not meet");
    expect(run("sjogren-acr-eular", { entry: "1", ssa: "1", sch: "1" })!.value).toBe("4 points");
    expect(run("sjogren-acr-eular", { ssa: "1", lsg: "1" })!.value).toBe("Not classifiable");
    expect(run("sjogren-acr-eular", { entry: "1", excl: "1", ssa: "1", lsg: "1" })!.value).toBe("Not classifiable");
  });
});

describe("subsection search", () => {
  it("finds subsections by name, prefix and alias", () => {
    expect(searchSpecialties("pedia").map((s) => s.name)).toEqual(["Pediatrics"]);
    expect(searchSpecialties("rehab").map((s) => s.name)).toEqual(["Rehabilitation Medicine"]);
    expect(searchSpecialties("blood bank").map((s) => s.name)).toEqual(["Transfusion Medicine"]);
    expect(searchSpecialties("medicine")).toHaveLength(6);
    expect(searchSpecialties("eye").map((s) => s.name)).toEqual(["Ophthalmology"]);
    expect(searchSpecialties("zzz")).toHaveLength(0);
  });
});

describe("urology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 32 tools: Partly-sure 16, 20, 26 left out", () => {
    const list = toolsIn("Urology");
    expect(list).toHaveLength(32);
    expect(list.map((t) => t.number)).not.toEqual(expect.arrayContaining([16]));
    expect(searchTools("assure")).toHaveLength(0);
    expect(searchTools("prevail")).toHaveLength(0);
    expect(searchTools("cisplatin-associated")).toHaveLength(0);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("PSA density example: 46.8 mL, PSAD 0.13", () => {
    expect(run("prostate-volume-psad", { l: "4.5", w: "5", h: "4", psa: "6" })!.value).toBe("46.8 mL · PSAD 0.13");
  });
  it("IPSS bands and CAPRA example", () => {
    const ipss = Object.fromEntries(["emp", "freq", "int", "urg", "weak", "strain", "noc"].map((k) => [k, "2"]));
    expect(run("ipss-aua-si", ipss)!.detail).toContain("Moderate");
    const c = run("ucsf-capra", { psa: "8", gl: "1", t: "0", cores: "1", age: "65" })!;
    expect(c.value).toBe("3 points");
    expect(c.detail).toContain("Intermediate");
  });
  it("RENAL label, Gleason grade groups, D'Amico", () => {
    expect(run("renal-nephrometry", { R: "1", E: "1", N: "1", A: "1", L: "1", hilar: "1" })!.value).toBe("8ph");
    expect(run("gleason-isup", { spec: "0", p: "1", q: "0" })!.value).toContain("Grade group 3");
    expect(run("gleason-isup", { spec: "0", p: "0", q: "1" })!.value).toContain("Grade group 2");
    expect(run("damico-risk", { psa: "12", gl: "0", t: "0" })!.value).toBe("Intermediate risk");
  });
  it("PSADT doubles 2 → 4 in 6 months", () => {
    const res = run("psa-doubling-time", { p1: "2", d1: "2026-01-01", p2: "4", d2: "2026-07-02" })!;
    expect(res.value).toMatch(/^6 months$/);
  });
  it("body fluid balance worked check", () => {
    expect(run("body-fluid-balance", { urine: "2000", una: "77" })!.value).toBe("Saline −1,000 mL · free water −1,000 mL");
  });
  it("Licurse prior hydronephrosis is high; UISS lookup", () => {
    expect(run("licurse", { hn: "1" })!.value).toBe("High risk");
    expect(run("uiss", { dis: "0", t: "0", g: "0", ecog: "0" })!.value).toBe("Localised: low risk");
    expect(run("uiss", { dis: "0", t: "2", g: "2", ecog: "1" })!.value).toBe("Localised: high risk");
  });
  it("finds Urology by 'prostate'", () => {
    expect(searchSpecialties("prostate").map((s) => s.name)).toEqual(["Urology"]);
  });
});

describe("radiology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 31 tools: Partly-sure 7, 13, 23, 24, 35 left out", () => {
    const list = toolsIn("Radiology");
    expect(list).toHaveLength(31);
    expect(list.map((t) => t.number).filter((n) => [7, 13, 23, 24, 35].includes(n))).toEqual([]);
    for (const q of ["gail", "ctcae", "dragon", "mesothelioma"]) expect(searchTools(q, list)).toHaveLength(0);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("BED example: 60 Gy / 30 fx, α/β 10", () => {
    expect(run("radiation-bed", { d: "2", n: "30", ab: "10" })!.value).toBe("BED 72 Gy10 · EQD2 60 Gy");
  });
  it("ICH score, ABC/2 and ASPECTS", () => {
    expect(run("ich-score", { gcs: "1", age: "1", vol: "1" })!.detail).toContain("72%");
    expect(run("abc-2", { a: "4", b: "3", t: "10", s: "5", shape: "0" })!.value).toBe("30 mL");
    expect(run("aspects", { c: "1", m1: "1" })!.value).toBe("ASPECTS 8");
  });
  it("Mehran, Oakland, MDRD", () => {
    expect(run("mehran", { dm: "1", age: "1", cv: "250", egfr: "1" })!.value).toBe("11 points");
    expect(run("oakland", { age: "0", sex: "0", prev: "0", dre: "0", hr: "0", sbp: "4", hb: "5" })!.detail).toContain("safe discharge");
    expect(run("mdrd-gfr", { sex: "0", age: "50", cr: "1" })!.detail).toContain("G2");
  });
  it("McDonald 2017: 1 attack + ≥ 2 lesions needs DIT; bands count", () => {
    expect(run("mcdonald-2017", { pres: "0", att: "0", les: "1" })!.value).toBe("Not met");
    expect(run("mcdonald-2017", { pres: "0", att: "0", les: "1", dit: "1" })!.value).toBe("MS diagnosed");
  });
  it("CHIP, ASCOD, Villalta ulcer", () => {
    expect(run("chip-rule", { fall: "1" })!.value).toBe("CT not indicated");
    expect(run("chip-rule", { fall: "1", loc: "1" })!.value).toBe("CT indicated");
    expect(run("ascod", { A: "0", S: "1", C: "2", O: "3", D: "3" })!.value).toBe("A1 S2 C3 O0 D0");
    const v = Object.fromEntries(["pain", "cramp", "heavy", "par", "prur", "oed", "ind", "pig", "red", "ect", "calf"].map((k) => [k, "0"]));
    expect(run("villalta", { ...v, ulcer: "1" })!.detail).toContain("Severe");
  });
  it("finds Radiology by 'imaging'", () => {
    expect(searchSpecialties("imaging").map((s) => s.name)).toEqual(["Radiology"]);
  });
});

describe("palliative care calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 34 tools: Partly-sure 10, 27, 28, 37 left out", () => {
    const list = toolsIn("Palliative Care");
    expect(list).toHaveLength(34);
    expect(list.map((t) => t.number).filter((n) => [10, 27, 28, 37].includes(n))).toEqual([]);
    for (const q of ["seattle", "dementia rating", "ctcae", "cisplatin"]) expect(searchTools(q, list)).toHaveLength(0);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("Charlson survival examples", () => {
    expect(run("charlson", { age: "0", liver: "0", dm: "0", tumour: "0" })!.detail).toContain("98%");
    expect(run("charlson", { age: "2", liver: "0", dm: "0", tumour: "0" })!.detail).toContain("90%");
    expect(run("charlson", { age: "4", liver: "0", dm: "0", tumour: "0" })!.detail).toContain("53%");
  });
  it("ANC, ALC, Sokal, DASI", () => {
    expect(run("anc", { wbc: "8.4", seg: "50", bands: "5" })!.value).toBe("4,620 cells/µL");
    expect(run("anc", { wbc: "1", seg: "40" })!.detail).toContain("Severe");
    expect(run("alc", { wbc: "5", lym: "15" })!.detail).toContain("CD4 likely < 200");
    expect(run("dasi", { self: "1", walkin: "1" })!.value).toBe("DASI 4.5 · 3.3 METs");
  });
  it("Katz/PMR/du Bois/IWG-2 logic", () => {
    expect(run("pmr-acr-eular", { entry: "1", stiff: "1", rf: "1" })!.value).toBe("4 points");
    expect(run("pmr-acr-eular", { entry: "1", stiff: "1", rf: "1", us: "1" })!.detail).toContain("Does not meet");
    expect(run("du-bois-ipf", { age: "2", hosp: "1", fvc: "3", dfvc: "1" })!.detail).toContain("not confirmed");
    expect(run("iwg2-alzheimer", { a1: "1", a2: "1", b2: "1" })!.value).toBe("Typical AD");
  });
  it("finds Palliative Care by 'hospice'", () => {
    expect(searchSpecialties("hospice").map((s) => s.name)).toEqual(["Palliative Care"]);
  });
});

describe("allergy and immunology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 39 tools: Partly-sure 27 (iMCD) and 35 (IPSM) left out", () => {
    const list = toolsIn("Allergy and Immunology");
    expect(list).toHaveLength(39);
    expect(list.map((t) => t.number).filter((n) => [27, 35].includes(n))).toEqual([]);
    for (const q of ["castleman", "ipsm"]) expect(searchTools(q, list)).toHaveLength(0);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("HScore, PEN-FAST, SULF-FAST, RegiSCAR", () => {
    const h = { imm: "0", temp: "2", org: "2", cyt: "2", fer: "2", tg: "0", fib: "0", ast: "1", bm: "0" };
    expect(run("hscore", h)!.value).toBe("190 points");
    expect(run("hscore", h)!.detail).toContain("70–80%");
    expect(run("pen-fast", { five: "1", severe: "0", tx: "1" })!.detail).toContain("Moderate risk: 20%");
    expect(run("pen-fast", { five: "0", severe: "0", tx: "0" })!.detail).toContain("< 1%");
    expect(run("sulf-fast", { five: "1", severe: "0", tx: "0" })!.detail).toContain("< 5%");
    expect(run("regiscar", { fever: "0", ln: "0", atyp: "0", eos: "0", bsa: "0", rash: "0", bx: "0", organ: "0", res: "0", alt: "0" })!.value).toBe("-4 points");
  });
  it("PASI, EASI, SLICC routes, AIH −5 rule", () => {
    const pasi: Record<string, string> = {};
    for (const k of ["h", "u", "t", "l"]) Object.assign(pasi, { [`${k}e`]: "4", [`${k}i`]: "4", [`${k}d`]: "4", [`${k}a`]: "6" });
    expect(run("pasi", pasi)!.value).toBe("PASI 72");
    const easi: Record<string, string> = { age: "0" };
    for (const k of ["h", "u", "t", "l"]) Object.assign(easi, { [`${k}r`]: "1", [`${k}th`]: "0", [`${k}x`]: "0", [`${k}li`]: "0", [`${k}a`]: "1" });
    expect(run("easi", easi)!.value).toBe("EASI 1");
    expect(run("slicc-2012", { nephritis: "1", anaA: "1" })!.value).toBe("Meets SLICC 2012");
    expect(run("slicc-2012", { acl: "1", ulc: "1", alo: "1", syn: "1" })!.value).toBe("Does not meet");
    expect(run("slicc-2012", { acl: "1", ulc: "1", alo: "1", ana: "1" })!.value).toBe("Meets SLICC 2012");
    const aih = { sex: "1", ratio: "0", glob: "0", ab: "0", ama: "0", viral: "0", drug: "0", alc: "0", ai: "0", opt: "0", tx: "0" };
    expect(run("aih-score", { ...aih, ih: "1" })!.value).toBe("19 points");
    expect(run("aih-score", { ...aih, ih: "1", none3: "1" })!.value).toBe("19 points");
    expect(run("aih-score", { ...aih, none3: "1" })!.detail).toContain("Probable AIH");
  });
  it("ICE, ICANS, UAS7, Respiratory Score, irAE grades", () => {
    expect(run("ice-score", { year: "1", month: "1", city: "1", hosp: "1", name: "3", cmd: "1", write: "1", count: "1" })!.detail).toContain("No cognitive impairment");
    expect(run("icans", { ice: "1", cons: "0", seiz: "1", motor: "0", icp: "0", death: "0" })!.value).toBe("Grade 3");
    expect(run("uas", { uas7: "12" })!.detail).toContain("At or above the UAS7 cut-off of 11");
    expect(run("respiratory-score-asthma", { age: "5", rr: "28", ret: "1", dys: "1", wh: "1" })!.value).toBe("5 points");
    expect(run("irae-nephritis", { cr: "2.5", base: "1" })!.value).toBe("Grade 2");
    expect(run("irae-nephritis", { cr: "1.2", base: "0.8" })!.value).toBe("Grade 1");
    expect(run("irae-hepatitis", { ast: "6", bili: "1.2" })!.value).toBe("Grade 3");
  });
  it("mastocytosis: ICC vs WHO, MAPS, MARS, REMA; PIAMA, PARS and RSE risk tables", () => {
    expect(run("sm-icc", { major: "1" })!.value).toBe("Criteria met");
    expect(run("sm-who", { major: "1" })!.value).toBe("Criteria not met");
    expect(run("sm-who", { major: "1", kit: "1" })!.value).toBe("Criteria met");
    expect(run("maps", { type: "1", age: "1", plt: "0", alp: "0", mut: "0" })!.detail).toContain("85 months");
    expect(run("mars", { age: "1", hb: "1", plt: "0", mut: "0" })!.detail).toContain("4.3 years");
    expect(run("rema", { sex: "1", urt: "0", sync: "1", tryp: "2" })!.value).toBe("7 points");
    expect(run("piama", { sex: "1", edu: "0", pa: "1", pre: "0", freq: "1", wac: "0", ecz: "0" })!.detail).toContain("6–22%");
    expect(run("all-pars", { pa: "1", wac: "1", ew: "1" })!.detail).toContain("15–32%");
    expect(run("all-rse", { bmi: "1", acq: "0", fev: "0", res: "0", gina: "1" })!.detail).toContain("12–15%");
  });
  it("finds Allergy and Immunology by 'anaphylaxis'", () => {
    expect(searchSpecialties("anaphylaxis").map((s) => s.name)).toEqual(["Allergy and Immunology"]);
  });
});

describe("obstetrics and gynecology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 36 tools: Partly-sure 3, 6, 8, 18, 38 and NOT SURE 25 left out", () => {
    const list = toolsIn("Obstetrics and Gynecology");
    expect(list).toHaveLength(36);
    expect(list.map((t) => t.number).filter((n) => [3, 6, 8, 18, 25, 38].includes(n))).toEqual([]);
    for (const q of ["gail", "egg freezing", "finnegan", "nodal metastasis", "early-onset sepsis"]) expect(searchTools(q, list)).toHaveLength(0);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("PDF examples: RhIG 3 vials, IUT 16.5 mL, Geneva, A-a gradient", () => {
    expect(run("geneva-revised", { prior: "1", pain: "1", hr: "2" })!.value).toBe("11 points");
    expect(run("aa-gradient", { fio2: "21", pao2: "90", paco2: "40", age: "40" })!.value).toBe("9.7 mmHg");
  });
  it("EPDS item 10, PUQE, RMI, IOTA, Modified Bishop, BPP", () => {
    const epds: Record<string, string> = {};
    for (let k = 1; k <= 10; k++) epds[`q${k}`] = "0";
    expect(run("epds", { ...epds, q10: "1" })!.detail).toContain("same day");
    expect(run("puqe", { nau: "4", vom: "4", ret: "4" })!.detail).toContain("Severe");
    expect(run("rmi-ovarian", { multi: "1", solid: "1", meno: "1", ca: "30" })!.value).toBe("RMI 270");
    expect(run("iota-simple", {})!.value).toBe("27.5%");
    expect(run("modified-bishop", { dil: "2", len: "2", sta: "2", pos: "1", con: "2", prior: "1" })!.value).toBe("12 points");
    expect(run("bpp", { br: "1", mv: "1", tone: "1", afv: "1", nst: "2" })!.detail).toContain("NST");
    expect(run("bpp", { br: "0", mv: "0", tone: "0", afv: "1", nst: "0" })!.detail).toContain("Decreased fluid");
  });
  it("IPV screens, VBAC MFMU, VACO, breast screening", () => {
    expect(run("hits", { hurt: "2", insult: "2", threat: "2", scream: "2" })!.value).toBe("12 points");
    expect(run("ovat", { respect: "2" })!.value).toBe("Positive");
    expect(run("wast", { q1: "1", q2: "2" })!.detail).toContain("Negative");
    expect(run("wast", { q1: "2", q2: "2", q3: "0", q4: "0", q5: "0", q6: "0", q7: "0", q8: "0" })!.detail).toContain("Negative");
    expect(run("vbac-mfmu", { age: "30", wt: "70", ht: "165", hx: "2" })!.value).toBe("94.2%");
    expect(run("vaco", { age: "52", sex: "1", dm: "0", ca: "0", liver: "0" })!.value).toBe("1.5%");
    expect(run("acp-breast-screening", { age: "60", avg: "1", le: "0" })!.value).toBe("Biennial mammography");
  });
  it("finds the speciality by 'obgyn' and 'pregnancy'", () => {
    expect(searchSpecialties("obgyn").map((s) => s.name)).toEqual(["Obstetrics and Gynecology"]);
  });
});

describe("pediatric critical care additions", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("adds 12 tools to Pediatrics; Partly-sure and NOT SURE ones left out", () => {
    const names = toolsIn("Pediatrics").map((t) => t.name.toLowerCase()).join("|");
    for (const q of ["early-onset sepsis", "sirs", "pelD cr", "appendicitis risk calculator", "novel pneumonia", "primacy"]) expect(names).not.toContain(q.toLowerCase());
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("formulas", () => {
    expect(run("map", { sbp: "120", dbp: "60" })!.value).toBe("80 mmHg");
    expect(run("mentzer", { mcv: "60", rbc: "6" })!.detail).toContain("thalassaemia");
    expect(run("winters", { hco3: "12", pco2: "20" })!.value).toBe("24–28 mmHg");
    expect(run("sodium-deficit", { sex: "1", grp: "1", wt: "60", na: "120", goal: "130" })!.value).toBe("300 mmol");
    expect(run("parkland", { wt: "20", tbsa: "25" })!.value).toBe("2,000 mL / 24 h");
    expect(run("ttkg", { uk: "40", sk: "4", uosm: "600", sosm: "300" })!.value).toBe("5");
  });
  it("Phoenix, Aldrete, wound closure", () => {
    expect(run("phoenix-sepsis", { age: "3", sup: "2", pao2: "60", fio2: "0.5", vaso: "1", map: "40" })!.detail).toContain("Septic shock");
    expect(run("phoenix-sepsis", { age: "3", sup: "0", vaso: "0" })!.value).toBe("0 points");
    expect(run("aldrete", { act: "0", resp: "0", circ: "0", cons: "0", sat: "1" })!.value).toBe("MAS 9");
    expect(run("wound-closure", { w: "2" })!.value).toBe("Tertiary intention");
  });
});

describe("toxicology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 38 tools: NOT SURE 10, 12, 25, 31, 35 and Partly-sure 41 left out", () => {
    const list = toolsIn("Toxicology");
    expect(list).toHaveLength(38);
    expect(list.map((t) => t.number).filter((n) => [10, 12, 25, 31, 35, 41].includes(n))).toEqual([]);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("tox-cows")!.fields).toEqual(findTool("cows")!.fields);
  });
  it("QTc, MME, GCS, osmolal gap, anion gap", () => {
    expect(run("qtc", { hr: "60", qt: "400", formula: "0", sex: "0" })!.value).toBe("400 ms");
    expect(run("qtc", { hr: "100", qt: "400", formula: "0", sex: "0" })!.tone).toBe("danger");
    expect(run("mme", { o1: "11", d1: "10", n1: "4" })!.value).toBe("60 MME/day");
    expect(run("mme", { o1: "2", d1: "25" })!.value).toBe("60 MME/day");
    expect(run("gcs", { e: "1", v: "1", m: "1" })!.value).toBe("GCS 12");
    expect(run("gcs", { e: "1", v: "5", m: "1" })!.value).toBe("E3 VT M5");
    expect(run("serum-osmolality", { na: "140", glu: "90", bun: "14", meas: "300" })!.value).toBe("Gap 10 mOsm/kg");
    const ag = run("anion-gap", { na: "140", cl: "100", hco3: "10" })!;
    expect(ag.value).toBe("30 mEq/L");
    expect(ag.detail).toContain("delta ratio 1.3 (pure HAGMA)");
  });
  it("liver scores: Maddrey, Lille, ABIC", () => {
    expect(run("maddrey", { pt: "20", ptc: "12", bili: "5" })!.value).toBe("41.8");
    expect(run("lille", { age: "50", alb: "30", b0: "200", b7: "150", cr: "1", pt: "15" })!.value).toBe("0.13");
    expect(run("abic", { age: "50", bili: "10", inr: "2", cr: "1" })!.value).toBe("7.7");
  });
  it("ABG, King's College, phenytoin, ORT, CIWA-B", () => {
    const abg = run("abg-analyzer", { ph: "7.2", paco2: "25", hco3: "10" })!;
    expect(abg.value).toBe("Metabolic acidosis");
    expect(abg.detail).toContain("appropriate compensation");
    expect(run("kings-college", { ph: "7.25", he: "0" })!.value).toBe("Criteria met");
    expect(run("kings-college", { ph: "7.4", inr: "7", cr: "4", he: "3" })!.value).toBe("Criteria met");
    expect(run("kings-college", { ph: "7.4", he: "0" })!.value).toBe("Criteria not met");
    expect(run("phenytoin-correction", { level: "10", alb: "2", renal: "0", coef: "0" })!.value).toBe("20 mcg/mL");
    expect(run("phenytoin-correction", { level: "10", alb: "2", renal: "1", coef: "0" })!.value).toBe("33.3 mcg/mL");
    expect(run("ort", { sex: "1", sa: "1", fa: "1" })!.value).toBe("4 points");
    expect(run("ort", { sex: "0", sa: "1", fa: "1" })!.value).toBe("3 points");
    const ciwa: Record<string, string> = {};
    for (let k = 1; k <= 20; k++) ciwa[`q${k}`] = "4";
    expect(run("ciwa-b", ciwa)!.value).toBe("80 points");
  });
  it("antidote dosing: DigiFab, fomepizole, naloxone, HIET, atropine, ethanol", () => {
    expect(run("digifab", { sc: "0", pt: "0", mg: "25" })!.value).toBe("40 vials (1600 mg)");
    expect(run("digifab", { sc: "1", pt: "0", lvl: "4", wt: "70" })!.value).toBe("3 vials (120 mg)");
    expect(run("fomepizole", { wt: "70", dose: "0", hd: "0" })!.value).toBe("1,050 mg IV");
    expect(run("naloxone-drip", { bolus: "3" })!.value).toBe("2 mg/h");
    expect(run("hiet", { wt: "80", glu: "100" })!.value).toBe("80 units bolus");
    expect(run("atropine-dosing", { pt: "0", atro: "0" })!.value).toBe("1–2 mg IV");
    expect(run("atropine-dosing", { pt: "0", atro: "0", prev: "4" })!.value).toBe("8 mg IV");
    expect(run("ethanol-estimate", { alc: "0", vol: "500", pct: "40", wt: "70" })!.value).toBe("376 mg/dL");
  });
});

describe("neurology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 140 tools: Partly-sure 23, 51, 62 and NOT SURE 104, 121 left out", () => {
    const list = toolsIn("Neurology");
    expect(list).toHaveLength(140);
    expect(list.map((t) => t.number).filter((n) => [23, 51, 62, 104, 121].includes(n))).toEqual([]);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("neuro-ich-score")!.fields).toEqual(findTool("ich-score")!.fields);
  });
  it("AF and TIA scores", () => {
    const v = run("cha2ds2-vasc", { age: "2", sex: "1", chf: "1", htn: "", stroke: "", vasc: "", dm: "" })!;
    expect(v.value).toBe("4 points");
    expect(v.tone).toBe("danger");
    expect(run("abcd2", { age: "1", bp: "1", clin: "2", dur: "2", dm: "1" })!.value).toBe("7 points");
    expect(run("rope", { nhtn: "1", ndm: "1", nst: "1", nsm: "1", cort: "1", age: "0" })!.value).toBe("10 points");
    expect(run("canadian-syncope", { vv: "1", dx: "1" })!.value).toBe("-3 points");
  });
  it("NIHSS, MoCA, mRS-9Q, trunk impairment", () => {
    const keys = ["i1a", "i1b", "i1c", "i2", "i3", "i4", "i5a", "i5b", "i6a", "i6b", "i7", "i8", "i9", "i10", "i11"];
    expect(run("nihss", Object.fromEntries(keys.map((k) => [k, "0"])))!.value).toBe("0 points");
    expect(run("moca", { vis: "5", nam: "3", att: "6", lang: "3", abs: "2", rec: "5", ori: "5", edu: "1" })!.value).toBe("30 / 30");
    expect(run("mrs-9q", { q1: "1", q7: "1" })!.value).toBe("mRS 4");
    expect(run("hints", { hit: "0", nys: "0", skew: "0" })!.value).toBe("Peripheral cause likely");
  });
  it("formulas: CPP, PRE, thrombolytic doses, 6MWD, TRISS", () => {
    expect(run("cpp", { map: "80", icp: "20" })!.value).toBe("60 mmHg");
    expect(run("pre-score", { age: "70", nihss: "15", asp: "8" })!.value).toBe("20");
    expect(run("tpa-dosing", { wt: "100" })!.value).toBe("90 mg total");
    expect(run("tnk-dosing", { wt: "80" })!.value).toBe("20 mg (4 mL)");
    expect(run("six-mwd", { sex: "0", age: "60", ht: "175", wt: "75" })!.value).toBe("583 m");
    expect(run("triss", { type: "0", rts: "7.8408", iss: "9", age: "30" })!.tone).toBe("ok");
  });
});

describe("anesthesiology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has 43 tools: Partly-sure 20, 29 and 34 left out", () => {
    const list = toolsIn("Anesthesiology");
    expect(list).toHaveLength(43);
    expect(list.map((t) => t.number).filter((n) => [20, 29, 34].includes(n))).toEqual([]);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("anes-flacc")!.fields).toEqual(findTool("flacc")!.fields);
  });
  it("risk scores", () => {
    expect(run("rcri", { surg: "1", ihd: "1" })!.detail).toContain("5%");
    expect(run("apfel", { f: "1", ns: "1", hx: "1" })!.detail).toContain("61%");
    expect(run("asa-ps", { c: "2", e: "1" })!.value).toBe("ASA IIIE");
    expect(run("vexus", { ivc: "1", hv: "2", pv: "2", rv: "0" })!.value).toBe("Grade 3");
    expect(run("nhfs", { age: "0" })!.detail).toContain("0.7%");
  });
  it("formulas", () => {
    expect(run("opiate-conversion", { from: "12", dose: "40", to: "0" })!.value).toBe("50 mg/day");
    expect(run("local-anesthetic-dose", { drug: "1", wt: "70", conc: "4", epi: "1" })!.value).toBe("490 mg (49 mL)");
    expect(run("allowable-blood-loss", { grp: "0", wt: "80", hi: "14", hf: "8" })!.value).toBe("3,273 mL");
    expect(run("sf-ratio", { spo2: "94", fio2: "40" })!.value).toBe("235");
    expect(run("intraop-fluids", { wt: "60", npo: "8", tr: "1" })!.value).toBe("Hour 1: 500 mL");
  });
});

describe("neurosurgery calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has all 45 tools in PDF order with unique IDs", () => {
    const list = toolsIn("Neurosurgery");
    expect(list).toHaveLength(45);
    expect(new Set(list.map((t) => t.number)).size).toBe(45);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("nsurg-gcs")!.fields).toEqual(findTool("gcs")!.fields);
  });
  it("new tools", () => {
    expect(run("aub-has2", { age: "1", hb: "1" })!.detail).toContain("5.6%");
    expect(run("breast-ca-brain-mets", { age: "2", grade: "1", rec: "2", delay: "7", sites: "1" })!.detail).toContain("21%");
    expect(run("nsurg-periop-anticoagulation", { drug: "4", bleed: "2", crcl: "40" })!.value).toBe("Stop dabigatran 4 days before");
    expect(run("pons", { wt: "70", ht: "175", alb: "2.5" })!.value).toBe("PONS positive");
    expect(run("gbm-radiation", { set: "0", age: "55", kps: "80", mgmt: "0" })!.value).toBe("60 Gy / 30 fractions + temozolomide");
  });
});

describe("orthopedics calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has all 50 tools in PDF order with unique IDs", () => {
    const list = toolsIn("Orthopedics");
    expect(list).toHaveLength(50);
    expect(new Set(list.map((t) => t.number)).size).toBe(50);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("ortho-kocher")!.fields).toEqual(findTool("kocher")!.fields);
  });
  it("formulas", () => {
    expect(run("das28-crp", { tjc: "4", sjc: "4", crp: "10", gh: "50" })!.value).toBe("4.2");
    expect(run("das28-esr", { tjc: "4", sjc: "4", esr: "30", gh: "50" })!.value).toBe("4.76");
    expect(run("cdai-ra", { tjc: "2", sjc: "1", pg: "3", prg: "2" })!.value).toBe("8");
    expect(run("sdai-ra", { tjc: "2", sjc: "1", crp: "1", pg: "3", prg: "2" })!.value).toBe("9");
    expect(run("ost", { sex: "0", age: "70", wt: "50" })!.value).toBe("-4");
    expect(run("osiris", { age: "70", wt: "60" })!.value).toBe("-2");
    expect(run("age-adjusted-esr-crp", { sex: "1", age: "60" })!.value).toBe("ESR ≤ 35 mm/h · CRP ≤ 1.8 mg/dL");
    expect(run("asdas-crp", { back: "5", stiff: "5", glob: "5", periph: "5", crp: "10" })!.value).toBe("3.2");
  });
  it("scores", () => {
    expect(run("wells-dvt", { ca: "1", calf: "1", leg: "1" })!.value).toBe("3 points");
    expect(run("lrinec", { crp: "1", wbc: "1", hb: "1", na: "1", cr: "0", glu: "0" })!.detail).toContain("≥ 8");
    expect(run("mirels", { site: "2", size: "2", nat: "2", pain: "2" })!.detail).toContain("prophylactic fixation before");
    expect(run("ottawa-knee", { age: "1" })!.value).toBe("Knee X-ray indicated");
    expect(run("acute-gout-rule", { m: "1", mtp: "1", ua: "1" })!.detail).toContain("≥ 8");
    expect(run("caroc", { sex: "0", age: "72", t: "-3", fx: "1" })!.value).toBe("High risk");
    expect(run("pecarn-cspine", { gcs: "0", avpu: "0", neck: "1" })!.value).toBe("Consider plain X-ray");
    expect(run("pittsburgh-knee", { mech: "1", o: "1" })!.value).toBe("Knee X-ray recommended");
  });
});

describe("cardiothoracic surgery calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 36 Sure tools in PDF order with unique IDs", () => {
    const list = toolsIn("Cardiothoracic Surgery");
    expect(list).toHaveLength(36);
    expect(new Set(list.map((t) => t.number)).size).toBe(36);
    for (const n of [23, 26, 28, 29, 30, 33, 38, 41, 42, 43, 45, 47, 48, 50]) expect(list.some((t) => t.number === n)).toBe(false);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("cts-apfel")!.fields).toEqual(findTool("apfel")!.fields);
  });
  it("formulas", () => {
    expect(run("papi", { pasp: "40", padp: "20", rap: "10" })!.value).toBe("2");
    expect(run("fick-cardiac-output", { hb: "10", sao2: "98", svo2: "68", ht: "180", wt: "80", vo2: "250" })!.value).toBe("CO 6.22 L/min · CI 3.11 L/min/m²");
    expect(run("stumbl", { age: "72", ribs: "3", lung: "1", spo2: "1" })!.value).toBe("23 points");
    expect(run("murray-lung", { cxr: "4", pf: "3", peep: "3", comp: "2" })!.value).toBe("2.5");
    expect(run("gupta-mica", { age: "60", fs: "0", asa: "2", proc: "0" })!.value).toBe("0.25%");
  });
  it("scores", () => {
    expect(run("caprini", { age: "2", surg: "2", mob: "0", ca: "1" })!.detail).toContain("High");
    expect(run("add-rs", { c2: "1", c3: "1" })!.detail).toContain("High risk");
    expect(run("duke-iscvid", { mmic: "1", n1: "1", n2: "1", n3: "1" })!.value).toBe("Definite IE");
    expect(run("duke-iscvid", { mmic: "1", n2: "1" })!.value).toBe("Possible IE");
    expect(run("hestia", {})!.value).toBe("Eligible for outpatient treatment");
    expect(run("save-ecmo", { dx: "1", age: "0", wt: "1", int: "0", dbp: "1" })!.value).toBe("9 points");
    expect(run("resp-ecmo", { age: "0", mv: "0", dx: "2", dx2: "0" })!.detail).toContain("Class I");
    expect(run("euromacs-rhf", { ino: "1", im: "1" })!.detail).toContain("high");
  });
});

describe("radiation oncology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 53 Sure tools in PDF order with unique IDs", () => {
    const list = toolsIn("Radiation Oncology");
    expect(list).toHaveLength(53);
    expect(new Set(list.map((t) => t.number)).size).toBe(53);
    for (const n of [3, 24, 28, 52, 54, 56]) expect(list.some((t) => t.number === n)).toBe(false);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("ro-mirels")!.fields).toEqual(findTool("mirels")!.fields);
  });
  it("HFA-ICOS rule", () => {
    expect(run("hfa-icos-her2", {})!.value).toBe("Low risk");
    expect(run("hfa-icos-her2", { age: "1", htn: "1" })!.value).toBe("Medium risk");
    expect(run("hfa-icos-her2", { age: "1", pa: "1", rt: "1" })!.value).toBe("High risk");
    expect(run("hfa-icos-her2", { mi: "1" })!.value).toBe("High risk");
    expect(run("hfa-icos-anthracycline", { hf: "1" })!.value).toBe("Very high risk");
  });
  it("scores and formulas", () => {
    expect(run("khorana", { site: "2", plt: "1" })!.detail).toContain("High risk");
    expect(run("g8-geriatric", { food: "2", wl: "3", mob: "2", neuro: "2", bmi: "3", rx: "1", self: "3", age: "2" })!.value).toBe("17 points");
    expect(run("mgps", { crp: "20", alb: "3" })!.value).toBe("mGPS 2");
    expect(run("gps", { crp: "5", alb: "3" })!.value).toBe("GPS 1");
    expect(run("prognostic-index-crp-wbc", { crp: "20", wbc: "12" })!.value).toBe("PI 2");
    expect(run("mm-diagnostic", { a: "1", bone: "1" })!.value).toBe("Meets IMWG criteria");
    expect(run("mm-response", { cr: "1", scr: "1" })!.value).toBe("Stringent complete response (sCR)");
    expect(run("crs-grading", { g: "1", com: "1" })!.detail).toContain("tocilizumab");
    expect(run("colon-oxaliplatin-duration", { t: "2", n: "0" })!.value).toBe("Low risk: 3 or 6 months");
    expect(run("duval-cibmtr", { dg: "1", cyto: "1", hla: "0", bl: "0", kps: "0" })!.detail).toContain("15%");
  });
});

describe("podiatry calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has both tools", () => {
    expect(toolsIn("Podiatry").map((t) => t.number)).toEqual([1, 2]);
    expect(findTool("pod-lrinec")!.fields).toEqual(findTool("lrinec")!.fields);
  });
  it("PEDIS", () => {
    expect(run("pedis", { p: "1", e: "2", d: "2", i: "1", s: "1" })!.value).toBe("7 points");
    expect(run("pedis", { p: "0", e: "1", d: "1", i: "0", s: "1" })!.detail).toContain("low risk");
  });
});

describe("otolaryngology calculators", () => {
  it("has the 8 Sure tools in PDF order", () => {
    expect(toolsIn("Otolaryngology").map((t) => t.number)).toEqual([1, 2, 3, 4, 7, 8, 9, 10]);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("ent-centor-mcisaac")!.fields).toEqual(findTool("centor-mcisaac")!.fields);
    expect(findTool("opscc-rt")!.summary!.length).toBeGreaterThan(0);
  });
});

describe("plastic surgery calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 12 Sure tools in PDF order", () => {
    expect(toolsIn("Plastic Surgery").map((t) => t.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 13, 14]);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("ps-gupta-mica")!.fields).toEqual(findTool("gupta-mica")!.fields);
  });
  it("scores Braden and Rule of Nines", () => {
    expect(run("braden", { se: "1", mo: "1", ac: "1", mb: "1", nu: "1", fs: "1" })!.value).toBe("12 points");
    expect(run("braden", { se: "3", mo: "3", ac: "3", mb: "3", nu: "3", fs: "2" })!.value).toBe("23 points");
    expect(run("rule-of-nines", { h: "1", t: "2", ll: "2" })!.value).toBe("40.5% TBSA");
  });
});

describe("neonatal critical care calculators", () => {
  it("has the 12 Sure tools in PDF order", () => {
    expect(toolsIn("Neonatal Critical Care").map((t) => t.number)).toEqual([1, 3, 4, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("nicu-apgar")!.fields).toEqual(findTool("apgar")!.fields);
  });
});

describe("oral and maxillofacial surgery calculators", () => {
  it("has the 15 Sure tools in PDF order", () => {
    expect(toolsIn("Oral and Maxillofacial Surgery").map((t) => t.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17]);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("omfs-wisconsin-facial-ct")!.fields).toEqual(findTool("wisconsin-facial-ct")!.fields);
  });
});

describe("dermatology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has all 24 tools in PDF order", () => {
    expect(toolsIn("Dermatology").map((t) => t.number)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("derm-pasi")!.fields).toEqual(findTool("pasi")!.fields);
    expect(findTool("slnb-melanoma")!.summary!.length).toBeGreaterThan(0);
  });
  it("scores ISTH-BAT, ALT-70 and IPSM", () => {
    expect(run("isth-bat", { grp: "1", ep: "2", cu: "1" })).toMatchObject({ value: "3 points", tone: "ok" });
    expect(run("isth-bat", { grp: "0", ep: "2", cu: "1" })).toMatchObject({ value: "3 points", tone: "warn" });
    expect(run("alt-70", { asym: "1", age: "1" })!.value).toBe("5 points");
    expect(run("ipsm", { type: "0", age: "65", alp: "120" })!.value).toBe("2 points · Intermediate-2");
    expect(run("ipsm", { type: "1", age: "50", tryp: "50", wbc: "8", hb: "13", plt: "200", skin: "1" })!.value).toBe("-1 point · AdvSM-1");
  });
});

describe("pathology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has all 32 tools in PDF order", () => {
    expect(toolsIn("Pathology").map((t) => t.number)).toEqual(Array.from({ length: 32 }, (_, i) => i + 1));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("path-blood-volume")!.fields).toEqual(findTool("blood-volume")!.fields);
    expect(findTool("mesothelioma-treatment")!.summary!.length).toBeGreaterThan(0);
  });
  it("scores the new pathology tools", () => {
    expect(run("dipss", { k: "0", age: "1", hb: "1" })!.value).toBe("DIPSS 3 · Intermediate-2");
    expect(run("dipss", { k: "1", age: "1", hb: "1", uk: "1", tx: "1" })!.value).toBe("DIPSS Plus 4 · High");
    expect(run("cns-ipi", { age: "1", ldh: "1", ecog: "1", st: "1" })!.value).toBe("4 points");
    expect(run("mipss70", { ver: "0", hmr: "2", plt: "1", calr: "1" })!.value).toBe("MIPSS70 5 · High");
    expect(run("mipss70", { ver: "1", hmr: "1", an: "1", ky: "0", sx: "1" })!.value).toBe("MIPSS70+ 5 · High");
    expect(run("nafld-activity", { st: "2", li: "1", ba: "2" })!.value).toBe("5 points");
    expect(run("mysec-pm", { age: "70", hb: "1", bl: "1" })!.value).toBe("14.5 points · Intermediate-2");
    expect(run("nccn-ipi", { age: "2", ldh: "1", st: "1" })!.value).toBe("4 points");
    expect(run("who-pv", { M1: "1", M3: "1", m1: "1", ex: "1" })!.value).toBe("Meets WHO criteria for PV");
    expect(run("who-pv", { M1: "1", M3: "1" })!.value).toBe("Does not meet WHO criteria for PV");
    expect(run("gipss", { ky: "1", asxl1: "1" })!.value).toBe("2 points");
    expect(run("icc-pmf", { fib: "1", M1: "1", M2: "1", M3: "1", m5: "1" })!.value).toBe("Meets ICC criteria for overt fibrotic PMF");
    expect(run("icc-pmf", { fib: "0", M1: "1", M2: "1", M3: "1", m5: "1" })!.value).toBe("Criteria not met");
  });
});

describe("pharmacy calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 51 Sure tools in PDF order", () => {
    expect(toolsIn("Pharmacy").map((t) => t.number)).toEqual(Array.from({ length: 55 }, (_, i) => i + 1).filter((n) => ![12, 23, 29, 34].includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("pharm-cockcroft-gault")!.fields).toEqual(findTool("cockcroft-gault")!.fields);
    expect(findTool("cholesterol-management")!.summary!.length).toBeGreaterThan(0);
  });
  it("computes the new pharmacy tools", () => {
    expect(run("ckd-epi", { sex: "1", age: "60", eq: "0", scr: "1.0" })!.value).toBe("eGFR 64 mL/min/1.73 m²");
    // Goff 2014 worked examples: age 55, TC 213, HDL 50, SBP 120 untreated, non-smoker, no diabetes.
    const base = { age: "55", tc: "213", hdl: "50", sbp: "120" };
    expect(run("ascvd-pce", { ...base, sex: "1", race: "0" })!.value).toBe("2.1% · Low");
    // Paper reports 5.3%; the rounded published coefficients give 5.37%.
    expect(run("ascvd-pce", { ...base, sex: "0", race: "0" })!.value).toBe("5.4% · Borderline");
    expect(run("ascvd-pce", { ...base, sex: "1", race: "1" })!.value).toBe("3% · Low");
    expect(run("ascvd-pce", { ...base, sex: "0", race: "1" })!.value).toBe("6.1% · Borderline");
    expect(run("ascvd-statin", { known: "1", age: "60", ldl: "100" })!.value).toBe("High-intensity statin");
    expect(run("ascvd-statin", { age: "50", ldl: "120", risk: "8" })!.value).toBe("Moderate- to high-intensity statin");
    expect(run("levothyroxine-dose", { w: "70" })!.value).toBe("112 mcg/day");
    expect(run("gir", { dex: "10", rate: "10", w: "3" })!.value).toBe("5.6 mg/kg/min");
  });
});

describe("psychiatry calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  const all = (keys: string[], val: string) => Object.fromEntries(keys.map((k) => [k, val]));
  it("has the 56 Sure tools in PDF order", () => {
    expect(toolsIn("Psychiatry").map((t) => t.number)).toEqual(Array.from({ length: 59 }, (_, i) => i + 1).filter((n) => ![5, 16, 42].includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("psych-moca")!.fields).toEqual(findTool("moca")!.fields);
    expect(findTool("dyspepsia-management")!.summary!.length).toBeGreaterThan(0);
  });
  it("scores the new psychiatry tools", () => {
    const p = all(["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"], "1");
    expect(run("phq-9", p)!.value).toBe("9 points");
    expect(run("phq-9", p)!.tone).toBe("danger");
    expect(run("gad-7", all(["g1", "g2", "g3", "g4", "g5", "g6", "g7"], "2"))!.value).toBe("14 points");
    expect(run("audit-c", { sex: "1", q1: "1", q2: "1", q3: "1" })!.value).toBe("3 points · Positive");
    expect(run("audit-c", { sex: "0", q1: "1", q2: "1", q3: "1" })!.value).toBe("3 points · Negative");
    expect(run("asrs", { a1: "2", a2: "2", a3: "2", a4: "3", a5: "0", a6: "0" })!.value).toBe("4 of 6 · Positive");
    expect(run("c-ssrs", { q1: "1", q2: "1", q3: "1" })!.value).toBe("Moderate risk");
    expect(run("c-ssrs", { q6: "1", q6b: "1" })!.value).toBe("High risk");
    expect(run("mdq", { ...all(["a", "b", "c", "d", "e", "f", "g"], "1"), same: "1", prob: "2" })!.value).toBe("7 of 13 · Positive");
    expect(run("dsm5-bipolar", { A: "1", dur: "0", b1: "1", b2: "1", b3: "1", sev: "1", ns: "1", nx: "1" })!.value).toBe("Meets criteria for Bipolar I disorder");
    expect(run("dsm5-bipolar", { A: "1", dur: "1", b1: "1", b2: "1", b3: "1", obs: "1", ns: "1", nx: "1", mde: "1" })!.value).toBe("Meets criteria for Bipolar II disorder");
    expect(run("bars", { b: "6" })!.value).toBe("BARS 7");
    expect(run("dds-17", all(["eb1", "eb2", "eb3", "eb4", "eb5", "pd1", "pd2", "pd3", "pd4", "rd1", "rd2", "rd3", "rd4", "rd5", "id1", "id2", "id3"], "2"))!.value).toBe("3 · High distress");
    expect(run("dsm5-ptsd", { a1: "1", b1: "1", c1: "1", d1: "1", d2: "1", e1: "1", e2: "1", F: "1", G: "1", H: "1" })!.value).toBe("Meets DSM-5 criteria for PTSD");
    expect(run("mdi", { ...all(["m1", "m2", "m3"], "4"), ...all(["m4", "m5", "m6", "m7", "m8a", "m8b", "m9", "m10a", "m10b"], "0") })!.value).toBe("12 points · No depression");
    expect(run("pc-ptsd-5", { tr: "1", p1: "1", p2: "1", p3: "1", p4: "1" })!.value).toBe("4 points");
    expect(run("rome-iv-ibs", { pain: "1", r1: "1", r2: "1", on: "1", hard: "30", loose: "10" })!.value).toBe("Meets Rome IV criteria for IBS (IBS-C)");
    expect(run("scoff", { s: "1", c: "1" })!.value).toBe("2 points");
  });
});

describe("pulmonology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  const skipped = [19, 30, 33, 40, 42, 44, 46, 55, 84, 97, 102, 106, 110, 113];
  it("has the 113 tools in PDF order", () => {
    expect(toolsIn("Pulmonology").map((t) => t.number)).toEqual(Array.from({ length: 127 }, (_, i) => i + 1).filter((n) => !skipped.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("pulm-curb-65")!.fields).toEqual(findTool("curb-65")!.fields);
    expect(findTool("pulm-vaco-patients")!.fields).toEqual(findTool("vaco")!.fields);
    expect(findTool("acep-cap")!.summary!.length).toBeGreaterThan(0);
  });
  it("scores the new pulmonology tools", () => {
    expect(run("wells-pe", { dvt: "1", hr: "1" })!.value).toBe("4.5 points · Moderate risk");
    expect(run("perc", {})!.value).toBe("PERC negative");
    expect(run("psi-port", { sex: "0", age: "70", chf: "1", rr: "1" })!.value).toBe("100 points · Class IV");
    expect(run("pesi", { age: "80", male: "1", hr: "1" })!.value).toBe("110 points · Class IV");
    expect(run("lights-criteria", { pp: "4", sp: "6", pl: "100", sl: "200", uln: "250" })!.value).toBe("Exudate");
    expect(run("pack-years", { ppd: "1", yr: "30" })!.value).toBe("30 pack-years");
    expect(run("pf-ratio", { pao2: "80", fio2: "50" })!.value).toBe("P/F 160 mmHg");
    expect(run("rox-index", { spo2: "90", fio2: "0.5", rr: "30", h: "0" })!.value).toBe("ROX 6");
    expect(run("rsbi", { rr: "30", vt: "300" })!.value).toBe("RSBI 100");
    expect(run("static-compliance", { vt: "500", plat: "30", peep: "10" })!.value).toBe("Cstat 25 mL/cmH2O");
    expect(run("age-adjusted-d-dimer", { age: "70", u: "0" })!.value).toBe("Cut-off 700 ng/mL");
    expect(run("years-pe", { dd: "800" })!.value).toBe("PE excluded");
    expect(run("gold-copd", { ratio: "0.6", fev1: "40", mod: "2" })!.value).toBe("GOLD 3, group E");
    expect(run("bap-65", { b: "1", a: "1" })!.value).toBe("Class IV");
    expect(run("berlin-ards", { t: "1", img: "1", org: "1", peep: "1", pao2: "80", fio2: "0.5" })!.value).toBe("Moderate ARDS");
    expect(run("copd-cat", Object.fromEntries(["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"].map((k) => [k, "2"])))!.value).toBe("16 points");
    expect(run("hacor", { hr: "100", ph: "7.28", gcs: "12", pf: "300", rr: "20" })!.value).toBe("8 points · High risk");
    expect(run("gwtg-hf", { sbp: "120", bun: "30", na: "140", age: "70", hr: "90" })!.value).toBe("40 points");
    expect(run("utah-covid", { age: "65", dm: "1", vax: "0" })!.value).toBe("5.5 points · Below threshold");
    expect(run("lace-index", { l: "4", a: "1", c: "2", e: "1" })!.value).toBe("10 points");
    expect(run("lips", { shock: "1", fio2: "1", dm: "1" })!.value).toBe("4 points · Low risk");
    expect(run("reveal-2", { sub: "0", fc: "1", w: "0", bnp: "0" })!.value).toBe("6 points · Low risk");
    expect(run("4peps", { age: "2", male: "1" })!.value).toBe("2 points");
    expect(run("chosen", { age: "0", sat: "3", alb: "4" })!.value).toBe("55 points");
  });
});

describe("general surgery calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  const skipped = [28, 29, 31, 33, 38, 45, 46, 49, 51, 56, 62, 72, 78, 89, 90, 103, 114, 141];
  it("has the 124 tools in PDF order", () => {
    expect(toolsIn("General Surgery").map((t) => t.number)).toEqual(Array.from({ length: 142 }, (_, i) => i + 1).filter((n) => !skipped.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("gs-alvarado")!.fields).toEqual(findTool("alvarado")!.fields);
    expect(findTool("acute-pancreatitis-acg")!.summary!.length).toBeGreaterThan(0);
  });
  it("scores the new general surgery tools", () => {
    expect(run("child-pugh", { bili: "0", alb: "0", inr: "0", asc: "0", enc: "0" })!.value).toBe("5 points");
    const liver = { cr: "1", bili: "1", inr: "1", na: "130" };
    expect(run("meld", liver)!.value).toBe("MELD 6");
    expect(run("meld-na", liver)!.value).toBe("MELD-Na 15");
    expect(run("meld-na-optn", liver)!.value).toBe("MELD-Na (OPTN 2016 policy) 6");
    expect(run("fena", { sna: "140", scr: "2", una: "20", ucr: "100" })!.value).toBe("FENa 0.29%");
    expect(run("apache-ii", { age: "30", temp: "37", map: "90", hr: "80", rr: "16", fio2: "0.21", pao2: "90", ph: "7.4", na: "140", k: "4", cr: "1", hct: "40", wbc: "8", gcs: "15", adm: "0" })!.value).toBe("0 points");
    expect(run("abc-transfusion", { pen: "1", sbp: "1" })!.value).toBe("2 points");
    expect(run("bclc", { tb: "2", lf: "0", ps: "0" })!.value).toBe("Stage B (intermediate)");
    expect(run("iss", { hn: "0", face: "0", chest: "4", abd: "3", ext: "2", skin: "0" })!.value).toBe("ISS 29");
    expect(run("evendo", { inr: "1.5", ast: "70", plt: "75", bun: "20", hb: "12" })!.value).toBe("EVendo 6.41");
    expect(run("milan", { single: "1" })!.value).toBe("Within Milan criteria");
    expect(run("mrecist", { base: "100", cur: "60" })!.value).toBe("Partial response");
    expect(run("nri", { alb: "35", w: "60", uw: "70" })!.value).toBe("NRI 88.9");
    expect(run("rts", { gcs: "15", sbp: "120", rr: "16" })!.value).toBe("RTS 7.8408");
    expect(run("ripasa", { sx: "1", age: "0", dur: "0", guard: "1", rov: "1" })!.value).toBe("7 points");
    expect(run("rockall", { age: "0", sh: "0", com: "0", dx: "0", srh: "0" })!.value).toBe("0 points");
    expect(run("shock-index", { hr: "120", sbp: "100" })!.value).toBe("SI 1.2");
    expect(run("sipa", { age: "5", hr: "130", sbp: "100" })!.value).toBe("SIPA 1.3 · Elevated");
    expect(run("saps-ii", Object.fromEntries(["age", "hr", "sbp", "gcs", "pf", "bun", "uo", "na", "k", "hco3", "bili", "wbc", "chr", "adm"].map((k) => [k, "0"])))!.value).toBe("24 points");
    expect(run("tg18-cholangitis", { a1: "1", b1: "1", c1: "1", cv: "1" })!.value).toBe("Definite cholangitis · Grade III");
    expect(run("tg18-cholecystitis", { a1: "1", b1: "1" })!.value).toBe("Suspected cholecystitis · Grade I");
    expect(run("ukeld", { inr: "1", cr: "100", bili: "50", na: "135" })!.value).toBe("UKELD 54");
    expect(run("mayo-uc", { sf: "0", rb: "0", en: "0", pg: "0" })!.value).toBe("0 points · Remission");
    expect(run("prague-cm", { c: "2", m: "5" })!.value).toBe("C2M5");
    expect(run("irae-colitis", { st: "5" })!.value).toBe("Grade 2");
    expect(run("haps", {})!.value).toBe("Harmless course predicted");
    expect(run("forrest", { f: "0" })!.value).toBe("Forrest Ia");
    expect(run("glasgow-imrie", { p: "1", a: "1", n: "1" })!.value).toBe("3 points");
  });
});

describe("cardiology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  const skipped = [3, 23, 26, 34, 40, 53, 56, 65, 66, 67, 76, 108, 116, 119, 129, 137, 138, 142, 148, 153, 155, 159, 166, 171];
  it("has the 155 tools in PDF order", () => {
    expect(toolsIn("Cardiology").map((t) => t.number)).toEqual(Array.from({ length: 179 }, (_, i) => i + 1).filter((n) => !skipped.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("card-wells-dvt")!.fields).toEqual(findTool("wells-dvt")!.fields);
    expect(findTool("card-vaco-patients")!.compute).toBe(findTool("vaco")!.compute);
  });
  it("scores the new cardiology tools", () => {
    expect(run("heart-score", { hist: "2", ecg: "2", age: "1", rf: "1", trop: "0" })!.value).toBe("6 points");
    expect(run("heart-pathway", { hist: "0", ecg: "0", age: "1", rf: "1", trop: "0" })!.value).toBe("Low risk");
    expect(run("friedewald", { tc: "200", hdl: "50", tg: "150" })!.value).toBe("LDL-C 120 mg/dL");
    expect(run("friedewald", { tc: "200", hdl: "50", tg: "500" })!.value).toBe("Not reportable");
    expect(run("cardiac-power-output", { map: "70", co: "4" })!.value).toBe("0.62 W");
    expect(run("duke-treadmill", { dur: "9", st: "1", ang: "1" })!.value).toBe("DTS 0");
    expect(run("gillmore-attr", { bnp: "4000", gfr: "50" })!.value).toBe("Stage II");
    expect(run("timi-stemi", { age: "2", sbp: "1" })!.value).toBe("6 points");
    expect(run("canadian-tia", { first: "1", vert: "1" })!.value).toBe("-1 point");
    expect(run("crusade", { hct: "40", crcl: "100", hr: "70", sbp: "130", sex: "0" })!.value).toBe("8 points");
    expect(run("cart", { rr: "22", hr: "100", dbp: "60", age: "60" })!.value).toBe("12 points");
    expect(run("duke-ie", { M1: "1", M2: "1" })!.value).toBe("Definite IE");
    expect(run("duke-ie", { m1: "1", m2: "1", m3: "1" })!.value).toBe("Possible IE");
    expect(run("doac-score", { age: "4", gfr: "2", ap: "2", bl: "1" })!.value).toBe("10 points");
    expect(run("shanghai", { ecg: "0", hx: "0", fh: "0", gen: "0" })!.value).toBe("3.5 points");
    expect(run("ehmrg", { age: "70", sbp: "150", hr: "90", sat: "95", cr: "1", k: "1" })!.value).toBe("EHMRG -72");
    expect(run("acc-aha-hf-stage", { a: "1", b2: "1" })!.value).toBe("Stage B");
    expect(run("vancouver-chest-pain", { b: "1", c1: "1" })!.value).toBe("Low risk");
    expect(run("killip", { cls: "2" })!.value).toBe("Class III");
    expect(run("mets-ir", { glu: "100", tg: "150", bmi: "30", hdl: "50" })!.value).toBe("METS-IR 44.92");
    expect(run("framingham-hard-chd", { age: "55", sex: "0", tc: "213", hdl: "50", sbp: "120" })!.value).toBe("6.5%");
    expect(run("pcp-hf", { grp: "0", age: "50", bmi: "25", sbp: "120", glu: "90", tc: "200", hdl: "50", qrs: "90" })!.value).toBe("0.6%");
    expect(run("score2", { sex: "0", age: "50", sbp: "140", tc: "6.3", hdl: "1.4", reg: "0" })!.value).toBe("3.6%");
    expect(run("score2-op", { sex: "0", age: "75", sbp: "150", tc: "6", hdl: "1.4", reg: "0" })!.value).toBe("14.9%");
    expect(run("score2-diabetes", { sex: "0", age: "60", sbp: "140", dx: "50", tc: "5.5", hdl: "1.2", a1c: "55", gfr: "80", reg: "1" })!.value).toBe("13.9%");
    expect(run("hcm-risk-scd", { age: "40", mwt: "20", la: "45", lvot: "30" })!.value).toBe("2.6%");
    expect(run("reynolds", { sex: "1", age: "60", sbp: "130", crp: "2", tc: "200", hdl: "50" })!.value).toBe("2.5%");
    expect(run("cahp", { age: "60", set: "1", rhy: "1", nf: "5", lf: "20", ph: "7.2", epi: "1" })!.value).toBe("CAHP 194");
    expect(run("nrpe", { gfr: "60", ht: "170", wt: "70", scr: "100", ucr: "3000", una: "80" })!.value).toBe("33 mmol Na");
    expect(run("rpi", { ret: "5", rbc: "3", hct: "30", nhct: "45" })!.value).toBe("RPI 2.22");
    expect(run("subtle-anterior-stemi", { qtc: "400", qrs: "15", rv4: "10", ste: "2" })!.value).toBe("17.98");
  });
});

describe("gastroenterology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  const skipped = [25, 28, 33, 38, 79, 88, 105, 116, 118, 127, 128, 177, 195];
  it("has the 184 tools in PDF order", () => {
    expect(toolsIn("Gastroenterology").map((t) => t.number)).toEqual(Array.from({ length: 197 }, (_, i) => i + 1).filter((n) => !skipped.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("gi-meld")!.compute).toBe(findTool("meld")!.compute);
    expect(findTool("gi-parc")).toBeUndefined();
  });
  it("scores the new gastroenterology tools", () => {
    expect(run("fib-4", { age: "50", ast: "40", alt: "25", plt: "200" })!.value).toBe("FIB-4 2.00");
    expect(run("apri", { ast: "80", plt: "100" })!.value).toBe("APRI 2.00");
    expect(run("saag", { sa: "3", aa: "1.5" })!.value).toBe("SAAG 1.5 g/dL");
    expect(run("r-factor", { alt: "400", altu: "40", alp: "120", alpu: "120" })!.value).toBe("R 10");
    expect(run("glasgow-blatchford", { bun: "30", sex: "0", hb: "11", sbp: "95", mel: "1" })!.value).toBe("10 points");
    expect(run("albi", { bili: "17", alb: "40" })!.value).toBe("Grade 2 (-2.59)");
    expect(run("ranson", { et: "0", a1: "1", a2: "1", h1: "1" })!.value).toBe("3 points");
    expect(run("ranson", { et: "1", h4: "1" })!.value).toBe("0 points");
    expect(run("meld-combined", { sex: "1", bili: "2", cr: "1.5", inr: "1.5", na: "130", alb: "3" })!.value).toBe("MELD 3.0 24");
    expect(run("meld-combined", { sex: "1", bili: "2", cr: "1.5", inr: "1.5", na: "130", alb: "3" })!.detail).toContain("MELD 17 · MELD-Na 22");
    expect(run("travis", { st: "5", crp: "50" })!.value).toBe("Positive");
    expect(run("truelove-witts", { st: "7", t: "38", hr: "80", hb: "12", esr: "10" })!.value).toBe("Severe");
    expect(run("nutric", { age: "1", ap: "1", sofa: "1", co: "1", d: "1", il6: "0" })!.value).toBe("5 points");
    expect(run("nrs-2002", {})!.value).toBe("No risk at present");
    expect(run("montreal-ibd", { dz: "0", a: "1", l: "2", b: "1", p: "1" })!.value).toBe("A2 L3 B2p");
    expect(run("rome-iv-functional-heartburn", { i1: "1", i2: "1", i3: "1", i4: "1", t: "1" })!.value).toBe("Criteria met");
    expect(run("rome-iv-functional-heartburn", { i1: "1" })!.value).toBe("Criteria not met");
    expect(run("rome-iv-child-functional-nausea", { i1: "1", i3: "1", t: "1" })!.value).toBe("Functional Nausea");
    expect(run("parc", { set: "0", sex: "0", age: "10", dur: "1", wbc: "15", neut: "80", walk: "1", rlq: "1" })!.value).toMatch(/%$/);
  });
});

describe("hematology and oncology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  const skipped = [31, 34, 36, 38, 40, 50, 52, 63, 68, 78, 100, 101, 107, 115, 138, 139, 155, 166, 168, 172, 176, 183, 195];
  it("has the 189 tools in PDF order", () => {
    expect(toolsIn("Hematology and Oncology").map((t) => t.number)).toEqual(Array.from({ length: 212 }, (_, i) => i + 1).filter((n) => !skipped.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("heme-khorana")!.compute).toBe(findTool("khorana")!.compute);
  });
  it("scores the new hematology and oncology tools", () => {
    expect(run("ganzoni", { w: "70", t: "15", hb: "9" })!.value).toBe("1510 mg iron");
    expect(run("4ts-hit", { tc: "0", ti: "0", th: "2", ot: "0" })!.value).toBe("6 points");
    expect(run("plasmic", { p: "1", l: "1", a: "1", s: "1", m: "1", i: "1", c: "1" })!.value).toBe("7 points");
    expect(run("mascc", { bur: "0", hyp: "1", copd: "1", tum: "1", deh: "1", out: "1", age: "1" })!.value).toBe("26 points");
    expect(run("ipss-r", { cy: "1", bl: "0", hb: "2", plt: "1", anc: "1" })!.value).toBe("3.5 points");
    expect(run("mm-iss", { b2m: "2", alb: "4" })!.value).toBe("ISS stage I");
    expect(run("r-iss", { b2m: "6", alb: "3", ldh: "1" })!.value).toBe("R-ISS stage III");
    expect(run("hep-score", { on: "0", mag: "2", tt: "3", tr: "0", nad: "1", thr: "1", none: "1" })!.value).toBe("14 points");
    expect(run("hep-score", { on: "1", mag: "2", tt: "3", tr: "1", nad: "1", thr: "0" })!.value).toBe("7 points");
    expect(run("hct-ci", { tx: "0", arr: "1", rheum: "1", hep: "2", pul: "0", age: "1" })!.value).toBe("HCT-CI 6 · aaHCT-CI 7");
    expect(run("rai-cll", { ln: "1", hb: "12", plt: "150" })!.value).toBe("Stage I");
    expect(run("binet-cll", { c: "1", a: "1", s: "1", hb: "12", plt: "150" })!.value).toBe("Stage B");
    expect(run("sic-score", { inr: "2", plt: "1", sofa: "1" })!.detail).toContain("present");
    expect(run("wpss", { who: "3", k: "2", tx: "1" })!.value).toBe("6 points");
    expect(run("mipi", { age: "60", ecog: "0", ldh: "250", uln: "250", wbc: "10" })!.value).toBe("MIPI 3.06");
    expect(run("smm-kyle", { pc: "15", m: "3.5" })!.value).toBe("High risk");
    expect(run("hcc-hepatectomy-decompensation", { ph: "1", ext: "1" })!.value).toBe("High risk");
    expect(run("eutos", { b: "5", s: "10" })!.value).toBe("EUTOS 75");
    expect(run("flipi-24", { age: "65", ldh: "200", uln: "250", b2m: "2", hb: "13", wbc: "6" })!.value).toMatch(/24-month event risk$/);
  });
});

describe("rheumatology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 31 tools in PDF order", () => {
    expect(toolsIn("Rheumatology").map((t) => t.number)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("rheum-das28-crp")!.compute).toBe(findTool("das28-crp")!.compute);
  });
  it("scores the ASAS criteria", () => {
    expect(run("asas-axial-spa", { img: "1", ibp: "1" })!.value).toBe("Not applicable");
    expect(run("asas-axial-spa", { entry: "1", img: "1", b27: "1" })!.detail).toContain("imaging arm");
    expect(run("asas-axial-spa", { entry: "1", b27: "1", ibp: "1", uv: "1" })!.detail).toContain("clinical arm");
    expect(run("asas-axial-spa", { entry: "1", b27: "1", ibp: "1" })!.value).toBe("Criteria not met");
    expect(run("asas-peripheral-spa", { entry: "1", arth: "1", ibp: "1" })!.value).toBe("Criteria not met");
    expect(run("asas-peripheral-spa", { entry: "1", enth: "1", ibp: "1" })!.value).toBe("Criteria met");
    expect(run("asas-peripheral-spa", { entry: "2", b27: "1" })!.value).toBe("Criteria met");
  });
});

describe("vascular surgery calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 24 tools in PDF order", () => {
    expect(toolsIn("Vascular Surgery").map((t) => t.number)).toEqual(Array.from({ length: 26 }, (_, i) => i + 1).filter((n) => ![16, 23].includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("vasc-caprini")!.compute).toBe(findTool("caprini")!.compute);
  });
  it("scores WIfI and the Michigan PICC score", () => {
    expect(run("wifi", { ul: "2", ga: "0", im: "0", iv: "0.7", fi: "0" })!.value).toBe("W2 I1 fI0 · Stage 3");
    expect(run("wifi", { ul: "1", ga: "0", im: "2", iv: "70", fi: "0" })!.value).toBe("W1 I0 fI0 · Stage 1");
    expect(run("wifi", { ul: "0", ga: "3", im: "1", iv: "40", fi: "1" })!.value).toBe("W3 I3 fI1 · Stage 4");
    expect(run("wifi", { ul: "1", ga: "0", im: "1", iv: "70", fi: "1" })!.detail).toContain("amputation risk low; revascularization benefit moderate");
    expect(run("michigan-picc", { lum: "2", vte: "2", ca: "1" })!.value).toBe("8 points");
    expect(run("michigan-picc", { lum: "0", vte: "0" })!.value).toBe("0 points");
  });
});

describe("pain management calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 24 tools in PDF order", () => {
    expect(toolsIn("Pain Management").map((t) => t.number)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1).filter((n) => n !== 23));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("pain-mme")!.compute).toBe(findTool("mme")!.compute);
  });
  it("scores the PEG scale", () => {
    expect(run("peg-scale", { p: "6", e: "5", a: "4" })!.value).toBe("PEG 5.0");
    expect(run("peg-scale", { p: "11", e: "5", a: "4" })).toBeNull();
  });
});

describe("clinical nutrition calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 23 tools in PDF order", () => {
    expect(toolsIn("Clinical Nutrition").map((t) => t.number)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1).filter((n) => n !== 8 && n !== 13));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("nutr-friedewald")!.compute).toBe(findTool("friedewald")!.compute);
  });
  it("scores the new nutrition tools", () => {
    expect(run("waist-hip-ratio", { sex: "0", w: "95", h: "100" })!.value).toBe("WHR 0.95");
    expect(run("waist-hip-ratio", { sex: "1", w: "80", h: "100" })!.tone).toBe("ok");
    expect(run("idf-dar", { type: "1", dur: "1", hypo: "2", a1c: "0", tx: "5", smbg: "0", acute: "0", mvd: "0", egfr: "0", preg: "0", frail: "0", labor: "0", prev: "0", hours: "1" })!.value).toBe("9 points");
    expect(run("body-roundness-index", { w: "100", h: "170" })!.value).toBe("BRI 5.16");
    expect(run("c-peptide-glucose-ratio", { st: "0", cp: "2", glu: "200" })!.value).toBe("CGR 1.00");
    expect(run("c-peptide-glucose-ratio", { st: "1", cp: "600", glu: "100" })!.detail).toContain("> 5");
    expect(run("canrisk", { age: "2", sex: "1", bmi: "2", waist: "1", act: "1", veg: "0", bp: "1", glu: "0", baby: "0", fh: "1", eth: "0", edu: "0" })!.value).toBe("39 points");
  });
});

describe("nephrology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 58 tools in PDF order", () => {
    expect(toolsIn("Nephrology").map((t) => t.number)).toEqual(Array.from({ length: 61 }, (_, i) => i + 1).filter((n) => ![28, 30, 41].includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("neph-ckd-epi")!.compute).toBe(findTool("ckd-epi")!.compute);
  });
  it("scores the new nephrology tools", () => {
    expect(run("free-water-deficit", { sex: "0", ag: "1", w: "70", na: "160" })!.value).toBe("6.0 L free water");
    expect(run("bun-creatinine-ratio", { bun: "40", cr: "1" })!.value).toBe("Ratio 40.0");
    expect(run("feurea", { su: "40", sc: "2", uu: "300", uc: "100" })!.value).toBe("FEUrea 15.0%");
    expect(run("akin", { d1: "1", cr: "2", uo: "1" })!.value).toBe("AKIN stage 2");
    expect(run("akin", { cr: "0", uo: "0" })!.value).toBe("Not AKI by AKIN");
    expect(run("ckd-hiv", { age: "2", htn: "1", tdf: "1" })!.detail).toContain("10.9%");
    expect(run("imcd", { m1: "1", m2: "1", l1: "1", c3: "1", s3: "1", s4: "1" })!.detail).toContain("Severe iMCD");
    expect(run("kegfr", { sex: "0", age: "60", cb: "1", c1: "1.5", c2: "2", dt: "24" })!.value).toBe("keGFR 29 mL/min");
    expect(run("mcmahon", { age: "0", sex: "0", cr: "0", cause: "0", ph: "0" })!.value).toBe("0 points");
    expect(run("rifle", { cr: "1", gfr: "0", uo: "3" })!.value).toBe("F-O: Failure (oliguria)");
    expect(run("kfre", { age: "60", sex: "0", reg: "0", egfr: "30", acr: "300", alb: "4", phos: "4", bic: "24", ca: "9.4" })!.value).toMatch(/5-year kidney failure risk$/);
    expect(run("ain-risk", { cr: "3", bun: "30", sg: "1.010", pr: "0" })!.value).toMatch(/probability of AIN$/);
  });
});

describe("endocrinology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 64 tools in PDF order", () => {
    expect(toolsIn("Endocrinology").map((t) => t.number)).toEqual(Array.from({ length: 66 }, (_, i) => i + 1).filter((n) => n !== 44 && n !== 51));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("endo-friedewald")!.compute).toBe(findTool("friedewald")!.compute);
  });
  it("scores the new endocrinology tools", () => {
    expect(run("bwps", { t: "3", cns: "1", gi: "0", hr: "3", chf: "0", af: "1" })!.value).toBe("50 points");
    expect(run("findrisc", { sex: "1", age: "2", bmi: "2", w: "105", bp: "1", fh: "2" })!.value).toBe("17 points");
    expect(run("ada-risk", { age: "2", sex: "1", gdm: "1", htn: "1", bmi: "2" })!.value).toBe("6 points");
    expect(run("ausdrisk", { age: "2", sex: "1", eth: "0", w: "95", par: "1" })!.value).toBe("16 points");
    expect(run("beam-value", { bt: "200", am: "120" })!.value).toBe("BeAM 80 mg/dL");
    expect(run("dka-mpm", { co: "1", ph: "1", ins: "1", ms: "1" })!.value).toBe("18 points");
    expect(run("eoss", { met: "2", phy: "1", psy: "3" })!.value).toBe("EOSS stage 3");
    expect(run("hypoglycemia-risk", { prior: "1", ed: "0", ins: "1", age: "0" })!.value).toBe("High risk");
    expect(run("hypoglycemia-risk", { prior: "0", ed: "0", age: "0" })!.value).toBe("Low risk");
    expect(run("nafcs", { age: "0", on: "0", bmi: "1", pan: "2", sec: "1", tg: "1", ratio: "1", apob: "1" })!.value).toBe("100 points");
    expect(run("rfm", { sex: "0", h: "175", w: "95" })!.value).toBe("RFM 27.2%");
    expect(run("simon-broome", { age: "0", tc: "320", x: "1" })!.value).toBe("Definite FH");
    expect(run("cambridge-diabetes", { sex: "0", age: "60", bmi: "3", fh: "0", smk: "0" })!.value).toMatch(/^Probability/);
    expect(run("ap-prediction", { prior: "0", epi: "1", sev: "2", lip: "2" })!.value).toBe("7 points");
  });
});

describe("hepatology calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 59 tools in PDF order", () => {
    const skip = [28, 32, 43, 46, 48, 49, 53, 55, 56, 69];
    expect(toolsIn("Hepatology").map((t) => t.number)).toEqual(Array.from({ length: 69 }, (_, i) => i + 1).filter((n) => !skip.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("hep-child-pugh")!.compute).toBe(findTool("child-pugh")!.compute);
  });
  it("scores the new hepatology tools", () => {
    expect(run("bard", { bmi: "30", dm: "1", ast: "40", alt: "40" })!.value).toBe("4 points");
    expect(run("bard", { bmi: "24", ast: "20", alt: "40" })!.value).toBe("0 points");
    expect(run("reach-b", { sex: "1", age: "3", alt: "2", e: "1", dna: "3" })!.value).toBe("14 points");
    // CLIF-OF 8, age 50, WBC 10: 10 × (2.64 + 2 + 1.4506 − 2) = 41
    expect(run("clif-c-aclf", { age: "50", wbc: "10", liv: "1", kid: "1", brain: "0", coag: "0", circ: "0", resp: "0" })!.value).toBe("CLIF-C ACLF 41");
    // 1.5 + 0 + 0.54 ln 100 − 0.84 × 4 = 0.63
    expect(run("psc-mayo-revised", { age: "50", bili: "1", ast: "100", alb: "4" })!.value).toBe("R = 0.63");
  });
});

describe("trauma surgery calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 69 tools in PDF order", () => {
    expect(toolsIn("Trauma Surgery").map((t) => t.number)).toEqual(Array.from({ length: 71 }, (_, i) => i + 1).filter((n) => n !== 31 && n !== 70));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("trauma-iss")!.compute).toBe(findTool("iss")!.compute);
  });
  it("scores the new trauma tools", () => {
    // RR 22 (2), SpO2 95 (1), room air, temp normal, SBP 105 (1), HR 115 (2), alert = 6
    expect(run("news2", { rr: "3", o2: "0", spo2: "95", t: "2", sbp: "2", hr: "4", c: "0" })!.value).toBe("6 points");
    expect(run("news2", { rr: "2", o2: "1", spo2: "95", hcf: "1", t: "2", sbp: "3", hr: "2", c: "0" })!.value).toBe("4 points");
    expect(run("news", { rr: "2", sp: "3", o2: "0", t: "2", sbp: "3", hr: "2", c: "1" })!.detail).toMatch(/Red flag/);
    expect(run("ett-depth-tv", { sex: "0", h: "180" })!.value).toBe("ETT 22.0 cm · VT 450–600 mL");
    expect(run("bastion", { cl: "2", S: "1", C: "1" })!.value).toBe("Class 3SC");
    expect(run("blast-lung", { pf: "2", cxr: "2", bpf: "1" })!.value).toBe("5 points");
    expect(run("fast-exam", { st: "1", peri: "0", ruq: "2", luq: "0", sp: "0" })!.detail).toMatch(/emergent laparotomy/);
    expect(run("nexus-chest-ct", { dec: "1" })!.value).toBe("Major injury unlikely");
    expect(run("big-score", { bd: "8", inr: "1.6", gcs: "10" })!.value).toBe("BIG 17.0");
    expect(run("ribs", { n: "4", ct: "1" })!.value).toBe("RIBS 13");
  });
});

describe("neurologic critical care calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has all 69 tools in PDF order", () => {
    expect(toolsIn("Neurologic Critical Care").map((t) => t.number)).toEqual(Array.from({ length: 69 }, (_, i) => i + 1));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("ncc-nihss")!.compute).toBe(findTool("nihss")!.compute);
  });
  it("scores CPOT and MRC-ICU", () => {
    // Intubated: face 1 + body 2 + tension 1 + ventilator 1 = 5 (vocalisation ignored)
    expect(run("cpot", { int: "0", face: "1", body: "2", mt: "1", vent: "1", voc: "2" })!.value).toBe("5 points");
    expect(run("cpot", { int: "1", face: "0", body: "1", mt: "0", voc: "1" })!.value).toBe("2 points");
    // 2 antimicrobials (2) + vancomycin (3) + MV (2) + VTE + SUP (2) + specialist PN (3) = 12
    expect(run("mrc-icu", { abx: "2", vanc: "1", mv: "1", vte: "1", sup: "1", pn: "2" })!.value).toBe("12 points");
    expect(run("mrc-icu", { abx: "1.5" })).toBeNull();
  });
});

describe("geriatrics calculators", () => {
  const run = (id: string, state: Record<string, string>) => { const tool = findTool(id)!; return tool.compute!(makeValues(tool.fields ?? [], state)); };
  it("has the 76 tools in PDF order", () => {
    expect(toolsIn("Geriatrics").map((t) => t.number)).toEqual(Array.from({ length: 79 }, (_, i) => i + 1).filter((n) => ![42, 74, 75].includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
    expect(findTool("geri-moca")!.compute).toBe(findTool("moca")!.compute);
  });
  it("scores the new geriatrics tools", () => {
    expect(run("4at", { al: "0", amt: "1", att: "1", ac: "1" })!.value).toBe("6 points");
    expect(run("qsofa", { rr: "1", sbp: "1" })!.value).toBe("2 points");
    const cirs: Record<string, string> = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`s${i}`, "0"]));
    expect(run("cirs-g", { ...cirs, s0: "3", s1: "2", s8: "1" })!.detail).toMatch(/3 categories endorsed; severity index 2\.00; 1 system\(s\) at level 3, 0 at level 4/);
    expect(run("hospital-score", { h: "1", o: "0", s: "1", p: "1", it: "1", a: "1", l: "1" })!.value).toBe("8 points");
  });
});

describe("infectious disease calculators", () => {
  const run = (id: string, state: Record<string, string>) => findTool(id)!.compute!(makeValues(findTool(id)!.fields ?? [], state));
  const ids = ALL_TOOLS.filter((t) => t.specialty === "Infectious Disease");
  it("numbers 1–76 without the unsure entries", () => {
    const skip = [11, 27, 29, 34, 36, 41, 47, 54, 60, 74, 75, 76];
    expect(ids.map((t) => t.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 76 }, (_, k) => k + 1).filter((n) => !skip.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("reuses share compute", () => expect(findTool("id-curb-65")!.compute).toBe(findTool("curb-65")!.compute));
  it("worked examples", () => {
    expect(run("sirs-criteria", { t: "1", hr: "1", inf: "1" })?.value).toBe("Sepsis");
    expect(run("crb-65", { c: "1", age: "1" })?.value).toBe("2 points");
    expect(run("nlr", { n: "9", l: "1" })?.value).toBe("NLR 9.0");
    expect(run("shorr", { hosp: "1", icu: "1", dem: "1", cvd: "1" })?.value).toBe("6 points");
    expect(run("rasp", { src: "1", inoc: "0", tr: "3", vol: "3" })?.value).toBe("1 in 667");
    expect(run("menza", { sti: "1" })?.value).toBe("4 points");
    expect(run("shapiro-rule", { t: "1", age: "1" })?.value).toBe("Blood cultures indicated");
    expect(run("msofa", { spo2: "98", fio2: "0.21", cv: "0", gcs: "15", cr: "1" })?.value).toBe("0 points");
  });
});

describe("pediatric subspecialty tools", () => {
  it("all 22 sure entries are in Pediatrics", () => {
    const peds = ALL_TOOLS.filter((t) => t.specialty === "Pediatrics").map((t) => t.id);
    for (const id of ["sodium-hyperglycemia", "ckid-u25", "aap-hypertension", "bedside-schwartz", "ped-isth-bat", "kocher", "peld", "finnegan-nas", "step-by-step", "dhaka", "pednihss", "pecarn-iai", "ins-outs", "pts", "rebound-bilirubin", "eat-sleep-console", "nirudak", "medped-fh", "rule-of-7s-lyme", "pedsrc", "scorma", "ped-acute-leukemia-workup"]) expect(peds).toContain(id);
    expect(findTool("ped-isth-bat")!.compute).toBe(findTool("isth-bat")!.compute);
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
});

describe("primary care calculators", () => {
  const run = (id: string, state: Record<string, string>) => findTool(id)!.compute!(makeValues(findTool(id)!.fields ?? [], state));
  const pc = ALL_TOOLS.filter((t) => t.specialty === "Primary Care");
  it("numbers 1–302 without the partly-sure entries", () => {
    const skip = [68, 98, 118, 130, 221, 268, 292];
    expect(pc.map((t) => t.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 302 }, (_, k) => k + 1).filter((n) => !skip.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("reuses share compute", () => expect(findTool("prim-ham-a")!.compute).toBe(findTool("ham-a")!.compute));
  it("matches the spec check values", () => {
    expect(run("acef-ii", { age: "65", ef: "55", hct: "40" })?.value).toBe("1.8%");
    expect(run("acef-ii", { age: "75", ef: "30", cr: "1", em: "1", hct: "30" })?.value).toBe("84.1%");
    expect(run("peak-flow", { age: "40", ht: "175", sex: "0", grp: "0" })?.value).toBe("595 L/min");
    expect(run("peak-flow", { age: "40", ht: "175", sex: "0", grp: "3" })?.value).toBe("572 L/min");
    expect(run("martin-ldl", { tc: "200", hdl: "50", tg: "150" })?.value).toBe("124 mg/dL");
    expect(run("pfib-c", { sex: "1", alt: "60", wz: "2.5", ins: "20", glu: "90" })?.value).toBe("0.292");
    expect(run("prevent", { sex: "1", age: "50", tc: "200", hdl: "45", sbp: "160", egfr: "90", bmi: "35", dm: "1", htn: "1" })?.detail).toMatch(/ASCVD 9\.2%, heart failure 8\.1%\. 30-year CVD 53(\.0)?%, ASCVD 35\.4%, HF 39(\.0)?%/);
    expect(run("prevent", { sex: "1", age: "50", tc: "200", hdl: "45", sbp: "160", egfr: "90", bmi: "35", dm: "1", htn: "1" })?.value).toBe("10-yr CVD 14.7%");
    const iga = { age: "40", egfr: "60", map: "100", prot: "1.5", m: "1", e: "0", s: "1", t: "1", rasb: "1", mo: "60" };
    expect(run("igan-prediction", iga)?.value).toBe("26.5%");
    expect(run("igan-prediction", { ...iga, race: "1" })?.value).toBe("21.3%");
    expect(run("sex-shock", { sex: "1", pci: "1", crp: "10", cr: "90", ste: "1", ef: "1", age: "1", hr: "1" })?.value).toBe("3.1%");
    expect(run("benzo-conversion", { from: "0", dose: "1", to: "1" })?.value).toBe("25 mg Chlordiazepoxide");
    expect(run("ho-index", { sf: "3", dil: "1", alb: "0" })?.value).toBe("8 points");
    expect(run("atlas-cdi", { age: "1", abx: "1", wbc: "0", alb: "1", cr: "0" })?.detail).toMatch(/^Cure 81\.1%/);
  });
});

describe("internal medicine calculators", () => {
  const run = (id: string, state: Record<string, string>) => findTool(id)!.compute!(makeValues(findTool(id)!.fields ?? [], state));
  const im = ALL_TOOLS.filter((t) => t.specialty === "Internal Medicine");
  it("numbers 1–652 without the partly-sure and not-sure entries", () => {
    const skip = [28, 49, 57, 119, 129, 138, 184, 249, 264, 309, 347, 348, 443, 448, 477, 483, 487, 493, 550, 606, 633, 634, 635, 637];
    expect(im.map((t) => t.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 652 }, (_, k) => k + 1).filter((n) => !skip.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("reuses share compute", () => expect(findTool("im-rcvs2")!.compute).toBe(findTool("rcvs2")!.compute));
  it("computes the new tools", () => {
    expect(run("iv-drip-rate", { vol: "1000", df: "2", t: "480" })?.value).toBe("42 gtt/min");
    expect(run("grace", { age: "65", hr: "80", sbp: "120", cr: "1", k: "0" })?.value).toBe("91 points");
    expect(run("cdr", { m: "4", o: "4", j: "3", c: "3", h: "2", p: "1" })?.value).toBe("Global CDR 2");
    expect(run("pe-sard", { an: "1", syn: "1", ren: "1" })?.value).toBe("5 points");
    expect(run("sofa", { resp: "0", plt: "0", gcs: "0", bili: "0", cv: "0", ren: "0" })?.value).toBe("0 points");
    expect(run("gail", { age: "40", race: "0", men: "0", flb: "0", rel: "0", bio: "0", aty: "2" })?.value).toMatch(/^5-year \d/);
    expect(run("peds-sirs", { age: "3", t: "39", hr: "150", rr: "20", wbc: "10", inf: "1" })?.value).toBe("Sepsis");
  });
});

describe("emergency medicine calculators", () => {
  const run = (id: string, state: Record<string, string>) => findTool(id)!.compute!(makeValues(findTool(id)!.fields ?? [], state));
  const em = ALL_TOOLS.filter((t) => t.specialty === "Emergency Medicine");
  it("numbers 1–448 without the partly-sure and not-sure entries", () => {
    const skip = [98, 138, 144, 179, 225, 263, 325, 353, 360, 374, 421];
    expect(em.map((t) => t.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 448 }, (_, k) => k + 1).filter((n) => !skip.includes(n)));
    expect(new Set(ALL_TOOLS.map((t) => t.id)).size).toBe(ALL_TOOLS.length);
  });
  it("reuses share compute", () => expect(findTool("em-heart-pathway")!.compute).toBe(findTool("heart-pathway")!.compute));
  it("computes the new tools", () => {
    expect(run("brue-2", { age: "60", cy: "1" })?.value).toContain("7.9% recurrence");
    expect(run("t-macs", { t: "5" })?.value).toBe("1.3%");
    expect(run("steinhart-ahf", { age: "70", ptp: "50", bnp: "3000" })?.value).toBe("68%");
    expect(run("pedocs", { wr: "10", tot: "40" })?.value).toBe("80");
    expect(run("ed-coding", { p: "3", d: "1", k: "2" })?.value).toBe("CPT 99284");
    expect(run("epiphany", { ecog: "0" })?.value).toBe("Intermediate risk");
    expect(run("epiphany", { ecog: "0", ctrl: "1" })?.value).toBe("Low risk");
    expect(run("epiphany", { rule: "1", ecog: "2" })?.value).toBe("High risk");
    expect(run("cedocs", { cc: "2", w: "6", wr: "10", tot: "40", beds: "30", ann: "40000" })?.value).toBeTruthy();
  });
});
