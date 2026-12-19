import type { Field, Specialty, Tone, Tool, ToolResult, Values } from "./types";
import * as f from "./formulas";

const num = (key: string, label: string, unit?: string): Field => ({ type: "number", key, label, unit });
const sel = (key: string, label: string, options: [string, number][]): Field => ({ type: "select", key, label, options: options.map(([l, value]) => ({ label: l, value })) });
const chk = (key: string, label: string, points = 1): Field => ({ type: "check", key, label, points });
const sex = sel("sex", "Sex", [["Male", 1], ["Female", 0]]);
const r = f.round;
const ok = (...values: number[]) => values.every((v) => Number.isFinite(v) && v > 0);

/** Picks the first band whose upper bound is ≥ the score. */
function band(score: number, bands: [number, string, Tone][], unit = "points"): ToolResult {
  const hit = bands.find(([max]) => score <= max) ?? bands[bands.length - 1];
  return { value: `${score} ${unit === "points" && Math.abs(score) === 1 ? "point" : unit}`, detail: hit[1], tone: hit[2] };
}

/** Point-sum score: result once every select is chosen. */
const points = (bands: [number, string, Tone][]) => (v: Values) => (v.allSelected() ? band(v.total(), bands) : null);

/** Checklist: count of ticked boxes (or their points). */
const tally = (bands: [number, string, Tone][]) => (v: Values) => band(v.total(), bands);

/** Rule-out checklist: any ticked box means "not low risk". */
const ruleOut = (lowRisk: string, notLow: string) => (v: Values): ToolResult =>
  v.total() === 0 ? { value: "Low risk", detail: lowRisk, tone: "ok" } : { value: "Not low risk", detail: notLow, tone: "warn" };

/** All-of checklist: every box ticked means criteria met. */
const allOf = (count: number, met: string, notMet: string) => (v: Values): ToolResult =>
  v.total() === count ? { value: "Criteria met", detail: met, tone: "ok" } : { value: "Criteria not met", detail: notMet, tone: "warn" };

const DAY = 86_400_000;

const tools: Omit<Tool, "specialty">[] = [
  {
    id: "bmi-bsa", number: 1, name: "BMI Calculator (Body Mass Index and BSA)", purpose: "Body mass index and body surface area", kind: "calculator",
    keywords: ["bmi", "bsa", "mosteller", "dubois", "obesity", "weight", "height", "surface area"],
    fields: [num("w", "Weight", "kg"), num("h", "Height", "cm")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("h"))) return null;
      const b = r(f.bmi(v.n("w"), v.n("h")));
      const adult = b < 18.5 ? "underweight" : b < 25 ? "normal" : b < 30 ? "overweight" : b < 35 ? "obesity I" : b < 40 ? "obesity II" : "obesity III";
      const dubois = 0.007184 * v.n("w") ** 0.425 * v.n("h") ** 0.725;
      return { value: `BMI ${b} kg/m²`, detail: `BSA (Mosteller) ${r(f.bsaMosteller(v.n("w"), v.n("h")), 2)} m² · DuBois ${r(dubois, 2)} m². Adult category: ${adult}. Children 2–19 y: use CDC BMI-for-age percentile (< 5th underweight; 5th–< 85th healthy; 85th–< 95th overweight; ≥ 95th obesity; ≥ 120% of 95th severe obesity).`, tone: "info" };
    },
    reference: "Mosteller RD, N Engl J Med 1987; CDC growth charts"
  },
  {
    id: "pregnancy-due-dates", number: 2, name: "Pregnancy Due Dates Calculator", purpose: "Pregnancy dates from LMP, gestational age or conception", kind: "calculator",
    keywords: ["edd", "lmp", "due date", "gestational age", "naegele", "obstetric", "ivf", "conception"],
    fields: [sel("method", "Method", [["LMP", 0], ["Conception date", 1], ["Known GA on a date (ultrasound)", 2], ["IVF transfer date", 3]]), { type: "date", key: "date", label: "Date (LMP / conception / scan / transfer)" }, num("cycle", "LMP only: cycle length (default 28)", "days"), num("gaw", "Known GA only: weeks", "wk"), num("gad", "Known GA only: days", "d"), sel("emb", "IVF only: embryo age", [["Day 3", 3], ["Day 5", 5]])],
    compute: (v) => {
      const d = v.d("date"); const m = v.s("method");
      if (!Number.isFinite(d) || Number.isNaN(m)) return null;
      let edd: number;
      if (m === 0) edd = d + (280 + ((ok(v.n("cycle")) ? v.n("cycle") : 28) - 28)) * DAY;
      else if (m === 1) edd = d + 266 * DAY;
      else if (m === 2) { const ga = (Number.isFinite(v.n("gaw")) ? v.n("gaw") : NaN) * 7 + (Number.isFinite(v.n("gad")) ? v.n("gad") : 0); if (!Number.isFinite(ga)) return null; edd = d + (280 - ga) * DAY; }
      else { if (Number.isNaN(v.s("emb"))) return null; edd = d + (266 - v.s("emb")) * DAY; }
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const gaDays = 280 - Math.round((edd - today.getTime()) / DAY);
      const tri = gaDays < 98 ? "1st" : gaDays < 196 ? "2nd" : "3rd";
      const at = (w: number) => new Date(edd - (280 - w * 7) * DAY).toLocaleDateString();
      return { value: `EDD ${new Date(edd).toLocaleDateString()}`, detail: gaDays >= 0 ? `Today: ${Math.floor(gaDays / 7)} w ${gaDays % 7} d (${tri} trimester). 12 w ${at(12)} · 20 w ${at(20)} · 28 w ${at(28)} · 37 w ${at(37)}.` : "Date is after today.", tone: "info" };
    },
    reference: "Naegele's rule; ACOG Committee Opinion 700"
  },
  {
    id: "calcium-correction", number: 3, name: "Calcium Correction for Hypoalbuminemia and Hyperalbuminemia", purpose: "Albumin-corrected calcium", kind: "calculator",
    keywords: ["calcium", "albumin", "hypocalcemia", "hypercalcemia", "corrected calcium", "payne"],
    fields: [num("ca", "Serum calcium", "mg/dL"), num("alb", "Albumin", "g/dL"), num("norm", "Normal albumin (default 4.0)", "g/dL")],
    compute: (v) => {
      if (!ok(v.n("ca"), v.n("alb"))) return null;
      const c = f.correctedCalcium(v.n("ca"), v.n("alb"), ok(v.n("norm")) ? v.n("norm") : 4);
      return { value: `${r(c)} mg/dL`, detail: `${r(c / 4.008, 2)} mmol/L. Normal ≈ 8.5–10.5 mg/dL: ${c < 8.5 ? "hypocalcaemia" : c > 10.5 ? "hypercalcaemia" : "within range"}. Ionised calcium preferred in critical illness, CKD and neonates.`, tone: c < 8.5 || c > 10.5 ? "warn" : "ok" };
    },
    reference: "Payne RB, BMJ 1973"
  },
  {
    id: "ideal-body-weight", number: 4, name: "Ideal Body Weight and Adjusted Body Weight", purpose: "Ideal (Devine) and adjusted body weight", kind: "calculator",
    keywords: ["ibw", "abw", "devine", "dosing weight", "obesity"],
    fields: [sex, num("h", "Height", "cm"), num("w", "Actual weight", "kg")],
    compute: (v) => {
      if (!ok(v.n("h")) || Number.isNaN(v.s("sex"))) return null;
      const ibw = f.idealBodyWeight(v.n("h"), v.s("sex") === 1);
      const extra = ok(v.n("w")) ? ` Adjusted BW ${r(f.adjustedBodyWeight(ibw, v.n("w")))} kg · ${r((v.n("w") / ibw) * 100, 0)}% of IBW${v.n("w") > 1.2 * ibw ? " (> 120%: use ABW)" : ""}.` : "";
      return { value: `IBW ${r(ibw)} kg`, detail: `${extra} Devine is for height ≥ 152.4 cm${v.n("h") < 152.4 ? " — below this, use the paediatric BMI-50th-percentile method" : ""}.`, tone: v.n("h") < 152.4 ? "warn" : "info" };
    }
  },
  {
    id: "centor-mcisaac", number: 5, name: "Centor Score (Modified/McIsaac) for Strep Pharyngitis", purpose: "Probability of strep pharyngitis and management", kind: "score",
    keywords: ["strep", "pharyngitis", "sore throat", "gas", "tonsillitis", "mcisaac"],
    fields: [sel("age", "Age", [["3–14 years", 1], ["15–44 years", 0], ["≥ 45 years", -1]]), chk("exu", "Tonsillar exudate or swelling"), chk("nodes", "Tender/swollen anterior cervical nodes"), chk("temp", "Temperature > 38 °C"), chk("cough", "Cough absent")],
    compute: points([[0, "1–2.5% strep risk. No testing or antibiotics.", "ok"], [1, "5–10% risk. No testing or antibiotics.", "ok"], [2, "11–17% risk. Rapid strep test / culture.", "warn"], [3, "28–35% risk. Rapid strep test / culture.", "warn"], [5, "51–53% risk. Test and treat if positive.", "danger"]]),
    reference: "McIsaac WJ, CMAJ 1998"
  },
  {
    id: "maintenance-fluids", number: 6, name: "Maintenance Fluids Calculations", purpose: "Weight-based maintenance fluids", kind: "calculator",
    keywords: ["holliday segar", "4-2-1", "iv fluids", "maintenance", "fluid rate"],
    fields: [num("w", "Weight", "kg")],
    compute: (v) => { if (!ok(v.n("w"))) return null; const m = f.maintenanceFluids(v.n("w")); return { value: `${r(m.perHour)} mL/h`, detail: `${r(m.perDay, 0)} mL/day (Holliday-Segar 4-2-1 rule). Isotonic fluids recommended (AAP 2018).` }; },
    reference: "Holliday & Segar, Pediatrics 1957"
  },
  {
    id: "sodium-hyperglycemia", number: 7, name: "Sodium Correction for Hyperglycemia", purpose: "Corrected sodium in hyperglycemia", kind: "calculator",
    keywords: ["sodium", "hyperglycemia", "dka", "pseudohyponatremia", "katz", "hillier"],
    fields: [num("na", "Sodium", "mEq/L"), num("glu", "Glucose", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("na"), v.n("glu"))) return null;
      const h = r(f.correctedSodium(v.n("na"), v.n("glu"), 2.4)), k = r(f.correctedSodium(v.n("na"), v.n("glu"), 1.6));
      const state = (x: number) => (x < 135 ? "hyponatraemia" : x > 145 ? "hypernatraemia" : "normal");
      return { value: `${h} mEq/L (Hillier)`, detail: `Katz ${k} mEq/L. Hillier preferred when glucose > 400 mg/dL. Corrected: ${state(v.n("glu") > 400 ? h : k)} (normal 135–145).`, tone: "info" };
    },
    reference: "Katz NEJM 1973; Hillier Am J Med 1999"
  },
  {
    id: "steroid-conversion", number: 8, name: "Steroid Conversion Calculator", purpose: "Converts steroid doses by equivalency", kind: "calculator",
    keywords: ["steroid", "corticosteroid", "prednisone", "dexamethasone", "hydrocortisone", "equivalent"],
    fields: [sel("from", "From", f.steroidEquivalents.map((s) => [s.label, s.value])), num("dose", "Dose", "mg"), sel("to", "To", f.steroidEquivalents.map((s) => [s.label, s.value]))],
    compute: (v) => ok(v.n("dose"), v.s("from"), v.s("to")) ? { value: `${r((v.n("dose") / v.s("from")) * v.s("to"), 2)} mg`, detail: "Equivalent glucocorticoid dose (oral/IV). Mineralocorticoid effects differ." } : null
  },
  {
    id: "pecarn-head", number: 9, name: "PECARN Pediatric Head Injury/Trauma Algorithm", purpose: "Need for brain imaging after pediatric head injury", kind: "score",
    keywords: ["head injury", "tbi", "ct head", "trauma", "concussion", "pecarn"],
    fields: [sel("age", "Age", [["< 2 years", 0], ["≥ 2 years", 1]]), chk("high", "GCS ≤ 14, altered mental status, or palpable skull fracture (≥ 2 y: signs of basilar skull fracture)"), chk("loc", "< 2 y: LOC ≥ 5 s · ≥ 2 y: any LOC"), chk("mech", "Severe mechanism of injury"), chk("other", "< 2 y: occipital/parietal/temporal scalp hematoma or not acting normally · ≥ 2 y: vomiting or severe headache")],
    compute: (v) => {
      const a = v.s("age");
      if (Number.isNaN(a)) return null;
      if (v.c("high")) return { value: "CT recommended", detail: `≈ ${a === 0 ? "4.4" : "4.3"}% risk of clinically important TBI.`, tone: "danger" };
      if (v.c("loc") || v.c("mech") || v.c("other")) return { value: "Observation vs CT", detail: "≈ 0.9% risk. Favour CT for multiple findings, worsening symptoms, age < 3 months, or physician/parent preference.", tone: "warn" };
      return { value: "CT not recommended", detail: `${a === 0 ? "< 0.02" : "< 0.05"}% risk of clinically important TBI.`, tone: "ok" };
    },
    reference: "Kuppermann N, Lancet 2009"
  },
  {
    id: "alvarado", number: 10, name: "Alvarado Score for Acute Appendicitis", purpose: "Likelihood of appendicitis", kind: "score",
    keywords: ["appendicitis", "abdominal pain", "rlq", "mantrels"],
    fields: [chk("mig", "Migration of pain to RLQ"), chk("anor", "Anorexia"), chk("nv", "Nausea/vomiting"), chk("rlq", "RLQ tenderness", 2), chk("reb", "Rebound tenderness"), chk("temp", "Temperature ≥ 37.3 °C"), chk("wbc", "Leukocytosis > 10,000", 2), chk("shift", "Left shift (> 75% neutrophils)")],
    compute: tally([[4, "Appendicitis unlikely.", "ok"], [6, "Possible appendicitis.", "warn"], [8, "Probable appendicitis.", "danger"], [10, "Very probable appendicitis.", "danger"]]),
    reference: "Alvarado A, Ann Emerg Med 1986"
  },
  {
    id: "feverpain", number: 11, name: "FeverPAIN Score for Strep Pharyngitis", purpose: "Likelihood of strep throat", kind: "score",
    keywords: ["strep", "pharyngitis", "sore throat", "tonsillitis", "nice"],
    fields: [chk("fev", "Fever in past 24 h"), chk("pur", "Purulence (pharyngeal/tonsillar exudate)"), chk("att", "Attend rapidly (≤ 3 days of onset)"), chk("inf", "Severely inflamed tonsils"), chk("nc", "No cough or coryza")],
    compute: tally([[1, "13–18% strep. No antibiotic.", "ok"], [3, "34–40% strep. Consider no antibiotic or delayed (back-up) prescription.", "warn"], [5, "62–65% strep. Consider immediate antibiotic or delayed prescription.", "danger"]]),
    reference: "Little P, BMJ 2013; NICE NG84"
  },
  {
    id: "sodium-correction-rate", number: 12, name: "Sodium Correction Rate in Hyponatremia and Hypernatremia", purpose: "IV fluid type/rate to correct sodium safely", kind: "calculator",
    keywords: ["hyponatremia", "hypernatremia", "sodium", "adrogue madias", "hypertonic saline", "free water"],
    fields: [num("na", "Serum sodium", "mEq/L"), num("w", "Weight", "kg"), sel("tbw", "Patient (TBW fraction)", [["Child (0.6)", 0.6], ["Adult male (0.6)", 0.6], ["Adult female (0.5)", 0.5], ["Elderly male (0.5)", 0.5], ["Elderly female (0.45)", 0.45]]), sel("inf", "Infusate", [["3% NaCl (513)", 513], ["0.9% NaCl (154)", 154], ["Ringer's lactate (130)", 130], ["0.45% NaCl (77)", 77], ["0.2% NaCl (34)", 34], ["D5W (0)", 0]]), num("k", "Infusate potassium (default 0)", "mEq/L"), num("target", "Target change per 24 h (default 8)", "mEq/L")],
    compute: (v) => {
      if (!ok(v.n("na"), v.n("w"), v.s("tbw")) || Number.isNaN(v.s("inf"))) return null;
      const tbw = v.n("w") * v.s("tbw");
      const delta = f.sodiumChangePerLiter(v.n("na"), v.s("inf"), v.n("w"), v.s("tbw"), Number.isFinite(v.n("k")) ? v.n("k") : 0);
      const target = ok(v.n("target")) ? v.n("target") : 8;
      const liters = target / Math.abs(delta);
      const fwd = v.n("na") > 145 ? ` Free-water deficit ${r(tbw * (v.n("na") / 140 - 1), 2)} L.` : "";
      return { value: `${delta > 0 ? "+" : ""}${r(delta, 2)} mEq/L per 1 L`, detail: `${r(liters, 2)} L over 24 h = ${r((liters * 1000) / 24, 0)} mL/h for a ${target} mEq/L change.${fwd} Max: hyponatraemia 8–10, hypernatraemia 10–12 mEq/L per 24 h. Add maintenance and ongoing losses separately; recheck Na every 2–4 h.`, tone: "info" };
    },
    reference: "Adrogué & Madias, N Engl J Med 2000"
  },
  {
    id: "eag", number: 13, name: "Estimated Average Glucose (eAG) From HbA1C", purpose: "Average glucose from HbA1c", kind: "calculator",
    keywords: ["hba1c", "a1c", "glucose", "diabetes", "eag"],
    fields: [num("a1c", "HbA1c", "%")],
    compute: (v) => ok(v.n("a1c")) ? { value: `${r(f.estimatedAverageGlucose(v.n("a1c")), 0)} mg/dL`, detail: `${r(1.59 * v.n("a1c") - 2.59, 1)} mmol/L (ADAG).`, tone: "info" } : null,
    reference: "Nathan DM (ADAG), Diabetes Care 2008"
  },
  {
    id: "urine-output", number: 14, name: "Urine Output and Fluid Balance", purpose: "24-hour urine output", kind: "calculator",
    keywords: ["urine output", "oliguria", "polyuria", "fluid balance", "aki", "ml/kg/h"],
    fields: [num("w", "Weight", "kg"), num("h", "Time period", "hours"), num("uo", "Urine output", "mL"), num("in", "Total intake (optional)", "mL"), num("oo", "Other output (optional)", "mL")],
    compute: (v) => {
      if (!ok(v.n("uo"), v.n("w"), v.n("h"))) return null;
      const rate = v.n("uo") / (v.n("w") * v.n("h"));
      const bal = Number.isFinite(v.n("in")) ? ` Fluid balance ${r(v.n("in") - (v.n("uo") + (Number.isFinite(v.n("oo")) ? v.n("oo") : 0)), 0)} mL.` : "";
      const label = rate < 0.5 ? "Oliguria in adults (< 0.5) and children (< 1)." : rate < 1 ? "Oliguria in children (< 1 mL/kg/h); infants < 1–2." : rate > 3 ? "Polyuria in children (> 3 mL/kg/h)." : "Normal range.";
      return { value: `${r(rate, 2)} mL/kg/h`, detail: `${r((v.n("uo") / v.n("h")) * 24, 0)} mL/24 h. ${label}${bal}`, tone: rate < 1 ? "danger" : rate > 3 ? "warn" : "ok" };
    }
  },
  {
    id: "ckid-u25", number: 15, name: "Chronic Kidney Disease in Children (CKiD) U25 eGFR Calculator", purpose: "eGFR from creatinine, ages 1-25", kind: "calculator",
    keywords: ["egfr", "gfr", "ckd", "creatinine", "cystatin", "kidney", "renal", "ckid"],
    fields: [sex, num("age", "Age (decimal)", "years"), num("h", "Height", "cm"), num("scr", "Serum creatinine (optional)", "mg/dL"), num("cys", "Cystatin C (optional)", "mg/L")],
    compute: (v) => {
      if (!ok(v.n("age")) || Number.isNaN(v.s("sex"))) return null;
      const male = v.s("sex") === 1;
      const cr = ok(v.n("h"), v.n("scr")) ? f.ckidU25(v.n("age"), male, v.n("h"), v.n("scr")) : NaN;
      const cy = ok(v.n("cys")) ? f.ckidU25Cystatin(v.n("age"), male, v.n("cys")) : NaN;
      const parts = [Number.isFinite(cr) && `creatinine ${r(cr)}`, Number.isFinite(cy) && `cystatin C ${r(cy)}`].filter(Boolean);
      if (!parts.length) return null;
      const e = Number.isFinite(cr) && Number.isFinite(cy) ? (cr + cy) / 2 : Number.isFinite(cr) ? cr : cy;
      return { value: `${r(e)} mL/min/1.73m² (${f.ckdStage(e)})`, detail: `${parts.join(" · ")}${parts.length === 2 ? " — combined average" : ""}. Ages 1–25.`, tone: e < 60 ? "warn" : "ok" };
    },
    reference: "Pierce CB, Kidney Int 2021"
  },
  {
    id: "aap-hypertension", number: 17, name: "AAP Pediatric Hypertension Guidelines", purpose: "Diagnoses pediatric hypertension (AAP)", kind: "score",
    keywords: ["blood pressure", "hypertension", "bp", "aap 2017"],
    fields: [sel("age", "Age", [["≥ 13 years (static thresholds)", 1], ["1–12 years (enter percentile)", 0]]), num("sbp", "Systolic BP", "mmHg"), num("dbp", "Diastolic BP", "mmHg"), sel("pct", "1–12 y only: BP percentile for age, sex, height", [["< 90th", 0], ["90th to < 95th (or ≥ 120/80)", 1], ["95th to < 95th + 12 mmHg (or 130–139/80–89)", 2], ["≥ 95th + 12 mmHg (or ≥ 140/90)", 3]])],
    compute: (v) => {
      const labels: [string, Tone][] = [["Normal BP", "ok"], ["Elevated BP", "warn"], ["Stage 1 hypertension", "danger"], ["Stage 2 hypertension", "danger"]];
      if (v.s("age") === 0) { const p = v.s("pct"); return Number.isNaN(p) ? null : { value: labels[p][0], detail: "Confirm with repeat readings (auscultation) on separate visits.", tone: labels[p][1] }; }
      if (v.s("age") !== 1 || !ok(v.n("sbp"), v.n("dbp"))) return null;
      const s = v.n("sbp"), d = v.n("dbp");
      const i = s >= 140 || d >= 90 ? 3 : s >= 130 || d >= 80 ? 2 : s >= 120 ? 1 : 0;
      return { value: labels[i][0], detail: "Thresholds for ≥ 13 y: < 120/< 80 normal; 120–129/< 80 elevated; 130–139/80–89 stage 1; ≥ 140/90 stage 2.", tone: labels[i][1] };
    },
    reference: "Flynn JT, Pediatrics 2017"
  },
  {
    id: "pas-appendicitis", number: 18, name: "Pediatric Appendicitis Score (PAS)", purpose: "Appendicitis in children", kind: "score",
    keywords: ["appendicitis", "abdominal pain", "samuel", "rlq"],
    fields: [chk("hop", "Cough/percussion/hopping tenderness in RLQ", 2), chk("rlq", "RLQ tenderness", 2), chk("anor", "Anorexia"), chk("fev", "Fever ≥ 38 °C"), chk("nv", "Nausea/vomiting"), chk("mig", "Migration of pain to RLQ"), chk("wbc", "Leukocytosis > 10,000"), chk("anc", "Neutrophilia (ANC > 7,500)")],
    compute: tally([[3, "Low risk. Appendicitis unlikely.", "ok"], [6, "Equivocal. Consider imaging/observation.", "warn"], [10, "High risk. Surgical consult.", "danger"]]),
    reference: "Samuel M, J Pediatr Surg 2002"
  },
  {
    id: "dutch-fh", number: 19, name: "Dutch Criteria for Familial Hypercholesterolemia (FH)", purpose: "Diagnoses familial hypercholesterolemia", kind: "score",
    keywords: ["familial hypercholesterolemia", "fh", "ldl", "cholesterol", "lipid", "dlcn"],
    fields: [
      sel("fam", "Family history", [["None", 0], ["1st-degree relative with premature CAD or LDL > 95th pct", 1], ["1st-degree relative with tendon xanthoma/arcus, or child < 18 y with LDL > 95th pct", 2]]),
      sel("hx", "Personal history", [["None", 0], ["Premature cerebral or peripheral vascular disease", 1], ["Premature CAD", 2]]),
      sel("exam", "Physical exam", [["None", 0], ["Arcus cornealis before age 45", 4], ["Tendon xanthomas", 6]]),
      sel("ldl", "Untreated LDL-C", [["< 155 mg/dL", 0], ["155–189 mg/dL", 1], ["190–249 mg/dL", 3], ["250–329 mg/dL", 5], ["≥ 330 mg/dL", 8]]),
      sel("dna", "Functional LDLR/APOB/PCSK9 mutation", [["No / not tested", 0], ["Yes", 8]])
    ],
    compute: points([[2, "FH unlikely.", "ok"], [5, "Possible FH.", "warn"], [8, "Probable FH.", "danger"], [99, "Definite FH.", "danger"]]),
    reference: "World Health Organization 1999 (Dutch Lipid Clinic Network)"
  },
  {
    id: "air-score", number: 20, name: "Appendicitis Inflammatory Response (AIR) Score", purpose: "Appendicitis from clinical and lab findings", kind: "score",
    keywords: ["appendicitis", "crp", "abdominal pain", "air"],
    fields: [chk("vom", "Vomiting"), chk("rif", "Pain in right iliac fossa"), sel("reb", "Rebound tenderness / muscular defense", [["None", 0], ["Light", 1], ["Medium", 2], ["Strong", 3]]), chk("temp", "Temperature ≥ 38.5 °C"), sel("pmn", "Neutrophils", [["< 70%", 0], ["70–84%", 1], ["≥ 85%", 2]]), sel("wbc", "WBC", [["< 10 × 10⁹/L", 0], ["10–14.9 × 10⁹/L", 1], ["≥ 15 × 10⁹/L", 2]]), sel("crp", "CRP", [["< 10 mg/L", 0], ["10–49 mg/L", 1], ["≥ 50 mg/L", 2]])],
    compute: points([[4, "Low probability. Outpatient follow-up if unaltered.", "ok"], [8, "Indeterminate. Observe, imaging or diagnostic laparoscopy.", "warn"], [12, "High probability. Surgical exploration.", "danger"]]),
    reference: "Andersson M, World J Surg 2008"
  },
  {
    id: "bedside-schwartz", number: 21, name: "Revised Schwartz Equation for Glomerular Filtration Rate (GFR) (2009)", purpose: "Pediatric GFR estimate", kind: "calculator",
    keywords: ["egfr", "gfr", "schwartz", "creatinine", "kidney", "renal", "bedside"],
    fields: [num("h", "Height", "cm"), num("scr", "Serum creatinine (enzymatic)", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("h"), v.n("scr"))) return null;
      const e = Math.round(f.bedsideSchwartz(v.n("h"), v.n("scr")));
      const stage = e >= 90 ? "G1 (normal)" : e >= 60 ? "G2" : e >= 30 ? "G3" : e >= 15 ? "G4" : "G5";
      return { value: `${e} mL/min/1.73m²`, detail: `${stage}. eGFR = 0.413 × height / creatinine. Validated ages 1–16 with CKD.`, tone: e < 60 ? "warn" : "ok" };
    },
    reference: "Schwartz GJ, J Am Soc Nephrol 2009"
  },
  {
    id: "pews", number: 22, name: "Pediatric Early Warning Score (PEWS)", purpose: "Risk of clinical deterioration in children", kind: "score",
    keywords: ["pews", "deterioration", "early warning", "rapid response", "brighton"],
    fields: [
      sel("beh", "Behaviour", [["Playing / appropriate", 0], ["Sleeping", 1], ["Irritable", 2], ["Lethargic, confused, or reduced response to pain", 3]]),
      sel("cv", "Cardiovascular", [["Pink or CRT 1–2 s", 0], ["Pale/dusky or CRT 3 s", 1], ["Grey/mottled, CRT 4 s, or HR 20 above normal", 2], ["Grey/mottled and CRT ≥ 5 s, HR 30 above normal, or bradycardia", 3]]),
      sel("resp", "Respiratory", [["Normal, no retractions", 0], ["RR > 10 above normal, accessory muscles, or FiO2 ≥ 30% / ≥ 3 L/min", 1], ["RR > 20 above normal, retractions, or FiO2 ≥ 40% / ≥ 6 L/min", 2], ["RR 5 below normal with retractions/grunting, or FiO2 ≥ 50% / ≥ 8 L/min", 3]]),
      chk("neb", "Nebulisers every 15 min", 2), chk("vom", "Persistent postoperative vomiting", 2)
    ],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.total();
      const any3 = [v.s("beh"), v.s("cv"), v.s("resp")].includes(3);
      if (t >= 5 || any3) return { value: `${t} points`, detail: "Urgent review / rapid response team (≥ 5 or any single 3).", tone: "danger" };
      if (t === 4) return { value: `${t} points`, detail: "Notify physician for review.", tone: "danger" };
      if (t === 3) return { value: `${t} points`, detail: "Increase observation frequency; inform nurse in charge.", tone: "warn" };
      return { value: `${t} points`, detail: "Routine observations.", tone: "ok" };
    },
    reference: "Monaghan A, Paediatr Nurs 2005"
  },
  {
    id: "dsm5-mdd", number: 23, name: "DSM-5 Criteria for Major Depressive Disorder", purpose: "Diagnostic criteria for MDD", kind: "score",
    keywords: ["depression", "mdd", "mood", "psychiatry", "dsm"],
    fields: [chk("mood", "A1 Depressed mood (children: can be irritable)"), chk("anh", "A2 Markedly diminished interest or pleasure"), chk("wt", "A3 Weight/appetite change (children: failure to make expected gains)"), chk("sleep", "A4 Insomnia or hypersomnia"), chk("psy", "A5 Psychomotor agitation or retardation"), chk("fat", "A6 Fatigue or loss of energy"), chk("worth", "A7 Worthlessness or excessive guilt"), chk("conc", "A8 Diminished concentration or indecisiveness"), chk("sui", "A9 Recurrent thoughts of death or suicidal ideation"), chk("b", "B Clinically significant distress or impairment", 0), chk("c", "C Not attributable to substance or medical condition", 0), chk("d", "D Not better explained by a psychotic disorder", 0), chk("e", "E Never had a manic or hypomanic episode", 0)],
    compute: (v) => {
      const n = v.total();
      const a = n >= 5 && (v.c("mood") || v.c("anh"));
      const met = a && v.c("b") && v.c("c") && v.c("d") && v.c("e");
      return { value: met ? "Meets DSM-5 criteria for MDD" : "Does not meet criteria", detail: `${n}/9 A-symptoms (need ≥ 5 incl. A1 or A2, same ≥ 2-week period) plus B–E.${v.c("sui") ? " Suicidal ideation present: assess safety now." : ""}`, tone: met || v.c("sui") ? "danger" : "info" };
    },
    reference: "APA, DSM-5 2013"
  },
  {
    id: "westley-croup", number: 25, name: "Westley Croup Score", purpose: "Croup severity (mainly research use)", kind: "score",
    keywords: ["croup", "stridor", "laryngotracheobronchitis", "barking cough"],
    fields: [sel("loc", "Level of consciousness", [["Normal (incl. asleep)", 0], ["Disoriented", 5]]), sel("cy", "Cyanosis", [["None", 0], ["With agitation", 4], ["At rest", 5]]), sel("str", "Stridor", [["None", 0], ["With agitation", 1], ["At rest", 2]]), sel("air", "Air entry", [["Normal", 0], ["Decreased", 1], ["Markedly decreased", 2]]), sel("ret", "Retractions", [["None", 0], ["Mild", 1], ["Moderate", 2], ["Severe", 3]])],
    compute: points([[2, "Mild: oral dexamethasone, likely discharge.", "ok"], [7, "Moderate: dexamethasone ± nebulised epinephrine, observe.", "warn"], [11, "Severe: dexamethasone + nebulised epinephrine, admit.", "danger"], [17, "Impending respiratory failure: ICU.", "danger"]]),
    reference: "Westley CR, Am J Dis Child 1978"
  },
  {
    id: "acetaminophen-nac", number: 26, name: "Acetaminophen Overdose and NAC Dosing", purpose: "NAC dosing and 4-hour toxicity nomogram", kind: "calculator",
    keywords: ["acetaminophen", "paracetamol", "nac", "n-acetylcysteine", "overdose", "rumack matthew", "toxicity", "poisoning"],
    fields: [num("w", "Weight", "kg"), num("t", "Hours since single acute ingestion", "h"), num("lvl", "Serum acetaminophen level", "µg/mL"), sel("reg", "NAC regimen", [["IV 3-bag (21 h)", 0], ["IV 2-bag", 1], ["Oral (72 h)", 2]])],
    compute: (v) => {
      const parts: string[] = [];
      let value = "";
      let tone: Tone = "info";
      const t = v.n("t");
      if (Number.isFinite(t) && t >= 0 && Number.isFinite(v.n("lvl"))) {
        if (t < 4) { value = "Repeat level at 4 h"; parts.push("Levels before 4 h cannot be plotted."); }
        else if (t > 24) { value = "Beyond nomogram"; tone = "warn"; parts.push("> 24 h, unknown time or staggered: treat if level detectable or ALT elevated."); }
        else {
          const line = f.acetaminophenTreatmentLine(t);
          const treat = v.n("lvl") >= line;
          value = treat ? "Above treatment line: give NAC" : "Below treatment line";
          tone = treat ? "danger" : "ok";
          parts.push(`150-line at ${t} h = ${r(line)} µg/mL (UK 100-line ${r(line * 2 / 3)}).`);
        }
      }
      if (ok(v.n("w"))) {
        const w = Math.min(v.n("w"), 100);
        const reg = Number.isNaN(v.s("reg")) ? 0 : v.s("reg");
        parts.push(reg === 0 ? `IV 21-h: ${r(150 * w, 0)} mg over 60 min, then ${r(50 * w, 0)} mg over 4 h, then ${r(100 * w, 0)} mg over 16 h (300 mg/kg).` : reg === 1 ? `IV 2-bag: ${r(200 * w, 0)} mg over 4 h, then ${r(100 * w, 0)} mg over 16 h.` : `Oral: ${r(140 * w, 0)} mg load, then ${r(70 * w, 0)} mg every 4 h × 17 doses.`);
        parts.push("Weight capped at 100 kg; weight-adjust paediatric dilution volumes.");
        value ||= "NAC doses";
      }
      return value ? { value, detail: parts.join(" "), tone } : null;
    },
    reference: "Rumack & Matthew, Pediatrics 1975; Smilkstein MJ, NEJM 1988"
  },
  {
    id: "apgar", number: 27, name: "APGAR Score", purpose: "Newborn assessment at 1 and 5 minutes", kind: "score",
    keywords: ["newborn", "neonate", "delivery", "resuscitation", "apgar"],
    fields: [sel("a", "Appearance (color)", [["Blue/pale all over", 0], ["Blue extremities, pink body", 1], ["Pink all over", 2]]), sel("p", "Pulse", [["Absent", 0], ["< 100/min", 1], ["≥ 100/min", 2]]), sel("g", "Grimace (reflex irritability)", [["No response", 0], ["Grimace", 1], ["Cry, sneeze, cough, pulls away", 2]]), sel("ac", "Activity (muscle tone)", [["Limp", 0], ["Some flexion", 1], ["Active motion", 2]]), sel("re", "Respiration", [["Absent", 0], ["Weak, irregular, gasping", 1], ["Strong cry", 2]])],
    compute: points([[3, "Low. Needs immediate resuscitation.", "danger"], [6, "Moderately abnormal.", "warn"], [10, "Reassuring.", "ok"]]),
    reference: "Apgar V, Curr Res Anesth Analg 1953"
  },
  {
    id: "api", number: 28, name: "Asthma Predictive Index (API)", purpose: "Likelihood of developing childhood asthma", kind: "score",
    keywords: ["asthma", "wheeze", "castro-rodriguez", "preschool"],
    fields: [chk("wh", "Frequent wheezing: ≥ 4 episodes/year, ≥ 1 physician-confirmed (required)", 0), chk("pa", "Major: parent with physician-diagnosed asthma", 10), chk("ecz", "Major: physician-diagnosed eczema", 10), chk("ar", "Minor: physician-diagnosed allergic rhinitis"), chk("wac", "Minor: wheezing apart from colds"), chk("eos", "Minor: eosinophilia ≥ 4%")],
    compute: (v) => v.c("wh") && v.total() >= 2 // 1 major (10) or 2 minor (1 each)
      ? { value: "Positive API", detail: "≈ 4–10× higher odds of active asthma at age 6–13 (PPV ≈ 47–77%).", tone: "danger" }
      : { value: "Negative API", detail: "> 95% chance of not developing asthma (NPV ≈ 95%).", tone: "ok" },
    reference: "Castro-Rodriguez JA, Am J Respir Crit Care Med 2000"
  },
  {
    id: "bacterial-meningitis-score", number: 29, name: "Bacterial Meningitis Score for Children", purpose: "Rules out bacterial meningitis", kind: "score",
    keywords: ["meningitis", "csf", "lumbar puncture", "bms", "nigrovic"],
    fields: [chk("gram", "Positive CSF Gram stain", 2), chk("canc", "CSF ANC ≥ 1,000 cells/µL"), chk("prot", "CSF protein ≥ 80 mg/dL"), chk("panc", "Peripheral blood ANC ≥ 10,000 cells/µL"), chk("sz", "Seizure at or before presentation")],
    compute: (v) => v.total() === 0 ? { value: "0 points: very low risk", detail: "Very low risk of bacterial meningitis (NPV ≈ 99.9%). Use only for age > 2 months with CSF pleocytosis, without prior antibiotics.", tone: "ok" } : { value: `${v.total()} points: not very low risk`, detail: "Cannot exclude bacterial meningitis; treat empirically.", tone: "danger" },
    reference: "Nigrovic LE, JAMA 2007"
  },
  {
    id: "basal-energy", number: 30, name: "Basal Energy Expenditure", purpose: "Daily energy expenditure", kind: "calculator",
    keywords: ["bee", "harris benedict", "calories", "nutrition", "kcal", "metabolic"],
    fields: [sex, num("w", "Weight", "kg"), num("h", "Height", "cm"), num("age", "Age", "years"), num("act", "Activity factor (optional: 1.2 bed rest, 1.3 ambulatory)"), num("str", "Stress factor (optional, 1.0–2.0)")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("h"), v.n("age")) || Number.isNaN(v.s("sex"))) return null;
      const bee = f.basalEnergyExpenditure(v.s("sex") === 1, v.n("w"), v.n("h"), v.n("age"));
      const tot = bee * (ok(v.n("act")) ? v.n("act") : 1) * (ok(v.n("str")) ? v.n("str") : 1);
      return { value: `${r(bee, 0)} kcal/day`, detail: `${ok(v.n("act")) || ok(v.n("str")) ? `Total ≈ ${r(tot, 0)} kcal/day. ` : ""}Harris-Benedict; for children prefer Schofield or WHO equations.`, tone: "info" };
    },
    reference: "Harris & Benedict 1919"
  },
  {
    id: "bops", number: 31, name: "Behavioral Observational Pain Scale (BOPS) for Post-Op Pediatric Pain", purpose: "Postoperative pain, ages 1-7", kind: "score",
    keywords: ["pain", "postoperative", "post-op", "analgesia", "behavioral"],
    fields: [sel("face", "Facial expression", [["Neutral/positive", 0], ["Negative (worried)", 1], ["Negative (grimace, crying)", 2]]), sel("verb", "Verbalization", [["Normal conversation, laughing", 0], ["Complaining, not about pain", 1], ["Crying, screaming, complaining of pain", 2]]), sel("body", "Body position", [["Inactive, relaxed", 0], ["Restless, moving", 1], ["Protective of wound, tense", 2]])],
    compute: points([[2, "No analgesia needed.", "ok"], [6, "Give analgesia (score ≥ 3).", "danger"]]),
    reference: "Hesselgard K, Acta Paediatr 2007"
  },
  {
    id: "bishop", number: 32, name: "Bishop Score for Vaginal Delivery and Induction of Labor", purpose: "Likelihood of successful vaginal delivery", kind: "score",
    keywords: ["labor induction", "cervix", "obstetric", "delivery", "bishop"],
    fields: [sel("dil", "Dilation", [["Closed", 0], ["1–2 cm", 1], ["3–4 cm", 2], ["≥ 5 cm", 3]]), sel("eff", "Effacement", [["0–30%", 0], ["40–50%", 1], ["60–70%", 2], ["≥ 80%", 3]]), sel("sta", "Station", [["−3", 0], ["−2", 1], ["−1 or 0", 2], ["+1 or +2", 3]]), sel("con", "Consistency", [["Firm", 0], ["Medium", 1], ["Soft", 2]]), sel("pos", "Position", [["Posterior", 0], ["Mid", 1], ["Anterior", 2]])],
    compute: points([[5, "Unfavorable cervix. Consider ripening.", "warn"], [7, "Intermediate.", "info"], [13, "Favorable (≥ 8). Induction likely successful.", "ok"]]),
    reference: "Bishop EH, Obstet Gynecol 1964"
  },
  {
    id: "brue", number: 33, name: "Brief Resolved Unexplained Events (BRUE) Criteria for Infants", purpose: "Classifies BRUE (replaces ALTE)", kind: "score",
    keywords: ["brue", "alte", "infant", "apnea", "event"],
    fields: [chk("age", "Age > 60 days"), chk("ga", "Born ≥ 32 weeks and post-conceptional age ≥ 45 weeks"), chk("first", "First event, no clusters"), chk("dur", "Duration < 1 minute"), chk("cpr", "No CPR by trained medical provider"), chk("hx", "No concerning historical features"), chk("exam", "Normal physical exam")],
    compute: allOf(7, "Lower-risk BRUE: education, shared decision-making, may consider ECG/pertussis test and brief observation.", "Higher-risk BRUE: further evaluation per clinical judgement."),
    reference: "Tieder JS, Pediatrics 2016"
  },
  {
    id: "catch", number: 35, name: "CATCH (Canadian Assessment of Tomography for Childhood Head injury) Rule", purpose: "Significant head injury in children", kind: "score",
    keywords: ["head injury", "ct head", "tbi", "trauma", "canadian"],
    fields: [chk("gcs", "High: GCS < 15 at 2 h after injury"), chk("frac", "High: suspected open or depressed skull fracture"), chk("ha", "High: worsening headache"), chk("irr", "High: irritability on exam"), chk("bas", "Medium: signs of basal skull fracture"), chk("hem", "Medium: large, boggy scalp hematoma"), chk("mech", "Medium: dangerous mechanism")],
    compute: (v) => {
      const high = v.c("gcs") || v.c("frac") || v.c("ha") || v.c("irr");
      if (high) return { value: "High risk", detail: "CT recommended: risk of neurosurgical intervention.", tone: "danger" };
      if (v.total() > 0) return { value: "Medium risk", detail: "CT recommended: risk of brain injury on CT.", tone: "warn" };
      return { value: "No risk factors", detail: "CT not required by CATCH. For minor head injury (LOC, amnesia, disorientation, vomiting, irritability) ages 0–16.", tone: "ok" };
    },
    reference: "Osmond MH, CMAJ 2010"
  },
  {
    id: "cheops", number: 37, name: "Children's Hospital of Eastern Ontario Pain Scale (CHEOPS) for Post-Op Pediatric Pain", purpose: "Postoperative pain, ages 1-5", kind: "score",
    keywords: ["pain", "postoperative", "post-op", "toddler", "cheops"],
    fields: [sel("cry", "Cry", [["No cry", 1], ["Moaning", 2], ["Crying", 2], ["Scream", 3]]), sel("face", "Facial", [["Smiling", 0], ["Composed", 1], ["Grimace", 2]]), sel("verb", "Child verbal", [["Positive", 0], ["None", 1], ["Complaints other than pain", 1], ["Pain complaints", 2], ["Both", 2]]), sel("torso", "Torso", [["Neutral", 1], ["Shifting, tense, shivering, upright or restrained", 2]]), sel("touch", "Touch (wound)", [["Not touching", 1], ["Reach, touch, grab or restrained", 2]]), sel("legs", "Legs", [["Neutral", 1], ["Squirming/kicking, drawn up/tensed, standing or restrained", 2]])],
    compute: points([[4, "No pain.", "ok"], [6, "Some pain. Many treat at ≥ 7 (some protocols at > 4).", "warn"], [13, "≥ 7: common threshold for analgesia.", "danger"]]),
    reference: "McGrath PJ, Adv Pain Res Ther 1985"
  },
  {
    id: "acep-fever-under-2", number: 38, name: "Clinical Policy for Well-Appearing Infants and Children Younger Than 2 Years of Age Presenting to the Emergency Department With Fever", purpose: "ACEP 2016 fever guideline", kind: "score",
    keywords: ["fever", "infant", "acep", "uti", "pneumonia", "bacteremia"],
    fields: [sel("age", "Age band (well-appearing, fever ≥ 38.0 °C)", [["1–28 days", 0], ["29–90 days", 1], ["3–36 months", 2]]), chk("imm", "Fully immunised (Hib/PCV complete)", 0), chk("viral", "Positive viral test (e.g. influenza/RSV)", 0), chk("uti", "UTI risk factors (female, uncircumcised male, fever > 2 d, temp ≥ 39 °C, no other source)", 0)],
    compute: (v) => {
      const a = v.s("age");
      if (Number.isNaN(a)) return null;
      if (a === 0) return { value: "Full evaluation", detail: "No low-risk rule is sufficient: blood, urine and CSF studies, admission and empiric antibiotics.", tone: "danger" };
      if (a === 1) return { value: "Risk-stratify", detail: `Low-risk criteria / procalcitonin may identify low SBI risk. ${v.c("viral") ? "Positive viral test lowers but does not remove UTI risk — " : ""}Still test urine.`, tone: "warn" };
      return { value: "Targeted work-up", detail: `No routine chest X-ray without respiratory signs. ${v.c("uti") ? "UTI risk present: test urine." : "Test urine if UTI risk factors."} ${v.c("imm") ? "Fully immunised: blood tests not routinely needed." : "Not fully immunised: consider blood tests."}`, tone: "info" };
    },
    reference: "ACEP Clinical Policy, Ann Emerg Med 2016"
  },
  {
    id: "capd", number: 39, name: "Cornell Assessment of Pediatric Delirium (CAPD)", purpose: "Screens for pediatric delirium", kind: "score",
    keywords: ["delirium", "picu", "icu", "sedation", "capd"],
    fields: [
      ...["Makes eye contact with caregiver", "Actions are purposeful", "Aware of surroundings", "Communicates needs and wants"].map((label, i) => sel(`p${i}`, label, [["Always", 0], ["Often", 1], ["Sometimes", 2], ["Rarely", 3], ["Never", 4]])),
      ...["Restless", "Inconsolable", "Underactive (very little movement while awake)", "Takes a long time to respond to interactions"].map((label, i) => sel(`n${i}`, label, [["Never", 0], ["Rarely", 1], ["Sometimes", 2], ["Often", 3], ["Always", 4]]))
    ],
    compute: points([[8, "Delirium screen negative.", "ok"], [32, "Positive screen for delirium (≥ 9).", "danger"]]),
    reference: "Traube C, Crit Care Med 2014"
  },
  {
    id: "dhaka", number: 40, name: "Dehydration: Assessing Kids Accurately (DHAKA) Score", purpose: "Dehydration in under-5s with diarrhea", kind: "score",
    keywords: ["dehydration", "diarrhea", "gastroenteritis", "fluids", "under 5"],
    fields: [sel("app", "General appearance", [["Normal", 0], ["Restless/irritable", 2], ["Lethargic/unconscious", 4]]), sel("resp", "Respirations", [["Normal", 0], ["Deep", 2]]), sel("skin", "Skin pinch", [["Normal", 0], ["Slow", 2], ["Very slow", 4]]), sel("tears", "Tears", [["Normal", 0], ["Decreased", 1], ["Absent", 2]])],
    compute: points([[1, "No dehydration (WHO Plan A).", "ok"], [3, "Some dehydration (Plan B, ORS).", "warn"], [12, "Severe dehydration (Plan C, IV fluids).", "danger"]]),
    reference: "Levine AC, Lancet Glob Health 2016"
  },
  {
    id: "idsa-influenza", number: 41, name: "Diagnosis, Treatment, Chemoprophylaxis, and Institutional Outbreak Management of Seasonal Influenza", purpose: "IDSA influenza guideline", kind: "score",
    keywords: ["influenza", "flu", "oseltamivir", "antiviral", "idsa", "outbreak"],
    summary: ["Test with a rapid molecular assay when the result will change management (hospitalised, high risk, outbreaks).", "Treat as soon as possible, without waiting for the test, if hospitalised, severe/progressive illness, or high risk (< 5 y esp. < 2 y, ≥ 65 y, pregnancy/≤ 2 wk postpartum, chronic disease, immunosuppression, LTC residents, BMI ≥ 40, < 19 y on long-term aspirin). Optional: outpatients with onset ≤ 48 h.", "Antivirals: oseltamivir (preferred, all ages), zanamivir (≥ 7 y, inhaled), peramivir (IV, ≥ 6 mo), baloxavir (≥ 5 y, uncomplicated).", "Chemoprophylaxis: high-risk contacts who cannot be vaccinated; institutional outbreaks (≥ 14 days and ≥ 7 days after last case)."],
    fields: [num("w", "Weight (oseltamivir dose)", "kg"), chk("u1", "Age < 1 year", 0)],
    compute: (v) => ok(v.n("w")) ? { value: `Oseltamivir ${r(f.oseltamivirDose(v.n("w"), v.c("u1")), 1)} mg twice daily × 5 days`, detail: v.c("u1") ? "< 1 year: 3 mg/kg BID." : "≥ 1 year: ≤ 15 kg 30 mg; 15–23 kg 45 mg; 23–40 kg 60 mg; > 40 kg 75 mg.", tone: "info" } : null,
    reference: "Uyeki TM, Clin Infect Dis 2019"
  },
  {
    id: "eat-sleep-console", number: 42, name: "Eat, Sleep, Console (ESC)", purpose: "Management of neonatal abstinence syndrome", kind: "score",
    keywords: ["nas", "nows", "neonatal abstinence", "opioid withdrawal", "esc", "newborn"],
    fields: [chk("eat", "Eat: unable to eat well due to withdrawal"), chk("sleep", "Sleep: unable to sleep ≥ 1 h undisturbed due to withdrawal"), chk("cons", "Console: unable to be consoled within 10 min due to withdrawal"), sel("sup", "Consoling support needed", [["1 – Self-consoles", 0], ["2 – Needs some help", 0], ["3 – Needs maximal help / not consolable", 1]]), chk("persist", "Positive despite maximal non-pharmacological care on repeat assessment", 0)],
    compute: (v) => {
      const pos = v.c("eat") || v.c("sleep") || v.c("cons") || v.s("sup") === 1;
      if (!pos) return { value: "Eating, sleeping, consoling well", detail: "Continue current management.", tone: "ok" };
      return v.c("persist") ? { value: "Formal care-team huddle", detail: "Consider pharmacological treatment (e.g. morphine PRN).", tone: "danger" } : { value: "Parent/care-team huddle", detail: "Optimise non-pharmacological care: rooming-in, skin-to-skin, swaddling, low stimulation, on-demand feeding.", tone: "warn" };
    },
    reference: "Grossman MR, Pediatrics 2017; Young LW, NEJM 2023"
  },
  {
    id: "heads-ed", number: 43, name: "HEADS-ED", purpose: "Screens pediatric mental health needs", kind: "score",
    keywords: ["mental health", "psychiatry", "suicide", "adolescent", "screening"],
    fields: ["Home", "Education", "Activities and peers", "Drugs and alcohol", "Suicidality", "Emotions, behaviours, thought disturbance", "Discharge resources"].map((label, i) => sel(`h${i}`, label, [["0 – No action needed", 0], ["1 – Needs action but not immediate", 1], ["2 – Needs immediate action", 2]])),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const urgent = v.s("h4") === 2 || v.total() >= 8;
      return { value: `${v.total()} points`, detail: urgent ? "Suicidality score 2 or total ≥ 8: consider urgent psychiatric consultation." : "Address domains scored 1–2 with community resources.", tone: urgent ? "danger" : "info" };
    },
    reference: "Cappelli M, J Can Acad Child Adolesc Psychiatry 2012"
  },
  {
    id: "heaven", number: 44, name: "HEAVEN Criteria", purpose: "Difficult airway risk in emergency intubation", kind: "score",
    keywords: ["airway", "intubation", "difficult airway", "rsi", "anesthesia"],
    fields: [chk("h", "Hypoxemia (SpO2 ≤ 93% before laryngoscopy)"), chk("e", "Extremes of size (≤ 8 years, or clinically obese)"), chk("a", "Anatomic challenges (trauma, mass, swelling, small mouth)"), chk("v", "Vomit/blood/fluid in airway"), chk("x", "Exsanguination/anemia"), chk("n", "Neck mobility issues")],
    compute: tally([[0, "No HEAVEN criteria.", "ok"], [1, "Higher risk of difficult intubation; prepare.", "warn"], [6, "Multiple criteria: lower first-pass success. Prepare backup airway.", "danger"]]),
    reference: "Davis DP, J Emerg Med 2017"
  },
  {
    id: "neonatal-bilirubin", number: 45, name: "Hour-Specific Risk for Neonatal Hyperbilirubinemia", purpose: "Neonatal hyperbilirubinemia risk", kind: "score",
    keywords: ["bilirubin", "jaundice", "newborn", "phototherapy", "bhutani", "hyperbilirubinemia"],
    summary: ["Plot TSB (or TcB for screening) by postnatal age 12–168 h on the Bhutani nomogram (≥ 35 wk).", "Zones and risk of later significant hyperbilirubinaemia: high (> 95th pct) ≈ 40%; high-intermediate (75th–95th) ≈ 13%; low-intermediate (40th–75th) ≈ 2%; low (< 40th) ≈ 0%.", "AAP 2022: compare TSB with the phototherapy threshold for gestational age, age in hours and neurotoxicity risk factors; set follow-up by the gap.", "Interactive zone lookup needs the embedded Bhutani percentile table, which the spec does not include."],
    reference: "Bhutani VK, Pediatrics 1999; Kemper AR, Pediatrics 2022"
  },
  {
    id: "immunization-schedule", number: 46, name: "Immunization Schedule Calculator", purpose: "Vaccines due by age", kind: "score",
    keywords: ["vaccine", "immunization", "schedule", "cdc", "shots"],
    fields: [sel("age", "Age", [["Birth", 0], ["1–2 months", 1], ["4 months", 2], ["6 months", 3], ["12–15 months", 4], ["15–18 months", 5], ["4–6 years", 6], ["11–12 years", 7], ["16 years", 8]])],
    compute: (v) => {
      const list = ["HepB (dose 1)", "HepB (dose 2, 1–2 m); at 2 m: DTaP, Hib, IPV, PCV, RV", "DTaP, Hib, IPV, PCV, RV (dose 2)", "DTaP, PCV, RV* (dose 3), Hib*; HepB and IPV (dose 3, 6–18 m); influenza yearly; COVID-19 per current guidance", "MMR, varicella, HepA (dose 1), Hib, PCV boosters", "DTaP (dose 4); HepA (dose 2, 6+ months after dose 1)", "DTaP, IPV, MMR, varicella (final doses)", "Tdap, HPV (2 doses), MenACWY (dose 1)", "MenACWY booster; MenB per shared decision"];
      const i = v.s("age");
      return Number.isNaN(i) ? null : { value: "Vaccines due", detail: `${list[i]}. *Depends on product. Check current CDC schedule and catch-up tables.`, tone: "info" };
    },
    reference: "CDC Child and Adolescent Immunization Schedule"
  },
  {
    id: "paxlovid", number: 47, name: "Indications for Paxlovid", purpose: "Whether Paxlovid suits a COVID-positive adult", kind: "score",
    keywords: ["covid", "sars-cov-2", "nirmatrelvir", "ritonavir", "antiviral", "paxlovid"],
    fields: [chk("pos", "Positive SARS-CoV-2 test", 0), num("onset", "Days since symptom onset", "days"), num("age", "Age", "years"), num("w", "Weight", "kg"), chk("risk", "High risk for progression", 0), chk("hosp", "Hospitalised for COVID / needs new oxygen", 0), num("egfr", "eGFR", "mL/min"), chk("liver", "Severe hepatic impairment (Child-Pugh C)", 0), chk("ddi", "Unmanageable CYP3A drug interactions", 0)],
    compute: (v) => {
      if (![v.n("onset"), v.n("age"), v.n("egfr")].every(Number.isFinite)) return null;
      const why: string[] = [];
      if (!v.c("pos")) why.push("no positive test");
      if (v.n("onset") > 5) why.push("onset > 5 days");
      if (v.n("age") < 12 || (v.n("age") < 18 && !(v.n("w") >= 40))) why.push("age < 12 or 12–17 y under 40 kg");
      if (!v.c("risk")) why.push("not high risk");
      if (v.c("hosp")) why.push("hospitalised for COVID");
      if (v.c("liver")) why.push("Child-Pugh C");
      if (v.n("egfr") < 30) why.push("eGFR < 30");
      if (v.c("ddi")) why.push("unmanageable interactions");
      if (why.length) return { value: "Not eligible", detail: why.join("; ") + ".", tone: "warn" };
      return { value: "Eligible", detail: v.n("egfr") >= 60 ? "Nirmatrelvir 300 mg + ritonavir 100 mg BID × 5 days." : "eGFR 30–59: nirmatrelvir 150 mg + ritonavir 100 mg BID × 5 days.", tone: "ok" };
    },
    reference: "Paxlovid FDA prescribing information; NIH COVID-19 guidelines"
  },
  {
    id: "infant-scalp-score", number: 48, name: "Infant Scalp Score", purpose: "TBI risk in asymptomatic infant head injury", kind: "score",
    keywords: ["head injury", "infant", "scalp hematoma", "tbi", "skull fracture"],
    fields: [sel("age", "Age", [["> 12 months", 0], ["6–11 months", 1], ["3–5 months", 2], ["0–2 months", 3]]), sel("size", "Hematoma size", [["None", 0], ["Small (barely palpable)", 1], ["Medium (easily palpable)", 2], ["Large (boggy)", 3]]), sel("loc", "Hematoma location", [["Frontal", 0], ["Occipital", 1], ["Temporal/parietal", 2]])],
    compute: points([[3, "< 4: low risk of TBI; imaging may not be necessary.", "ok"], [8, "≥ 4: higher risk; consider head CT (some studies use ≥ 5). Excludes LOC, seizures, vomiting, altered mental status, suspected abuse, bleeding disorder.", "danger"]]),
    reference: "Schutzman SA, Pediatrics 2001; Pediatr Emerg Care 2021"
  },
  {
    id: "insulin-sensitivity", number: 49, name: "Insulin Sensitivity Factor (ISF)", purpose: "Glucose drop per insulin unit for correction doses", kind: "calculator",
    keywords: ["insulin", "diabetes", "correction factor", "1800 rule", "isf"],
    fields: [num("tdd", "Total daily insulin dose (basal + bolus)", "units"), sel("type", "Insulin type", [["Rapid-acting (1800 rule)", 1800], ["Regular (1500 rule)", 1500]]), num("cur", "Current glucose (optional)", "mg/dL"), num("tgt", "Target glucose (optional)", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("tdd"), v.s("type"))) return null;
      const isf = v.s("type") / v.n("tdd");
      const mmol = (v.s("type") === 1800 ? 100 : 83) / v.n("tdd");
      const corr = ok(v.n("cur"), v.n("tgt")) && v.n("cur") > v.n("tgt") ? ` Correction dose ${r((v.n("cur") - v.n("tgt")) / isf, 1)} units.` : "";
      return { value: `${r(isf, 0)} mg/dL per unit`, detail: `${r(mmol, 1)} mmol/L per unit.${corr} Children may use 1800–2000 rules; individualise.`, tone: "info" };
    },
    reference: "Davidson PC, Endocr Pract 2008"
  },
  {
    id: "kawasaki", number: 50, name: "Kawasaki Disease Diagnostic Criteria", purpose: "Diagnoses Kawasaki disease", kind: "score",
    keywords: ["kawasaki", "fever", "coronary", "vasculitis", "ivig"],
    fields: [sel("fev", "Fever duration", [["< 4 days", 0], ["4 days", 4], ["≥ 5 days", 5]]), chk("conj", "Bilateral bulbar conjunctival injection without exudate"), chk("oral", "Oral changes (red cracked lips, strawberry tongue, oral erythema)"), chk("ext", "Extremity changes (erythema/oedema; later periungual peeling)"), chk("rash", "Polymorphous rash"), chk("ln", "Cervical lymphadenopathy ≥ 1.5 cm, usually unilateral"), chk("ca", "Coronary artery abnormality on echo", 0), chk("labs", "Incomplete KD: CRP ≥ 3 mg/dL and/or ESR ≥ 40 with ≥ 3 supplementary labs", 0)],
    compute: (v) => {
      const d = v.s("fev");
      if (Number.isNaN(d)) return null;
      const n = v.total() - d;
      if ((d >= 5 && n >= 4) || (d === 4 && n >= 4) || (d >= 5 && v.c("ca"))) return { value: "Classic Kawasaki disease", detail: `${n}/5 features. IVIG + aspirin; echo.`, tone: "danger" };
      if (d >= 5 && n >= 2) return v.c("labs") || v.c("ca") ? { value: "Incomplete Kawasaki disease", detail: `${n}/5 features with positive labs/echo. IVIG + aspirin.`, tone: "danger" } : { value: "Evaluate for incomplete KD", detail: `${n}/5 features. Check CRP/ESR; if CRP ≥ 3 and/or ESR ≥ 40, positive with ≥ 3 supplementary labs or positive echo.`, tone: "warn" };
      return { value: "Does not meet criteria", detail: `${n}/5 features. (Infants with unexplained fever ≥ 7 days also need evaluation.)`, tone: "ok" };
    },
    reference: "McCrindle BW, Circulation 2017 (AHA)"
  },
  {
    id: "kocher", number: 51, name: "Kocher Criteria for Septic Arthritis", purpose: "Septic arthritis vs transient synovitis of the hip", kind: "score",
    keywords: ["septic arthritis", "hip", "transient synovitis", "limp", "joint"],
    fields: [chk("nwb", "Non-weight bearing on affected side"), chk("fev", "Temperature > 38.5 °C"), chk("esr", "ESR > 40 mm/h"), chk("wbc", "WBC > 12,000 cells/mm³")],
    compute: (v) => { const p = ["< 0.2%", "3%", "40%", "93%", "99.6%"][v.total()]; return { value: `${v.total()}/4 criteria`, detail: `Predicted probability of septic arthritis ${p}. (Caird 2006 adds CRP > 2.0 mg/dL.)`, tone: v.total() >= 3 ? "danger" : v.total() === 2 ? "warn" : "ok" }; },
    reference: "Kocher MS, J Bone Joint Surg Am 1999"
  },
  {
    id: "lansky", number: 52, name: "Lansky Play-Performance Scale for Pediatric Functional Status", purpose: "Child's functional status from parent report", kind: "score",
    keywords: ["functional status", "oncology", "performance", "karnofsky", "play"],
    fields: [sel("l", "Best description", [["100 – Fully active, normal", 100], ["90 – Minor restrictions in strenuous activity", 90], ["80 – Active, but tires more quickly", 80], ["70 – Greater restriction of, and less time in, play", 70], ["60 – Up and around, minimal active play; quieter activities", 60], ["50 – Gets dressed, lies around; no active play; all quiet play", 50], ["40 – Mostly in bed; quiet activities", 40], ["30 – In bed; needs help even for quiet play", 30], ["20 – Often sleeping; only very passive play", 20], ["10 – No play; does not get out of bed", 10], ["0 – Unresponsive", 0]])],
    compute: (v) => {
      const l = v.s("l");
      if (Number.isNaN(l)) return null;
      return { value: `Lansky ${l}`, detail: `${l >= 80 ? "Mild/no restriction" : l >= 50 ? "Moderate restriction" : "Severe restriction"}. ≥ 50 is often required for paediatric oncology trials.`, tone: l >= 80 ? "ok" : l >= 50 ? "warn" : "danger" };
    },
    reference: "Lansky SB, Cancer 1987"
  },
  {
    id: "mapi", number: 53, name: "Modified Asthma Predictive Index (mAPI)", purpose: "Predicts future asthma in children", kind: "score",
    keywords: ["asthma", "wheeze", "preschool", "atopy"],
    fields: [chk("wh", "≥ 4 wheezing episodes/year, ≥ 1 physician-confirmed (required)", 0), chk("pa", "Major: parent with asthma", 10), chk("ad", "Major: physician-diagnosed atopic dermatitis", 10), chk("aero", "Major: aeroallergen sensitisation", 10), chk("food", "Minor: food sensitisation (milk, egg or peanut)"), chk("wac", "Minor: wheezing unrelated to colds"), chk("eos", "Minor: blood eosinophils ≥ 4%")],
    compute: (v) => v.c("wh") && v.total() >= 2 ? { value: "Positive mAPI", detail: "High likelihood of persistent asthma at school age (PPV ≈ 74%); consider controller therapy trial.", tone: "danger" } : { value: "Negative mAPI", detail: "Asthma unlikely (NPV ≈ 90%).", tone: "ok" },
    reference: "Guilbert TW, J Allergy Clin Immunol 2004"
  },
  {
    id: "finnegan-nas", number: 54, name: "Modified Finnegan Neonatal Abstinence Score (NAS)", purpose: "Severity of neonatal opioid withdrawal", kind: "score",
    keywords: ["nas", "nows", "neonatal abstinence", "opioid withdrawal", "finnegan", "newborn"],
    fields: [
      sel("cry", "High-pitched cry", [["None", 0], ["Excessive", 2], ["Continuous", 3]]),
      sel("sleep", "Sleep after feeding", [["≥ 3 h", 0], ["< 3 h", 1], ["< 2 h", 2], ["< 1 h", 3]]),
      sel("moro", "Moro reflex", [["Normal", 0], ["Hyperactive", 2], ["Markedly hyperactive", 3]]),
      sel("trem", "Tremors", [["None", 0], ["Mild when disturbed", 1], ["Moderate–severe when disturbed", 2], ["Mild undisturbed", 3], ["Moderate–severe undisturbed", 4]]),
      chk("tone", "Increased muscle tone", 2), chk("exc", "Excoriation"), chk("myo", "Myoclonic jerks", 3), chk("conv", "Generalised convulsions", 5), chk("sweat", "Sweating"),
      sel("temp", "Fever", [["< 37.2 °C", 0], ["37.2–38.2 °C", 1], ["≥ 38.3 °C", 2]]),
      chk("yawn", "Frequent yawning (> 3–4/interval)"), chk("mott", "Mottling"), chk("nas", "Nasal stuffiness"), chk("sneeze", "Sneezing (> 3–4/interval)"), chk("flare", "Nasal flaring", 2),
      sel("rr", "Respiratory rate", [["≤ 60/min", 0], ["> 60/min", 1], ["> 60/min with retractions", 2]]),
      chk("suck", "Excessive sucking"), chk("feed", "Poor feeding", 2),
      sel("reg", "Regurgitation", [["None", 0], ["Regurgitation", 2], ["Projectile vomiting", 3]]),
      sel("stool", "Stools", [["Normal", 0], ["Loose", 2], ["Watery", 3]])
    ],
    compute: points([[7, "< 8: continue non-pharmacological care and monitoring.", "ok"], [11, "≥ 8: start/escalate pharmacotherapy if 3 consecutive scores ≥ 8.", "warn"], [41, "≥ 12: start/escalate pharmacotherapy if 2 consecutive scores ≥ 12.", "danger"]]),
    reference: "Finnegan LP, Addict Dis 1975 (modified)"
  },
  {
    id: "nedocs", number: 55, name: "NEDOCS Score for Emergency Department Overcrowding", purpose: "ED overcrowding severity", kind: "calculator",
    keywords: ["ed", "emergency department", "overcrowding", "boarding", "capacity"],
    fields: [num("pts", "Total patients in ED"), num("edb", "ED beds"), num("adm", "Admitted patients boarding in ED"), num("hb", "Hospital beds"), num("vent", "Patients on ventilators in ED"), num("lw", "Longest admit wait", "hours"), num("lb", "Waiting-room time of last patient put in bed", "hours")],
    compute: (v) => {
      if (!ok(v.n("edb"), v.n("hb")) || [v.n("pts"), v.n("adm"), v.n("vent"), v.n("lw"), v.n("lb")].some((x) => !Number.isFinite(x))) return null;
      const s = r(f.nedocs({ edPatients: v.n("pts"), edBeds: v.n("edb"), edAdmits: v.n("adm"), hospitalBeds: v.n("hb"), ventilators: v.n("vent"), longestAdmitHours: v.n("lw"), lastBedHours: v.n("lb") }), 0);
      return band(s, [[20, "Not busy.", "ok"], [60, "Busy.", "ok"], [100, "Extremely busy but not overcrowded.", "warn"], [140, "Overcrowded.", "danger"], [180, "Severely overcrowded.", "danger"], [200, "Dangerously overcrowded.", "danger"]]);
    },
    reference: "Weiss SJ, Acad Emerg Med 2004"
  },
  {
    id: "nirudak", number: 57, name: "Novel, Innovative Research for Understanding Dehydration in Adults and Kids (NIRUDAK) Score", purpose: "Dehydration in ages 5+ with diarrhea", kind: "score",
    keywords: ["dehydration", "diarrhea", "cholera", "fluids", "gastroenteritis"],
    fields: [sel("skin", "Skin pinch", [["Rapid", 0], ["Slow", 2], ["Very slow", 4]]), sel("eye", "Eyes", [["Normal", 0], ["Sunken", 2]]), sel("resp", "Respiration depth", [["Normal", 0], ["Deep", 2]]), sel("urine", "Urine output", [["Normal", 0], ["Decreased or dark", 1], ["Minimal or none", 2]]), sel("pulse", "Radial pulse", [["Strong", 0], ["Decreased", 1], ["Absent", 4]])],
    compute: points([[3, "No dehydration.", "ok"], [6, "Some dehydration.", "warn"], [14, "Severe dehydration. Shock or altered mental status needs immediate resuscitation regardless of score.", "danger"]]),
    reference: "Levine AC, PLoS Negl Trop Dis 2021"
  },
  {
    id: "oxygenation-index", number: 58, name: "Oxygenation Index", purpose: "Outcome and ECMO need, especially in children", kind: "calculator",
    keywords: ["oi", "osi", "ards", "pards", "ecmo", "ventilation", "pao2", "hypoxemia", "pphn"],
    fields: [num("map", "Mean airway pressure", "cmH2O"), num("fio2", "FiO2", "%"), num("pao2", "PaO2 (for OI)", "mmHg"), num("spo2", "SpO2 ≤ 97% (for OSI, if no gas)", "%")],
    compute: (v) => {
      if (!ok(v.n("fio2"), v.n("map"))) return null;
      if (ok(v.n("pao2"))) {
        const oi = r(f.oxygenationIndex(v.n("fio2"), v.n("map"), v.n("pao2")));
        const [d, tone]: [string, Tone] = oi >= 16 ? ["Severe PARDS (≥ 16).", "danger"] : oi >= 8 ? ["Moderate PARDS (8–< 16).", "warn"] : oi >= 4 ? ["Mild PARDS (4–< 8).", "warn"] : ["Below PARDS range.", "ok"];
        return { value: `OI ${oi}`, detail: `${d} Neonates (PPHN): OI > 25 consider iNO; > 40 consider ECMO.`, tone };
      }
      if (ok(v.n("spo2"))) {
        const osi = r((v.n("fio2") * v.n("map")) / v.n("spo2"));
        return { value: `OSI ${osi}`, detail: osi >= 12.3 ? "Severe PARDS (≥ 12.3)." : osi >= 7.5 ? "Moderate PARDS (7.5–< 12.3)." : osi >= 5 ? "Mild PARDS (5–< 7.5)." : "Below PARDS range.", tone: osi >= 7.5 ? "danger" : osi >= 5 ? "warn" : "ok" };
      }
      return null;
    },
    reference: "PALICC 2015/2023; Ortega M 1988"
  },
  {
    id: "uc-davis-head", number: 59, name: "Palchak (UC Davis) Rule for Pediatric Head Trauma", purpose: "Low brain-injury risk after blunt head trauma", kind: "score",
    keywords: ["head injury", "tbi", "ct head", "trauma", "uc davis"],
    fields: [chk("ms", "Abnormal mental status"), chk("frac", "Clinical signs of skull fracture"), chk("vom", "History of vomiting"), chk("hem", "Scalp hematoma (age ≤ 2 years)"), chk("ha", "Headache")],
    compute: ruleOut("No predictors: low risk of traumatic brain injury on CT.", "One or more predictors: consider CT."),
    reference: "Palchak MJ, Ann Emerg Med 2003"
  },
  {
    id: "paradise", number: 60, name: "Paradise Criteria for Tonsillectomy in Children", purpose: "Which children benefit from tonsillectomy", kind: "score",
    keywords: ["tonsillectomy", "sore throat", "recurrent tonsillitis", "ent"],
    fields: [num("y1", "Episodes in last 12 months"), num("y2", "Lowest episodes/year in each of last 2 years"), num("y3", "Lowest episodes/year in each of last 3 years"), chk("feat", "Each episode: temp > 38.3 °C, cervical adenopathy (tender or > 2 cm), tonsillar exudate, or positive GABHS culture", 0), chk("abx", "Each episode treated with antibiotics", 0), chk("doc", "Episodes documented in medical record", 0)],
    compute: (v) => {
      const freq = v.n("y1") >= 7 || v.n("y2") >= 5 || v.n("y3") >= 3;
      const met = freq && v.c("feat") && v.c("abx") && v.c("doc");
      return met ? { value: "Meets Paradise criteria", detail: "Tonsillectomy may be considered (AAO-HNSF option; modest benefit).", tone: "warn" } : { value: "Not met", detail: `${freq ? "Frequency met; " : "Frequency not met (≥ 7 in 1 y, ≥ 5/y × 2, or ≥ 3/y × 3); "}watchful waiting recommended.`, tone: "ok" };
    },
    reference: "Paradise JL, N Engl J Med 1984"
  },
  {
    id: "pecarn-iai", number: 62, name: "PECARN Pediatric Intra-Abdominal Injury (IAI) Algorithm", purpose: "Very-low-risk blunt abdominal injury in children", kind: "score",
    keywords: ["abdominal trauma", "intra-abdominal injury", "ct abdomen", "blunt trauma", "pecarn"],
    fields: [chk("wall", "Abdominal wall trauma or seat belt sign"), chk("gcs", "GCS < 14"), chk("tend", "Abdominal tenderness"), chk("thor", "Thoracic wall trauma"), chk("pain", "Abdominal pain complaint"), chk("bs", "Decreased breath sounds"), chk("vom", "Vomiting")],
    compute: (v) => {
      if (v.c("wall") || v.c("gcs")) return { value: "Not very low risk", detail: "≈ 5.4% IAI needing intervention. Strongly consider CT.", tone: "danger" };
      if (v.c("tend")) return { value: "Not very low risk", detail: "≈ 1.4% IAI needing intervention. Strongly consider CT.", tone: "danger" };
      if (v.c("thor") || v.c("pain") || v.c("bs") || v.c("vom")) return { value: "Not very low risk", detail: "≈ 0.4% IAI needing intervention. CT per clinical judgement.", tone: "warn" };
      return { value: "Very low risk", detail: "≈ 0.1%. CT abdomen generally not recommended.", tone: "ok" };
    },
    reference: "Holmes JF, Ann Emerg Med 2013"
  },
  {
    id: "pecarn-febrile-infant", number: 63, name: "PECARN Rule for Low Risk Febrile Infants 8-60 Days Old", purpose: "UTI, bacteremia or meningitis risk in febrile infants", kind: "score",
    keywords: ["febrile infant", "fever", "sbi", "procalcitonin", "neonate", "pecarn"],
    fields: [chk("ua", "Urinalysis positive (leukocyte esterase, nitrite, or > 5 WBC/hpf)"), num("anc", "Absolute neutrophil count", "cells/µL"), num("pct", "Procalcitonin", "ng/mL")],
    compute: (v) => {
      if (!Number.isFinite(v.n("anc")) || !Number.isFinite(v.n("pct"))) return null;
      const low = !v.c("ua") && v.n("anc") <= 4090 && v.n("pct") <= 1.71;
      return low ? { value: "Low risk", detail: "Sensitivity ≈ 97.7%, NPV ≈ 99.6%. May avoid LP; may observe off antibiotics with close follow-up. (Revised 2021 thresholds often used: ANC ≤ 4,000, PCT ≤ 0.5.)", tone: "ok" } : { value: "Not low risk", detail: "Further evaluation (LP), antibiotics, admission.", tone: "danger" };
    },
    reference: "Kuppermann N, JAMA Pediatr 2019"
  },
  {
    id: "pars", number: 65, name: "Pediatric Asthma Risk Score (PARS)", purpose: "Asthma development in young children", kind: "score",
    keywords: ["asthma", "wheeze", "preschool", "prediction"],
    fields: [chk("pa", "Parental asthma", 2), chk("ecz", "Eczema before age 3", 2), chk("wac", "Wheezing apart from colds", 3), chk("ew", "Early wheezing before age 3", 3), chk("sens", "Sensitised to ≥ 2 aeroallergens and/or foods", 2), chk("aa", "African American race", 2)],
    compute: (v) => { const t = v.total(); return { value: `${t} points`, detail: `${t >= 6 ? "≥ 6: higher risk" : "< 6: lower risk"} of asthma by age 7 (≈ 3% at 0 to ≈ 79% at 14). Most useful in mild–moderate risk (score < 7).`, tone: t >= 6 ? "danger" : "ok" }; },
    reference: "Biagini Myers JM, J Allergy Clin Immunol 2019"
  },
  {
    id: "pediatric-asthma-score", number: 66, name: "Pediatric Asthma Score (PAS)", purpose: "Asthma severity in children", kind: "score",
    keywords: ["asthma", "exacerbation", "wheeze", "severity"],
    fields: [sel("band", "Age", [["1–3 years", 0], ["4–5 years", 0], ["6–12 years", 0], ["> 12 years", 0]]), num("rr", "Respiratory rate", "/min"), sel("o2", "Oxygen requirement", [["> 95% on room air", 1], ["90–95% on room air", 2], ["< 90% on room air or on any O2", 3]]), sel("aus", "Auscultation", [["Normal to end-expiratory wheeze only", 1], ["Expiratory wheezing", 2], ["Inspiratory and expiratory wheeze to diminished breath sounds", 3]]), sel("ret", "Retractions", [["None or intercostal", 1], ["Intercostal and substernal", 2], ["Intercostal, substernal and supraclavicular", 3]]), sel("dys", "Dyspnoea", [["Speaks in sentences, coos/babbles", 1], ["Partial sentences, short cry", 2], ["Single words/short phrases/grunting", 3]])],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("rr"))) return null;
      const cut = [[34, 39], [30, 35], [26, 30], [23, 27]][Number(v.raw("band"))];
      const rr = v.n("rr") <= cut[0] ? 1 : v.n("rr") <= cut[1] ? 2 : 3;
      return band(v.total() + rr, [[7, "Mild.", "ok"], [11, "Moderate.", "warn"], [15, "Severe.", "danger"]]);
    },
    reference: "Kelly CS, Pediatrics 2000"
  },
  {
    id: "pass", number: 67, name: "Pediatric Asthma Severity Score (PASS) for Asthma Exacerbation Severity", purpose: "Exam-based asthma exacerbation severity", kind: "score",
    keywords: ["asthma", "exacerbation", "wheeze", "severity"],
    fields: [sel("wh", "Wheezing", [["None or mild", 0], ["Moderate", 1], ["Severe, or absent due to poor air exchange", 2]]), sel("wob", "Work of breathing", [["None or mild", 0], ["Moderate", 1], ["Severe", 2]]), sel("exp", "Prolongation of expiration", [["Normal or mildly prolonged", 0], ["Moderately prolonged", 1], ["Severely prolonged", 2]])],
    compute: points([[1, "Mild (common use; no validated cut-offs).", "ok"], [3, "Moderate (common use; no validated cut-offs).", "warn"], [6, "Severe (common use; no validated cut-offs).", "danger"]]),
    reference: "Gorelick MH, Acad Emerg Med 2004"
  },
  {
    id: "pcdai", number: 68, name: "Pediatric Crohn's Disease Activity Index (PCDAI)", purpose: "Crohn's disease severity in children", kind: "score",
    keywords: ["crohn", "ibd", "inflammatory bowel disease", "gastroenterology"],
    fields: [
      sel("pain", "Abdominal pain (past 7 days)", [["None", 0], ["Mild: brief, no interference with activity", 5], ["Moderate/severe: daily, longer, affects activity, nocturnal", 10]]),
      sel("stool", "Stools per day", [["0–1 liquid, no blood", 0], ["≤ 2 semi-formed with small blood, or 2–5 liquid", 5], ["Gross bleeding, ≥ 6 liquid, or nocturnal diarrhoea", 10]]),
      sel("well", "Well-being", [["No limitation", 0], ["Occasional difficulty with age-appropriate activities", 5], ["Frequent limitation", 10]]),
      sel("grp", "Haematocrit group", [["< 10 y (M/F)", 0], ["11–14 y male", 0], ["11–19 y female", 0], ["15–19 y male", 0]]), num("hct", "Haematocrit", "%"),
      sel("esr", "ESR", [["< 20 mm/h", 0], ["20–50 mm/h", 2.5], ["> 50 mm/h", 5]]),
      sel("alb", "Albumin", [["≥ 3.5 g/dL", 0], ["3.1–3.4 g/dL", 5], ["≤ 3.0 g/dL", 10]]),
      sel("wt", "Weight", [["Gain, or voluntary stable/loss", 0], ["Involuntary stable or loss 1–9%", 5], ["Loss ≥ 10%", 10]]),
      sel("ht", "Height (at diagnosis / velocity)", [["< 1 channel decrease (≥ −1 SD)", 0], ["1–2 channels (−1 to −2 SD)", 5], ["> 2 channels (< −2 SD)", 10]]),
      sel("abd", "Abdomen", [["No tenderness or mass", 0], ["Tenderness, or mass without tenderness", 5], ["Tenderness, involuntary guarding, definite mass", 10]]),
      sel("peri", "Perirectal disease", [["None / asymptomatic tags", 0], ["1–2 indolent fistulae, scant drainage", 5], ["Active fistula, drainage, tenderness or abscess", 10]]),
      sel("eim", "Extraintestinal manifestations", [["None", 0], ["One", 5], ["≥ 2", 10]])
    ],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("hct"))) return null;
      const [hi, lo] = [[33, 28], [35, 30], [34, 29], [37, 32]][Number(v.raw("grp"))];
      const h = v.n("hct") >= hi ? 0 : v.n("hct") >= lo ? 2.5 : 5;
      const t = v.total() + h;
      return { value: `${t} points`, detail: `${t < 10 ? "Remission/inactive" : t <= 30 ? "Mild" : "Moderate–severe (> 40 severe in some studies)"}. Response = drop ≥ 12.5 points.`, tone: t < 10 ? "ok" : t <= 30 ? "warn" : "danger" };
    },
    reference: "Hyams JS, J Pediatr Gastroenterol Nutr 1991"
  },
  {
    id: "ett-size", number: 69, name: "Pediatric Endotracheal Tube (ETT) Size", purpose: "ETT size by age", kind: "calculator",
    keywords: ["ett", "intubation", "airway", "tube size", "anesthesia", "neonate"],
    fields: [num("age", "Age (≥ 1 year)", "years"), num("w", "Neonate only: weight", "kg")],
    compute: (v) => {
      if (ok(v.n("age")) && v.n("age") >= 1) {
        const e = f.ettSize(v.n("age"));
        return { value: `Cuffed ${e.cuffed} mm · Uncuffed ${e.uncuffed} mm`, detail: `Have ${e.cuffed - 0.5} and ${e.cuffed + 0.5} mm ready (cuffed). Depth at lip ≈ ${e.depthCuffed} cm cuffed / ${e.depthUncuffed} cm uncuffed (3 × ID), or ${r(v.n("age") / 2 + 12)} cm (age/2 + 12). Confirm with length-based tape.`, tone: "info" };
      }
      if (ok(v.n("w"))) {
        const w = v.n("w");
        const id = w < 1 ? "2.5" : w < 2 ? "3.0" : w <= 3 ? "3.0–3.5" : "3.5";
        return { value: `Uncuffed ${id} mm`, detail: `Neonatal depth ≈ ${r(w + 6)} cm (weight + 6).`, tone: "info" };
      }
      return null;
    },
    reference: "Cole F 1957; Motoyama EK; PALS/NRP"
  },
  {
    id: "pgcs", number: 71, name: "Pediatric Glasgow Coma Scale (pGCS)", purpose: "Consciousness level in children", kind: "score",
    keywords: ["gcs", "glasgow", "consciousness", "head injury", "coma", "tbi"],
    fields: [sel("e", "Eye opening", [["Spontaneous", 4], ["To sound", 3], ["To pain", 2], ["None", 1]]), sel("v", "Verbal (preverbal child)", [["Coos, babbles / oriented", 5], ["Irritable cry / confused", 4], ["Cries to pain / inappropriate words", 3], ["Moans to pain / incomprehensible", 2], ["None", 1]]), sel("m", "Motor", [["Moves spontaneously / obeys", 6], ["Withdraws to touch / localizes", 5], ["Withdraws to pain", 4], ["Abnormal flexion", 3], ["Extension", 2], ["None", 1]])],
    compute: points([[8, "Severe (≤ 8). Consider airway protection.", "danger"], [12, "Moderate.", "warn"], [15, "Mild.", "ok"]]),
    reference: "Teasdale & Jennett 1974; pediatric adaptation"
  },
  {
    id: "ins-outs", number: 72, name: "Pediatric Ins and Outs", purpose: "Pediatric fluid balance per weight and time", kind: "calculator",
    keywords: ["fluid balance", "intake", "output", "urine output", "ml/kg", "fluid overload"],
    fields: [num("w", "Weight", "kg"), num("h", "Time period", "hours"), num("iv", "Intake IV", "mL"), num("en", "Intake enteral (PO/NG)", "mL"), num("io", "Intake other (blood, flushes)", "mL"), num("uo", "Urine output", "mL"), num("oo", "Other output (stool, drains, emesis, NG)", "mL")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("h")) || !Number.isFinite(v.n("uo"))) return null;
      const z = (k: string) => (Number.isFinite(v.n(k)) ? v.n(k) : 0);
      const tin = z("iv") + z("en") + z("io"), tout = v.n("uo") + z("oo"), net = tin - tout, wh = v.n("w") * v.n("h");
      const uop = v.n("uo") / wh;
      return { value: `Net ${net >= 0 ? "+" : ""}${r(net, 0)} mL (${r(net / v.n("w"), 1)} mL/kg)`, detail: `Intake ${r(tin / wh, 2)} mL/kg/h (${r((tin / wh) * 24, 0)} mL/kg/day) · Output ${r(tout / wh, 2)} mL/kg/h · Urine ${r(uop, 2)} mL/kg/h${uop < 1 ? " — oliguria (< 1 in infants/children; < 0.5 adolescents)" : ""}.`, tone: uop < 1 ? "warn" : "info" };
    },
    reference: "Standard paediatric fluid charting"
  },
  {
    id: "nexus-ii-peds", number: 73, name: "Pediatric NEXUS II Head CT Decision Instrument for Blunt Trauma", purpose: "Need for head CT after pediatric blunt head injury", kind: "score",
    keywords: ["head injury", "ct head", "tbi", "nexus", "blunt trauma"],
    fields: [chk("frac", "Evidence of significant skull fracture"), chk("loc", "Altered level of alertness"), chk("neuro", "Neurologic deficit"), chk("vom", "Persistent vomiting"), chk("hem", "Presence of scalp hematoma"), chk("beh", "Abnormal behavior"), chk("coag", "Coagulopathy")],
    compute: ruleOut("No criteria: low risk; CT may be avoided.", "One or more criteria: head CT indicated."),
    reference: "Oman JA, Pediatrics 2006"
  },
  {
    id: "pednihss", number: 74, name: "Pediatric NIH Stroke Scale (NIHSS)", purpose: "Child-specific stroke severity", kind: "score",
    keywords: ["stroke", "nihss", "neurology", "ischemic stroke"],
    fields: ([["1a", "1a Level of consciousness", 3], ["1b", "1b LOC questions", 2], ["1c", "1c LOC commands", 2], ["2", "2 Best gaze", 2], ["3", "3 Visual fields", 3], ["4", "4 Facial palsy", 3], ["5a", "5a Motor left arm", 4], ["5b", "5b Motor right arm", 4], ["6a", "6a Motor left leg", 4], ["6b", "6b Motor right leg", 4], ["7", "7 Limb ataxia", 2], ["8", "8 Sensory", 2], ["9", "9 Best language", 3], ["10", "10 Dysarthria", 2], ["11", "11 Extinction/inattention", 2]] as [string, string, number][]).map(([k, label, max]) => sel(`n${k}`, label, Array.from({ length: max + 1 }, (_, i) => [String(i), i] as [string, number]))),
    compute: points([[0, "No deficit.", "ok"], [4, "Minor stroke.", "warn"], [15, "Moderate stroke.", "danger"], [20, "Moderate–severe stroke.", "danger"], [42, "Severe stroke.", "danger"]]),
    reference: "Ichord RN, Stroke 2011 (untestable items score 0)"
  },
  {
    id: "pram", number: 75, name: "Pediatric Respiratory Assessment Measure (PRAM) for Asthma Exacerbation Severity", purpose: "Airway obstruction severity in children", kind: "score",
    keywords: ["asthma", "exacerbation", "wheeze", "pram", "severity"],
    fields: [sel("ssr", "Suprasternal retractions", [["Absent", 0], ["Present", 2]]), sel("sca", "Scalene muscle contraction", [["Absent", 0], ["Present", 2]]), sel("air", "Air entry", [["Normal", 0], ["Decreased at bases", 1], ["Widespread decrease", 2], ["Absent/minimal", 3]]), sel("wh", "Wheezing", [["Absent", 0], ["Expiratory only", 1], ["Inspiratory (± expiratory)", 2], ["Audible without stethoscope or silent chest", 3]]), sel("o2", "SpO2 on room air", [["≥ 95%", 0], ["92–94%", 1], ["< 92%", 2]])],
    compute: points([[3, "Mild.", "ok"], [7, "Moderate.", "warn"], [12, "Severe.", "danger"]]),
    reference: "Chalut DS, J Pediatr 2000; Ducharme FM, J Pediatr 2008"
  },
  {
    id: "pedsrc", number: 77, name: "Pediatric Surgery Research Collaborative (PedSRC) Rule for Blunt Abdominal Trauma", purpose: "Very-low-risk intra-abdominal injury after trauma", kind: "score",
    keywords: ["abdominal trauma", "intra-abdominal injury", "ct abdomen", "blunt trauma"],
    fields: [chk("ast", "AST > 200 U/L"), chk("wall", "Abdominal wall trauma, distension or tenderness (incl. seatbelt sign)"), chk("cxr", "Abnormal chest X-ray"), chk("pain", "Complaint of abdominal pain"), chk("panc", "Abnormal pancreatic enzymes (amylase or lipase > ULN)")],
    compute: (v) => v.total() === 0 ? { value: "Very low risk", detail: "NPV ≈ 99.9%. Abdominal CT can usually be avoided if suspicion stays low.", tone: "ok" } : { value: "Not very low risk", detail: `${v.total()} criteria positive. Consider abdominal CT.`, tone: "warn" },
    reference: "Arbra CA, J Pediatr Surg 2018; Streck CJ 2021"
  },
  {
    id: "pts", number: 78, name: "Pediatric Trauma Score (PTS)", purpose: "Severity of pediatric trauma", kind: "score",
    keywords: ["trauma", "triage", "injury severity", "trauma center"],
    fields: [sel("wt", "Weight", [["> 20 kg", 2], ["10–20 kg", 1], ["< 10 kg", -1]]), sel("aw", "Airway", [["Normal", 2], ["Maintainable", 1], ["Unmaintainable", -1]]), sel("sbp", "Systolic BP", [["> 90 mmHg", 2], ["50–90 mmHg", 1], ["< 50 mmHg", -1]]), sel("cns", "CNS", [["Awake", 2], ["Obtunded / LOC", 1], ["Coma / decerebrate", -1]]), sel("wound", "Open wound", [["None", 2], ["Minor", 1], ["Major / penetrating", -1]]), sel("sk", "Skeletal", [["None", 2], ["Closed fracture", 1], ["Open / multiple fractures", -1]])],
    compute: points([[8, "≤ 8: significant injury; transfer to pediatric trauma center.", "danger"], [12, "Lower severity.", "ok"]]),
    reference: "Tepas JJ, J Pediatr Surg 1987"
  },
  {
    id: "pucai", number: 79, name: "Pediatric Ulcerative Colitis Activity Index (PUCAI)", purpose: "UC severity in children", kind: "score",
    keywords: ["ulcerative colitis", "ibd", "inflammatory bowel disease", "gastroenterology"],
    fields: [sel("pain", "Abdominal pain", [["None", 0], ["Pain can be ignored", 5], ["Pain cannot be ignored", 10]]), sel("bleed", "Rectal bleeding", [["None", 0], ["Small amount, < 50% of stools", 10], ["Small amount with most stools", 20], ["Large amount (> 50% of stool)", 30]]), sel("cons", "Stool consistency (most stools)", [["Formed", 0], ["Partially formed", 5], ["Completely unformed", 10]]), sel("num", "Stools per 24 h", [["0–2", 0], ["3–5", 5], ["6–8", 10], ["> 8", 15]]), sel("noc", "Nocturnal stools", [["No", 0], ["Yes", 10]]), sel("act", "Activity level", [["No limitation", 0], ["Occasional limitation", 5], ["Severe restriction", 10]])],
    compute: points([[9, "Remission.", "ok"], [34, "Mild activity.", "warn"], [64, "Moderate activity.", "danger"], [85, "Severe activity.", "danger"]]),
    reference: "Turner D, Gastroenterology 2007"
  },
  {
    id: "peld", number: 82, name: "PELD Score (Pediatric End-Stage Liver Disease) (younger than 12)", purpose: "Pediatric liver disease severity for transplant", kind: "calculator",
    keywords: ["liver", "transplant", "peld", "cirrhosis", "biliary atresia", "unos"],
    fields: [num("bili", "Total bilirubin", "mg/dL"), num("inr", "INR"), num("alb", "Albumin", "g/dL"), chk("age", "Age < 1 year at listing (applies until age 2)", 0), chk("gf", "Growth failure (height or weight < −2 SD)", 0)],
    compute: (v) => ok(v.n("bili"), v.n("alb"), v.n("inr")) ? { value: `PELD ${Math.round(f.peld(v.n("bili"), v.n("alb"), v.n("inr"), v.c("age"), v.c("gf")))}`, detail: "Values < 1.0 set to 1.0 before logs. Higher = higher 3-month waitlist mortality. Current OPTN policy uses PELD Cr.", tone: "info" } : null,
    reference: "McDiarmid SV, Transplantation 2002"
  },
  {
    id: "rebound-bilirubin", number: 86, name: "Rebound Hyperbilirubinemia Risk Score", purpose: "Rebound jaundice risk after phototherapy", kind: "score",
    keywords: ["bilirubin", "jaundice", "phototherapy", "rebound", "newborn"],
    fields: [num("ga", "Gestational age", "weeks"), num("age", "Age at phototherapy start", "hours"), num("tsb", "TSB at phototherapy stop", "mg/dL"), num("thr", "AAP phototherapy threshold at stop", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("ga"), v.n("age"), v.n("tsb"), v.n("thr"))) return null;
      const s = r(f.reboundBilirubinScore(v.n("ga") < 38, v.n("age"), v.n("thr") - v.n("tsb")));
      return s < 20 ? { value: `${s}`, detail: "Low risk (< 4%). Follow-up bilirubin optional.", tone: "ok" } : s < 30 ? { value: `${s}`, detail: "Intermediate (≈ 4–10%, band inferred). Check TSB after stopping.", tone: "warn" } : { value: `${s}`, detail: "High risk (> 10%). Consider continuing phototherapy or check TSB within 24 h.", tone: "danger" };
    },
    reference: "Chang PW, Pediatrics 2017"
  },
  {
    id: "rse", number: 88, name: "Risk Score for Asthma Exacerbation (RSE)", purpose: "Asthma exacerbation within 6 months", kind: "score",
    keywords: ["asthma", "exacerbation", "prediction", "risk"],
    fields: [sel("bmi", "BMI ≥ 30", [["No", 0], ["Yes", 14]]), sel("acq", "ACQ-5 score", [["< 1.5", 0], ["1.5–2.5", 7], ["≥ 2.5", 13]]), sel("fev", "Post-bronchodilator FEV1 % predicted", [["≥ 90%", 0], ["80–90%", 13], ["< 80%", 20]]), sel("res", "Rescue inhaler uses per day", [["< 2", 0], ["2–4", 11], ["≥ 4", 26]]), sel("gina", "GINA step ≥ 4 (medium/high-dose ICS-LABA)", [["No", 0], ["Yes", 27]])],
    compute: (v) => (v.allSelected() ? { value: `${v.total()} points`, detail: "Higher score = higher probability of severe exacerbation within 6 months (≥ 12 y). Map to probability with the Bateman nomogram; needs external validation.", tone: v.total() >= 50 ? "danger" : "info" } : null),
    reference: "Bateman ED, J Allergy Clin Immunol 2015"
  },
  {
    id: "rochester", number: 89, name: "Rochester Criteria for Febrile Infants", purpose: "Low-risk febrile infants for serious bacterial infection", kind: "score",
    keywords: ["febrile infant", "fever", "sbi", "neonate", "low risk"],
    fields: [chk("well", "Appears generally well"), chk("hx", "Previously healthy (term, no perinatal antibiotics, no unexplained hyperbilirubinemia, no prior hospitalization)"), chk("focal", "No skin, soft tissue, bone, joint or ear infection"), chk("wbc", "WBC 5,000–15,000/mm³"), chk("band", "Absolute band count ≤ 1,500/mm³"), chk("ua", "Urine ≤ 10 WBC/hpf"), chk("stool", "Stool ≤ 5 WBC/hpf (if diarrhea) or no diarrhea")],
    compute: allOf(7, "Low risk of serious bacterial infection (infants ≤ 60 days).", "Not low risk; full evaluation and empirical treatment."),
    reference: "Jaskiewicz JA, Pediatrics 1994"
  },
  {
    id: "rule-of-7s-lyme", number: 90, name: "Rule of 7s for Lyme Meningitis", purpose: "Lyme vs aseptic meningitis", kind: "score",
    keywords: ["lyme", "meningitis", "csf", "borrelia", "aseptic"],
    fields: [num("ha", "Headache duration", "days"), num("mono", "CSF mononuclear cells", "%"), chk("cn7", "Seventh cranial nerve palsy", 0)],
    compute: (v) => {
      if (!Number.isFinite(v.n("ha")) || !Number.isFinite(v.n("mono"))) return null;
      const low = v.n("ha") < 7 && v.n("mono") < 70 && !v.c("cn7");
      return low ? { value: "Low risk for Lyme meningitis", detail: "All 3 met. May treat as aseptic meningitis pending Lyme serology.", tone: "ok" } : { value: "Cannot exclude Lyme meningitis", detail: "Consider empiric Lyme therapy pending serology.", tone: "warn" };
    },
    reference: "Garro AC, Pediatrics 2009"
  },
  {
    id: "scorma", number: 91, name: "Scoring Mastocytosis (SCORMA) Index", purpose: "Severity of cutaneous mastocytosis", kind: "score",
    keywords: ["mastocytosis", "dermatology", "urticaria pigmentosa", "mast cell"],
    fields: [num("a", "A: extent of skin lesions", "% BSA"), ...["Pigmentation/erythema", "Vesiculation", "Elevation", "Darier sign"].map((l, i) => sel(`b${i}`, `B: ${l}`, [["Absent", 0], ["Mild", 1], ["Moderate", 2], ["Severe", 3]])), ...["Provoking factors", "Flushing", "Diarrhoea", "Pruritus", "Bone pain"].map((l, i) => num(`c${i}`, `C: ${l} (0–10)`))],
    compute: (v) => {
      if (!Number.isFinite(v.n("a")) || !v.allSelected()) return null;
      const c = [0, 1, 2, 3, 4].reduce((s, i) => s + (Number.isFinite(v.n(`c${i}`)) ? Math.min(10, v.n(`c${i}`)) : 0), 0);
      const score = Math.min(100, v.n("a")) / 5 + 5 * v.total() + (2 * c) / 5;
      return { value: `SCORMA ${r(score)}`, detail: "A/5 + 5 × B + 2 × C/5 (0–100). No validated cut-offs; track serially.", tone: "info" };
    },
    reference: "Heide R, Acta Derm Venereol 2002"
  },
  {
    id: "step-by-step", number: 92, name: "Step-by-Step Approach to Febrile Infants", purpose: "Low-risk febrile infants 90 days or younger", kind: "score",
    keywords: ["febrile infant", "fever", "procalcitonin", "crp", "ibi", "neonate"],
    fields: [chk("ill", "Ill-appearing (abnormal Pediatric Assessment Triangle)", 0), num("age", "Age", "days"), chk("ua", "Leukocyturia", 0), num("pct", "Procalcitonin", "ng/mL"), num("crp", "CRP", "mg/L"), num("anc", "ANC", "cells/µL")],
    compute: (v) => {
      const high = (d: string) => ({ value: "High risk", detail: `${d} Full sepsis work-up incl. LP, admit, empiric antibiotics.`, tone: "danger" as Tone });
      if (v.c("ill")) return high("Ill-appearing.");
      if (!Number.isFinite(v.n("age"))) return null;
      if (v.n("age") <= 21) return high("Age ≤ 21 days.");
      if (v.c("ua")) return high("Leukocyturia.");
      if (!Number.isFinite(v.n("pct"))) return null;
      if (v.n("pct") >= 0.5) return high("Procalcitonin ≥ 0.5 ng/mL.");
      if (!Number.isFinite(v.n("crp")) || !Number.isFinite(v.n("anc"))) return null;
      if (v.n("crp") > 20 || v.n("anc") > 10000) return { value: "Intermediate risk", detail: "CRP > 20 mg/L or ANC > 10,000. Consider LP and admission; antibiotics per clinician.", tone: "warn" };
      return { value: "Low risk", detail: "Outpatient management without LP/antibiotics may be considered with 24-h follow-up (IBI ≈ 0.7%).", tone: "ok" };
    },
    reference: "Gomez B, Pediatrics 2016"
  },
  {
    id: "crafft", number: 93, name: "The Car, Relax, Alone, Forget, Friends, Trouble (CRAFFT) Questionnaire", purpose: "Adolescent substance use risk", kind: "score",
    keywords: ["substance use", "alcohol", "drugs", "adolescent", "screening", "crafft"],
    fields: [chk("c", "Car: ridden in a car driven by someone (or self) high or using?"), chk("r", "Relax: use to relax, feel better, or fit in?"), chk("a", "Alone: use while alone?"), chk("f1", "Forget: forget things you did while using?"), chk("f2", "Friends: family/friends tell you to cut down?"), chk("t", "Trouble: gotten into trouble while using?")],
    compute: tally([[1, "Lower risk. Give brief advice. (A Car 'yes' needs counselling on riding risk.)", "ok"], [6, "High risk for substance use disorder (≥ 2). Further assessment.", "danger"]]),
    reference: "Knight JR, Arch Pediatr Adolesc Med 2002 (CRAFFT 2.1)"
  },
  {
    id: "flacc", number: 94, name: "The Face, Legs, Activity, Cry, and Consolability (FLACC) Scale", purpose: "Postoperative pain in young children", kind: "score",
    keywords: ["pain", "postoperative", "post-op", "infant", "nonverbal", "flacc"],
    fields: [sel("f", "Face", [["No particular expression or smile", 0], ["Occasional grimace, withdrawn", 1], ["Frequent frown, clenched jaw, quivering chin", 2]]), sel("l", "Legs", [["Normal or relaxed", 0], ["Uneasy, restless, tense", 1], ["Kicking or legs drawn up", 2]]), sel("a", "Activity", [["Lying quietly, moves easily", 0], ["Squirming, shifting, tense", 1], ["Arched, rigid or jerking", 2]]), sel("c", "Cry", [["No cry", 0], ["Moans or whimpers", 1], ["Crying steadily, screams, sobs", 2]]), sel("co", "Consolability", [["Content, relaxed", 0], ["Reassured by touch, hugging, talking", 1], ["Difficult to console", 2]])],
    compute: points([[0, "Relaxed and comfortable.", "ok"], [3, "Mild discomfort.", "ok"], [6, "Moderate pain.", "warn"], [10, "Severe pain/discomfort.", "danger"]]),
    reference: "Merkel SI, Pediatr Nurs 1997"
  },
  {
    id: "tonsillectomy-guideline", number: 95, name: "Tonsillectomy in Children", purpose: "AAO-HNSF tonsillectomy guideline", kind: "score",
    keywords: ["tonsillectomy", "osa", "sleep apnea", "ent", "aao-hnsf", "sore throat"],
    summary: ["Recurrent throat infection: watchful waiting if < 7 episodes in 1 yr, < 5/yr × 2 yrs, or < 3/yr × 3 yrs; tonsillectomy is an option if Paradise criteria are met. Assess modifying factors (multiple antibiotic allergy/intolerance, PFAPA, peritonsillar abscess).", "Obstructive sleep-disordered breathing: PSG before surgery if age < 2 y, obesity, Down syndrome, craniofacial or neuromuscular disorder, sickle cell disease, mucopolysaccharidosis, or if need is uncertain. Tonsillectomy recommended for PSG-documented OSA; symptoms may persist (obesity, severe OSA).", "Perioperative: single IV dexamethasone dose; no perioperative antibiotics; ibuprofen and/or acetaminophen; codeine contraindicated < 12 y.", "Inpatient monitoring for age < 3 y or severe OSA (AHI ≥ 10 or SpO2 nadir < 80%)."],
    reference: "Mitchell RB, Otolaryngol Head Neck Surg 2019"
  },
  {
    id: "urine-anion-gap", number: 96, name: "Urine Anion Gap", purpose: "Urine acidification in non-gap metabolic acidosis", kind: "calculator",
    keywords: ["anion gap", "rta", "renal tubular acidosis", "metabolic acidosis", "urine electrolytes"],
    fields: [num("na", "Urine sodium", "mEq/L"), num("k", "Urine potassium", "mEq/L"), num("cl", "Urine chloride", "mEq/L")],
    compute: (v) => {
      if (![v.n("na"), v.n("k"), v.n("cl")].every(Number.isFinite)) return null;
      const g = v.n("na") + v.n("k") - v.n("cl");
      return { value: `${r(g, 0)} mEq/L`, detail: `${g < 0 ? "Negative: appropriate NH4+ excretion — GI bicarbonate loss (e.g. diarrhoea) or proximal (type 2) RTA." : "Positive/near zero: impaired NH4+ excretion — distal (type 1) or type 4 RTA."}${v.n("na") < 20 ? " Unreliable: urine Na < 20 mEq/L." : ""} Also unreliable with unmeasured anions (ketones, hippurate, penicillins).`, tone: v.n("na") < 20 ? "warn" : "info" };
    },
    reference: "Batlle DC, N Engl J Med 1988"
  },
  {
    id: "medped-fh", number: 97, name: "US (MEDPED) Diagnostic Criteria for Familial Hypercholesterolemia (FH)", purpose: "Diagnoses familial hypercholesterolemia", kind: "score",
    keywords: ["familial hypercholesterolemia", "fh", "cholesterol", "lipid", "medped"],
    fields: [sel("age", "Age", [["< 20 years", 0], ["20–29 years", 1], ["30–39 years", 2], ["≥ 40 years", 3]]), sel("rel", "Closest relative with FH", [["First-degree", 0], ["Second-degree", 1], ["Third-degree", 2], ["None (general population)", 3]]), num("tc", "Total cholesterol", "mg/dL")],
    compute: (v) => {
      const table = [[220, 230, 240, 270], [240, 250, 260, 290], [270, 280, 290, 340], [290, 300, 310, 360]];
      if (Number.isNaN(v.s("age")) || Number.isNaN(v.s("rel")) || !ok(v.n("tc"))) return null;
      const cut = table[v.s("age")][v.s("rel")];
      return v.n("tc") >= cut ? { value: "Meets MEDPED criteria for FH", detail: `Cut-off ${cut} mg/dL for this age and family history.`, tone: "danger" } : { value: "Does not meet criteria", detail: `Cut-off ${cut} mg/dL for this age and family history.`, tone: "ok" };
    },
    reference: "Williams RR, Am J Cardiol 1993"
  },
  {
    id: "vbac-flamm", number: 98, name: "VBAC Risk Score for Successful Vaginal Delivery (Flamm Model)", purpose: "Likelihood of successful VBAC", kind: "score",
    keywords: ["vbac", "tolac", "cesarean", "obstetric", "labor"],
    fields: [sel("age", "Maternal age", [["< 40 years", 2], ["≥ 40 years", 0]]), sel("vag", "Vaginal birth history", [["None", 0], ["Before cesarean only", 1], ["After cesarean", 2], ["Before and after cesarean", 4]]), sel("rsn", "Reason for prior cesarean", [["Failure to progress", 0], ["Other reason", 1]]), sel("eff", "Cervical effacement on admission", [["< 25%", 0], ["25–75%", 1], ["> 75%", 2]]), sel("dil", "Cervical dilation on admission", [["< 4 cm", 0], ["≥ 4 cm", 1]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.total();
      const p = t <= 2 ? "49%" : t === 3 ? "60%" : t === 4 ? "67%" : t === 5 ? "77%" : t === 6 ? "89%" : t === 7 ? "93%" : "95%";
      return { value: `${t} points`, detail: `Predicted VBAC success ≈ ${p}.`, tone: t >= 5 ? "ok" : "warn" };
    },
    reference: "Flamm BL, Obstet Gynecol 1997"
  },
  {
    id: "vurx", number: 99, name: "Vesicoureteral Reflux Index (VURx)", purpose: "VUR resolution and febrile UTI risk", kind: "score",
    keywords: ["vur", "vesicoureteral reflux", "uti", "urology", "vcug"],
    fields: [sel("sex", "Sex", [["Male", 0], ["Female", 1]]), sel("time", "VUR timing on VCUG", [["Voiding only", 1], ["Late filling", 2], ["Early-to-mid filling", 3]]), sel("anom", "Ureteral anomaly (duplication or periureteral diverticulum)", [["Absent", 0], ["Present", 1]]), sel("grade", "VUR grade", [["1–3", 0], ["4–5", 1]])],
    compute: points([[2, "Low (1–2): higher chance of resolution, lower breakthrough febrile UTI. Grouping to verify with Garcia-Roig 2016.", "ok"], [4, "Intermediate (3–4); e.g. VURx 3 ≈ 5% breakthrough febrile UTI.", "warn"], [6, "High (5–6); e.g. VURx 5 ≈ 30% breakthrough febrile UTI.", "danger"]]),
    reference: "Garcia-Roig M, J Urol 2016"
  },
  {
    id: "wat-1", number: 100, name: "Withdrawal Assessment Tool (WAT-1) for Pediatric Withdrawal", purpose: "Opioid/benzodiazepine withdrawal in children", kind: "score",
    keywords: ["withdrawal", "opioid", "benzodiazepine", "picu", "sedation", "iatrogenic"],
    fields: [chk("st", "Any loose/watery stools (past 12 h)"), chk("vom", "Any vomiting/wretching/gagging (past 12 h)"), chk("t", "Temperature > 37.8 °C (past 12 h)"), chk("sbs", "State SBS ≥ +1 or awake and distressed"), chk("tr", "Tremor (moderate/severe)"), chk("sw", "Any sweating"), chk("un", "Uncoordinated/repetitive movement (moderate/severe)"), chk("yw", "Yawning or sneezing > 1"), chk("str", "Startle to touch (moderate/severe)"), chk("mt", "Increased muscle tone"), sel("calm", "Time to regain calm after stimulus", [["< 2 min", 0], ["2–5 min", 1], ["> 5 min", 2]])],
    compute: points([[2, "Withdrawal unlikely.", "ok"], [12, "Withdrawal likely (≥ 3). Review weaning plan.", "danger"]]),
    reference: "Franck LS, Pediatr Crit Care Med 2008"
  }
];

const ndiSection = (key: string, label: string) => sel(key, label, [["0", 0], ["1", 1], ["2", 2], ["3", 3], ["4", 4], ["5", 5]]);
const NDI_KEYS: [string, string][] = [["pain", "Pain intensity"], ["care", "Personal care (washing, dressing)"], ["lift", "Lifting"], ["read", "Reading"], ["head", "Headaches"], ["conc", "Concentration"], ["work", "Work"], ["drive", "Driving"], ["sleep", "Sleeping"], ["rec", "Recreation"]];

const sports: Omit<Tool, "specialty">[] = [
  {
    id: "sports-bee", number: 1, name: "Basal Energy Expenditure", purpose: "Calculates daily energy expenditure", kind: "calculator",
    keywords: ["bee", "harris benedict", "calories", "kcal", "tdee", "energy", "nutrition", "athlete", "activity"],
    fields: [sex, num("w", "Weight", "kg"), num("h", "Height", "cm"), num("age", "Age (adult ≥ 18)", "years"),
      sel("act", "Activity level (optional)", [["Not specified", 1], ["Sedentary 1.2", 1.2], ["Light 1–3 d/wk 1.375", 1.375], ["Moderate 3–5 d/wk 1.55", 1.55], ["Hard 6–7 d/wk 1.725", 1.725], ["Very hard / physical job 1.9", 1.9]]),
      num("str", "Stress factor (optional, 1.0–2.0)")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("h"), v.n("age")) || Number.isNaN(v.s("sex"))) return null;
      const bee = f.basalEnergyExpenditure(v.s("sex") === 1, v.n("w"), v.n("h"), v.n("age"));
      const act = Number.isNaN(v.s("act")) ? 1 : v.s("act");
      const str = ok(v.n("str")) ? v.n("str") : 1;
      const tot = bee * act * str;
      return { value: `BEE ${r(bee, 0)} kcal/day`, detail: act !== 1 || str !== 1 ? `Total daily energy ≈ ${r(tot, 0)} kcal/day (maintenance intake).` : "Energy needed at complete rest.", tone: "info" };
    },
    reference: "Harris JA, Benedict FG. Carnegie Institution 1919"
  },
  {
    id: "ndi", number: 2, name: "Neck Disability Index (NDI)", purpose: "Disability from neck pain", kind: "score",
    keywords: ["neck", "cervical", "pain", "disability", "whiplash", "vernon", "mior", "questionnaire"],
    fields: NDI_KEYS.map(([k, l]) => ndiSection(k, `${l} (0 none – 5 worst)`)),
    compute: (v) => {
      const answered = NDI_KEYS.map(([k]) => v.s(k)).filter((x) => !Number.isNaN(x));
      if (answered.length < 8) return null;
      const raw = answered.reduce((a, b) => a + b, 0);
      const pct = Math.round((raw / (5 * answered.length)) * 100);
      const e = pct / 2;
      const [label, tone]: [string, Tone] = e <= 4 ? ["No disability", "ok"] : e <= 14 ? ["Mild disability", "ok"] : e <= 24 ? ["Moderate disability", "warn"] : e <= 34 ? ["Severe disability", "danger"] : ["Complete disability", "danger"];
      return { value: `${raw}/${answered.length * 5} (${pct}%)`, detail: `${label}.${answered.length < 10 ? ` ${answered.length}/10 sections answered.` : ""}`, tone };
    },
    reference: "Vernon H, Mior S. J Manipulative Physiol Ther 1991;14(7):409-415"
  },
  {
    id: "rip-patella", number: 3, name: "Recurrent Instability of the Patella (RIP) Score", purpose: "Recurrence risk after first patellar dislocation", kind: "score",
    keywords: ["patella", "patellar", "dislocation", "knee", "instability", "recurrence", "tt-tg", "dejour", "trochlear dysplasia"],
    fields: [chk("age", "Age < 25 years", 2), chk("imm", "Skeletal immaturity (open distal femoral and proximal tibial physes)"), chk("dej", "Dejour A–D trochlear dysplasia (X-ray and T2 MRI)"), chk("tt", "TT-TG/PL ≥ 0.5 (T2 MRI)"),
      num("ttmm", "Optional: TT-TG distance", "mm"), num("plmm", "Optional: patellar length", "mm")],
    compute: (v) => {
      const ratio = ok(v.n("ttmm"), v.n("plmm")) ? v.n("ttmm") / v.n("plmm") : NaN;
      const ttPoint = Number.isFinite(ratio) ? (ratio >= 0.5 ? 1 : 0) : v.c("tt") ? 1 : 0;
      const t = (v.c("age") ? 2 : 0) + (v.c("imm") ? 1 : 0) + (v.c("dej") ? 1 : 0) + ttPoint;
      const res = band(t, [[1, "Low risk: ≈ 0% recurrent instability at 10 years.", "ok"], [3, "Intermediate risk: ≈ 30.6% recurrent instability at 10 years.", "warn"], [5, "High risk: ≈ 79.2% recurrent instability at 10 years.", "danger"]]);
      return Number.isFinite(ratio) ? { ...res, detail: `${res.detail} TT-TG/PL ${r(ratio, 2)}.` } : res;
    },
    reference: "Hevesi M, et al. Arthroscopy 2019;35(2):537-543"
  },
  {
    id: "rapid-hip", number: 4, name: "RAPID Score for Acetabular Chondrolabral Disruption", purpose: "Likelihood of high-grade hip cartilage damage", kind: "score",
    keywords: ["hip", "acetabular", "cartilage", "labrum", "chondrolabral", "fai", "femoroacetabular impingement", "arthroscopy", "tonnis", "cam", "alpha angle"],
    fields: [sex, sel("tonnis", "Tönnis grade (AP pelvis)", [["Grade 0", 0], ["Grade 1", 2], ["Grade 2", 3]]), chk("cam", "Cam morphology (alpha angle > 55° on Dunn view)"), num("alpha", "Optional: alpha angle", "°")],
    compute: (v) => {
      if (Number.isNaN(v.s("sex")) || Number.isNaN(v.s("tonnis"))) return null;
      const cam = ok(v.n("alpha")) ? v.n("alpha") > 55 : v.c("cam");
      const t = v.s("sex") + v.s("tonnis") + (cam ? 1 : 0);
      const p = ["≈ 10.5%", "", "≈ 37%", "", "≈ 74%", "≈ 88%"][t];
      const [label, tone]: [string, Tone] = t <= 1 ? ["Low risk", "ok"] : t <= 3 ? ["Intermediate risk", "warn"] : ["High risk", "danger"];
      return { value: `${t} points`, detail: `${label} of high-grade (ALAD 3–4) acetabular chondrolabral damage${p ? `: ${p}` : ""}.`, tone };
    },
    reference: "Hevesi M, et al. Orthop J Sports Med 2018;6(10):2325967118799068"
  }
];

/** Value if entered (> 0), otherwise the default. */
const dflt = (x: number, d: number) => (Number.isFinite(x) && x > 0 ? x : d);
/** Nadler total blood volume (mL). */
const nadler = (male: boolean, heightCm: number, weightKg: number) => { const h = heightCm / 100; return (male ? 0.3669 * h ** 3 + 0.03219 * weightKg + 0.6041 : 0.3561 * h ** 3 + 0.03308 * weightKg + 0.1833) * 1000; };
const fmt = (x: number) => Math.round(x).toLocaleString("en-US");
const ANTIGENS: [string, number][] = [["K", 91], ["E", 70], ["c", 20], ["C", 32], ["e", 2], ["Fya", 34], ["Fyb", 17], ["Jka", 23], ["Jkb", 28], ["S", 45], ["s", 11], ["M", 22], ["N", 28]];

const transfusion: Omit<Tool, "specialty">[] = [
  {
    id: "blood-volume", number: 1, name: "Blood Volume Calculation", purpose: "Total, RBC and plasma volume", kind: "calculator",
    keywords: ["tbv", "total blood volume", "nadler", "red cell volume", "plasma volume", "hematocrit"],
    fields: [sel("cat", "Patient category", [["Preterm neonate", 100], ["Term neonate", 85], ["Infant 1–4 months", 75], ["Child < 25 kg", 70], ["Child ≥ 25 kg or adult", 0]]), num("w", "Weight", "kg"),
      sel("sex", "Sex (child ≥ 25 kg / adult)", [["Male", 1], ["Female", 0]]), num("h", "Height (child ≥ 25 kg / adult)", "cm"), num("hct", "Haematocrit (optional)", "%")],
    compute: (v) => {
      const y = v.s("cat");
      if (Number.isNaN(y) || !ok(v.n("w"))) return null;
      let tbv: number;
      if (y > 0) tbv = v.n("w") * y;
      else { if (Number.isNaN(v.s("sex")) || !ok(v.n("h"))) return null; tbv = nadler(v.s("sex") === 1, v.n("h"), v.n("w")); }
      const hct = v.n("hct");
      return { value: `TBV ${r(tbv / 1000, 1)} L (${fmt(tbv)} mL)`, detail: ok(hct) ? `RBC volume ${fmt(tbv * hct / 100)} mL · plasma volume ${fmt(tbv * (1 - hct / 100))} mL.` : "Add haematocrit for RBC and plasma volume.", tone: "info" };
    },
    reference: "Nadler SB, Hidalgo JH, Bloch T. Surgery 1962;51(2):224-232"
  },
  {
    id: "cci-platelets", number: 2, name: "Corrected Count Increment (CCI) for Platelet Transfusion", purpose: "Response to platelet transfusion", kind: "calculator",
    keywords: ["cci", "platelet", "refractoriness", "increment", "hla", "transfusion response"],
    fields: [num("pre", "Pre-transfusion platelet count", "×10³/µL"), num("post", "Post-transfusion platelet count", "×10³/µL"), sel("time", "Post count drawn", [["10–60 min (1 h)", 1], ["18–24 h", 24]]),
      num("bsa", "BSA (or enter height + weight)", "m²"), num("h", "Height", "cm"), num("w", "Weight", "kg"), num("dose", "Platelets transfused (apheresis ≈ 3–4)", "×10¹¹")],
    compute: (v) => {
      const bsa = ok(v.n("bsa")) ? v.n("bsa") : ok(v.n("h"), v.n("w")) ? f.bsaMosteller(v.n("w"), v.n("h")) : NaN;
      if (!Number.isFinite(v.n("pre")) || !ok(v.n("post"), bsa, v.n("dose"))) return null;
      const cci = Math.round(((v.n("post") - v.n("pre")) * 1000 * bsa) / v.n("dose"));
      const late = v.s("time") === 24;
      const good = cci >= (late ? 4500 : 7500);
      return { value: `CCI ${fmt(cci)}`, detail: good ? "Adequate response." : late ? "Low 18–24 h CCI (< 4,500): suggests non-immune consumption (fever, sepsis, DIC, splenomegaly, bleeding, drugs)." : "Low 1-hour CCI (< 7,500): if repeated on two ABO-compatible fresh transfusions, platelet refractoriness — consider HLA/HPA antibodies.", tone: good ? "ok" : "warn" };
    },
    reference: "Hod E, Schwartz J. Br J Haematol 2008;142(3):348-360"
  },
  {
    id: "rbc-units-screen", number: 3, name: "RBC Units to Screen for Compatibility", purpose: "Units to screen for antigen-negative blood", kind: "calculator",
    keywords: ["antigen negative", "antibody", "alloantibody", "phenotype", "crossmatch", "kell", "duffy", "kidd", "blood bank"],
    fields: [num("n", "Antigen-negative units needed", "units"), ...ANTIGENS.map(([a, p]) => chk(a, `Anti-${a} (${a}− in ${p}% of donors)`))],
    compute: (v) => {
      const chosen = ANTIGENS.filter(([a]) => v.c(a));
      if (!ok(v.n("n")) || !chosen.length) return null;
      const frac = chosen.reduce((p, [, x]) => p * x / 100, 1);
      const units = Math.ceil(v.n("n") / frac - 1e-9);
      return { value: `Screen ${units} units`, detail: `Combined antigen-negative frequency ${r(frac * 100, 1)}% (${chosen.map(([a]) => a).join(", ")}).${units > 20 ? " Large number: warn clinicians early / contact reference lab." : ""}`, tone: units > 20 ? "warn" : "info" };
    },
    reference: "AABB Technical Manual; Reid ME, Lomas-Francis C. The Blood Group Antigen FactsBook"
  },
  {
    id: "sickle-rbc-exchange", number: 4, name: "Sickle Cell RBC Exchange Volume", purpose: "Donor RBC volume for exchange", kind: "calculator",
    keywords: ["sickle", "hbs", "red cell exchange", "erythrocytapheresis", "apheresis", "acute chest", "stroke"],
    fields: [sex, num("h", "Height", "cm"), num("w", "Weight", "kg"), num("tbv", "Or total blood volume", "mL"), num("hi", "Initial Hct", "%"), num("ht", "Target Hct (≈ 30, ≤ 36)", "%"), num("hr", "Replacement unit Hct (55–80)", "%"), num("si", "Initial HbS", "%"), num("st", "Target HbS (< 30)", "%")],
    compute: (v) => {
      const tbv = ok(v.n("tbv")) ? v.n("tbv") : ok(v.n("h"), v.n("w")) && !Number.isNaN(v.s("sex")) ? nadler(v.s("sex") === 1, v.n("h"), v.n("w")) : NaN;
      if (!ok(tbv, v.n("hi"), v.n("ht"), v.n("hr"), v.n("si"), v.n("st")) || v.n("st") >= v.n("si")) return null;
      const vol = tbv * (((v.n("hi") + v.n("ht")) / 2) / v.n("hr")) * Math.log(v.n("si") / v.n("st"));
      return { value: `${fmt(vol)} mL donor RBCs (≈ ${Math.ceil(vol / 300)} units)`, detail: `HbS ${v.n("si")}% → ${v.n("st")}% (TBV ${fmt(tbv)} mL).${v.n("ht") > 36 ? " Target Hct > 36%: hyperviscosity risk." : ""}`, tone: v.n("ht") > 36 ? "warn" : "info" };
    },
    reference: "Nadler SB et al. Surgery 1962; Padmanabhan A et al. J Clin Apher 2019;34(3):171-354"
  },
  {
    id: "plasmapheresis", number: 5, name: "Therapeutic Plasmapheresis Calculator", purpose: "Substance remaining after plasma exchanges", kind: "calculator",
    keywords: ["tpe", "plasma exchange", "plasmapheresis", "apheresis", "igg", "igm", "removal"],
    fields: [num("pv", "Plasma volume (or TBV + Hct)", "mL"), num("tbv", "Total blood volume", "mL"), num("hct", "Haematocrit", "%"), num("ex", "Exchange volume per procedure", "mL"), num("pvx", "Or plasma volumes exchanged (1.0–1.5)", "PV"), num("n", "Number of exchanges"), num("c0", "Initial concentration (optional)")],
    compute: (v) => {
      const pv = ok(v.n("pv")) ? v.n("pv") : ok(v.n("tbv"), v.n("hct")) ? v.n("tbv") * (1 - v.n("hct") / 100) : NaN;
      const x = ok(v.n("pvx")) ? v.n("pvx") : ok(v.n("ex"), pv) ? v.n("ex") / pv : NaN;
      if (!ok(x, v.n("n"))) return null;
      const rem = Math.exp(-v.n("n") * x);
      return { value: `${r((1 - rem) * 100, 1)}% removed`, detail: `${r(rem * 100, 1)}% remaining after ${v.n("n")} exchange(s) of ${r(x, 2)} PV.${ok(v.n("c0")) ? ` Final concentration ≈ ${r(v.n("c0") * rem, 2)}.` : ""}`, tone: "info" };
    },
    reference: "Kaplan AA. A Practical Guide to Therapeutic Plasma Exchange; Padmanabhan A et al. J Clin Apher 2019"
  },
  {
    id: "pbsc-collection", number: 6, name: "Peripheral Blood Stem Cell Collection", purpose: "Predicted CD34+ apheresis yield", kind: "calculator",
    keywords: ["pbsc", "cd34", "stem cell", "apheresis", "mobilisation", "plerixafor", "transplant", "harvest"],
    fields: [num("w", "Recipient weight", "kg"), num("pb", "Peripheral CD34+", "cells/µL"), num("vol", "Blood volume to process", "L"), num("ce", "Collection efficiency (default 50)", "%"), num("tgt", "Optional: target CD34+ dose", "×10⁶/kg")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("pb"))) return null;
      const ce = dflt(v.n("ce"), 50) / 100;
      const parts: string[] = [];
      let value = "", tone: Tone = "info";
      if (ok(v.n("vol"))) {
        const perKg = (v.n("pb") * v.n("vol") * ce) / v.n("w");
        value = `${r(perKg, 2)} ×10⁶ CD34+/kg`;
        tone = perKg >= 4 ? "ok" : perKg >= 2 ? "info" : "warn";
        parts.push(perKg >= 4 ? "Optimal dose (4–5 ×10⁶/kg)." : perKg >= 2 ? "Meets minimum for autologous engraftment (≥ 2 ×10⁶/kg)." : "Below minimum dose (< 2 ×10⁶/kg).");
      }
      if (ok(v.n("tgt"))) { const L = (v.n("tgt") * v.n("w")) / (v.n("pb") * ce); if (!value) value = `Process ${r(L, 1)} L`; else parts.push(`Process ${r(L, 1)} L for ${v.n("tgt")} ×10⁶/kg.`); }
      if (!value) return null;
      if (v.n("pb") < 10) { parts.push("Peripheral CD34+ < 10/µL predicts poor mobilisation (consider plerixafor)."); tone = "warn"; }
      return { value, detail: parts.join(" "), tone };
    },
    reference: "Padmanabhan A et al. J Clin Apher 2019"
  },
  {
    id: "plasma-dose", number: 7, name: "Plasma Dosage", purpose: "Plasma dose in active bleeding", kind: "calculator",
    keywords: ["ffp", "fresh frozen plasma", "plasma", "bleeding", "coagulopathy", "inr"],
    fields: [num("w", "Weight", "kg"), num("d", "Dose (default 15; 10–20)", "mL/kg"), num("u", "Unit volume (default 250)", "mL")],
    compute: (v) => {
      if (!ok(v.n("w"))) return null;
      const tot = v.n("w") * dflt(v.n("d"), 15);
      return { value: `${fmt(tot)} mL (${Math.ceil(tot / dflt(v.n("u"), 250) - 1e-9)} units)`, detail: "Expected rise in most coagulation factors ≈ 15–20%; recheck PT/INR, aPTT and fibrinogen.", tone: "info" };
    },
    reference: "AABB Technical Manual; O'Shaughnessy DF et al. Br J Haematol 2004;126(1):11-28"
  },
  {
    id: "cryo-fibrinogen", number: 8, name: "Cryoprecipitate Dosing for Fibrinogen Replacement", purpose: "Cryo volume for fibrinogen replacement", kind: "calculator",
    keywords: ["cryo", "cryoprecipitate", "fibrinogen", "bleeding", "dic", "obstetric haemorrhage"],
    fields: [num("pv", "Plasma volume (or weight + Hct)", "mL"), num("w", "Weight", "kg"), num("hct", "Haematocrit", "%"), num("fi", "Initial fibrinogen", "mg/dL"), num("fg", "Goal fibrinogen (100–150; obstetric ≥ 200)", "mg/dL"), num("fu", "Fibrinogen per unit (default 250)", "mg")],
    compute: (v) => {
      const pv = ok(v.n("pv")) ? v.n("pv") : ok(v.n("w"), v.n("hct")) ? 70 * v.n("w") * (1 - v.n("hct") / 100) : NaN;
      if (!ok(pv, v.n("fg")) || !Number.isFinite(v.n("fi"))) return null;
      const need = (v.n("fg") - v.n("fi")) * (pv / 100);
      if (need <= 0) return { value: "No cryoprecipitate needed", detail: "Fibrinogen already at or above goal.", tone: "ok" };
      const units = Math.ceil(need / dflt(v.n("fu"), 250) - 1e-9);
      return { value: `${units} units`, detail: `${fmt(need)} mg fibrinogen needed (≈ ${units * 15} mL). Recheck fibrinogen after.`, tone: "info" };
    },
    reference: "O'Shaughnessy DF et al. Br J Haematol 2004;126(1):11-28; AABB Technical Manual"
  },
  {
    id: "rhig-dose", number: 9, name: "Maternal-Fetal Hemorrhage Rh(D) Immune Globulin Dosage", purpose: "RhIG dose to prevent HDFN", kind: "calculator",
    keywords: ["rhig", "anti-d", "rhogam", "kleihauer betke", "fmh", "fetomaternal", "hdfn", "rh negative"],
    fields: [num("fc", "Fetal cells (Kleihauer-Betke / flow)", "%"), num("mbv", "Maternal blood volume (default 5000)", "mL"), num("mw", "Or maternal weight (× 70 mL/kg)", "kg")],
    compute: (v) => {
      if (!Number.isFinite(v.n("fc")) || v.n("fc") < 0) return null;
      const mbv = ok(v.n("mbv")) ? v.n("mbv") : ok(v.n("mw")) ? 70 * v.n("mw") : 5000;
      const fmh = (v.n("fc") / 100) * mbv;
      const raw = fmh / 30;
      const vials = (raw - Math.floor(raw) < 0.5 ? Math.floor(raw) : Math.ceil(raw)) + 1;
      return { value: `${vials} vial${vials === 1 ? "" : "s"} of 300 µg RhIG`, detail: `FMH ${r(fmh, 1)} mL fetal whole blood. Give within 72 h.`, tone: "info" };
    },
    reference: "AABB Technical Manual; ACOG Practice Bulletin No. 181 (2017)"
  },
  {
    id: "dli-volume", number: 10, name: "Donor Lymphocyte Infusion (DLI) Volume", purpose: "Blood volume to process for DLI dose", kind: "calculator",
    keywords: ["dli", "donor lymphocyte", "cd3", "apheresis", "relapse", "gvhd", "transplant"],
    fields: [num("w", "Recipient weight", "kg"), num("dose", "Target CD3+ dose", "×10⁶ cells/kg"), num("n", "Number of doses (default 1)"), num("wbc", "Donor WBC", "cells/µL"), num("lym", "Donor lymphocytes", "% of WBC"), num("cd3", "Donor CD3+", "% of lymphocytes"), num("ce", "Collection efficiency (default 50)", "%")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("dose"), v.n("wbc"), v.n("lym"), v.n("cd3"))) return null;
      const total = v.n("dose") * 1e6 * v.n("w") * dflt(v.n("n"), 1);
      const perMl = v.n("wbc") * 1000 * (v.n("lym") / 100) * (v.n("cd3") / 100);
      const L = total / (perMl * dflt(v.n("ce"), 50) / 100) / 1000;
      return { value: `Process ${r(L, 1)} L`, detail: `${L > 15 ? "Exceeds ≈ 10–15 L: plan two collections. " : ""}Total CD3+ needed ${(total).toExponential(2)}; donor CD3+ ${perMl.toExponential(2)}/mL.`, tone: L > 15 ? "warn" : "info" };
    },
    reference: "Padmanabhan A et al. J Clin Apher 2019;34(3):171-354"
  },
  {
    id: "iut-volume", number: 11, name: "Intrauterine RBC Transfusion Dosage", purpose: "Donor RBC volume for intrauterine transfusion", kind: "calculator",
    keywords: ["iut", "intrauterine transfusion", "fetal anaemia", "hdfn", "cordocentesis", "fetal hematocrit"],
    fields: [num("efw", "Estimated fetal weight", "g"), num("hi", "Initial fetal Hct", "%"), num("hg", "Goal Hct (40–50)", "%"), num("ht", "Donor unit Hct (75–85)", "%")],
    compute: (v) => {
      if (!ok(v.n("efw"), v.n("hg"), v.n("ht")) || !Number.isFinite(v.n("hi")) || v.n("hg") <= v.n("hi")) return null;
      const vol = (v.n("efw") * 0.14 * (v.n("hg") - v.n("hi"))) / v.n("ht");
      return { value: `${r(vol, 1)} mL donor RBCs`, detail: `Fetoplacental volume ${r(v.n("efw") * 0.14, 1)} mL. Recheck fetal Hct at end of procedure.`, tone: "info" };
    },
    reference: "Mandelbrot L et al. Fetal Diagn Ther 1988;3(1-2):60-66"
  },
  {
    id: "neonatal-partial-exchange", number: 12, name: "Neonatal Partial Exchange for Polycythemia", purpose: "Exchange volumes for neonatal polycythemia", kind: "calculator",
    keywords: ["polycythaemia", "polycythemia", "hyperviscosity", "partial exchange", "neonate", "hematocrit", "newborn"],
    fields: [num("w", "Weight", "kg"), num("bv", "Blood volume (default 85 term, 100 preterm)", "mL/kg"), num("ho", "Observed venous Hct", "%"), num("hd", "Desired Hct (50–55)", "%")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("ho"), v.n("hd")) || v.n("hd") >= v.n("ho")) return null;
      const ex = (v.n("w") * dflt(v.n("bv"), 85) * (v.n("ho") - v.n("hd"))) / v.n("ho");
      const ind = v.n("ho") > 65;
      return { value: `Exchange ${Math.round(ex)} mL`, detail: `Remove and replace with equal volume normal saline.${ind ? "" : " Venous Hct ≤ 65%: partial exchange usually not indicated."}`, tone: ind ? "info" : "warn" };
    },
    reference: "Remon JI et al. Semin Fetal Neonatal Med 2011; Cloherty Manual of Neonatal Care"
  }
];

/** Same calculator listed under another specialty (new id and number). */
const reuse = (list: Omit<Tool, "specialty">[], id: string, newId: string, number: number): Omit<Tool, "specialty"> => ({ ...list.find((t) => t.id === id)!, id: newId, number });
const yn = (key: string, label: string) => chk(key, label);
const days = (key: string, label: string) => sel(key, label, [["0 days", 0], ["1–3", 1], ["4–8", 2], ["9–15", 3], ["16–30", 4]]);
const sev = (key: string, label: string) => sel(key, label, [["Not at all", 0], ["Slightly", 1], ["Moderately", 2], ["Considerably", 3], ["Extremely", 4]]);
const BERG: [string, string][] = [["b1", "Sitting to standing"], ["b2", "Standing unsupported (2 min)"], ["b3", "Sitting unsupported (2 min)"], ["b4", "Standing to sitting"], ["b5", "Transfers"], ["b6", "Standing, eyes closed (10 s)"], ["b7", "Standing, feet together (1 min)"], ["b8", "Reaching forward, outstretched arm"], ["b9", "Picking object from floor"], ["b10", "Turning to look behind"], ["b11", "Turning 360°"], ["b12", "Alternate foot on stool"], ["b13", "Tandem stance (30 s)"], ["b14", "Standing on one leg"]];

const rehab: Omit<Tool, "specialty">[] = [
  {
    id: "cockcroft-gault", number: 1, name: "Creatinine Clearance (Cockcroft-Gault Equation)", purpose: "Calculates CrCl by Cockcroft-Gault", kind: "calculator",
    keywords: ["crcl", "creatinine clearance", "renal function", "kidney", "drug dosing", "gfr", "cockcroft"],
    fields: [sex, num("age", "Age (adult ≥ 18)", "years"), num("w", "Weight", "kg"), num("scr", "Serum creatinine", "mg/dL"), num("h", "Height (optional, for IBW/ABW)", "cm")],
    compute: (v) => {
      if (Number.isNaN(v.s("sex")) || !ok(v.n("age"), v.n("w"), v.n("scr"))) return null;
      const male = v.s("sex") === 1;
      const cg = (wt: number) => Math.round(((140 - v.n("age")) * wt) / (72 * v.n("scr")) * (male ? 1 : 0.85));
      const actual = cg(v.n("w"));
      const band = (c: number) => (c >= 90 ? "normal" : c >= 60 ? "mildly reduced" : c >= 30 ? "moderately reduced" : c >= 15 ? "severely reduced" : "kidney failure");
      const tone = (c: number): Tone => (c >= 60 ? "ok" : c >= 30 ? "warn" : "danger");
      if (!ok(v.n("h"))) return { value: `CrCl ${actual} mL/min`, detail: `${band(actual)[0].toUpperCase()}${band(actual).slice(1)} (actual body weight).`, tone: tone(actual) };
      const ibw = (male ? 50 : 45.5) + 2.3 * (v.n("h") / 2.54 - 60);
      const abw = ibw + 0.4 * (v.n("w") - ibw);
      const bmi = f.bmi(v.n("w"), v.n("h"));
      const [use, label] = bmi < 18.5 ? [actual, "actual weight (BMI < 18.5)"] : bmi < 25 ? [cg(Math.min(ibw, v.n("w"))), "IBW (BMI 18.5–24.9)"] : [cg(abw), "adjusted weight (BMI ≥ 25)"];
      return { value: `CrCl ${use} mL/min`, detail: `${band(use)[0].toUpperCase()}${band(use).slice(1)}, using ${label}. Actual ${actual} · IBW ${cg(ibw)} · ABW ${cg(abw)} mL/min.`, tone: tone(use) };
    },
    reference: "Cockcroft DW, Gault MH. Nephron 1976;16(1):31-41"
  },
  {
    id: "rehab-bmi", number: 2, name: "BMI Calculator (Body Mass Index and BSA)", purpose: "Calculates BMI and BSA", kind: "calculator",
    keywords: ["bmi", "bsa", "mosteller", "obesity", "weight", "height", "surface area"],
    fields: [num("w", "Weight", "kg"), num("h", "Height", "cm")],
    compute: (v) => {
      if (!ok(v.n("w"), v.n("h"))) return null;
      const b = r(f.bmi(v.n("w"), v.n("h")), 1);
      const [cat, tone]: [string, Tone] = b < 18.5 ? ["Underweight", "warn"] : b < 25 ? ["Normal weight", "ok"] : b < 30 ? ["Overweight", "warn"] : b < 35 ? ["Obesity class I", "danger"] : b < 40 ? ["Obesity class II", "danger"] : ["Obesity class III", "danger"];
      return { value: `BMI ${b} kg/m² · BSA ${r(f.bsaMosteller(v.n("w"), v.n("h")), 2)} m²`, detail: `${cat} (WHO).`, tone };
    },
    reference: "WHO TRS 894, 2000; Mosteller RD. N Engl J Med 1987;317(17):1098"
  },
  {
    id: "curb-65", number: 3, name: "CURB-65 Score for Pneumonia Severity", purpose: "CAP mortality; guides admission decision", kind: "score",
    keywords: ["pneumonia", "cap", "community acquired", "mortality", "admission", "crb-65", "urea"],
    fields: [yn("c", "Confusion (new disorientation, or AMT ≤ 8)"), yn("u", "Urea > 7 mmol/L (BUN > 19 mg/dL)"), num("bun", "Optional: BUN", "mg/dL"), yn("rr", "Respiratory rate ≥ 30/min"), yn("bp", "SBP < 90 or DBP ≤ 60 mmHg"), yn("age", "Age ≥ 65 years")],
    compute: (v) => {
      const urea = ok(v.n("bun")) ? v.n("bun") > 19 : v.c("u");
      const t = (v.c("c") ? 1 : 0) + (urea ? 1 : 0) + (v.c("rr") ? 1 : 0) + (v.c("bp") ? 1 : 0) + (v.c("age") ? 1 : 0);
      return band(t, [[0, "Low risk, 0.6% 30-day mortality: consider outpatient treatment.", "ok"], [1, "Low risk, 2.7% 30-day mortality: consider outpatient treatment.", "ok"], [2, "Moderate risk, 6.8%: short inpatient stay or supervised outpatient care.", "warn"], [3, "Severe, 14.0%: hospitalise, consider ICU.", "danger"], [5, "Severe, 27.8%: hospitalise, assess for ICU.", "danger"]]);
    },
    reference: "Lim WS et al. Thorax 2003;58(5):377-382"
  },
  {
    id: "ottawa-ankle", number: 4, name: "Ottawa Ankle Rule", purpose: "Rules out significant ankle/foot fracture", kind: "score",
    keywords: ["ankle", "foot", "fracture", "x-ray", "radiograph", "sprain", "malleolus", "metatarsal", "navicular"],
    fields: [yn("mp", "Pain in the malleolar zone"), yn("lat", "Bone tenderness: posterior edge / tip of lateral malleolus (distal 6 cm)"), yn("med", "Bone tenderness: posterior edge / tip of medial malleolus (distal 6 cm)"), yn("mf", "Pain in the midfoot zone"), yn("m5", "Bone tenderness at base of 5th metatarsal"), yn("nav", "Bone tenderness at the navicular"), yn("wb", "Unable to bear weight 4 steps (immediately and in ED)")],
    compute: (v) => {
      const ankle = v.c("mp") && (v.c("lat") || v.c("med") || v.c("wb"));
      const foot = v.c("mf") && (v.c("m5") || v.c("nav") || v.c("wb"));
      if (ankle && foot) return { value: "Ankle and foot X-ray indicated", detail: "Ottawa criteria positive for both zones.", tone: "danger" };
      if (ankle) return { value: "Ankle X-ray indicated", detail: "Ankle radiograph series.", tone: "danger" };
      if (foot) return { value: "Foot X-ray indicated", detail: "Foot radiograph series.", tone: "danger" };
      return { value: "X-ray not needed", detail: "Fracture unlikely (sensitivity ≈ 98–99%).", tone: "ok" };
    },
    reference: "Stiell IG et al. JAMA 1993;269(9):1127-1132"
  },
  {
    id: "mrs", number: 5, name: "Modified Rankin Scale for Neurologic Disability", purpose: "Grades disability after stroke", kind: "score",
    keywords: ["mrs", "rankin", "stroke", "disability", "outcome", "functional"],
    fields: [sel("g", "Grade", [["0 — No symptoms", 0], ["1 — No significant disability; all usual activities", 1], ["2 — Slight disability; looks after own affairs", 2], ["3 — Moderate; needs some help, walks unassisted", 3], ["4 — Moderately severe; cannot walk or attend to bodily needs unassisted", 4], ["5 — Severe; bedridden, incontinent, constant care", 5], ["6 — Dead", 6]])],
    compute: (v) => { const g = v.s("g"); if (Number.isNaN(g)) return null; return { value: `mRS ${g}`, detail: g <= 2 ? "Functional independence (good outcome)." : g <= 5 ? "Dependent." : "Death.", tone: g <= 2 ? "ok" : g <= 3 ? "warn" : "danger" }; },
    reference: "van Swieten JC et al. Stroke 1988;19(5):604-607"
  },
  {
    id: "berg-balance", number: 6, name: "Berg Balance Scale (BBS)", purpose: "Balance and fall risk in older adults", kind: "score",
    keywords: ["berg", "balance", "falls", "fall risk", "elderly", "gait", "physiotherapy"],
    fields: BERG.map(([k, l]) => sel(k, `${l} (0 unable – 4 independent)`, [["0", 0], ["1", 1], ["2", 2], ["3", 3], ["4", 4]])),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.total();
      const res = band(t, [[20, "High fall risk (generally wheelchair-bound).", "danger"], [40, "Medium fall risk (walking with assistance).", "warn"], [56, "Low fall risk (generally independent).", "ok"]], "/ 56");
      return t < 45 && t > 40 ? { ...res, detail: `${res.detail} Below 45: increased fall risk in older adults.`, tone: "warn" } : res;
    },
    reference: "Berg KO et al. Can J Public Health 1992;83 Suppl 2:S7-11"
  },
  {
    id: "pawss", number: 7, name: "Prediction of Alcohol Withdrawal Severity Scale", purpose: "Predicts severe alcohol withdrawal in inpatients", kind: "score",
    keywords: ["pawss", "alcohol", "withdrawal", "delirium tremens", "seizures", "inpatient", "prophylaxis"],
    fields: [yn("thr", "Threshold: any alcohol in last 30 days OR positive blood alcohol on admission"), yn("i1", "Intoxicated within the last 30 days"), yn("i2", "Ever had alcohol rehabilitation"), yn("i3", "Previous alcohol withdrawal (any severity)"), yn("i4", "Alcohol-related blackouts"), yn("i5", "Alcohol withdrawal seizures"), yn("i6", "Delirium tremens"), yn("i7", "Alcohol with benzodiazepines/barbiturates (last 90 days)"), yn("i8", "Alcohol with any other substance (last 90 days)"), yn("i9", "Blood alcohol on presentation ≥ 200 mg/dL"), yn("i10", "Autonomic hyperactivity (HR > 120, tremor, sweating, agitation, nausea)")],
    compute: (v) => {
      if (!v.c("thr")) return { value: "Not at risk", detail: "Threshold not met: score not applicable.", tone: "ok" };
      const t = v.total() - 1;
      return t >= 4 ? { value: `${t} points`, detail: "High risk of complicated withdrawal (seizures, DTs): consider prophylaxis and close monitoring.", tone: "danger" } : { value: `${t} points`, detail: "Low risk of complicated alcohol withdrawal.", tone: "ok" };
    },
    reference: "Maldonado JR et al. Alcohol Alcohol 2015;50(5):509-518"
  },
  {
    id: "sins", number: 8, name: "Spinal Instability Neoplastic Scale (SINS) Score", purpose: "Spinal instability from tumours", kind: "score",
    keywords: ["sins", "spine", "metastasis", "tumour", "instability", "vertebral", "oncology", "surgery"],
    fields: [sel("loc", "Location", [["Junctional (O–C2, C7–T2, T11–L1, L5–S1)", 3], ["Mobile spine (C3–C6, L2–L4)", 2], ["Semi-rigid (T3–T10)", 1], ["Rigid (S2–S5)", 0]]),
      sel("pain", "Pain", [["Mechanical", 3], ["Occasional non-mechanical", 1], ["Pain-free lesion", 0]]),
      sel("bone", "Bone lesion", [["Lytic", 2], ["Mixed lytic/blastic", 1], ["Blastic", 0]]),
      sel("align", "Radiographic alignment", [["Subluxation / translation", 4], ["De novo deformity (kyphosis/scoliosis)", 2], ["Normal", 0]]),
      sel("col", "Vertebral body collapse", [["> 50% collapse", 3], ["< 50% collapse", 2], ["No collapse, > 50% body involved", 1], ["None of the above", 0]]),
      sel("post", "Posterolateral involvement", [["Bilateral", 3], ["Unilateral", 1], ["None", 0]])],
    compute: points([[6, "Stable.", "ok"], [12, "Indeterminate (possibly impending) instability: surgical consultation.", "warn"], [18, "Unstable: surgical consultation.", "danger"]]),
    reference: "Fisher CG et al. Spine 2010;35(22):E1221-1229"
  },
  {
    id: "go-far", number: 11, name: "GO-FAR (Good Outcome Following Attempted Resuscitation) Score", purpose: "Good-outcome survival after in-hospital arrest", kind: "score",
    keywords: ["go-far", "cardiac arrest", "cpr", "resuscitation", "dnr", "code status", "prognosis"],
    fields: [chk("neuro", "Neurologically intact at admission (CPC 1) (−15)", -15), chk("trauma", "Major trauma (+10)", 10), chk("stroke", "Acute stroke (+8)", 8), chk("ca", "Metastatic or haematologic cancer (+7)", 7), chk("sep", "Septicaemia (+7)", 7), chk("med", "Medical non-cardiac diagnosis (+7)", 7), chk("hep", "Hepatic insufficiency (+6)", 6), chk("snf", "Admitted from skilled nursing facility (+6)", 6), chk("hypo", "Hypotension / hypoperfusion within 4 h (+5)", 5), chk("ren", "Renal insufficiency or dialysis (+4)", 4), chk("resp", "Respiratory insufficiency (+4)", 4), chk("pna", "Pneumonia (+1)", 1),
      sel("age", "Age", [["< 70", 0], ["70–74", 2], ["75–79", 5], ["80–84", 6], ["≥ 85", 11]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      return band(v.total(), [[-6, "Above-average chance (> 15%) of survival to discharge with good neurological function.", "ok"], [13, "Average chance (3–15%) of good-outcome survival.", "info"], [23, "Low chance (1–3%) of good-outcome survival.", "warn"], [Infinity, "Very low chance (< 1%) of good-outcome survival.", "danger"]]);
    },
    reference: "Ebell MH et al. JAMA Intern Med 2013;173(20):1872-1878"
  },
  {
    id: "dast-10", number: 12, name: "Drug Abuse Screening Test-10 (DAST-10)", purpose: "Screens for illicit drug use in past year", kind: "score",
    keywords: ["dast", "drug use", "substance", "screening", "addiction", "illicit"],
    fields: [yn("d1", "Used drugs other than those required for medical reasons"), yn("d2", "Abuse more than one drug at a time"), yn("d3", "Always able to stop using drugs when you want to"), yn("d4", "Blackouts or flashbacks from drug use"), yn("d5", "Feel bad or guilty about drug use"), yn("d6", "Spouse/parents complain about your drug use"), yn("d7", "Neglected family because of drug use"), yn("d8", "Illegal activities to obtain drugs"), yn("d9", "Withdrawal symptoms when stopping"), yn("d10", "Medical problems from drug use")],
    compute: (v) => {
      const t = v.total() - (v.c("d3") ? 1 : 0) + (v.c("d3") ? 0 : 1);
      return band(t, [[0, "No problems reported: no action.", "ok"], [2, "Low level: monitor, reassess later.", "info"], [5, "Moderate level: further investigation.", "warn"], [8, "Substantial level: intensive assessment.", "danger"], [10, "Severe level: intensive assessment.", "danger"]]);
    },
    reference: "Skinner HA. Addict Behav 1982;7(4):363-371"
  },
  {
    id: "katz-adl", number: 13, name: "Katz Index of Independence in Activities of Daily Living (ADL)", purpose: "Assesses basic functional status", kind: "score",
    keywords: ["katz", "adl", "activities of daily living", "function", "independence", "elderly", "placement"],
    fields: [yn("bath", "Bathing — independent"), yn("dress", "Dressing — independent"), yn("toil", "Toileting — independent"), yn("trans", "Transferring — independent"), yn("cont", "Continence — independent"), yn("feed", "Feeding — independent")],
    compute: (v) => { const t = v.total(); return { value: `${t} / 6`, detail: t === 6 ? "Full function (independent)." : t >= 3 ? "Moderate impairment." : "Severe functional impairment.", tone: t === 6 ? "ok" : t >= 3 ? "warn" : "danger" }; },
    reference: "Katz S et al. JAMA 1963;185:914-919"
  },
  {
    id: "bam", number: 14, name: "Brief Addiction Monitor (BAM)", purpose: "Assesses substance-use behaviours", kind: "score",
    keywords: ["bam", "addiction", "substance use", "recovery", "alcohol", "drugs", "monitoring"],
    fields: [sel("q1", "1. Physical health", [["Excellent", 0], ["Very good", 1], ["Good", 2], ["Fair", 3], ["Poor", 4]]), days("q2", "2. Nights with trouble sleeping"), days("q3", "3. Days depressed, anxious, angry or upset"), days("q4", "4. Days any alcohol"), days("q5", "5. Days heavy drinking (5+ men / 4+ women; skip if item 4 = 0)"), days("q6", "6. Days illegal drugs or misused Rx"), sev("q8", "8. Cravings or urges"), sev("q9", "9. Confidence to be abstinent next 30 days"), days("q10", "10. Days at self-help meetings"), days("q11", "11. Days in risky situations / with risky people"), sev("q12", "12. Religion/spirituality supports recovery"), days("q13", "13. Days mostly at work, school or volunteering"), sel("q14", "14. Enough legal income for necessities", [["No", 0], ["Yes", 4]]), sev("q15", "15. Bothered by arguments with family/friends"), days("q16", "16. Days contact with supportive family/friends"), sev("q17", "17. Satisfaction with progress toward recovery goals")],
    compute: (v) => {
      const need = ["q1", "q2", "q3", "q4", "q6", "q8", "q9", "q10", "q11", "q12", "q13", "q14", "q15", "q16"];
      if (need.some((k) => Number.isNaN(v.s(k)))) return null;
      const g = (k: string) => (Number.isNaN(v.s(k)) ? 0 : v.s(k));
      const use = g("q4") + (g("q4") ? g("q5") : 0) + g("q6");
      const risk = g("q1") + g("q2") + g("q3") + g("q8") + g("q11") + g("q15");
      const prot = g("q9") + g("q10") + g("q12") + g("q13") + g("q14") + g("q16");
      const concerns = [use >= 1 && "use", risk >= 12 && "risk", prot <= 12 && "protective"].filter(Boolean);
      return { value: `Use ${use}/12 · Risk ${risk}/24 · Protective ${prot}/24`, detail: `${prot > risk ? "Protective > risk: lower risk of use." : "Risk ≥ protective: higher risk of use — target risk factors, build protective factors."}${concerns.length ? ` Clinical concern: ${concerns.join(", ")}.` : ""}`, tone: concerns.length >= 2 || prot <= risk ? "danger" : concerns.length ? "warn" : "ok" };
    },
    reference: "Cacciola JS et al. J Subst Abuse Treat 2013;44(3):256-263"
  },
  {
    id: "rehab-crafft", number: 15, name: "The Car, Relax, Alone, Forget, Friends, Trouble (CRAFFT) Questionnaire", purpose: "Screens adolescents for substance use risk", kind: "score",
    keywords: ["crafft", "substance use", "alcohol", "drugs", "adolescent", "screening"],
    fields: [num("da", "Part A: days of alcohol (past 12 months)", "days"), num("dm", "Part A: days of marijuana", "days"), num("do", "Part A: days of other drugs to get high", "days"),
      yn("c", "C — Car: ridden with an impaired driver (incl. self)"), yn("r", "R — Relax: use to relax, feel better or fit in"), yn("a", "A — Alone: use while alone"), yn("f1", "F — Forget: forget things done while using"), yn("f2", "F — Friends: told to cut down"), yn("t", "T — Trouble: got into trouble while using")],
    compute: (v) => {
      const partA = ["da", "dm", "do"].map((k) => v.n(k));
      if (partA.some((x) => Number.isNaN(x))) return null;
      if (partA.every((x) => x === 0)) return v.c("c") ? { value: "CAR positive", detail: "No use reported; counsel on riding with an impaired driver.", tone: "warn" } : { value: "No use reported", detail: "Positive reinforcement.", tone: "ok" };
      const t = v.total() - 0;
      return t >= 2 ? { value: `CRAFFT ${t}/6`, detail: "High risk for substance use disorder: brief intervention and further assessment / referral.", tone: "danger" } : { value: `CRAFFT ${t}/6`, detail: `Lower risk: brief advice.${v.c("c") ? " Counsel on riding with an impaired driver." : ""}`, tone: "ok" };
    },
    reference: "Knight JR et al. Arch Pediatr Adolesc Med 2002;156(6):607-614; CRAFFT 2.1, 2018"
  }
];
rehab.splice(8, 0, reuse(sports, "sports-bee", "rehab-bee", 9), reuse(tools, "wat-1", "rehab-wat-1", 10));
rehab.push(reuse(sports, "ndi", "rehab-ndi", 16));

const sleep: Omit<Tool, "specialty">[] = [
  {
    id: "cage", number: 1, name: "CAGE Questions for Alcohol Use", purpose: "Screens for alcohol misuse", kind: "score",
    keywords: ["cage", "alcohol", "drinking", "alcohol use disorder", "screening", "eye-opener"],
    fields: [yn("c", "C — Ever felt you should Cut down on your drinking?"), yn("a", "A — People Annoyed you by criticising your drinking?"), yn("g", "G — Ever felt bad or Guilty about your drinking?"), yn("e", "E — Eye-opener: drink first thing in the morning?")],
    compute: (v) => {
      const t = v.total();
      if (t >= 2) return { value: `CAGE ${t}/4`, detail: "Positive screen: clinically significant — assess further (AUDIT, DSM-5 criteria).", tone: "danger" };
      if (v.c("e")) return { value: `CAGE ${t}/4`, detail: "Eye-opener positive: assess further.", tone: "warn" };
      return { value: `CAGE ${t}/4`, detail: `Negative screen (low likelihood of alcohol use disorder).${t === 1 ? " In higher-risk groups ≥ 1 may be treated as positive." : ""}`, tone: t === 1 ? "warn" : "ok" };
    },
    reference: "Ewing JA. JAMA 1984;252(14):1905-1907; Mayfield D et al. Am J Psychiatry 1974;131(10):1121-1123"
  },
  {
    id: "stanford-sleepiness", number: 2, name: "Stanford Sleepiness Scale", purpose: "Rates subjective sleepiness", kind: "score",
    keywords: ["sss", "sleepiness", "drowsiness", "alertness", "sleep debt", "fatigue"],
    fields: [sel("lvl", "How do you feel right now?", [["1 — Active, vital, alert, wide awake", 1], ["2 — High level, not at peak; able to concentrate", 2], ["3 — Awake but relaxed; not fully alert", 3], ["4 — Somewhat foggy, let down", 4], ["5 — Foggy; losing interest in staying awake; slowed down", 5], ["6 — Sleepy, woozy, fighting sleep; prefer to lie down", 6], ["7 — No longer fighting sleep; dream-like thoughts", 7]])],
    compute: (v) => { const l = v.s("lvl"); if (Number.isNaN(l)) return null; return l <= 3 ? { value: `SSS ${l}`, detail: "Alert to relaxed-awake: expected during waking hours.", tone: "ok" } : { value: `SSS ${l}`, detail: "Increasing sleepiness: > 3 when usually alert suggests sleep debt or excessive sleepiness.", tone: l >= 6 ? "danger" : "warn" }; },
    reference: "Hoddes E et al. Psychophysiology 1973;10(4):431-436"
  }
];

export const TOOLS: Tool[] = [
  ...tools.map((t) => ({ ...t, specialty: "Pediatrics" as const })),
  ...sports.map((t) => ({ ...t, specialty: "Sports Medicine" as const })),
  ...transfusion.map((t) => ({ ...t, specialty: "Transfusion Medicine" as const })),
  ...rehab.map((t) => ({ ...t, specialty: "Rehabilitation Medicine" as const })),
  ...sleep.map((t) => ({ ...t, specialty: "Sleep Medicine" as const }))
];

export const SPECIALTIES: { id: string; name: Specialty; placeholder: string }[] = [
  { id: "pediatrics", name: "Pediatrics", placeholder: "e.g. jaundice" },
  { id: "sports-medicine", name: "Sports Medicine", placeholder: "e.g. neck pain" },
  { id: "transfusion-medicine", name: "Transfusion Medicine", placeholder: "e.g. platelets" },
  { id: "rehabilitation-medicine", name: "Rehabilitation Medicine", placeholder: "e.g. balance" },
  { id: "sleep-medicine", name: "Sleep Medicine", placeholder: "e.g. sleepiness" }
];

export const findSpecialty = (id: string) => SPECIALTIES.find((s) => s.id === id);
export const specialtyOf = (tool: Tool) => SPECIALTIES.find((s) => s.name === tool.specialty)!;
export const toolsIn = (name: Specialty) => TOOLS.filter((t) => t.specialty === name);

export const KIND_LABEL = { calculator: "Calculator", score: "Score" } as const;

export function findTool(id: string) {
  return TOOLS.find((t) => t.id === id);
}

const normalize = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

function haystack(t: Tool) {
  const acronyms = (t.name.match(/\(([^)]+)\)/g) ?? []).join(" ");
  return normalize([t.name, t.purpose, t.keywords.join(" "), acronyms, t.specialty, t.kind === "score" ? "score criteria rule" : "calculator formula calc"].join(" "));
}

const indexed = TOOLS.map((t) => ({ tool: t, text: haystack(t), name: normalize(t.name) }));

/** Every word of the query must appear in the tool's name, purpose or keywords. Name matches rank first. */
export function searchTools(query: string, pool: Tool[] = TOOLS): Tool[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const allowed = new Set(pool.map((t) => t.id));
  const list = indexed.filter((i) => allowed.has(i.tool.id));
  if (!words.length) return sortByName(list.map((i) => i.tool));
  return list
    .filter((i) => words.every((w) => i.text.includes(w)))
    .sort((a, b) => Number(words.every((w) => b.name.includes(w))) - Number(words.every((w) => a.name.includes(w))) || a.name.localeCompare(b.name))
    .map((i) => i.tool);
}

export const sortByName = (list: Tool[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

/** A–Z groups; names starting with a digit go under "#". */
export function groupAlphabetically(list: Tool[]): { letter: string; tools: Tool[] }[] {
  const groups = new Map<string, Tool[]>();
  for (const t of sortByName(list)) {
    const first = t.name[0].toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : "#";
    groups.set(letter, [...(groups.get(letter) ?? []), t]);
  }
  return [...groups].map(([letter, tools]) => ({ letter, tools }));
}

/** Extra words that find each subsection. */
const ALIASES: Record<string, string> = {
  pediatrics: "pediatrics paediatrics peds paeds children child kids neonatal newborn infant",
  "sports-medicine": "sports medicine sport athlete orthopaedics orthopedics exercise",
  "transfusion-medicine": "transfusion medicine blood bank haematology hematology apheresis",
  "rehabilitation-medicine": "rehabilitation medicine rehab physiotherapy pmr physical therapy",
  "sleep-medicine": "sleep medicine sleepiness insomnia"
};
/** Subsections whose name or aliases contain every typed word (prefix match). */
export function searchSpecialties(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return SPECIALTIES.filter((s) => { const hay = `${s.name.toLowerCase()} ${ALIASES[s.id] ?? ""}`.split(/\s+/); return words.every((w) => hay.some((h) => h.startsWith(w))); });
}
