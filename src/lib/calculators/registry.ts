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
    id: "bedside-schwartz", number: 21, name: "Revised Schwartz Equation for Glomerular Filtration Rate (GFR)", purpose: "Pediatric GFR estimate", kind: "calculator",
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
    id: "acep-fever-under-2", number: 38, name: "Clinical Policy for Well-Appearing Infants and Children Younger Than 2 Years of Age Presenting to the Emergency Department With Fever", purpose: "ACEP fever guideline", kind: "score",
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
    compute: tally([[4, "Low risk: 3–11% risk of asthma by age 7.", "ok"], [8, "Moderate risk: 15–32% risk of asthma by age 7.", "warn"], [14, "High risk: 40–79% risk of asthma by age 7.", "danger"]]),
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
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), p = ["5%", "5–7%", "7–10%", "10–12%", "12–15%", "15–18%", "18–24%", "24–30%", "30–37%", "37–45%"][Math.min(9, Math.max(0, Math.ceil(s / 10) - 1))];
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `${p} likelihood of a severe exacerbation within 6 months. Derived in trial populations with poorly controlled asthma; not externally validated.`, tone: s > 60 ? "danger" : s > 30 ? "warn" : "ok" };
    },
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

/* ---------- Ophthalmology (Ophthalmology_Formulas.pdf; OHTS #4 left out) ---------- */
const VA_STATUS: [string, number][] = [["Read a line", 0], ["CF (counts fingers)", 1], ["HM (hand motion)", 2], ["LP (light perception)", 3], ["NLP (no light perception)", 4]];
const vaEye = (k: string, eye: string): Field[] => [sel(`${k}st`, `${eye}: result`, VA_STATUS), num(`${k}den`, `${eye}: smallest line read (denominator)`), num(`${k}adj`, `${eye}: letters extra (+) / missed (−) on that line, optional`)];
/** logMAR of one eye; CF/HM use the research approximations, LP/NLP have none. */
function vaLog(v: Values, k: string, dist: number): { log: number; label: string } | null {
  const st = Number.isNaN(v.s(`${k}st`)) ? 0 : v.s(`${k}st`);
  if (st === 1) return { log: 1.9, label: "CF (≈ logMAR 1.9, 20/1600)" };
  if (st === 2) return { log: 2.3, label: "HM (≈ logMAR 2.3, 20/4000)" };
  if (st === 3) return { log: Infinity, label: "LP (not converted)" };
  if (st === 4) return { log: Infinity, label: "NLP (not converted)" };
  const den = v.n(`${k}den`);
  if (!ok(den)) return null;
  const adj = Number.isFinite(v.n(`${k}adj`)) ? v.n(`${k}adj`) : 0;
  const log = Math.log10(den / dist) - 0.02 * adj;
  const other = dist === 20 ? `6/${r(0.3 * den, 1)}` : `20/${r(den / 0.3, 0)}`;
  const part = adj ? ` ${adj > 0 ? "+" : "−"}${Math.abs(adj)}` : "";
  return { log, label: `${dist}/${den}${part} (${other}) · decimal ${r(dist / den, 2)} · logMAR ${r(log, 2).toFixed(2)}` };
}
const whoCategory = (log: number) => log <= Math.log10(2) + 1e-9 ? "no impairment (6/12 or better)" : log <= Math.log10(3) + 1e-9 ? "mild impairment (worse than 6/12 to 6/18)" : log <= 1 + 1e-6 ? "moderate impairment (worse than 6/18 to 6/60)" : log <= Math.log10(20) + 1e-9 ? "severe impairment (worse than 6/60 to 3/60)" : "blindness (worse than 3/60)";

const ISHIHARA: Record<number, { max: number; normal: number; deficient: number; plates: string }> = {
  38: { max: 21, normal: 17, deficient: 13, plates: "plates 1–21" },
  24: { max: 15, normal: 13, deficient: 9, plates: "plates 1–15" },
  14: { max: 11, normal: 10, deficient: 7, plates: "plates 1–11" }
};

const ophthalmology: Omit<Tool, "specialty">[] = [
  {
    id: "visual-acuity-snellen", number: 1, name: "Visual Acuity Testing (Snellen Chart)", purpose: "Assesses binocular and monocular visual acuity", kind: "calculator",
    keywords: ["snellen", "visual acuity", "va", "logmar", "mar", "eye chart", "20/20", "6/6", "who vision impairment", "legal blindness", "od", "os", "ou"],
    fields: [sel("dist", "Chart", [["20 ft (Snellen 20/x)", 20], ["6 m (metric 6/x)", 6]]), sel("corr", "Correction", [["Uncorrected (sc)", 0], ["Glasses / contacts (cc)", 1], ["Pinhole (ph)", 2]]),
      ...vaEye("od", "Right eye (OD)"), ...vaEye("os", "Left eye (OS)"), num("ouden", "Both eyes (OU): smallest line read, optional")],
    compute: (v) => {
      const dist = v.s("dist");
      if (Number.isNaN(dist)) return null;
      const od = vaLog(v, "od", dist), os = vaLog(v, "os", dist);
      if (!od && !os) return null;
      const eyes = [od, os].filter((e): e is { log: number; label: string } => e !== null);
      const best = Math.min(...eyes.map((e) => e.log));
      const lines = [od && `OD ${od.label}`, os && `OS ${os.label}`];
      const ou = v.n("ouden");
      if (ok(ou)) lines.push(`OU ${dist}/${ou} · logMAR ${r(Math.log10(ou / dist), 2).toFixed(2)}`);
      const notes: string[] = [];
      const corr = Number.isNaN(v.s("corr")) ? 0 : v.s("corr");
      if (Number.isFinite(best)) notes.push(`Better eye (${["presenting", "best-corrected", "pinhole"][corr]}): WHO ${whoCategory(best)}`);
      else notes.push("Better eye: LP/NLP — blindness range");
      if (best >= 1 - 1e-6 && corr === 1) notes.push("best-corrected 20/200 or worse in the better eye: US legal blindness");
      const drive = ok(ou) ? Math.log10(ou / dist) : best;
      notes.push(drive <= Math.log10(2) + 1e-9 ? "meets the common 20/40 (6/12) driving standard" : "below the common 20/40 (6/12) driving standard");
      if (od && os && Math.abs(od.log - os.log) >= 0.2 - 1e-6) notes.push("≥ 2 lines difference between eyes: refer / test further");
      if (corr === 2) notes.push("pinhole: improvement suggests refractive error");
      const tone = best <= Math.log10(2) + 1e-9 ? "ok" : best <= 1 + 1e-6 ? "warn" : "danger";
      return { value: Number.isFinite(best) ? `Better eye ≈ 20/${r(20 * 10 ** best, 0)} · logMAR ${r(best, 2).toFixed(2)}` : "Better eye LP/NLP", detail: `${notes.join("; ")}. ${lines.filter(Boolean).join(" | ")}.`, tone };
    },
    reference: "WHO ICD-11 9D90 vision impairment categories; Holladay JT. J Refract Surg 1997;13(4):388-391"
  },
  {
    id: "ishihara", number: 2, name: "Color Vision Screening (Ishihara Test)", purpose: "Screens for red-green color blindness", kind: "score",
    keywords: ["ishihara", "colour vision", "color vision", "colour blindness", "color blindness", "red-green", "protan", "deutan", "plates", "daltonism"],
    fields: [sel("ed", "Edition", [["38-plate (full)", 38], ["24-plate", 24], ["14-plate", 14]]), sel("p1", "Plate 1 (demonstration plate)", [["Read correctly", 1], ["Not read", 0]]),
      num("correct", "Screening plates read correctly"),
      sel("cls", "Classification plates (optional)", [["Not used", 0], ["Only the right number seen: strong protan", 1], ["Only the left number seen: strong deutan", 2], ["Both seen, right clearer: mild protan", 3], ["Both seen, left clearer: mild deutan", 4]])],
    compute: (v) => {
      const ed = v.s("ed"), p1 = v.s("p1");
      if (Number.isNaN(ed) || Number.isNaN(p1)) return null;
      if (p1 === 0) return { value: "Invalid test", detail: "Plate 1 not read: poor acuity, malingering or instructions not understood. Result cannot be interpreted.", tone: "warn" };
      const e = ISHIHARA[ed], n = v.n("correct");
      if (!Number.isFinite(n) || n < 0) return null;
      if (n > e.max) return { value: "Check count", detail: `The ${ed}-plate edition has ${e.max} screening plates (${e.plates}).`, tone: "warn" };
      const type = ["", "Type: protan (red), strong.", "Type: deutan (green), strong.", "Type: protan (red), mild.", "Type: deutan (green), mild."][Number.isNaN(v.s("cls")) ? 0 : v.s("cls")];
      if (n >= e.normal) return { value: `${n}/${e.max} plates`, detail: "Normal red-green colour vision.", tone: "ok" };
      if (n <= e.deficient) return { value: `${n}/${e.max} plates`, detail: `Red-green colour vision deficiency.${type ? ` ${type}` : ""}`, tone: "danger" };
      return { value: `${n}/${e.max} plates`, detail: `Borderline: retest or refer for anomaloscope or another test.${type ? ` ${type}` : ""}`, tone: "warn" };
    },
    reference: "Ishihara S. Tests for Colour-Blindness, Kanehara (38-, 24-, 14-plate); Birch J. Ophthalmic Physiol Opt 1997;17(5):403-408"
  },
  {
    id: "hydroxychloroquine-dose", number: 3, name: "Hydroxychloroquine (Plaquenil) Dosing Calculator", purpose: "Maximum daily dose to reduce retinopathy risk", kind: "calculator",
    keywords: ["hydroxychloroquine", "hcq", "plaquenil", "retinopathy", "aao", "dose", "mg/kg", "lupus", "rheumatoid", "chloroquine", "screening"],
    fields: [num("w", "Actual body weight", "kg"), num("tab", "Tablet strength (default 200)", "mg"), num("rx", "Prescribed daily dose, optional", "mg/day"),
      yn("dur", "On the drug > 5 years"), num("egfr", "eGFR, optional", "mL/min/1.73 m²"), yn("tam", "Tamoxifen use"), yn("mac", "Pre-existing retinal or macular disease")],
    compute: (v) => {
      const w = v.n("w");
      if (!ok(w)) return null;
      const tab = dflt(v.n("tab"), 200);
      const raw = 5 * w, max = Math.min(raw, 400), weekly = 7 * max, tabs = Math.floor(weekly / tab);
      const base = Math.floor(tabs / 7), extra = tabs % 7;
      const plan = tabs === 0 ? "tablet too strong for this weight" : extra === 0 ? `${base} tablet${base === 1 ? "" : "s"} daily` : base === 0 ? `1 tablet on ${extra} day${extra === 1 ? "" : "s"} a week` : `${base + 1} tablets on ${extra} day${extra === 1 ? "" : "s"} and ${base} on ${7 - extra}`;
      const parts = [`5 mg/kg = ${fmt(raw)} mg/day${raw > 400 ? " (capped at 400)" : ""}`, `≤ ${fmt(weekly)} mg/week`, `${tabs} × ${tab} mg tablets/week (${plan})`];
      let tone: Tone = "info";
      const rx = v.n("rx");
      if (ok(rx)) { const perKg = rx / w; parts.push(`prescribed ${r(perKg, 1)} mg/kg/day${perKg > 5 ? ": above the 5 mg/kg limit" : ""}`); if (perKg > 5) tone = "danger"; }
      const risks = [v.c("dur") && "duration > 5 years", Number.isFinite(v.n("egfr")) && v.n("egfr") < 60 && "eGFR < 60", v.c("tam") && "tamoxifen", v.c("mac") && "macular disease"].filter(Boolean);
      if (risks.length) { parts.push(`major risk factors: ${risks.join(", ")} — annual screening from now`); if (tone !== "danger") tone = "warn"; }
      return { value: `Max ${fmt(max)} mg/day`, detail: `${parts.join("; ")}.`, tone };
    },
    reference: "Marmor MF et al; AAO. Ophthalmology 2016;123(6):1386-1394; Melles RB, Marmor MF. JAMA Ophthalmol 2014;132(12):1453-1460"
  },
  {
    id: "sjogren-acr-eular", number: 5, name: "ACR/EULAR Classification Criteria for Primary Sjogren's Syndrome", purpose: "Classifies primary Sjogren's disease", kind: "score",
    keywords: ["sjogren", "sjögren", "sicca", "dry eye", "dry mouth", "acr", "eular", "anti-ro", "ssa", "schirmer", "ocular staining", "salivary gland biopsy", "focus score"],
    fields: [chk("entry", "Entry: ≥ 1 dryness symptom (dry eyes or mouth > 3 months, gritty eyes, tear substitutes > 3×/day, drinks to swallow dry food) or ESSDAI-based suspicion", 0),
      chk("excl", "Exclusion present: prior head/neck radiation, active hepatitis C (PCR+), AIDS, sarcoidosis, amyloidosis, GVHD, IgG4-related disease", 0),
      chk("lsg", "Labial salivary gland biopsy: focal lymphocytic sialadenitis, focus score ≥ 1 focus/4 mm²", 3), chk("ssa", "Anti-SSA/Ro antibody positive", 3),
      chk("oss", "Ocular Staining Score ≥ 5 (or van Bijsterveld ≥ 4) in ≥ 1 eye", 1), chk("sch", "Schirmer ≤ 5 mm in 5 min in ≥ 1 eye", 1), chk("flow", "Unstimulated whole saliva flow ≤ 0.1 mL/min", 1)],
    compute: (v) => {
      const score = v.total();
      if (!v.c("entry")) return { value: "Not classifiable", detail: "Entry criterion not met: needs ≥ 1 dryness symptom or ESSDAI-based suspicion.", tone: "info" };
      if (v.c("excl")) return { value: "Not classifiable", detail: "An exclusion criterion is present.", tone: "info" };
      return score >= 4
        ? { value: `${score} points`, detail: "Meets classification criteria for primary Sjögren's syndrome (≥ 4).", tone: "danger" }
        : { value: `${score} ${score === 1 ? "point" : "points"}`, detail: "Does not meet classification criteria (< 4).", tone: "ok" };
    },
    reference: "Shiboski CH et al. Arthritis Rheumatol 2017;69(1):35-45 (Ann Rheum Dis 2017;76(1):9-16)"
  }
];

const date = (key: string, label: string): Field => ({ type: "date", key, label });
const noYes = (key: string, label: string, noPts: number, yesPts: number) => sel(key, label, [["No", noPts], ["Yes", yesPts]]);
const IPSS_FREQ: [string, number][] = [["Not at all", 0], ["< 1 time in 5", 1], ["< half the time", 2], ["About half the time", 3], ["> half the time", 4], ["Almost always", 5]];
const IPSS_ITEMS: [string, string][] = [["emp", "Incomplete emptying: not emptying the bladder after urinating"], ["freq", "Frequency: urinating again < 2 h after finishing"], ["int", "Intermittency: stopping and starting several times"], ["urg", "Urgency: difficult to postpone urination"], ["weak", "Weak stream"], ["strain", "Straining: push or strain to begin"]];
const RUIS_BOTHER: [string, number][] = [["Not at all", 0], ["Slightly", 1], ["Moderately", 2], ["Greatly", 3]];
const LEIB_PFS = ["98/97/96", "97/95/94", "95/93/92", "93/91/89", "91/87/84", "87/82/79", "82/76/71", "75/67/61", "66/57/50", "56/45/37", "44/32/24", "31/20/13", "19/10/6", "9/4/2", "3/1/<1", "1/<1/<1"];
const LEIB_CSS = ["99/99/98", "99/98/98", "99/98/97", "98/97/96", "97/95/94", "96/94/92", "95/92/89", "93/89/86", "90/85/81", "87/80/75", "83/74/68", "77/66/59", "70/57/49", "62/47/37", "52/35/26", "41/24/16", "29/14/8", "19/7/3", "10/3/1"];
const SSIGN_CSS = [99, 99, 95, 88, 84, 72, 54, 50, 38, 34, 7];
/** Fluids for the body fluid balance: key, label, [Na+] mEq/L (NaN = entered), loss (true) or gain. */
const FLUIDS: [string, string, number, boolean][] = [
  ["gast", "Gastric (Na 49)", 49, true], ["bil", "Biliary (Na 185)", 185, true], ["panc", "Pancreatic (Na 156)", 156, true], ["sb", "Small bowel (Na 117)", 117, true],
  ["diar", "Diarrhoea, non-osmotic (Na 69)", 69, true], ["pleu", "Pleural / peritoneal fluid or wound drainage (Na 137)", 137, true], ["uf", "Dialysis net ultrafiltrate (Na 134)", 134, true], ["insens", "Insensible losses (Na 0)", 0, true],
  ["ffp", "Plasma / cryo / platelets / IVIG / albumin (Na 154)", 154, false], ["ns", "0.9% saline (Na 154)", 154, false], ["hns", "0.45% saline (Na 77)", 77, false], ["pl", "Plasma-Lyte A (Na 140)", 140, false],
  ["lr", "Ringer's lactate (Na 130)", 130, false], ["d5", "D5W / free water (Na 0)", 0, false], ["bic", "NaHCO3 concentrate 50 mEq/50 mL (Na 1000)", 1000, false], ["bicd", "100 mEq NaHCO3 in 1 L D5W (Na 100)", 100, false]
];

const urology: Omit<Tool, "specialty">[] = [
  {
    id: "prostate-volume-psad", number: 1, name: "Prostate Volume and PSA Density", purpose: "Prostate volume and PSA density", kind: "calculator",
    keywords: ["prostate volume", "psa density", "psad", "ellipsoid", "trus", "mri", "bph", "pi-rads"],
    fields: [num("l", "Length (sagittal, base to apex)", "cm"), num("w", "Width (transverse)", "cm"), num("h", "Height (antero-posterior)", "cm"), num("psa", "PSA, optional", "ng/mL")],
    compute: (v) => {
      const l = v.n("l"), w = v.n("w"), h = v.n("h");
      if (!ok(l, w, h)) return null;
      const vol = r(l * w * h * 0.52, 1);
      const size = vol > 80 ? "large gland (> 80 mL)" : vol > 30 ? "enlarged (> 30 mL)" : "normal size (about 20–25 mL)";
      const psa = v.n("psa");
      if (!ok(psa)) return { value: `${vol} mL`, detail: `Prostate volume: ${size}.`, tone: vol > 30 ? "warn" : "ok" };
      const d = r(psa / vol, 2);
      return { value: `${vol} mL · PSAD ${d.toFixed(2)}`, detail: `${size}; PSA density ${d.toFixed(2)} ng/mL/cc: ${d >= 0.15 ? "≥ 0.15, higher risk of significant cancer, supports biopsy" : d >= 0.1 ? "0.10–0.15, favours biopsy with PI-RADS 3" : "< 0.10, low risk"}.`, tone: d >= 0.15 ? "danger" : d >= 0.1 ? "warn" : "ok" };
    },
    reference: "Benson MC et al. J Urol 1992;147(3 Pt 2):815-816; Terris MK, Stamey TA. J Urol 1991;145:984-987"
  },
  {
    id: "uro-urine-output", number: 2, name: "Urine Output and Fluid Balance", purpose: "24-hour urine output", kind: "calculator",
    keywords: ["urine output", "oliguria", "anuria", "polyuria", "fluid balance", "kdigo", "aki", "ml/kg/h"],
    fields: [num("w", "Weight", "kg"), num("uo", "Urine output over the period", "mL"), num("hrs", "Collection period (default 24)", "h"), num("in", "Fluid intake over the same period, optional", "mL")],
    compute: (v) => {
      const w = v.n("w"), uo = v.n("uo");
      if (!ok(w) || !Number.isFinite(uo) || uo < 0) return null;
      const hrs = dflt(v.n("hrs"), 24), rate = r(uo / w / hrs, 2), day = uo / hrs * 24;
      const parts = [`${fmt(day)} mL/24 h${day < 100 ? " (anuria)" : day < 400 ? " (oliguria)" : day > 3000 ? " (polyuria)" : ""}`];
      parts.push(rate < 0.3 && hrs >= 24 ? "< 0.3 mL/kg/h for ≥ 24 h: KDIGO stage 3" : rate < 0.5 && hrs >= 12 ? "< 0.5 mL/kg/h for ≥ 12 h: KDIGO stage 2" : rate < 0.5 && hrs >= 6 ? "< 0.5 mL/kg/h for ≥ 6 h: KDIGO stage 1 (oliguria)" : rate < 0.5 ? "< 0.5 mL/kg/h: oliguric rate (stage needs ≥ 6 h)" : "adult rate adequate (≥ 0.5 mL/kg/h); children < 1 mL/kg/h is oliguria");
      const inn = v.n("in");
      if (Number.isFinite(inn) && inn >= 0) { const b = inn - uo; parts.push(`fluid balance ${b >= 0 ? "+" : ""}${fmt(b)} mL (insensible losses not included)`); }
      return { value: `${rate.toFixed(2)} mL/kg/h`, detail: `${parts.join("; ")}.`, tone: rate < 0.5 ? "danger" : "ok" };
    },
    reference: "KDIGO Clinical Practice Guideline for Acute Kidney Injury. Kidney Int Suppl 2012;2:1-138"
  },
  {
    id: "ipss-aua-si", number: 3, name: "American Urological Association Symptom Index (AUA-SI)/International Prostate Symptom Score (IPSS)", purpose: "BPH symptom severity", kind: "score",
    keywords: ["ipss", "aua-si", "aua symptom index", "bph", "luts", "lower urinary tract symptoms", "prostate", "nocturia", "benign prostatic hyperplasia"],
    fields: [...IPSS_ITEMS.map(([k, l]) => sel(k, l, IPSS_FREQ)), sel("noc", "Nocturia: times up at night to urinate", [["None", 0], ["1 time", 1], ["2 times", 2], ["3 times", 3], ["4 times", 4], ["5 or more", 5]]),
      sel("qol", "Quality of life, optional (IPSS)", [["Delighted", 0], ["Pleased", 1], ["Mostly satisfied", 2], ["Mixed", 3], ["Mostly dissatisfied", 4], ["Unhappy", 5], ["Terrible", 6]])],
    compute: (v) => {
      const keys = [...IPSS_ITEMS.map(([k]) => k), "noc"];
      if (keys.some((k) => Number.isNaN(v.s(k)))) return null;
      const score = keys.reduce((s, k) => s + v.s(k), 0);
      const storage = v.s("freq") + v.s("urg") + v.s("noc"), voiding = score - storage;
      const sevr = score <= 7 ? "Mild" : score <= 19 ? "Moderate" : "Severe";
      const qol = v.s("qol");
      return { value: `${score} points`, detail: `${sevr} lower urinary tract symptoms. Storage ${storage}, voiding ${voiding}${Number.isNaN(qol) ? "" : `; QoL ${qol}/6`}.`, tone: score <= 7 ? "ok" : score <= 19 ? "warn" : "danger" };
    },
    reference: "Barry MJ et al. J Urol 1992;148(5):1549-1557"
  },
  {
    id: "renal-nephrometry", number: 4, name: "RENAL Nephrometry Score", purpose: "Renal mass complexity for surgery", kind: "score",
    keywords: ["renal nephrometry", "r.e.n.a.l.", "renal mass", "partial nephrectomy", "kidney tumour", "complexity", "hilar"],
    fields: [sel("R", "R: radius (maximal diameter)", [["≤ 4 cm", 1], ["> 4 and < 7 cm", 2], ["≥ 7 cm", 3]]), sel("E", "E: exophytic / endophytic", [["≥ 50% exophytic", 1], ["< 50% exophytic", 2], ["Entirely endophytic", 3]]),
      sel("N", "N: nearness to collecting system or sinus", [["≥ 7 mm", 1], ["> 4 and < 7 mm", 2], ["≤ 4 mm", 3]]), sel("A", "A: anterior / posterior (descriptor, no points)", [["Anterior (a)", 0], ["Posterior (p)", 0], ["Neither (x)", 0]]),
      sel("L", "L: location relative to polar lines", [["Entirely above upper or below lower polar line", 1], ["Crosses a polar line", 2], ["> 50% across a polar line, crosses the axial midline, or entirely between the polar lines", 3]]),
      chk("hilar", "Touches the main renal artery or vein (hilar)", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const score = v.total(), label = `${score}${["a", "p", "x"][Number(v.raw("A"))]}${v.c("hilar") ? "h" : ""}`;
      return score <= 6 ? { value: label, detail: "Low complexity (4–6): favours partial nephrectomy or ablation.", tone: "ok" }
        : score <= 9 ? { value: label, detail: "Moderate complexity (7–9).", tone: "warn" }
        : { value: label, detail: "High complexity (10–12): higher risk of complications and conversion to radical nephrectomy.", tone: "danger" };
    },
    reference: "Kutikov A, Uzzo RG. J Urol 2009;182(3):844-853"
  },
  {
    id: "twist", number: 5, name: "Testicular Workup for Ischemia and Suspected Torsion (TWIST)", purpose: "Diagnoses testicular torsion", kind: "score",
    keywords: ["twist", "testicular torsion", "torsion", "scrotal pain", "acute scrotum", "cremasteric"],
    fields: [chk("swell", "Testicular swelling", 2), chk("hard", "Hard testicle", 2), chk("crem", "Absent cremasteric reflex"), chk("nv", "Nausea or vomiting"), chk("high", "High-riding testis")],
    compute: tally([[2, "Low risk (0–2): torsion very unlikely; ultrasound not needed if clinically consistent.", "ok"], [4, "Intermediate risk (3–4): scrotal Doppler ultrasound.", "warn"], [7, "High risk (5–7): urgent urology and surgical exploration without waiting for imaging.", "danger"]]),
    reference: "Barbosa JA et al. J Urol 2013;189(5):1859-1864; Sheth KR et al. J Urol 2016;195:1870-1876"
  },
  {
    id: "psa-doubling-time", number: 6, name: "PSA Doubling Time (PSADT) Calculator", purpose: "PSA doubling time in prostate cancer", kind: "calculator",
    keywords: ["psadt", "psa doubling time", "psa velocity", "biochemical recurrence", "prostate cancer", "nmcrpc"],
    fields: [num("p1", "PSA 1", "ng/mL"), date("d1", "Date of PSA 1"), num("p2", "PSA 2", "ng/mL"), date("d2", "Date of PSA 2"), num("p3", "PSA 3, optional", "ng/mL"), date("d3", "Date of PSA 3"), num("p4", "PSA 4, optional", "ng/mL"), date("d4", "Date of PSA 4")],
    compute: (v) => {
      const pts = [1, 2, 3, 4].map((i) => ({ p: v.n(`p${i}`), d: v.d(`d${i}`) })).filter((x) => ok(x.p) && Number.isFinite(x.d)).sort((a, b) => a.d - b.d);
      if (pts.length < 2) return null;
      const t = pts.map((x) => (x.d - pts[0].d) / DAY / 30.44), y = pts.map((x) => Math.log(x.p));
      const tm = t.reduce((a, b) => a + b, 0) / t.length, ym = y.reduce((a, b) => a + b, 0) / y.length;
      const sxx = t.reduce((s, ti) => s + (ti - tm) ** 2, 0);
      if (sxx === 0) return { value: "Check dates", detail: "PSA dates must differ.", tone: "warn" };
      const slope = t.reduce((s, ti, i) => s + (ti - tm) * (y[i] - ym), 0) / sxx;
      const pm = pts.reduce((s, x) => s + x.p, 0) / pts.length;
      const vel = t.reduce((s, ti, i) => s + (ti - tm) * (pts[i].p - pm), 0) / sxx * 12;
      if (slope <= 0) return { value: "No doubling", detail: `PSA not rising (stable or falling). Velocity ${r(vel, 2)} ng/mL/year.`, tone: "ok" };
      const dt = r(Math.LN2 / slope, 1);
      const note = dt < 3 ? "< 3 months: very high risk of metastasis and prostate cancer death" : dt <= 10 ? "≤ 10 months: high risk in non-metastatic castration-resistant disease" : dt <= 12 ? "< 12 months: EAU high-risk biochemical recurrence after prostatectomy" : "> 12 months: EAU low-risk recurrence (with ISUP grade < 4)";
      return { value: `${dt} months`, detail: `${note}. Velocity ${r(vel, 2)} ng/mL/year (${pts.length} values).`, tone: dt <= 10 ? "danger" : dt <= 12 ? "warn" : "ok" };
    },
    reference: "Pound CR et al. JAMA 1999;281:1591-1597; Freedland SJ et al. JAMA 2005;294:433-439"
  },
  {
    id: "imdc-heng", number: 7, name: "IMDC (International Metastatic RCC Database Consortium) Risk Model for Metastatic Renal Cell Carcinoma", purpose: "Survival in metastatic RCC (Heng criteria)", kind: "score",
    keywords: ["imdc", "heng", "metastatic rcc", "renal cell carcinoma", "kidney cancer", "survival", "karnofsky"],
    fields: [chk("kps", "Karnofsky performance status < 80%"), chk("time", "< 1 year from diagnosis to systemic therapy"), chk("hb", "Haemoglobin < lower limit of normal"), chk("ca", "Corrected calcium > upper limit of normal"), chk("neut", "Neutrophils > upper limit of normal"), chk("plt", "Platelets > upper limit of normal")],
    compute: tally([[0, "Favourable risk: median OS not reached (2-year OS about 75%).", "ok"], [2, "Intermediate risk: median OS about 27 months (2-year OS about 53%).", "warn"], [6, "Poor risk: median OS about 8.8 months (2-year OS about 7%).", "danger"]]),
    reference: "Heng DY et al. J Clin Oncol 2009;27(34):5794-5799; Heng DY et al. Lancet Oncol 2013;14:141-148"
  },
  {
    id: "uro-urine-anion-gap", number: 8, name: "Urine Anion Gap", purpose: "Detects urine acidosis in non-gap metabolic acidosis", kind: "calculator",
    keywords: ["urine anion gap", "uag", "rta", "renal tubular acidosis", "non-gap acidosis", "hyperchloraemic", "ammonium"],
    fields: [num("na", "Urine sodium", "mEq/L"), num("k", "Urine potassium", "mEq/L"), num("cl", "Urine chloride", "mEq/L")],
    compute: (v) => {
      const na = v.n("na"), k = v.n("k"), cl = v.n("cl");
      if (![na, k, cl].every((x) => Number.isFinite(x) && x >= 0)) return null;
      const uag = r(na + k - cl, 0);
      const caveat = na < 20 ? " Urine Na < 20: unreliable (volume depletion); consider the urine osmolal gap." : "";
      return uag < 0
        ? { value: `${uag} mEq/L`, detail: `Negative: adequate NH4+ excretion, suggests GI bicarbonate loss (diarrhoea) or proximal (type 2) RTA.${caveat}`, tone: "info" }
        : { value: `${uag} mEq/L`, detail: `Positive: impaired NH4+ excretion, suggests distal (type 1) RTA, type 4 RTA or renal failure.${caveat}`, tone: "warn" };
    },
    reference: "Batlle DC et al. N Engl J Med 1988;318(10):594-599"
  },
  {
    id: "leibovich-2018", number: 9, name: "Leibovich Model for Renal Cell Carcinoma (RCC)", purpose: "Progression-free and cancer-specific survival in RCC", kind: "score",
    keywords: ["leibovich", "rcc", "renal cell carcinoma", "clear cell", "papillary", "chromophobe", "nephrectomy", "progression-free survival", "cancer-specific survival"],
    fields: [sel("type", "RCC type (from the surgical specimen)", [["Clear cell (ccRCC)", 0], ["Papillary (papRCC)", 1], ["Chromophobe (chrRCC)", 2]]),
      sel("grade", "Tumour grade (cc, pap)", [["1", 1], ["2", 2], ["3", 3], ["4", 4]]), sel("size", "Tumour size (cc)", [["≤ 4 cm", 0], ["> 4–7 cm", 1], ["> 7–10 cm", 2], ["> 10 cm", 3]]),
      sel("thr", "Tumour thrombus (cc, pap)", [["None", 0], ["Level 0", 1], ["Level 1–4", 2]]), sel("nodes", "Nodal involvement (cc, chr)", [["No dissection", 0], ["pN0", 1], ["pN1", 2]]),
      chk("fat", "Perinephric / renal sinus fat invasion"), chk("sarc", "Sarcomatoid differentiation"), chk("age", "Age at surgery ≥ 60 (cc)"), chk("ecog", "ECOG PS ≥ 1 (cc)"), chk("sym", "Constitutional symptoms (cc)"),
      chk("adr", "Adrenalectomy (cc)"), chk("marg", "Positive surgical margins (cc)"), chk("nec", "Coagulative necrosis (cc)"), chk("ext", "Extension beyond the kidney (cc)")],
    compute: (v) => {
      const type = v.s("type");
      if (Number.isNaN(type)) return null;
      const s = (k: string) => Number(v.raw(k));
      if (type === 0) {
        if (["grade", "size", "thr", "nodes"].some((k) => Number.isNaN(v.s(k)))) return null;
        const c = (k: string) => (v.c(k) ? 1 : 0), g = s("grade"), sz = s("size"), th = s("thr"), nd = s("nodes");
        const pfs = c("sym") + [0, 2, 3, 3][g] + 2 * c("nec") + 2 * c("sarc") + [0, 3, 4, 4][sz] + c("fat") + [0, 1, 2][th] + 2 * c("ext") + [0, 0, 2][nd];
        const css = c("age") + 2 * c("ecog") + c("sym") + c("adr") + c("marg") + [0, 2, 3, 4][g] + 2 * c("nec") + 3 * c("sarc") + [0, 4, 4, 5][sz] + 2 * c("fat") + [0, 0, 1][th] + [0, 0, 2][nd];
        const ps = LEIB_PFS[Math.min(pfs, 15)], cs = LEIB_CSS[Math.min(css, 18)];
        return { value: `PFS ${pfs} · CSS ${css} points`, detail: `Estimated 5/10/15-year progression-free survival ${ps}%; cancer-specific survival ${cs}%.`, tone: Number(ps.split("/")[0].replace("<", "")) >= 80 ? "ok" : Number(ps.split("/")[0].replace("<", "")) >= 50 ? "warn" : "danger" };
      }
      let group: number, pfs: string[], css: string[];
      if (type === 1) {
        if (Number.isNaN(v.s("grade")) || Number.isNaN(v.s("thr"))) return null;
        const g = v.s("grade"), th = s("thr") > 0;
        group = g === 4 || v.c("fat") || th ? 3 : g === 3 ? 2 : 1;
        pfs = ["97/97/96", "89/86/84", "60/52/46"]; css = ["99/98/98", "95/91/90", "74/60/56"];
      } else {
        if (Number.isNaN(v.s("nodes"))) return null;
        group = v.c("sarc") || s("nodes") === 2 ? 3 : v.c("fat") ? 2 : 1;
        pfs = ["94/91/89", "71/59/51", "13/4/2"]; css = ["96/95/94", "85/79/76", "49/34/30"];
      }
      return { value: `Group ${group}`, detail: `${type === 1 ? "Papillary" : "Chromophobe"} RCC. Estimated 5/10/15-year progression-free survival ${pfs[group - 1]}%; cancer-specific survival ${css[group - 1]}%.`, tone: group === 1 ? "ok" : group === 2 ? "warn" : "danger" };
    },
    reference: "Leibovich BC et al. Eur Urol 2018;73(5):772-780"
  },
  {
    id: "stone-score-ureteral", number: 10, name: "STONE Score for Uncomplicated Ureteral Stone", purpose: "Likelihood of ureteral stone with flank pain", kind: "score",
    keywords: ["stone score", "ureteral stone", "kidney stone", "renal colic", "flank pain", "nephrolithiasis", "urolithiasis", "ct"],
    fields: [sel("S", "Sex", [["Female", 0], ["Male", 2]]), sel("T", "Timing: pain duration to presentation", [["> 24 h", 0], ["6–24 h", 1], ["< 6 h", 3]]), sel("O", "Origin (race)", [["Black", 0], ["Non-black", 3]]),
      sel("N", "Nausea / vomiting", [["None", 0], ["Nausea alone", 1], ["Vomiting", 2]]), sel("E", "Erythrocytes (microscopic haematuria on dipstick)", [["Absent", 0], ["Present", 3]])],
    compute: points([[5, "Low probability of ureteral stone (about 9–10%).", "ok"], [9, "Moderate probability (about 51%).", "warn"], [13, "High probability (about 89%); acutely important alternative diagnosis about 1.6%: CT may be deferred or replaced by ultrasound.", "danger"]]),
    reference: "Moore CL et al. BMJ 2014;348:g2191"
  },
  {
    id: "body-fluid-balance", number: 11, name: "Body Fluid Balance Calculator by Inputs and Outputs", purpose: "Fluid balance from sodium and I/Os", kind: "calculator",
    keywords: ["fluid balance", "inputs and outputs", "i/o", "free water", "saline balance", "sodium", "hyponatraemia", "hypernatraemia", "kaptein"],
    fields: [num("urine", "Losses: urine volume", "mL"), num("una", "Urine [Na+] (default 65)", "mEq/L"),
      ...FLUIDS.filter((x) => x[3]).map(([k, l]) => num(k, `Losses: ${l}`, "mL")), num("olv", "Losses: other body fluid", "mL"), num("olna", "Other body fluid [Na+]", "mEq/L"),
      num("rbc", "Inputs: packed RBCs", "mL"), ...FLUIDS.filter((x) => !x[3]).map(([k, l]) => num(k, `Inputs: ${l}`, "mL")),
      num("tpn", "Inputs: TPN", "mL"), num("tpnna", "TPN [Na+]", "mEq/L"), num("ent", "Inputs: enteral feed", "mL"), num("entna", "Enteral feed [Na+] (e.g. Jevity 40, Ensure 36.8)", "mEq/L")],
    compute: (v) => {
      let saline = 0, water = 0, any = false;
      const add = (vol: number, na: number, loss: boolean) => {
        if (!Number.isFinite(vol) || vol <= 0) return;
        any = true;
        const s = loss ? (na * vol) / -154 : (na * vol) / 154;
        saline += s; water += (loss ? -vol : vol) - s;
      };
      add(v.n("urine"), Number.isFinite(v.n("una")) ? v.n("una") : 65, true);
      for (const [k, , na, loss] of FLUIDS) add(v.n(k), na, loss);
      add(v.n("olv"), dflt(v.n("olna"), 0), true);
      add(v.n("tpn"), dflt(v.n("tpnna"), 0), false);
      add(v.n("ent"), dflt(v.n("entna"), 0), false);
      const rbc = v.n("rbc");
      if (Number.isFinite(rbc) && rbc > 0) { any = true; saline += 2.8 * rbc; }
      if (!any) return null;
      const sg = (x: number) => `${x >= 0 ? "+" : "−"}${fmt(Math.abs(x))}`;
      const s = Math.round(saline), w = Math.round(water);
      return { value: `Saline ${sg(s)} mL · free water ${sg(w)} mL`, detail: `0.9% saline balance tracks extracellular volume (${s >= 0 ? "net gain" : "net loss"}); free-water balance drives serum [Na+] (${w >= 0 ? "a gain lowers it" : "a loss raises it"}).`, tone: "info" };
    },
    reference: "Kaptein EM et al. Clin Nephrol 2016;86(10):203-228"
  },
  {
    id: "damico-risk", number: 12, name: "D'Amico Risk Classification for Prostate Cancer", purpose: "5-year biochemical recurrence risk", kind: "score",
    keywords: ["d'amico", "damico", "prostate cancer", "risk classification", "biochemical recurrence", "gleason", "psa"],
    fields: [num("psa", "PSA", "ng/mL"), sel("gl", "Biopsy Gleason score", [["≤ 6", 6], ["7", 7], ["8", 8], ["9", 9], ["10", 10]]), sel("t", "Clinical T stage", [["T1c", 0], ["T2a", 1], ["T2b", 2], ["T2c", 3], ["T3a", 4]])],
    compute: (v) => {
      const psa = v.n("psa"), gl = v.s("gl"), t = v.s("t");
      if (!ok(psa) || Number.isNaN(gl) || Number.isNaN(t)) return null;
      if (psa > 20 || gl >= 8 || t >= 3) return { value: "High risk", detail: "5-year biochemical recurrence > 50%: consider multimodal treatment and staging imaging.", tone: "danger" };
      if (psa > 10 || gl === 7 || t === 2) return { value: "Intermediate risk", detail: "5-year biochemical recurrence 25–50%.", tone: "warn" };
      return { value: "Low risk", detail: "5-year biochemical recurrence < 25%: active surveillance is an option.", tone: "ok" };
    },
    reference: "D'Amico AV et al. JAMA 1998;280(11):969-974"
  },
  {
    id: "ucsf-capra", number: 13, name: "UCSF-CAPRA Score for Prostate Cancer Risk", purpose: "Post-treatment prostate cancer prognosis", kind: "score",
    keywords: ["capra", "ucsf-capra", "prostate cancer", "recurrence", "risk score", "gleason", "psa"],
    fields: [num("psa", "PSA", "ng/mL"), sel("gl", "Biopsy Gleason pattern", [["No pattern 4 or 5", 0], ["Secondary pattern 4 or 5 (e.g. 3+4)", 1], ["Primary pattern 4 or 5 (e.g. 4+3, 4+4)", 3]]),
      sel("t", "Clinical T stage", [["T1 or T2", 0], ["T3a", 1]]), sel("cores", "Positive biopsy cores", [["< 34%", 0], ["≥ 34%", 1]]), num("age", "Age", "years")],
    compute: (v) => {
      const psa = v.n("psa"), age = v.n("age");
      if (!ok(psa, age) || !v.allSelected()) return null;
      const pp = psa <= 6 ? 0 : psa <= 10 ? 1 : psa <= 20 ? 2 : psa <= 30 ? 3 : 4;
      return band(v.total() + pp + (age < 50 ? 1 : 0), [[2, "Low risk (0–2).", "ok"], [5, "Intermediate risk (3–5).", "warn"], [10, "High risk (6–10).", "danger"]]);
    },
    reference: "Cooperberg MR et al. J Urol 2005;173(6):1938-1942"
  },
  {
    id: "stone-nephrolithometry", number: 14, name: "STONE Nephrolithometry Score for Renal Calculi", purpose: "Stone-free status after PCNL from CT", kind: "score",
    keywords: ["stone nephrolithometry", "pcnl", "percutaneous nephrolithotomy", "renal calculi", "kidney stone", "staghorn", "stone-free"],
    fields: [sel("S", "Stone size (area = length × width × π × 0.25, all stones)", [["0–399 mm²", 1], ["400–799 mm²", 2], ["800–1,599 mm²", 3], ["≥ 1,600 mm²", 4]]), sel("T", "Tract length (skin to stone)", [["≤ 100 mm", 1], ["> 100 mm", 2]]),
      sel("O", "Obstruction (hydronephrosis)", [["None or mild", 1], ["Moderate or severe", 2]]), sel("N", "Number of involved calyces", [["1–2", 1], ["3", 2], ["Full staghorn", 3]]), sel("E", "Essence (stone density)", [["≤ 950 HU", 1], ["> 950 HU", 2]])],
    compute: points([[6, "Low complexity (5–6): high stone-free rate after PCNL.", "ok"], [8, "Moderate complexity (7–8).", "warn"], [13, "High complexity (9–13): lower stone-free rate, longer operation, more complications.", "danger"]]),
    reference: "Okhunov Z et al. Urology 2013;81(6):1154-1159"
  },
  {
    id: "periop-anticoagulation", number: 15, name: "Perioperative Anticoagulation Management Algorithm", purpose: "Bleeding risk and perioperative anticoagulation plan", kind: "score",
    keywords: ["perioperative anticoagulation", "bridging", "doac", "warfarin", "apixaban", "rivaroxaban", "dabigatran", "pause", "accp", "surgery"],
    fields: [sel("ac", "Anticoagulant", [["Warfarin", 0], ["Apixaban", 1], ["Rivaroxaban", 1], ["Edoxaban", 1], ["Dabigatran", 2]]),
      sel("bleed", "Procedure bleeding risk", [["Minimal (cystoscopy, dental, cataract)", 0], ["Low–moderate", 1], ["High (TURP, PCNL, nephrectomy, prostatectomy, neuraxial)", 2]]),
      num("crcl", "CrCl (dabigatran)", "mL/min"), sel("thr", "Thrombotic risk (warfarin)", [["Low", 0], ["Moderate", 1], ["High (mechanical mitral / older aortic valve, stroke/TIA or VTE < 3 mo, CHA2DS2-VASc ≥ 7, severe thrombophilia)", 2]])],
    compute: (v) => {
      const ac = v.s("ac"), bl = v.s("bleed");
      if (Number.isNaN(ac) || Number.isNaN(bl)) return null;
      if (bl === 0) return { value: "Continue", detail: "Minimal bleeding risk: continue the anticoagulant (consider skipping the morning DOAC dose).", tone: "ok" };
      const resume = bl === 2 ? "48–72 h" : "24 h";
      if (ac === 1) return { value: `Stop ${bl === 2 ? 2 : 1} day${bl === 2 ? "s" : ""} before`, detail: `No bridging. Resume ${resume} after the procedure.`, tone: "info" };
      if (ac === 2) {
        const c = v.n("crcl");
        if (!ok(c)) return null;
        const d = c >= 50 ? (bl === 2 ? 2 : 1) : (bl === 2 ? 4 : 2);
        return { value: `Stop ${d} day${d === 1 ? "" : "s"} before`, detail: `Dabigatran, CrCl ${c >= 50 ? "≥" : "<"} 50. No bridging. Resume ${resume} after the procedure.`, tone: "info" };
      }
      const t = v.s("thr");
      if (Number.isNaN(t)) return null;
      return { value: t === 2 ? "Stop 5 days before + LMWH bridge" : "Stop 5 days before, no bridge", detail: `Check INR the day before (target < 1.5; oral vitamin K 1–2.5 mg if high). ${t === 2 ? `Bridge with LMWH: last therapeutic dose 24 h pre-op (half dose); resume LMWH ${resume} after. ` : ""}Resume warfarin the evening of or day after surgery.`, tone: t === 2 ? "warn" : "info" };
    },
    summary: ["Coronary stents on antiplatelet therapy: discuss with cardiology; avoid stopping DAPT early."],
    reference: "Douketis JD et al. Chest 2022;162(5):e207-e243; Douketis JD et al. JAMA Intern Med 2019;179:1469"
  },
  {
    id: "prostate-cancer-roach", number: 17, name: "Prostate Cancer", purpose: "Prostate cancer tools from risk to radiotherapy", kind: "calculator",
    keywords: ["prostate cancer", "roach", "lymph node risk", "seminal vesicle", "extracapsular extension", "radiotherapy", "collection"],
    fields: [num("psa", "PSA (Roach formulas)", "ng/mL"), sel("gl", "Gleason score", [["6", 6], ["7", 7], ["8", 8], ["9", 9], ["10", 10]])],
    summary: ["Diagnosis: Prostate Volume and PSA Density; Gleason Score (ISUP grade group).", "Risk at diagnosis: D'Amico; UCSF-CAPRA; AUA risk groups (Treatment of Clinically Localized Prostate Cancer).", "Recurrence: PSA Doubling Time.", "Search any of these by name in Urology."],
    compute: (v) => {
      const psa = v.n("psa"), g = v.s("gl");
      if (!ok(psa) || Number.isNaN(g)) return null;
      const c = (x: number) => Math.round(Math.min(100, Math.max(0, x)));
      const ln = c((2 / 3) * psa + (g - 6) * 10), sv = c(psa + (g - 6) * 10), ece = c(1.5 * psa + (g - 3) * 10);
      return { value: `Nodes ${ln}% · SV ${sv}% · ECE ${ece}%`, detail: `Roach estimates: lymph node ${ln}%${ln > 15 ? " (> 15%: pelvic nodal irradiation traditionally considered)" : ""}, seminal vesicle ${sv}%, extracapsular extension ${ece}%.`, tone: ln > 15 ? "warn" : "info" };
    },
    reference: "Roach M 3rd et al. Int J Radiat Oncol Biol Phys 1994;28(1):33-37"
  },
  {
    id: "mskcc-motzer", number: 18, name: "Memorial Sloan-Kettering Cancer Center (MSKCC/Motzer) Score for Metastatic Renal Cell Carcinoma (RCC)", purpose: "Survival in metastatic RCC", kind: "score",
    keywords: ["mskcc", "motzer", "metastatic rcc", "renal cell carcinoma", "survival", "ldh", "karnofsky"],
    fields: [chk("kps", "Karnofsky performance status < 80%"), chk("ldh", "LDH > 1.5 × upper limit of normal"), chk("hb", "Haemoglobin < lower limit of normal"), chk("ca", "Corrected calcium > 10 mg/dL (2.5 mmol/L)"), chk("time", "< 1 year from diagnosis to systemic therapy")],
    compute: tally([[0, "Favourable risk: median OS about 30 months.", "ok"], [2, "Intermediate risk: median OS about 14 months.", "warn"], [5, "Poor risk: median OS about 5 months.", "danger"]]),
    reference: "Motzer RJ et al. J Clin Oncol 2002;20(1):289-296"
  },
  {
    id: "gleason-isup", number: 19, name: "Gleason Score for Prostate Cancer", purpose: "Prostate cancer grade from histology", kind: "score",
    keywords: ["gleason", "isup", "grade group", "prostate cancer", "histology", "biopsy", "prostatectomy"],
    fields: [sel("spec", "Specimen", [["Biopsy", 0], ["Radical prostatectomy", 1]]), sel("p", "Primary pattern", [["3", 3], ["4", 4], ["5", 5]]), sel("q", "Secondary pattern", [["3", 3], ["4", 4], ["5", 5]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const p = v.s("p"), q = v.s("q"), s = p + q;
      const gg = s <= 6 ? 1 : s === 7 ? (p === 3 ? 2 : 3) : s === 8 ? 4 : 5;
      const bcr = [96, 88, 63, 48, 26][gg - 1];
      const text = gg === 1 ? "Low grade, very favourable (often active surveillance)" : gg <= 3 ? "Intermediate grade" : "High grade, worse prognosis";
      return { value: `Gleason ${p}+${q}=${s} · Grade group ${gg}`, detail: `${text}. 5-year biochemical-recurrence-free survival after prostatectomy about ${bcr}%.`, tone: gg === 1 ? "ok" : gg <= 3 ? "warn" : "danger" };
    },
    reference: "Epstein JI et al. Am J Surg Pathol 2016;40(2):244-252; Epstein JI et al. Eur Urol 2016;69:428-435"
  },
  {
    id: "ssign", number: 21, name: "SSIGN Score for Renal Cell Carcinoma (RCC)", purpose: "Progression after nephrectomy for clear cell RCC", kind: "score",
    keywords: ["ssign", "mayo", "clear cell rcc", "renal cell carcinoma", "nephrectomy", "necrosis", "stage size grade necrosis"],
    fields: [sel("t", "Pathological T", [["pT1", 0], ["pT2", 1], ["pT3a–c", 2], ["pT4", 4]]), sel("n", "Regional nodes", [["pNx or pN0", 0], ["pN1 or pN2", 2]]), sel("m", "Metastasis", [["M0", 0], ["M1", 4]]),
      sel("size", "Tumour size", [["< 5 cm", 0], ["≥ 5 cm", 2]]), sel("g", "Nuclear grade", [["1 or 2", 0], ["3", 1], ["4", 3]]), sel("nec", "Coagulative tumour necrosis", [["No", 0], ["Yes", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), css = SSIGN_CSS[Math.min(s, 10)];
      const grp = s <= 3 ? "Low risk (0–3)" : s <= 7 ? "Intermediate risk (4–7)" : "High risk (≥ 8)";
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `${grp}. 5-year cancer-specific survival about ${css}%.`, tone: s <= 3 ? "ok" : s <= 7 ? "warn" : "danger" };
    },
    reference: "Frank I et al. J Urol 2002;168(6):2395-2400"
  },
  {
    id: "uro-vurx", number: 22, name: "Vesicoureteral Reflux Index (VURx)", purpose: "VUR resolution and febrile UTI risk in children", kind: "score",
    keywords: ["vurx", "vesicoureteral reflux", "vur", "vcug", "voiding cystourethrogram", "febrile uti", "children", "pediatric urology"],
    fields: [sel("sex", "Sex", [["Male", 0], ["Female", 1]]), sel("tim", "Timing of reflux on VCUG", [["Voiding", 1], ["Late filling", 2], ["Early to mid filling", 3]]),
      sel("anom", "Ureteral anomaly (complete duplication or peri-ureteral / Hutch diverticulum)", [["Absent", 0], ["Present", 1]]), sel("gr", "VUR grade", [["Grade 1–3", 0], ["Grade 4–5", 1]])],
    compute: (v) => (v.allSelected() ? { value: `${v.total()} ${v.total() === 1 ? "point" : "points"} (range 1–6)`, detail: "Higher score = lower chance of spontaneous resolution and higher risk of breakthrough febrile UTI.", tone: "info" } : null),
    reference: "Kirsch AJ et al. J Pediatr Urol 2014;10(6):1220-1225; Garcia-Roig M et al. J Urol 2018"
  },
  {
    id: "ruis", number: 23, name: "Revised Urinary Incontinence Scale (RUIS)", purpose: "Urinary incontinence symptoms and treatment monitoring", kind: "score",
    keywords: ["ruis", "urinary incontinence", "urge incontinence", "stress incontinence", "leakage", "questionnaire"],
    fields: [sel("urg", "Leakage related to urgency", RUIS_BOTHER), sel("act", "Leakage with physical activity, coughing or sneezing", RUIS_BOTHER), sel("drp", "Small amounts of leakage (drops)", RUIS_BOTHER),
      sel("fq", "How often do you leak?", [["Never", 0], ["< once a month", 1], ["A few times a month", 2], ["A few times a week", 3], ["Every day and / or night", 4]]), sel("amt", "How much each time?", [["None", 0], ["Drops", 1], ["Small splashes", 2], ["More", 3]])],
    compute: points([[3, "No or minimal incontinence (0–3).", "ok"], [8, "Mild incontinence (4–8).", "warn"], [12, "Moderate incontinence (9–12).", "warn"], [16, "Severe incontinence (13–16).", "danger"]]),
    reference: "Sansoni J et al. Aust N Z Continence J 2015;21(2):43-53"
  },
  {
    id: "uiss", number: 24, name: "UCLA Integrated Staging System (UISS) for Renal Cell Carcinoma (RCC)", purpose: "5-year disease-free prognosis in RCC", kind: "score",
    keywords: ["uiss", "ucla", "renal cell carcinoma", "rcc", "nephrectomy", "staging", "fuhrman", "ecog"],
    fields: [sel("dis", "Disease", [["Localised (N0 M0)", 0], ["Metastatic (N1, N2 or M1)", 1]]), sel("t", "Localised: T stage", [["T1", 1], ["T2", 2], ["T3", 3], ["T4", 4]]),
      sel("nm", "Metastatic: N / M", [["N1 M0", 0], ["N2 M0 or M1", 1]]), sel("g", "Fuhrman grade", [["1", 1], ["2", 2], ["3", 3], ["4", 4]]), sel("ecog", "ECOG PS", [["0", 0], ["≥ 1", 1]])],
    compute: (v) => {
      const d = v.s("dis"), g = v.s("g"), e = v.s("ecog");
      if (Number.isNaN(d) || Number.isNaN(g) || Number.isNaN(e)) return null;
      let risk: 0 | 1 | 2;
      if (d === 0) {
        const t = v.s("t");
        if (Number.isNaN(t)) return null;
        risk = t === 1 ? (g <= 2 && e === 0 ? 0 : 1) : t === 2 ? 1 : t === 3 ? (g === 1 || e === 0 ? 1 : 2) : 2;
      } else {
        const nm = v.s("nm");
        if (Number.isNaN(nm)) return null;
        risk = nm === 0 ? 0 : g <= 2 ? (e === 0 ? 0 : 1) : g === 3 ? 1 : e === 0 ? 1 : 2;
      }
      const surv = d === 0 ? [91.1, 80.4, 54.7] : [32, 19.5, 0];
      return { value: `${d === 0 ? "Localised" : "Metastatic"}: ${["low", "intermediate", "high"][risk]} risk`, detail: `5-year disease-specific survival about ${surv[risk]}%.`, tone: (["ok", "warn", "danger"] as const)[risk] };
    },
    reference: "Zisman A et al. J Clin Oncol 2002;20(23):4559-4566"
  },
  {
    id: "mskcc-recurrence", number: 25, name: "Memorial Sloan-Kettering Cancer Center (MSKCC) Risk of Recurrence", purpose: "5-year treatment failure risk in new RCC", kind: "calculator",
    keywords: ["mskcc", "kattan", "nomogram", "rcc recurrence", "renal cell carcinoma", "nephrectomy", "recurrence-free"],
    fields: [sel("sym", "Symptoms", [["None", 0], ["Incidental", 0], ["Local (flank pain, haematuria, mass)", 0.010522791], ["Systemic (weight loss, fatigue, anorexia)", 0.85698406]]),
      sel("hist", "Histology", [["None / unknown", 0], ["Chromophobe", 0], ["Conventional (clear cell)", 1.0831942], ["Papillary", 0.2448591]]), num("size", "Tumour size", "cm"),
      sel("st", "Pathologic stage (1997 TNM)", [["pT1", 0], ["pT2", 0.52675363], ["pT3a", 0.19334187], ["pT3b/c", 0.86140642]])],
    compute: (v) => {
      const size = v.n("size");
      if (!ok(size) || !v.allSelected()) return null;
      const x = -1.8397306 + v.s("sym") + v.s("hist") + 0.13834412 * size + v.s("st");
      const risk = r((1 - 0.9047495 ** Math.exp(x)) * 100, 1);
      return { value: `${risk}% recurrence at 5 years`, detail: `5-year recurrence-free probability ${r(100 - risk, 1)}%.`, tone: risk < 10 ? "ok" : risk < 30 ? "warn" : "danger" };
    },
    reference: "Kattan MW et al. J Urol 2001;166(1):63-67"
  },
  {
    id: "fuhrman-grade", number: 27, name: "Fuhrman Nuclear Grade for Clear Cell Renal Carcinoma", purpose: "Grades RCC by nuclear appearance", kind: "score",
    keywords: ["fuhrman", "nuclear grade", "clear cell rcc", "renal cell carcinoma", "histology", "who/isup"],
    fields: [sel("g", "Highest grade present (H&E)", [["Grade 1: small round uniform nuclei (~10 µm); nucleoli absent or inconspicuous", 1], ["Grade 2: larger nuclei (~15 µm) with irregularities; nucleoli visible at 400×", 2], ["Grade 3: larger nuclei (~20 µm), obviously irregular; prominent nucleoli at 100×", 3], ["Grade 4: as grade 3 plus bizarre, often multilobed nuclei and heavy chromatin clumps", 4]])],
    compute: (v) => {
      const g = v.s("g");
      if (Number.isNaN(g)) return null;
      return { value: `Grade ${g}`, detail: `Approximate 5-year cancer-specific survival ${["about 90% or more", "about 85%", "about 60%", "about 30–40%"][g - 1]}.`, tone: g <= 2 ? "ok" : g === 3 ? "warn" : "danger" };
    },
    reference: "Fuhrman SA, Lasky LC, Limas C. Am J Surg Pathol 1982;6(7):655-663"
  },
  {
    id: "licurse", number: 28, name: "Licurse Score for Renal Ultrasound", purpose: "Hydronephrosis needing urologic intervention in AKI", kind: "score",
    keywords: ["licurse", "renal ultrasound", "hydronephrosis", "aki", "acute kidney injury", "obstruction"],
    fields: [chk("hn", "History of hydronephrosis (documented or on imaging in the past 2 years)", 0), sel("race", "Race", [["Non-black", 1], ["Black", 0]]), noYes("uti", "History of recurrent UTIs", 0, 1),
      noYes("obs", "Diagnosis consistent with obstruction (BPH, abdominal / pelvic cancer, neurogenic bladder, single kidney, previous pelvic surgery)", 0, 1), noYes("chf", "History of congestive heart failure", 1, 0),
      noYes("sep", "Sepsis, prerenal AKI, pressors or hypotension", 1, 0), noYes("tox", "Nephrotoxic drugs before AKI (aspirin > 81 mg/day, diuretic, ACE inhibitor, IV vancomycin)", 1, 0)],
    compute: (v) => {
      if (v.c("hn")) return { value: "High risk", detail: "History of hydronephrosis: high-risk group directly. Obtain renal ultrasound.", tone: "danger" };
      return points([[2, "Low risk: hydronephrosis 4.0%, needing intervention 1.1%. Consider deferring ultrasound; focus on prerenal / intrinsic causes.", "ok"], [3, "Medium risk: hydronephrosis 6.8%, needing intervention 0.5%. Weigh imaging against other clues.", "warn"], [6, "High risk: hydronephrosis 20.9%, needing intervention 4.9%. Obtain renal ultrasound; urology if obstructed.", "danger"]])(v);
    },
    reference: "Licurse A et al. Arch Intern Med 2010;170(21):1900-1907; Ip IK et al. J Hosp Med 2016;11(11):763-767"
  },
  {
    id: "asymptomatic-bacteriuria", number: 29, name: "Management of Asymptomatic Bacteriuria (ASB)", purpose: "IDSA guideline", kind: "score",
    keywords: ["asymptomatic bacteriuria", "asb", "idsa", "uti", "pregnancy", "urine culture", "catheter", "guideline"],
    fields: [chk("sym", "Urinary symptoms or systemic signs of infection present", 0),
      sel("pop", "Population", [["Pregnant", 0], ["Before endourologic procedure with mucosal trauma", 1], ["Renal transplant < 1 month", 2], ["High-risk neutropenia", 2], ["Healthy non-pregnant woman", 3], ["Older adult (community or care home)", 3], ["Diabetes", 3], ["Renal transplant > 1 month", 3], ["Before non-urologic surgery or joint arthroplasty", 3], ["Spinal cord injury", 3], ["Indwelling or intermittent catheter", 3], ["Child", 3], ["Older adult with delirium or fall, no systemic signs", 4]])],
    compute: (v) => {
      if (v.c("sym")) return { value: "Not ASB", detail: "Symptoms or systemic signs mean this is not asymptomatic bacteriuria: assess and treat as UTI.", tone: "warn" };
      const p = v.s("pop");
      if (Number.isNaN(p)) return null;
      return [
        { value: "Screen and treat", detail: "Screen in early pregnancy; treat for 4–7 days.", tone: "warn" },
        { value: "Screen and treat", detail: "Urine culture before the procedure; 1–2 doses of targeted antibiotic 30–60 min before.", tone: "warn" },
        { value: "No recommendation", detail: "IDSA makes no recommendation for this group.", tone: "info" },
        { value: "Do not screen or treat", detail: "Treating ASB here gives no benefit and adds resistance and adverse effects.", tone: "ok" },
        { value: "Do not treat ASB", detail: "Assess other causes of delirium or falls; do not treat bacteriuria.", tone: "ok" }
      ][p] as ToolResult;
    },
    summary: ["Bacteriuria: ≥ 10⁵ CFU/mL (women: 2 consecutive specimens; men: 1; catheter specimen ≥ 10² CFU/mL)."],
    reference: "Nicolle LE et al. Clin Infect Dis 2019;68(10):e83-e110"
  },
  {
    id: "small-renal-masses", number: 30, name: "Management of Small Renal Masses", purpose: "ASCO guideline", kind: "score",
    keywords: ["small renal mass", "asco", "renal mass", "active surveillance", "partial nephrectomy", "ablation", "guideline"],
    summary: ["Small renal mass: solid or Bosniak 3/4 cystic, ≤ 4 cm (cT1a). Evaluate with contrast imaging and labs; biopsy when the result may change management.", "Significant comorbidity or limited life expectancy: active surveillance with periodic imaging; intervene if growth > 0.5 cm/year or size > 3–4 cm.", "Intervention indicated: partial nephrectomy is standard when technically feasible.", "Thermal ablation (radiofrequency / cryo): option for masses < 3 cm, with biopsy before or at ablation.", "Radical nephrectomy: high complexity where partial nephrectomy is not feasible, if no CKD risk.", "Nephrology referral: eGFR < 45, confirmed proteinuria, diabetes with CKD, or expected eGFR < 30 after intervention."],
    reference: "Finelli A et al. J Clin Oncol 2017;35(6):668-680"
  },
  {
    id: "aua-renal-mass", number: 31, name: "MDCalc Guideline Summary: Renal Mass and Localized Renal Cancer", purpose: "AUA guideline", kind: "score",
    keywords: ["renal mass", "localized renal cancer", "aua", "bosniak", "nephrectomy", "guideline"],
    summary: ["Evaluation: multiphase CT / MRI; CMP, CBC, urinalysis; chest imaging. Genetic counselling if age ≤ 46, multifocal / bilateral, or family history.", "Renal mass biopsy: when it may influence management (not needed in young / healthy patients set on surgery, or frail patients set on surveillance).", "Partial nephrectomy prioritised for cT1a and when CKD risk; radical nephrectomy for high complexity where PN is not feasible.", "Thermal ablation: alternative for cT1a < 3 cm. Active surveillance: option for < 2 cm solid or Bosniak 3/4 masses; preferred when competing risks of death are high.", "Survivorship: risk-based surveillance imaging and kidney function monitoring."],
    reference: "Campbell SC et al. J Urol 2021;206:199-208"
  },
  {
    id: "aua-localized-prostate", number: 32, name: "MDCalc Guideline Summary: Treatment of Clinically Localized Prostate Cancer", purpose: "AUA/ASTRO/SUO guideline", kind: "score",
    keywords: ["localized prostate cancer", "aua", "astro", "suo", "risk group", "active surveillance", "adt", "guideline"],
    fields: [num("psa", "PSA", "ng/mL"), sel("gg", "Grade group", [["GG1", 1], ["GG2", 2], ["GG3", 3], ["GG4", 4], ["GG5", 5]]), sel("t", "Clinical T stage", [["T1–T2a", 0], ["T2b–T2c", 1], ["≥ T3", 2]]),
      num("cores", "Positive cores, optional", "%"), chk("core50", "Any core > 50% involved", 0), num("psad", "PSA density, optional", "ng/mL/cc")],
    compute: (v) => {
      const psa = v.n("psa"), gg = v.s("gg"), t = v.s("t");
      if (!ok(psa) || Number.isNaN(gg) || Number.isNaN(t)) return null;
      const cores = v.n("cores"), psad = v.n("psad");
      const res = (value: string, detail: string, tone: Tone): ToolResult => ({ value, detail, tone });
      if (psa > 20 || gg >= 4 || t === 2) return res("High risk", "Prostatectomy with pelvic lymphadenectomy, or RT + long-term ADT (18–36 months); conventional or PSMA PET staging. Offer germline testing.", "danger");
      if ((gg === 2 && (psa >= 10 || t === 1)) || gg === 3 || cores >= 50) return res("Unfavourable intermediate risk", "Prostatectomy, or RT + short-term ADT (4–6 months).", "warn");
      if ((gg === 1 && psa >= 10) || gg === 2) return res("Favourable intermediate risk", "Active surveillance is an option; otherwise prostatectomy or RT.", "warn");
      if (Number.isFinite(cores) && cores < 34 && !v.c("core50") && Number.isFinite(psad) && psad < 0.15) return res("Very low risk", "Active surveillance preferred (repeat PSA, exam, MRI / biopsy).", "ok");
      return res("Low risk", "Active surveillance preferred (repeat PSA, exam, MRI / biopsy).", "ok");
    },
    reference: "Eastham JA et al. J Urol 2022;208(1):10-18 and 19-25"
  },
  {
    id: "aua-mibc", number: 33, name: "MDCalc Guideline Summary: Treatment of Non-Metastatic Muscle-Invasive Bladder Cancer", purpose: "AUA/ASCO/ASTRO/SUO guideline", kind: "score",
    keywords: ["muscle-invasive bladder cancer", "mibc", "cystectomy", "cisplatin eligibility", "neoadjuvant", "trimodality", "aua", "guideline"],
    fields: [chk("ecog", "ECOG ≥ 2", 0), chk("crcl", "CrCl < 60 mL/min", 0), chk("hear", "Hearing loss grade ≥ 2", 0), chk("neur", "Neuropathy grade ≥ 2", 0), chk("hf", "NYHA class ≥ III heart failure", 0)],
    compute: (v) => ["ecog", "crcl", "hear", "neur", "hf"].some((k) => v.c(k))
      ? { value: "Cisplatin-ineligible", detail: "Radical cystectomy without delay (with bilateral pelvic lymphadenectomy), or trimodality therapy in selected patients.", tone: "warn" }
      : { value: "Cisplatin-eligible", detail: "Cisplatin-based neoadjuvant chemotherapy (ddMVAC or gemcitabine-cisplatin), then radical cystectomy within 12 weeks.", tone: "info" },
    summary: ["Stage: cT2–T4a N0 M0 urothelial carcinoma.", "Cystectomy: at least a standard-template bilateral pelvic lymphadenectomy; discuss urinary diversion options.", "Bladder preservation (selected patients): maximal TURBT + chemoradiation (trimodality therapy).", "No neoadjuvant chemotherapy and pT3–4 or N+: offer adjuvant cisplatin-based chemotherapy.", "Surveillance imaging and labs after treatment."],
    reference: "Chang SS et al. J Urol 2017;198(3):552-559 (amended 2020)"
  },
  {
    id: "mekhail-motzer", number: 34, name: "Mekhail Extension of the Motzer Score", purpose: "Survival in metastatic RCC", kind: "score",
    keywords: ["mekhail", "motzer", "cleveland clinic", "metastatic rcc", "renal cell carcinoma", "survival"],
    fields: [chk("ldh", "LDH > 1.5 × upper limit of normal"), chk("hb", "Haemoglobin < lower limit of normal"), chk("ca", "Corrected calcium > 10 mg/dL"), chk("time", "< 1 year from diagnosis to treatment"), chk("rt", "Prior radiotherapy"), chk("sites", "≥ 2 sites of metastasis")],
    compute: tally([[1, "Favourable risk: median OS about 28 months.", "ok"], [2, "Intermediate risk: median OS about 14 months.", "warn"], [6, "Poor risk: median OS about 7 months.", "danger"]]),
    reference: "Mekhail TM et al. J Clin Oncol 2005;23(4):832-841"
  },
  {
    id: "eau-mibc-metastatic", number: 35, name: "Muscle-Invasive and Metastatic Bladder Cancer", purpose: "EAU guideline", kind: "score",
    keywords: ["bladder cancer", "muscle-invasive", "metastatic", "eau", "cystectomy", "avelumab", "enfortumab", "nivolumab", "guideline"],
    summary: ["Staging: CT chest / abdomen / pelvis (or MRI); bladder MRI (VI-RADS) optional.", "Non-metastatic (cT2–T4a N0 M0): cisplatin-based neoadjuvant chemotherapy if eligible, then radical cystectomy with extended lymphadenectomy; trimodality therapy for selected bladder-preservation candidates.", "Adjuvant: cisplatin chemotherapy for pT3–4 / pN+ without neoadjuvant therapy; adjuvant nivolumab for selected high-risk patients (CheckMate 274).", "Metastatic first line: gemcitabine-cisplatin or ddMVAC; carboplatin-gemcitabine if cisplatin-ineligible; then avelumab maintenance if no progression. Platinum-ineligible and PD-L1 positive: atezolizumab or pembrolizumab.", "Later lines: pembrolizumab after platinum; enfortumab vedotin; erdafitinib if FGFR3 alteration. EAU 2024+ adds enfortumab vedotin + pembrolizumab as preferred first line."],
    reference: "Witjes JA et al. EAU Guidelines on Muscle-invasive and Metastatic Bladder Cancer, 2023"
  }
];

/** Any ticked criterion means positive (imaging / screening indicated). */
const anyOf = (posValue: string, pos: string, negValue: string, neg: string) => (v: Values): ToolResult =>
  v.total() > 0 ? { value: posValue, detail: pos, tone: "danger" } : { value: negValue, detail: neg, tone: "ok" };
const VILLALTA: [string, string][] = [["pain", "Symptom: pain"], ["cramp", "Symptom: cramps"], ["heavy", "Symptom: heaviness"], ["par", "Symptom: paraesthesia"], ["prur", "Symptom: pruritus"], ["oed", "Sign: pretibial oedema"], ["ind", "Sign: skin induration"], ["pig", "Sign: hyperpigmentation"], ["red", "Sign: redness"], ["ect", "Sign: venous ectasia"], ["calf", "Sign: pain on calf compression"]];
const SEV4: [string, number][] = [["None", 0], ["Mild", 1], ["Moderate", 2], ["Severe", 3]];
const ASPECTS_REGIONS: [string, string][] = [["c", "C: caudate"], ["l", "L: lentiform nucleus"], ["ic", "IC: internal capsule"], ["i", "I: insular ribbon"], ["m1", "M1: anterior MCA cortex"], ["m2", "M2: MCA cortex lateral to insula"], ["m3", "M3: posterior MCA cortex"], ["m4", "M4: anterior MCA cortex, supraganglionic"], ["m5", "M5: lateral MCA cortex, supraganglionic"], ["m6", "M6: posterior MCA cortex, supraganglionic"]];
const ICH_MORT = ["0%", "13%", "26%", "72%", "97%", "100%", "about 100% (none in cohort)"];
const ASCOD_GRADES = (c: string, g1: string, g2: string, g3: string, g0: string, g9: string): [string, number][] => [[`${c}1: ${g1}`, 1], [`${c}2: ${g2}`, 2], [`${c}3: ${g3}`, 3], [`${c}0: ${g0}`, 0], [`${c}9: ${g9}`, 9]];
const CHIP_MAJOR: [string, string][] = [["ped", "Pedestrian or cyclist versus vehicle"], ["ej", "Ejected from vehicle"], ["vom", "Vomiting"], ["pta4", "Post-traumatic amnesia ≥ 4 h"], ["skull", "Clinical signs of skull fracture"], ["gcs", "GCS < 15"], ["det2", "GCS deterioration ≥ 2 points at 1 h"], ["anti", "Anticoagulant use"], ["seiz", "Post-traumatic seizure"], ["age60", "Age ≥ 60"]];
const CHIP_MINOR: [string, string][] = [["fall", "Fall from any elevation"], ["pam", "Persistent anterograde amnesia"], ["pta2", "Post-traumatic amnesia 2 to < 4 h"], ["cont", "Skull contusion"], ["neuro", "Neurological deficit"], ["loc", "Loss of consciousness"], ["det1", "GCS deterioration of 1 point at 1 h"], ["age40", "Age 40–60"]];
const FIGO: [string, string][] = [["IA", "One ovary (capsule intact) or tube; no surface tumour; negative washings"], ["IB", "Both ovaries or tubes; otherwise as IA"], ["IC1", "Surgical spill"], ["IC2", "Capsule ruptured before surgery or surface tumour"], ["IC3", "Malignant cells in ascites or washings"],
  ["IIA", "Extension / implants on uterus and/or tubes / ovaries"], ["IIB", "Extension to other pelvic intraperitoneal tissues"], ["IIIA1(i)", "Positive retroperitoneal nodes only, metastasis ≤ 10 mm"], ["IIIA1(ii)", "Positive retroperitoneal nodes only, metastasis > 10 mm"],
  ["IIIA2", "Microscopic extrapelvic peritoneal involvement ± nodes"], ["IIIB", "Macroscopic extrapelvic peritoneal metastasis ≤ 2 cm ± nodes"], ["IIIC", "Macroscopic extrapelvic peritoneal metastasis > 2 cm ± nodes (incl. liver / spleen capsule)"],
  ["IVA", "Pleural effusion with positive cytology"], ["IVB", "Parenchymal liver / spleen metastases, extra-abdominal organs, inguinal or extra-abdominal nodes"]];
const msLogic = (v: Values, year: 2010 | 2017): ToolResult | null => {
  const pres = v.s("pres");
  if (Number.isNaN(pres)) return null;
  if (pres === 1) {
    const n = ["brain", "cord", "csf"].filter((k) => v.c(k)).length;
    return v.c("prog") && n >= 2 ? { value: "PPMS", detail: `Primary progressive MS (${year} criteria): 1 year of progression plus ${n} of 3 supporting findings.`, tone: "danger" } : { value: "Criteria not met", detail: "PPMS needs 1 year of progression plus ≥ 2 of: brain T2 lesion, ≥ 2 cord lesions, positive CSF.", tone: "warn" };
  }
  const a = v.s("att"), l = v.s("les");
  if (Number.isNaN(a) || Number.isNaN(l)) return null;
  const dis = v.c("dis"), dit = v.c("dit");
  const met = { value: "MS diagnosed", detail: `Meets the ${year} McDonald criteria, provided no better explanation exists.`, tone: "danger" as Tone };
  const need = (what: string) => ({ value: year === 2010 ? "Possible MS" : "Not met", detail: `Additional data needed: ${what}.`, tone: "warn" as Tone });
  if (a === 2) return l === 2 || v.c("prior") ? met : dis ? met : need("DIS (MRI) or a further attack at another site");
  if (l === 2) return dit ? met : need(year === 2017 ? "DIT (MRI or CSF oligoclonal bands) or a second attack" : "DIT (MRI) or a second attack");
  return dis && dit ? met : need([!dis && "DIS", !dit && "DIT"].filter(Boolean).join(" and "));
};
const msFields = (year: 2010 | 2017): Field[] => [sel("pres", "Presentation", [["Attacks (relapsing onset)", 0], ["Insidious progression (PPMS)", 1]]), sel("att", "Clinical attacks", [["1", 1], ["≥ 2", 2]]), sel("les", "Lesions with objective clinical evidence", [["1", 1], ["≥ 2", 2]]),
  chk("prior", "Reasonable historical evidence of a prior attack", 0), chk("dis", year === 2017 ? "DIS: ≥ 1 T2 lesion in ≥ 2 of periventricular, cortical/juxtacortical, infratentorial, cord (or attack at another site)" : "DIS on MRI: ≥ 1 T2 lesion in ≥ 2 of periventricular, juxtacortical, infratentorial, cord", 0),
  chk("dit", year === 2017 ? "DIT: new T2/enhancing lesion on follow-up, simultaneous enhancing and non-enhancing lesions, new attack, or CSF oligoclonal bands" : "DIT on MRI: new T2/enhancing lesion on follow-up, or simultaneous enhancing and non-enhancing lesions", 0),
  chk("prog", "PPMS: 1 year of disease progression", 0), chk("brain", "PPMS: ≥ 1 T2 brain lesion (periventricular, juxtacortical / cortical, infratentorial)", 0), chk("cord", "PPMS: ≥ 2 T2 spinal cord lesions", 0), chk("csf", "PPMS: positive CSF (oligoclonal bands" + (year === 2010 ? " or raised IgG index)" : ")"), 0)];

const radiology: Omit<Tool, "specialty">[] = [
  reuse(rehab, "cockcroft-gault", "rad-cockcroft-gault", 1),
  {
    id: "mdrd-gfr", number: 2, name: "MDRD GFR Equation", purpose: "Estimates GFR in CKD", kind: "calculator",
    keywords: ["mdrd", "gfr", "egfr", "ckd", "kidney function", "creatinine", "kdigo", "contrast"],
    fields: [sex, num("age", "Age", "years"), num("cr", "Creatinine (IDMS-standardised)", "mg/dL"), chk("black", "Black race (optional)", 0)],
    compute: (v) => {
      const age = v.n("age"), cr = v.n("cr"), s = v.s("sex");
      if (!ok(age, cr) || Number.isNaN(s)) return null;
      const e = Math.round(175 * cr ** -1.154 * age ** -0.203 * (s === 0 ? 0.742 : 1) * (v.c("black") ? 1.212 : 1));
      const g = e >= 90 ? "G1 (≥ 90)" : e >= 60 ? "G2 (60–89)" : e >= 45 ? "G3a (45–59)" : e >= 30 ? "G3b (30–44)" : e >= 15 ? "G4 (15–29)" : "G5 (< 15)";
      return { value: `${e} mL/min/1.73 m²`, detail: `KDIGO stage ${g}.`, tone: e >= 60 ? "ok" : e >= 30 ? "warn" : "danger" };
    },
    reference: "Levey AS et al. Ann Intern Med 1999;130(6):461-470; Levey AS et al. Ann Intern Med 2006;145(4):247-254"
  },
  {
    id: "ich-score", number: 3, name: "Intracerebral Hemorrhage (ICH) Score", purpose: "ICH mortality from age and CT", kind: "score",
    keywords: ["ich score", "intracerebral haemorrhage", "intracerebral hemorrhage", "stroke", "mortality", "hemphill", "gcs"],
    fields: [sel("gcs", "GCS", [["13–15", 0], ["5–12", 1], ["3–4", 2]]), chk("age", "Age ≥ 80"), chk("vol", "ICH volume ≥ 30 mL"), chk("ivh", "Intraventricular haemorrhage"), chk("inf", "Infratentorial origin")],
    compute: (v) => {
      if (Number.isNaN(v.s("gcs"))) return null;
      const s = v.total();
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `30-day mortality ${ICH_MORT[s]}. Do not use alone to limit care.`, tone: s <= 1 ? "ok" : s <= 2 ? "warn" : "danger" };
    },
    reference: "Hemphill JC 3rd et al. Stroke 2001;32(4):891-897"
  },
  {
    id: "oakland", number: 4, name: "Oakland Score for Safe Discharge After Lower GI Bleed", purpose: "Safe discharge in lower GI bleed", kind: "score",
    keywords: ["oakland", "lower gi bleed", "lgib", "rectal bleeding", "safe discharge", "haemoglobin"],
    fields: [sel("age", "Age", [["< 40", 0], ["40–69", 1], ["≥ 70", 2]]), sel("sex", "Sex", [["Female", 0], ["Male", 1]]), sel("prev", "Previous LGIB admission", [["No", 0], ["Yes", 1]]), sel("dre", "Digital rectal exam", [["No blood", 0], ["Blood", 1]]),
      sel("hr", "Heart rate", [["< 70", 0], ["70–89", 1], ["90–109", 2], ["≥ 110", 3]]), sel("sbp", "Systolic BP", [["50–89", 5], ["90–119", 4], ["120–129", 3], ["130–159", 2], ["≥ 160", 0]]),
      sel("hb", "Haemoglobin (g/dL)", [["3.6–6.9", 22], ["7.0–8.9", 17], ["9.0–10.9", 13], ["11.0–12.9", 8], ["13.0–15.9", 4], ["≥ 16.0", 0]])],
    compute: points([[8, "About 95% probability of safe discharge: outpatient management can be considered.", "ok"], [35, "Higher risk of adverse outcome (rebleed, transfusion, intervention, readmission, death): consider admission.", "danger"]]),
    reference: "Oakland K et al. Lancet Gastroenterol Hepatol 2017;2(9):635-643"
  },
  {
    id: "mehran", number: 5, name: "Mehran Score for Post-PCI Contrast Nephropathy", purpose: "Contrast nephropathy risk after PCI", kind: "score",
    keywords: ["mehran", "contrast nephropathy", "cin", "contrast-induced", "pci", "angiography", "aki"],
    fields: [chk("hyp", "Hypotension (SBP < 80 for ≥ 1 h needing inotropes or IABP)", 5), chk("iabp", "Intra-aortic balloon pump", 5), chk("chf", "CHF (NYHA III/IV and/or history of pulmonary oedema)", 5), chk("age", "Age > 75", 4),
      chk("an", "Anaemia (Hct < 39% men, < 36% women)", 3), chk("dm", "Diabetes", 3), num("cv", "Contrast volume", "mL"), sel("egfr", "eGFR (mL/min/1.73 m²)", [["≥ 60", 0], ["40–< 60", 2], ["20–< 40", 4], ["< 20", 6]])],
    compute: (v) => {
      if (Number.isNaN(v.s("egfr"))) return null;
      const cv = v.n("cv"), s = v.total() + (Number.isFinite(cv) && cv > 0 ? Math.floor(cv / 100) : 0);
      const b = s <= 5 ? ["Low risk", "CIN 7.5%, dialysis 0.04%", "ok"] : s <= 10 ? ["Moderate risk", "CIN 14.0%, dialysis 0.12%", "warn"] : s <= 15 ? ["High risk", "CIN 26.1%, dialysis 1.09%", "danger"] : ["Very high risk", "CIN 57.3%, dialysis 12.6%", "danger"];
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `${b[0]}: ${b[1]}.`, tone: b[2] as Tone };
    },
    reference: "Mehran R et al. J Am Coll Cardiol 2004;44(7):1393-1399"
  },
  {
    id: "mayo-spn", number: 6, name: "Solitary Pulmonary Nodule (SPN) Malignancy Risk Score (Mayo Clinic Model)", purpose: "Malignancy risk of a solitary lung nodule", kind: "calculator",
    keywords: ["solitary pulmonary nodule", "spn", "mayo", "lung nodule", "malignancy", "pet", "herder", "swensen"],
    fields: [num("age", "Age", "years"), num("d", "Nodule diameter (4–30)", "mm"), chk("smk", "Current or former smoker", 0), chk("ca", "Extrathoracic cancer diagnosed ≥ 5 years ago", 0), chk("up", "Upper lobe", 0), chk("spic", "Spiculation", 0),
      sel("pet", "FDG-PET, optional", [["Not done", -1], ["No uptake", 0], ["Faint", 2.322], ["Moderate", 4.617], ["Intense", 4.771]])],
    compute: (v) => {
      const age = v.n("age"), d = v.n("d");
      if (!ok(age, d)) return null;
      const x = -6.8272 + 0.0391 * age + 0.1274 * d + 0.7917 * +v.c("smk") + 1.3388 * +v.c("ca") + 0.7838 * +v.c("up") + 1.0407 * +v.c("spic");
      let p = 1 / (1 + Math.exp(-x));
      const pet = v.s("pet"), withPet = Number.isFinite(pet) && pet >= 0;
      if (withPet) p = 1 / (1 + Math.exp(-(-4.739 + 3.691 * p + pet)));
      const pc = r(p * 100, 1);
      return { value: `${pc}% malignancy`, detail: `${withPet ? "Post-PET (Herder)" : "Pre-PET (Mayo)"} probability. ${pc < 2 ? "< 2%: watchful waiting with CT follow-up" : pc <= 70 ? "2–70%: biopsy or further testing" : "> 70%: surgical resection"}.${d < 4 || d > 30 ? " Diameter outside the validated 4–30 mm." : ""}`, tone: pc < 2 ? "ok" : pc <= 70 ? "warn" : "danger" };
    },
    reference: "Swensen SJ et al. Arch Intern Med 1997;157(8):849-855; Herder GJ et al. Chest 2005;128(4):2490-2496"
  },
  {
    id: "nexus-head-ct", number: 8, name: "NEXUS Head CT Instrument", purpose: "Need for head CT after blunt injury", kind: "score",
    keywords: ["nexus", "nexus ii", "head ct", "head injury", "blunt trauma", "intracranial injury", "adult"],
    fields: [chk("age", "Age ≥ 65"), chk("skull", "Significant skull fracture signs"), chk("scalp", "Scalp haematoma (calvarial)"), chk("neuro", "Neurological deficit"), chk("alert", "Altered alertness (GCS ≤ 14, slow, somnolent, disoriented, poor recall)"), chk("beh", "Abnormal behaviour"), chk("coag", "Coagulopathy (inherited, anticoagulant / antiplatelet, liver failure)"), chk("vom", "Persistent vomiting (> 1 episode)")],
    compute: anyOf("CT indicated", "At least one criterion present: head CT indicated.", "Low risk", "No criteria: low risk of significant intracranial injury; CT can be avoided, observe with return precautions."),
    reference: "Mower WR et al. J Trauma 2005;59(4):954-959"
  },
  {
    id: "radiation-bed", number: 9, name: "Radiation Biologically Effective Dose (BED) Calculator", purpose: "Calculates BED and EQD2", kind: "calculator",
    keywords: ["bed", "biologically effective dose", "eqd2", "radiotherapy", "fractionation", "alpha/beta", "linear-quadratic", "sbrt"],
    fields: [num("d", "Dose per fraction", "Gy"), num("n", "Number of fractions"), num("ab", "α/β ratio (default 10)", "Gy")],
    compute: (v) => {
      const d = v.n("d"), n = v.n("n");
      if (!ok(d, n)) return null;
      const ab = dflt(v.n("ab"), 10), D = n * d, bed = r(D * (1 + d / ab), 1), eqd2 = r(D * (d + ab) / (2 + ab), 1);
      return { value: `BED ${bed} Gy${ab} · EQD2 ${eqd2} Gy`, detail: `Total dose ${r(D, 1)} Gy in ${n} fractions, α/β ${ab}.${d > 8 ? " Linear-quadratic model less reliable above about 8–10 Gy per fraction." : ""}`, tone: "info" };
    },
    reference: "Fowler JF. Br J Radiol 1989;62(740):679-694; Fowler JF. Br J Radiol 2010;83(991):554-568"
  },
  reuse(rehab, "sins", "rad-sins", 10),
  {
    id: "abc-2", number: 11, name: "ABC/2 Formula for Intracerebral Hemorrhage Volume", purpose: "ICH volume from CT measurements", kind: "calculator",
    keywords: ["abc/2", "abc2", "ich volume", "intracerebral haemorrhage", "haematoma volume", "ct", "kothari"],
    fields: [num("a", "A: largest diameter", "cm"), num("b", "B: perpendicular diameter", "cm"), num("t", "Slice thickness", "mm"), num("s", "Weighted slice count (≥ 75% = 1, 25–75% = 0.5)"), sel("shape", "Shape", [["Round / ellipsoid (÷ 2)", 2], ["Irregular, separated or multinodular (÷ 3)", 3]])],
    compute: (v) => {
      const a = v.n("a"), b = v.n("b"), t = v.n("t"), s = v.n("s"), sh = v.s("shape");
      if (!ok(a, b, t, s) || Number.isNaN(sh)) return null;
      const vol = r((a * b * s * (t / 10)) / sh, 1);
      return { value: `${vol} mL`, detail: vol >= 60 ? "> 60 mL: FUNC 0 points; very high mortality with GCS ≤ 8." : vol >= 30 ? "≥ 30 mL: +1 on the ICH score; FUNC 30–60 mL band." : "< 30 mL.", tone: vol >= 60 ? "danger" : vol >= 30 ? "warn" : "ok" };
    },
    reference: "Kothari RU et al. Stroke 1996;27(8):1304-1305; Huttner HB et al. Stroke 2006;37:404-408"
  },
  {
    id: "aspects", number: 12, name: "Alberta Stroke Program Early CT Score (ASPECTS)", purpose: "MCA stroke extent on CT", kind: "score",
    keywords: ["aspects", "alberta stroke", "mca stroke", "early ischaemic change", "thrombectomy", "ct", "stroke"],
    fields: ASPECTS_REGIONS.map(([k, l]) => chk(k, `Early ischaemic change: ${l}`)),
    compute: (v) => {
      const s = 10 - v.total();
      return { value: `ASPECTS ${s}`, detail: s === 10 ? "Normal CT." : s >= 8 ? "≥ 8: smaller core." : s >= 6 ? "6–7: ≤ 7 linked to poor outcome and higher sICH risk; ≥ 6 is a common thrombectomy threshold." : "≤ 5: large core; poor outcome and higher sICH risk (some trials now treat 3–5).", tone: s >= 8 ? "ok" : s >= 6 ? "warn" : "danger" };
    },
    reference: "Barber PA et al. Lancet 2000;355(9216):1670-1674"
  },
  {
    id: "villalta", number: 14, name: "Villalta Score for Post-thrombotic Syndrome (PTS)", purpose: "Grades post-thrombotic syndrome", kind: "score",
    keywords: ["villalta", "post-thrombotic syndrome", "pts", "dvt", "deep vein thrombosis", "venous ulcer"],
    fields: [...VILLALTA.map(([k, l]) => sel(k, l, SEV4)), chk("ulcer", "Venous ulcer present", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total();
      if (v.c("ulcer") || s >= 15) return { value: `${s} points`, detail: `Severe PTS${v.c("ulcer") ? " (venous ulcer)" : ""}.`, tone: "danger" };
      return band(s, [[4, "No PTS.", "ok"], [9, "Mild PTS.", "warn"], [14, "Moderate PTS.", "warn"]]);
    },
    reference: "Villalta S et al. Haemostasis 1994;24(suppl 1):158a; Kahn SR et al. J Thromb Haemost 2009;7:879-883"
  },
  {
    id: "denver-bcvi", number: 15, name: "Modified Denver Criteria for Blunt Cerebrovascular Injury (BCVI)", purpose: "Who needs BCVI screening after blunt trauma", kind: "score",
    keywords: ["denver", "bcvi", "blunt cerebrovascular injury", "carotid", "vertebral artery", "cta", "trauma"],
    fields: [chk("lefort", "Le Fort II or III fracture"), chk("bsf", "Basilar skull fracture with carotid canal involvement"), chk("dai", "Diffuse axonal injury with GCS < 6"), chk("cs", "C-spine subluxation, fracture into the transverse foramen, or C1–C3 fracture"), chk("hang", "Near-hanging with anoxic brain injury"),
      chk("sx", "Signs / symptoms: arterial bleeding, bruit < 50 y, expanding neck haematoma, focal deficit, neuro exam not explained by CT, or stroke on imaging")],
    compute: (v) => v.c("sx") ? { value: "Positive: urgent CTA", detail: "Signs or symptoms of BCVI: urgent CT angiography of the neck; consider 4-vessel angiography.", tone: "danger" }
      : anyOf("Positive: screen", "Screen for BCVI with CT angiography of the neck.", "Negative", "Screening not mandated, but criteria are not 100% sensitive; image if mechanism or neuro exam is concerning.")(v),
    reference: "Cothren CC et al. Arch Surg 2004;139(5):540-546"
  },
  {
    id: "fast-ed", number: 16, name: "Field Assessment Stroke Triage for Emergency Destination (FAST-ED)", purpose: "Prehospital detection of large vessel occlusion", kind: "score",
    keywords: ["fast-ed", "large vessel occlusion", "lvo", "stroke triage", "prehospital", "thrombectomy", "ems"],
    fields: [sel("f", "Facial palsy", [["Normal or minor", 0], ["Partial or complete", 1]]), sel("a", "Arm weakness", [["No drift", 0], ["Drift or some effort against gravity", 1], ["No effort against gravity or no movement", 2]]),
      sel("s", "Speech changes", [["Absent", 0], ["Mild to moderate", 1], ["Severe, global aphasia or mute", 2]]), sel("e", "Eye deviation", [["Absent", 0], ["Partial", 1], ["Forced", 2]]),
      sel("d", "Denial / neglect", [["Absent", 0], ["Extinction to bilateral stimulation in one modality", 1], ["Does not recognise own hand or orients to one side only", 2]])],
    compute: points([[3, "< 4: lower probability of LVO; nearest stroke centre. Posterior strokes can score low.", "ok"], [9, "≥ 4: high probability of large vessel occlusion; consider direct transport to a thrombectomy-capable centre.", "danger"]]),
    reference: "Lima FO et al. Stroke 2016;47(8):1997-2002"
  },
  reuse(tools, "catch", "rad-catch", 17),
  {
    id: "func-score", number: 18, name: "Functional Outcome in Patients With Primary Intracerebral Hemorrhage (FUNC) Score", purpose: "Functional independence after ICH", kind: "score",
    keywords: ["func", "intracerebral haemorrhage", "ich", "functional outcome", "functional independence", "stroke"],
    fields: [sel("vol", "ICH volume", [["< 30 mL", 4], ["30–60 mL", 2], ["> 60 mL", 0]]), sel("age", "Age", [["< 70", 2], ["70–79", 1], ["≥ 80", 0]]), sel("loc", "ICH location", [["Lobar", 2], ["Deep", 1], ["Infratentorial", 0]]),
      sel("gcs", "GCS", [["≥ 9", 2], ["≤ 8", 0]]), sel("cog", "Pre-ICH cognitive impairment", [["No", 1], ["Yes", 0]])],
    compute: points([[4, "0% functionally independent (GOS ≥ 4) at 90 days.", "danger"], [7, "13% functionally independent at 90 days.", "danger"], [8, "42% functionally independent at 90 days.", "warn"], [10, "66% functionally independent at 90 days.", "ok"], [11, "82% functionally independent at 90 days.", "ok"]]),
    reference: "Rost NS et al. Stroke 2008;39(8):2304-2309"
  },
  reuse(tools, "nexus-ii-peds", "rad-nexus-ii-peds", 19),
  {
    id: "ascod", number: 20, name: "ASCOD Algorithm for Ischemic Stroke", purpose: "Phenotypes ischaemic stroke of unclear cause", kind: "score",
    keywords: ["ascod", "ischaemic stroke", "ischemic stroke", "stroke phenotype", "cryptogenic", "atherosclerosis", "dissection", "cardioembolic"],
    fields: [sel("A", "A: atherosclerosis", ASCOD_GRADES("A", "50–99% ipsilateral stenosis, < 50% with thrombus, mobile arch thrombus, or occlusion with plaque", "30–50% stenosis or aortic plaque ≥ 4 mm", "< 30% stenosis, plaque < 4 mm, MI / PAD history", "Imaging negative", "Vascular imaging not done")),
      sel("S", "S: small-vessel disease", ASCOD_GRADES("S", "Matching lacune < 15 mm plus older lacunes, severe leukoaraiosis / microbleeds, or recent TIAs", "Single recent lacune, or lacunar syndrome without lesion", "Leukoaraiosis, microbleeds or old lacunes only", "Negative MRI, no lacunar syndrome", "MRI / CT not done")),
      sel("C", "C: cardiac pathology", ASCOD_GRADES("C", "High-risk source (AF, mechanical valve, recent MI, LV thrombus, EF < 35%, endocarditis…)", "PFO + ASA, PFO with DVT/PE, spontaneous echo contrast, multi-territory infarcts", "Isolated PFO, ASA, valve calcification, AF < 60 s", "Cardiac work-up negative", "Minimum work-up not done")),
      sel("O", "O: other causes", ASCOD_GRADES("O", "e.g. polycythaemia, APS, vasculitis, sickle cell, moyamoya", "Saccular aneurysm with suspected embolism; migraine with deficit > 60 min", "AVM, thrombocytosis < 800,000, cancer hypercoagulability", "Ruled out", "Cannot be excluded")),
      sel("D", "D: dissection", ASCOD_GRADES("D", "Dissection shown directly or indirectly", "Weak evidence (painful Horner, past dissection) or FMD of supplying artery", "Kinking, dolichoectasia, FMD elsewhere", "Ruled out", "Imaging not done (age < 60, no grade 1)"))],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const g = ["A", "S", "C", "O", "D"].map((k) => [k, v.s(k)] as const);
      const one = g.filter(([, x]) => x === 1).map(([k]) => k), nine = g.some(([, x]) => x === 9), two = g.some(([, x]) => x === 2);
      const detail = one.length > 1 ? `Multiple potential causes: ${one.join(", ")}.` : one.length === 1 ? `Potential cause: ${one[0]}.` : nine ? "Incomplete work-up (grade 9 present)." : two ? "No grade-1 cause; uncertain causal links (grade 2)." : "Cryptogenic: no grade 1 or 2 with complete work-up.";
      return { value: g.map(([k, x]) => `${k}${x}`).join(" "), detail: `${detail}${nine && one.length ? " Some work-up incomplete." : ""}`, tone: "info" };
    },
    reference: "Amarenco P et al. Cerebrovasc Dis 2013;36(1):1-5"
  },
  {
    id: "lent", number: 21, name: "LENT Prognostic Score for Malignant Pleural Effusion", purpose: "Survival in malignant pleural effusion", kind: "score",
    keywords: ["lent", "malignant pleural effusion", "pleural fluid ldh", "ecog", "nlr", "survival", "pleurodesis"],
    fields: [sel("l", "L: pleural fluid LDH", [["< 1500 U/L", 0], ["≥ 1500 U/L", 1]]), sel("e", "E: ECOG performance status", [["0", 0], ["1", 1], ["2", 2], ["3–4", 3]]), sel("n", "N: neutrophil-to-lymphocyte ratio", [["< 9", 0], ["≥ 9", 1]]),
      sel("t", "T: tumour type", [["Mesothelioma or haematological", 0], ["Breast, gynaecological or renal cell", 1], ["Lung or other", 2]])],
    compute: points([[1, "Low risk: median survival 319 days.", "ok"], [4, "Moderate risk: median survival 130 days.", "warn"], [7, "High risk: median survival 44 days; may favour indwelling pleural catheter or aspiration over pleurodesis.", "danger"]]),
    reference: "Clive AO et al. Thorax 2014;69(12):1098-1104"
  },
  {
    id: "mcdonald-2010", number: 22, name: "Revised McDonald Criteria for Multiple Sclerosis Diagnosis", purpose: "MS diagnosis using MRI", kind: "score",
    keywords: ["mcdonald 2010", "multiple sclerosis", "ms", "mri", "dissemination in space", "dissemination in time", "ppms", "cis"],
    fields: msFields(2010), compute: (v) => msLogic(v, 2010),
    reference: "Polman CH et al. Ann Neurol 2011;69(2):292-302"
  },
  {
    id: "chalice", number: 25, name: "CHALICE (Children's Head injury ALgorithm for the prediction of Important Clinical Events) Rule", purpose: "Serious outcomes in paediatric head trauma", kind: "score",
    keywords: ["chalice", "paediatric head injury", "pediatric head injury", "head ct", "children", "uk"],
    fields: [chk("loc", "History: witnessed LOC > 5 min"), chk("amn", "History: amnesia > 5 min"), chk("drow", "History: abnormal drowsiness"), chk("vom", "History: ≥ 3 discrete vomits"), chk("nai", "History: suspected non-accidental injury"), chk("seiz", "History: seizure (no epilepsy)"),
      chk("gcs", "Exam: GCS < 14 (< 15 if < 1 y)"), chk("pen", "Exam: suspected penetrating / depressed skull injury or tense fontanelle"), chk("bsf", "Exam: signs of basal skull fracture"), chk("focal", "Exam: focal neurological sign"), chk("bruise", "Exam: bruise, swelling or laceration > 5 cm if < 1 y"),
      chk("rta", "Mechanism: high-speed RTA (> 40 mph / 64 km/h)"), chk("fall", "Mechanism: fall > 3 m"), chk("proj", "Mechanism: high-speed projectile or object")],
    compute: anyOf("CT indicated", "At least one criterion present: CT head indicated.", "Low risk", "No criteria: low risk of intracranial pathology; observe or discharge with advice."),
    reference: "Dunning J et al. Arch Dis Child 2006;91(11):885-891"
  },
  {
    id: "brain-met-velocity", number: 26, name: "Brain Metastasis Velocity (BMV) Model", purpose: "Distant brain failure after SRS", kind: "calculator",
    keywords: ["bmv", "brain metastasis velocity", "srs", "stereotactic radiosurgery", "distant brain failure", "wbrt"],
    fields: [num("n", "New brain metastases since initial SRS"), num("y", "Time from initial SRS (18 months = 1.5)", "years")],
    compute: (v) => {
      const n = v.n("n"), y = v.n("y");
      if (!Number.isFinite(n) || n < 0 || !ok(y)) return null;
      const b = r(n / y, 1);
      return b < 4 ? { value: `${b} mets/year`, detail: "Low BMV: median OS 12.4 months; repeat SRS often appropriate.", tone: "ok" }
        : b <= 13 ? { value: `${b} mets/year`, detail: "Intermediate BMV: median OS 8.2 months.", tone: "warn" }
        : { value: `${b} mets/year`, detail: "High BMV: median OS 4.3 months; higher risk of salvage WBRT and neurologic death.", tone: "danger" };
    },
    reference: "Farris M et al. Int J Radiat Oncol Biol Phys 2017;98(1):131-141"
  },
  {
    id: "chip-rule", number: 27, name: "CHIP (CT in Head Injury Patients) Prediction Rule", purpose: "CT findings after minor head trauma", kind: "score",
    keywords: ["chip", "minor head injury", "head ct", "adult", "smits", "anticoagulant"],
    fields: [...CHIP_MAJOR.map(([k, l]) => chk(k, `Major: ${l}`)), ...CHIP_MINOR.map(([k, l]) => chk(k, `Minor: ${l}`))],
    compute: (v) => {
      const maj = CHIP_MAJOR.filter(([k]) => v.c(k)).length, min = CHIP_MINOR.filter(([k]) => v.c(k)).length;
      return maj >= 1 || min >= 2 ? { value: "CT indicated", detail: `${maj} major and ${min} minor criteria (CT if ≥ 1 major or ≥ 2 minor).`, tone: "danger" } : { value: "CT not indicated", detail: `${min} minor criterion${min === 1 ? "" : "a"}, no major.`, tone: "ok" };
    },
    reference: "Smits M et al. Ann Intern Med 2007;146(6):397-405"
  },
  {
    id: "figo-ovarian", number: 28, name: "FIGO Staging for Ovarian Cancer", purpose: "Stages ovarian, tubal and peritoneal cancer", kind: "score",
    keywords: ["figo", "ovarian cancer", "fallopian tube", "peritoneal cancer", "staging", "gynaecological oncology"],
    fields: [sel("st", "Extent of disease", FIGO.map(([s, l], i) => [`${s}: ${l}`, i]))],
    compute: (v) => {
      const i = v.s("st");
      if (Number.isNaN(i)) return null;
      const [s, l] = FIGO[i];
      return { value: `FIGO stage ${s}`, detail: `${l}. Record histological type and grade separately.`, tone: s.startsWith("IV") || s.startsWith("III") ? "danger" : s.startsWith("II") ? "warn" : "info" };
    },
    reference: "Prat J. Int J Gynaecol Obstet 2014;124(1):1-5"
  },
  reuse(urology, "fuhrman-grade", "rad-fuhrman-grade", 29),
  {
    id: "hat-score", number: 30, name: "HAT (Hemorrhage After Thrombolysis) Score for Predicting Post-tPA Hemorrhage", purpose: "Haemorrhage risk after tPA", kind: "score",
    keywords: ["hat score", "haemorrhage after thrombolysis", "tpa", "alteplase", "symptomatic ich", "stroke"],
    fields: [sel("dm", "Diabetes or baseline glucose > 200 mg/dL", [["No", 0], ["Yes", 1]]), sel("nih", "Pre-tPA NIHSS", [["< 15", 0], ["15–20", 1], ["> 20", 2]]), sel("ct", "Early CT hypodensity", [["None", 0], ["< 1/3 MCA territory", 1], ["≥ 1/3 MCA territory", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total();
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `Risk of symptomatic ICH after IV tPA about ${["2%", "5%", "10%", "15%"][s] ?? "44%"}.`, tone: s <= 1 ? "ok" : s <= 3 ? "warn" : "danger" };
    },
    reference: "Lou M et al. Neurology 2008;71(18):1417-1423"
  },
  {
    id: "mcdonald-2017", number: 31, name: "McDonald Criteria for Multiple Sclerosis", purpose: "Diagnoses multiple sclerosis", kind: "score",
    keywords: ["mcdonald 2017", "multiple sclerosis", "ms", "oligoclonal bands", "mri", "dissemination in space", "dissemination in time", "ppms"],
    fields: msFields(2017), compute: (v) => msLogic(v, 2017),
    reference: "Thompson AJ et al. Lancet Neurol 2018;17(2):162-173"
  },
  {
    id: "newsom", number: 32, name: "Newsom Score for Non-traumatic Chest Pain", purpose: "Rules out need for chest X-ray", kind: "score",
    keywords: ["newsom", "rothrock", "chest pain", "chest x-ray", "cxr", "rule out"],
    fields: [chk("age", "Age ≥ 60"), chk("chf", "History of CHF"), chk("smk", "Smoking history"), chk("hem", "Haemoptysis"), chk("tb", "History of tuberculosis"), chk("te", "History of thromboembolism"), chk("etoh", "Alcohol abuse (prior or current)"),
      chk("fev", "Fever ≥ 38.0 °C"), chk("spo2", "SpO2 < 90%"), chk("rr", "Respiratory rate > 24"), chk("dbs", "Diminished breath sounds"), chk("rales", "Rales")],
    compute: anyOf("Obtain chest X-ray", "At least one criterion present: not low risk.", "Low risk", "No criteria: chest X-ray can be omitted (sensitivity 92.9%, NPV 98.4%). Image if clinical suspicion is high."),
    reference: "Newsom C et al. Acad Emerg Med 2018;25(6):650-656; Rothrock SG et al. J Emerg Med 2002;23(2):117-124"
  },
  {
    id: "palchak", number: 33, name: "Palchak (UC Davis) Rule for Pediatric Head Trauma", purpose: "Low-risk children after head trauma", kind: "score",
    keywords: ["palchak", "uc davis", "paediatric head injury", "pediatric head trauma", "head ct", "children"],
    fields: [chk("ams", "Abnormal mental status"), chk("skull", "Clinical signs of skull fracture"), chk("vom", "History of vomiting"), chk("scalp", "Scalp haematoma (counts only if age ≤ 2 y)"), chk("head", "Headache")],
    compute: anyOf("Not low risk", "At least one criterion present: CT should be strongly considered.", "Low risk", "No criteria: consider observation instead of immediate CT, with caregiver education and follow-up."),
    reference: "Palchak MJ et al. Ann Emerg Med 2003;42(4):492-506"
  },
  {
    id: "rads-inhalation", number: 34, name: "RADS (Radiologist's Score) for Smoke Inhalation Injury", purpose: "Grades inhalation injury on CT", kind: "calculator",
    keywords: ["rads", "smoke inhalation", "inhalation injury", "burns", "chest ct", "ground-glass", "ards"],
    fields: [num("sum", "Sum of all quadrant scores over the slices read (each quadrant 0–3, 8 per slice)"), num("n", "Number of slices read"), chk("bronch", "Positive bronchoscopy", 0)],
    compute: (v) => {
      const s = v.n("sum"), n = v.n("n");
      if (!Number.isFinite(s) || s < 0 || !ok(n)) return null;
      const x = r(s / n, 1);
      if (x > 24) return { value: "Check inputs", detail: "Per-slice RADS cannot exceed 24.", tone: "warn" };
      const high = x > 8;
      return { value: `RADS ${x} per slice`, detail: high && v.c("bronch") ? "RADS > 8 with positive bronchoscopy: about 12.7-fold higher odds of pneumonia, ALI/ARDS or death." : high ? "RADS > 8: more severe parenchymal injury." : "RADS ≤ 8.", tone: high ? "danger" : "info" };
    },
    reference: "Oh JS et al. J Burn Care Res 2012;33(4):532-538"
  },
  {
    id: "wisconsin-facial-ct", number: 36, name: "Wisconsin Criteria", purpose: "Need for CT after maxillofacial injury", kind: "score",
    keywords: ["wisconsin", "facial ct", "maxillofacial", "facial fracture", "sitzman", "trauma"],
    fields: [chk("step", "Bony step-off or instability of the facial skeleton"), chk("peri", "Periorbital swelling or contusion"), chk("gcs", "GCS < 14"), chk("mal", "Malocclusion"), chk("tooth", "Tooth absence")],
    compute: anyOf("Obtain facial CT", "At least one criterion present: obtain maxillofacial CT.", "Negative", "No criteria: dedicated facial CT can usually be avoided; use clinical judgement."),
    reference: "Sitzman TJ et al. Plast Reconstr Surg 2011;127(3):1270-1278"
  }
];

const lvl = (key: string, label: string, levels: string[], values?: number[]) => sel(key, label, levels.map((l, i) => [l, values ? values[i] : i]));
const ABSENT3: [string, number][] = [["Absent", 0], ["Mild", 1], ["Moderate", 2], ["Severe", 3]];
const DASI: [string, string, number][] = [["self", "Take care of yourself (eating, dressing, bathing, toilet)", 2.75], ["walkin", "Walk indoors", 1.75], ["blocks", "Walk 1–2 blocks on level ground", 2.75], ["stairs", "Climb a flight of stairs or walk up a hill", 5.5], ["run", "Run a short distance", 8], ["light", "Light housework (dusting, washing dishes)", 2.7], ["mod", "Moderate housework (vacuuming, sweeping, carrying groceries)", 3.5], ["heavy", "Heavy housework (scrubbing floors, moving heavy furniture)", 8], ["yard", "Yardwork (raking, weeding, pushing a power mower)", 4.5], ["sex", "Sexual relations", 5.25], ["rec", "Moderate recreation (golf, bowling, dancing, doubles tennis)", 6], ["sport", "Strenuous sports (swimming, singles tennis, football, skiing)", 7.5]];
const ESAS: [string, string][] = [["pain", "Pain"], ["tired", "Tiredness"], ["drowsy", "Drowsiness"], ["nausea", "Nausea"], ["appetite", "Lack of appetite"], ["sob", "Shortness of breath"], ["dep", "Depression"], ["anx", "Anxiety"], ["well", "Wellbeing"]];
const ZERO_TEN: [string, number][] = Array.from({ length: 11 }, (_, i) => [String(i), i]);
const CFS7 = ["1 Very fit", "2 Well", "3 Well, with treated comorbid disease", "4 Apparently vulnerable", "5 Mildly frail (limited IADL dependence)", "6 Moderately frail (help with IADL and ADL)", "7 Severely frail (completely dependent for ADL, or terminally ill)"];
const CFS9 = ["1 Very fit", "2 Well", "3 Managing well", "4 Living with very mild frailty", "5 Mild frailty (help with higher-order IADLs)", "6 Moderate frailty (help outside, housekeeping, stairs, bathing)", "7 Severe frailty (dependent for personal care, stable)", "8 Very severe frailty (could not recover from minor illness)", "9 Terminally ill (life expectancy < 6 months)"];
const yesNo = (key: string, label: string) => sel(key, label, [["No", 0], ["Yes", 1]]);

const palliative: Omit<Tool, "specialty">[] = [
  reuse(tools, "steroid-conversion", "pal-steroid-conversion", 1),
  {
    id: "dasi", number: 2, name: "Duke Activity Status Index (DASI)", purpose: "Estimates functional capacity", kind: "score",
    keywords: ["dasi", "duke activity status index", "functional capacity", "mets", "vo2", "preoperative", "exercise tolerance"],
    fields: DASI.map(([k, l, p]) => chk(k, `Can you ${l[0].toLowerCase()}${l.slice(1)}?`, p)),
    compute: (v) => {
      const d = r(v.total(), 2), vo2 = r(0.43 * d + 9.6, 1), mets = r((0.43 * d + 9.6) / 3.5, 1);
      return { value: `DASI ${d} · ${mets} METs`, detail: `Estimated peak VO2 ${vo2} mL/kg/min.${mets < 4 ? " < 4 METs: poor functional capacity." : ""}`, tone: mets < 4 ? "warn" : "ok" };
    },
    reference: "Hlatky MA et al. Am J Cardiol 1989;64(10):651-654"
  },
  reuse(rehab, "curb-65", "pal-curb-65", 3),
  {
    id: "charlson", number: 4, name: "Charlson Comorbidity Index (CCI)", purpose: "10-year survival with comorbidities", kind: "score",
    keywords: ["charlson", "cci", "comorbidity", "10-year survival", "prognosis", "comorbidities"],
    fields: [sel("age", "Age", [["< 50", 0], ["50–59", 1], ["60–69", 2], ["70–79", 3], ["≥ 80", 4]]), chk("mi", "Myocardial infarction"), chk("chf", "Congestive heart failure"), chk("pvd", "Peripheral vascular disease (incl. aneurysm ≥ 6 cm)"), chk("cva", "CVA or TIA"), chk("dem", "Dementia"), chk("copd", "Chronic pulmonary disease"),
      chk("ctd", "Connective tissue disease"), chk("pud", "Peptic ulcer disease"), sel("liver", "Liver disease", [["None", 0], ["Mild (chronic hepatitis or cirrhosis without portal HTN)", 1], ["Moderate to severe (cirrhosis with portal HTN ± variceal bleed)", 3]]),
      sel("dm", "Diabetes", [["None or diet-controlled", 0], ["Uncomplicated", 1], ["End-organ damage", 2]]), chk("hemi", "Hemiplegia", 2), chk("ckd", "Moderate to severe CKD (Cr > 3, dialysis, transplant, uraemia)", 2),
      sel("tumour", "Solid tumour", [["None", 0], ["Localised", 2], ["Metastatic", 6]]), chk("leuk", "Leukaemia", 2), chk("lymph", "Lymphoma", 2), chk("aids", "AIDS", 6)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), surv = r(0.983 ** Math.exp(0.9 * s) * 100, 0);
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `Estimated 10-year survival ${surv}%.`, tone: surv >= 80 ? "ok" : surv >= 50 ? "warn" : "danger" };
    },
    reference: "Charlson ME et al. J Chronic Dis 1987;40(5):373-383"
  },
  {
    id: "anc", number: 5, name: "Absolute Neutrophil Count (ANC)", purpose: "Neutrophil count, e.g. for neutropenic fever", kind: "calculator",
    keywords: ["anc", "absolute neutrophil count", "neutropenia", "neutropenic fever", "febrile neutropenia", "bands", "wbc"],
    fields: [num("wbc", "WBC (e.g. 8.4, not 8400)", "×10³/µL"), num("seg", "Segmented neutrophils", "%"), num("bands", "Bands", "%")],
    compute: (v) => {
      const w = v.n("wbc"), s = v.n("seg"), b = Number.isFinite(v.n("bands")) ? v.n("bands") : 0;
      if (!ok(w) || !Number.isFinite(s) || s < 0) return null;
      const anc = Math.round(10 * w * (s + b));
      return anc > 7700 ? { value: `${fmt(anc)} cells/µL`, detail: "Neutrophilia (> 7,700).", tone: "warn" }
        : anc >= 1500 ? { value: `${fmt(anc)} cells/µL`, detail: "Normal (1,500–7,700).", tone: "ok" }
        : anc >= 1000 ? { value: `${fmt(anc)} cells/µL`, detail: "Mild neutropenia (1,000–1,500).", tone: "warn" }
        : anc >= 500 ? { value: `${fmt(anc)} cells/µL`, detail: "Moderate neutropenia (500–999).", tone: "danger" }
        : { value: `${fmt(anc)} cells/µL`, detail: "Severe neutropenia (< 500).", tone: "danger" };
    },
    reference: "Al-Gwaiz LA, Babay HH. Med Princ Pract 2007;16(5):344-347"
  },
  {
    id: "cows", number: 6, name: "COWS Score for Opiate Withdrawal", purpose: "Severity of opioid withdrawal", kind: "score",
    keywords: ["cows", "clinical opiate withdrawal scale", "opioid withdrawal", "buprenorphine", "induction", "addiction"],
    fields: [sel("pulse", "Resting pulse", [["≤ 80", 0], ["81–100", 1], ["101–120", 2], ["> 120", 4]]), sel("sweat", "Sweating (last 30 min)", [["None", 0], ["Subjective chills or flushing", 1], ["Flushed or moist face", 2], ["Beads of sweat on brow / face", 3], ["Sweat streaming off face", 4]]),
      sel("rest", "Restlessness", [["Sits still", 0], ["Difficulty sitting still, but can", 1], ["Frequent shifting or extraneous movements", 3], ["Unable to sit still > a few seconds", 5]]), sel("pupil", "Pupil size", [["Pinned or normal", 0], ["Possibly larger than normal", 1], ["Moderately dilated", 2], ["Only rim of iris visible", 5]]),
      sel("ache", "Bone or joint aches", [["None", 0], ["Mild diffuse discomfort", 1], ["Severe diffuse aching", 2], ["Rubbing joints / muscles, unable to sit still", 4]]), sel("nose", "Runny nose or tearing", [["None", 0], ["Nasal stuffiness or moist eyes", 1], ["Nose running or tearing", 2], ["Constant running or tears streaming", 4]]),
      sel("gi", "GI upset (last 30 min)", [["None", 0], ["Stomach cramps", 1], ["Nausea or loose stool", 2], ["Vomiting or diarrhoea", 3], ["Multiple episodes", 5]]), sel("tremor", "Tremor (outstretched hands)", [["None", 0], ["Felt, not seen", 1], ["Slight, observable", 2], ["Gross tremor or twitching", 4]]),
      sel("yawn", "Yawning", [["None", 0], ["Once or twice", 1], ["Three or more times", 2], ["Several times / minute", 4]]), sel("anx", "Anxiety or irritability", [["None", 0], ["Reports increasing", 1], ["Obviously irritable / anxious", 2], ["So anxious participation is difficult", 4]]),
      sel("goose", "Gooseflesh skin", [["Smooth", 0], ["Piloerection felt or hairs standing up", 3], ["Prominent piloerection", 5]])],
    compute: points([[4, "No active withdrawal (< 5).", "ok"], [12, "Mild withdrawal (5–12).", "warn"], [24, "Moderate withdrawal (13–24).", "warn"], [36, "Moderately severe withdrawal (25–36).", "danger"], [48, "Severe withdrawal (> 36).", "danger"]]),
    reference: "Wesson DR, Ling W. J Psychoactive Drugs 2003;35(2):253-259"
  },
  {
    id: "clinical-frailty", number: 7, name: "CSHA Clinical Frailty Scale (CFS)", purpose: "Frailty to predict survival", kind: "score",
    keywords: ["clinical frailty scale", "cfs", "csha", "rockwood", "frailty", "elderly", "ctas"],
    fields: [sel("scale", "Setting", [["ED patient with CTAS 1–2 (9-point CFS)", 1], ["ED patient with CTAS 3–5 (9-point CFS)", 2], ["No CTAS (original 7-point CSHA scale)", 0]]), lvl("c9", "9-point CFS level", CFS9, [1, 2, 3, 4, 5, 6, 7, 8, 9]), lvl("c7", "7-point CSHA level", CFS7, [1, 2, 3, 4, 5, 6, 7])],
    compute: (v) => {
      const sc = v.s("scale");
      if (Number.isNaN(sc)) return null;
      if (sc === 0) {
        const c = v.s("c7");
        if (Number.isNaN(c)) return null;
        const t = c <= 3 ? ["93% / 89%", "88% / 75%"] : c === 4 ? ["85% / 77%", "75% / 55%"] : c === 5 ? ["72% / 68%", "58% / 42%"] : ["66% / 60%", "50% / 38%"];
        return { value: `CFS ${c} (7-point)`, detail: `Avoiding institutional care / survival: ${t[0]} at 30 months, ${t[1]} at 70 months.`, tone: c <= 3 ? "ok" : c <= 5 ? "warn" : "danger" };
      }
      const c = v.s("c9");
      if (Number.isNaN(c)) return null;
      const g = c <= 4 ? 0 : c === 5 ? 1 : c === 6 ? 2 : 3;
      const t = (sc === 1 ? ["99% / 88%", "86% / 66%", "78% / 63%", "47% / 26%"] : ["95% / 84%", "92% / 77%", "90% / 73%", "68% / 47%"])[g];
      return { value: `CFS ${c} (9-point)`, detail: `Survival at 30 days / 6 months with CTAS ${sc === 1 ? "1–2" : "3–5"}: ${t}.`, tone: g === 0 ? "ok" : g <= 2 ? "warn" : "danger" };
    },
    reference: "Rockwood K et al. CMAJ 2005;173(5):489-495; Rockwood K, Theou O. Can Geriatr J 2020;23(3):210-215; Pulok MH et al. Age Ageing 2020;49(6):1071-1079"
  },
  reuse(rehab, "berg-balance", "pal-berg-balance", 8),
  {
    id: "ecog-ps", number: 9, name: "Eastern Cooperative Oncology Group (ECOG) Performance Status", purpose: "Tolerance of therapy in serious illness", kind: "score",
    keywords: ["ecog", "performance status", "zubrod", "who performance", "oncology", "chemotherapy"],
    fields: [lvl("g", "Performance status", ["0 Fully active, no restriction", "1 Restricted in strenuous activity, ambulatory, light work", "2 Ambulatory, self-care, no work; up > 50% of waking hours", "3 Limited self-care; > 50% of waking hours in bed or chair", "4 Completely disabled, no self-care, bedbound", "5 Dead"])],
    compute: (v) => {
      const g = v.s("g");
      if (Number.isNaN(g)) return null;
      return { value: `ECOG ${g}`, detail: `Approximate Karnofsky ${["90–100", "70–80", "50–60", "30–40", "10–20", "0"][g]}.${g <= 1 ? " Most trials require ECOG 0–1." : ""}`, tone: g <= 1 ? "ok" : g === 2 ? "warn" : "danger" };
    },
    reference: "Oken MM et al. Am J Clin Oncol 1982;5(6):649-655"
  },
  {
    id: "ipi-dlbcl", number: 11, name: "International Prognostic Index for Diffuse Large B-cell Lymphoma (IPI and R-IPI)", purpose: "Survival in DLBCL", kind: "score",
    keywords: ["ipi", "r-ipi", "dlbcl", "diffuse large b-cell lymphoma", "lymphoma", "r-chop", "survival"],
    fields: [chk("age", "Age > 60"), chk("stage", "Ann Arbor stage III or IV"), chk("ecog", "ECOG ≥ 2"), chk("ldh", "LDH > upper limit of normal"), chk("en", "> 1 extranodal site")],
    compute: (v) => {
      const s = v.total();
      const ripi = s === 0 ? "very good, 4-year OS 94% / PFS 94%" : s <= 2 ? "good, 4-year OS 79% / PFS 80%" : "poor, 4-year OS 55% / PFS 53%";
      const ipi = s <= 1 ? "low (82% / 85%)" : s === 2 ? "low-intermediate (81% / 80%)" : s === 3 ? "high-intermediate (49% / 57%)" : "high (59% / 51%)";
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `R-IPI ${ripi}. IPI ${ipi}.`, tone: s === 0 ? "ok" : s <= 2 ? "warn" : "danger" };
    },
    reference: "International NHL Prognostic Factors Project. N Engl J Med 1993;329(14):987-994; Sehn LH et al. Blood 2007;109(5):1857-1861"
  },
  {
    id: "karnofsky", number: 12, name: "Karnofsky Performance Status Scale", purpose: "Ability to tolerate chemotherapy", kind: "score",
    keywords: ["karnofsky", "kps", "performance status", "oncology", "functional status"],
    fields: [sel("k", "Karnofsky score", [["100 Normal, no complaints", 100], ["90 Normal activity, minor signs or symptoms", 90], ["80 Normal activity with effort", 80], ["70 Cares for self, unable to do normal activity or work", 70], ["60 Occasional assistance, cares for most needs", 60], ["50 Considerable assistance and frequent medical care", 50], ["40 Disabled, needs special care", 40], ["30 Severely disabled, hospital admission indicated", 30], ["20 Very sick, active supportive treatment", 20], ["10 Moribund", 10], ["0 Dead", 0]])],
    compute: (v) => {
      const k = v.s("k");
      if (Number.isNaN(k)) return null;
      const e = k >= 90 ? 0 : k >= 70 ? 1 : k >= 50 ? 2 : k >= 30 ? 3 : k >= 10 ? 4 : 5;
      return { value: `KPS ${k}`, detail: `${k >= 80 ? "Able to work, no special care" : k >= 50 ? "Unable to work, lives at home with varying help" : "Unable to care for self, needs institutional-level care"}. ECOG equivalent ${e}.`, tone: k >= 80 ? "ok" : k >= 50 ? "warn" : "danger" };
    },
    reference: "Karnofsky DA, Burchenal JH. Evaluation of Chemotherapeutic Agents. Columbia Univ Press; 1949:191-205"
  },
  reuse(rehab, "sins", "pal-sins", 13),
  {
    id: "west-haven", number: 14, name: "West Haven Criteria", purpose: "Stages hepatic encephalopathy", kind: "score",
    keywords: ["west haven", "hepatic encephalopathy", "cirrhosis", "asterixis", "liver failure"],
    fields: [lvl("g", "Clinical picture", ["0 Abnormal psychometric tests only (minimal HE)", "1 Impaired attention, computation or sleep; euphoria or anxiety; oriented", "2 Disoriented to time; inappropriate behaviour; asterixis; apathy", "3 Somnolence to semi-stupor; gross disorientation; responsive to stimuli", "4 Coma"])],
    compute: (v) => {
      const g = v.s("g");
      if (Number.isNaN(g)) return null;
      return { value: `Grade ${g}`, detail: g <= 1 ? "Covert hepatic encephalopathy." : g === 2 ? "Overt hepatic encephalopathy." : "Overt, severe: usually inpatient / ICU care and airway assessment.", tone: g <= 1 ? "warn" : "danger" };
    },
    reference: "Conn HO et al. Gastroenterology 1977;72(4):573-583; Vilstrup H et al. Hepatology 2014;60(2):715-735"
  },
  {
    id: "alc", number: 15, name: "Absolute Lymphocyte Count (ALC)", purpose: "Lymphocyte count; predicts CD4 count", kind: "calculator",
    keywords: ["alc", "absolute lymphocyte count", "cd4", "hiv", "lymphopenia", "wbc"],
    fields: [num("wbc", "WBC (e.g. 8.4, not 8400)", "×10³/µL"), num("lym", "Lymphocytes", "%")],
    compute: (v) => {
      const w = v.n("wbc"), l = v.n("lym");
      if (!ok(w) || !Number.isFinite(l) || l < 0) return null;
      const a = Math.round(w * 10 * l);
      return { value: `${fmt(a)} cells/mm³`, detail: a < 1000 ? "< 1,000: CD4 likely < 200 cells/mm³." : a <= 2000 ? "1,000–2,000: cannot predict CD4." : "> 2,000: CD4 likely > 200 cells/mm³.", tone: a < 1000 ? "danger" : a <= 2000 ? "info" : "ok" };
    },
    reference: "Shapiro NI et al. Ann Emerg Med 1998;32(3 Pt 1):323-328"
  },
  reuse(rehab, "go-far", "pal-go-far", 16),
  {
    id: "painad", number: 17, name: "Pain Assessment in Advanced Dementia Scale (PAINAD)", purpose: "Pain assessment in dementia", kind: "score",
    keywords: ["painad", "pain", "dementia", "nonverbal", "behavioural pain", "nursing home"],
    fields: [sel("br", "Breathing", [["Normal", 0], ["Occasional laboured breathing, short hyperventilation", 1], ["Noisy laboured, long hyperventilation, Cheyne-Stokes", 2]]), sel("voc", "Negative vocalisation", [["None", 0], ["Occasional moan / groan, low-level negative speech", 1], ["Repeated calling out, loud moaning, crying", 2]]),
      sel("face", "Facial expression", [["Smiling or inexpressive", 0], ["Sad, frightened, frown", 1], ["Grimacing", 2]]), sel("body", "Body language", [["Relaxed", 0], ["Tense, distressed pacing, fidgeting", 1], ["Rigid, fists clenched, knees up, pushing away, striking out", 2]]), sel("con", "Consolability", [["No need to console", 0], ["Distracted or reassured by voice / touch", 1], ["Unable to console, distract or reassure", 2]])],
    compute: points([[0, "No pain observed.", "ok"], [3, "Mild pain.", "warn"], [6, "Moderate pain.", "warn"], [10, "Severe pain.", "danger"]]),
    reference: "Warden V et al. J Am Med Dir Assoc 2003;4(1):9-15"
  },
  {
    id: "rdos", number: 18, name: "Respiratory Distress Observation Scale (RDOS)", purpose: "Respiratory distress in patients unable to self-report", kind: "score",
    keywords: ["rdos", "respiratory distress", "dyspnoea", "dyspnea", "end of life", "palliative", "nonverbal"],
    fields: [sel("hr", "Heart rate", [["< 90", 0], ["90–109", 1], ["≥ 110", 2]]), sel("rr", "Respiratory rate", [["≤ 18", 0], ["19–30", 1], ["> 30", 2]]), sel("rest", "Restlessness", [["None", 0], ["Occasional, slight", 1], ["Frequent", 2]]),
      sel("par", "Paradoxical breathing", [["None", 0], ["Present", 2]]), sel("acc", "Accessory muscle use", [["None", 0], ["Slight", 1], ["Pronounced", 2]]), sel("grunt", "Grunting at end-expiration", [["None", 0], ["Present", 2]]),
      sel("flare", "Nasal flaring", [["None", 0], ["Present", 2]]), sel("fear", "Look of fear", [["None", 0], ["Present", 2]])],
    compute: points([[2, "No respiratory distress.", "ok"], [3, "Mild distress.", "warn"], [6, "Moderate distress.", "warn"], [16, "Severe distress.", "danger"]]),
    reference: "Campbell ML et al. J Palliat Med 2010;13(3):285-290"
  },
  {
    id: "sokal", number: 19, name: "Sokal Index for Chronic Myelogenous Leukemia (CML)", purpose: "CML survival", kind: "calculator",
    keywords: ["sokal", "cml", "chronic myeloid leukaemia", "chronic myelogenous leukemia", "spleen", "blasts"],
    fields: [num("age", "Age", "years"), num("spl", "Spleen below costal margin", "cm"), num("plt", "Platelets", "×10⁹/L"), num("bl", "Peripheral blasts", "%")],
    compute: (v) => {
      const a = v.n("age"), s = v.n("spl"), p = v.n("plt"), b = v.n("bl");
      if (!ok(a, p) || ![s, b].every((x) => Number.isFinite(x) && x >= 0)) return null;
      const k = r(Math.exp(0.0116 * (a - 43.4) + 0.0345 * (s - 7.51) + 0.188 * ((p / 700) ** 2 - 0.563) + 0.0887 * (b - 2.1)), 2);
      return k < 0.8 ? { value: `${k.toFixed(2)}`, detail: "Low risk (< 0.8): 2-year survival about 90% (pre-imatinib era).", tone: "ok" }
        : k <= 1.2 ? { value: `${k.toFixed(2)}`, detail: "Intermediate risk (0.8–1.2): 2-year survival 65–90%.", tone: "warn" }
        : { value: `${k.toFixed(2)}`, detail: "High risk (> 1.2): 2-year survival about 65%.", tone: "danger" };
    },
    reference: "Sokal JE et al. Blood 1984;63(4):789-799"
  },
  {
    id: "scorten", number: 20, name: "Severity-of-Illness Score for Toxic Epidermal Necrolysis (SCORTEN)", purpose: "Mortality in SJS/TEN", kind: "score",
    keywords: ["scorten", "re-scorten", "toxic epidermal necrolysis", "ten", "sjs", "stevens-johnson", "mortality"],
    fields: [chk("age", "Age ≥ 40"), chk("hr", "Heart rate ≥ 120"), chk("ca", "Cancer or haematologic malignancy"), chk("bsa", "BSA detached ≥ 10%"), chk("urea", "Urea > 10 mmol/L (BUN > 28 mg/dL)"), chk("bic", "Bicarbonate < 20 mmol/L"), chk("glu", "Glucose > 14 mmol/L (> 252 mg/dL)"),
      num("rdw", "RDW, optional (Re-SCORTEN)", "%"), num("hb", "Haemoglobin, optional (Re-SCORTEN)", "g/dL")],
    compute: (v) => {
      const s = v.total(), m = ["3.2%", "3.2%", "12.1%", "35.3%", "58.3%"][s] ?? "90%";
      let detail = `Predicted mortality about ${m}.`;
      const rdw = v.n("rdw"), hb = v.n("hb");
      if (ok(rdw, hb)) { const re = s + (rdw / hb >= 1.19 ? 2 : 0); detail += ` Re-SCORTEN ${re}: about ${["1.9%", "4.3%", "8.7%", "14%", "23%", "35.3%", "54.5%", "73.2%"][re] ?? "86.1%"}.`; }
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail, tone: s <= 1 ? "ok" : s <= 2 ? "warn" : "danger" };
    },
    reference: "Bastuji-Garin S et al. J Invest Dermatol 2000;115(2):149-153"
  },
  reuse(rehab, "katz-adl", "pal-katz-adl", 21),
  {
    id: "esas-r", number: 22, name: "Edmonton Symptom Assessment System-revised (ESAS-r)", purpose: "Symptom burden in palliative care", kind: "score",
    keywords: ["esas", "esas-r", "edmonton symptom assessment", "symptom burden", "palliative", "pain", "fatigue"],
    fields: ESAS.map(([k, l]) => sel(k, `${l} (0 none – 10 worst)`, ZERO_TEN)),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), phys = ["pain", "tired", "drowsy", "nausea", "appetite", "sob"].reduce((a, k) => a + v.s(k), 0), emo = v.s("dep") + v.s("anx");
      const severe = ESAS.filter(([k]) => v.s(k) >= 7).map(([, l]) => l.toLowerCase());
      return { value: `${s}/90`, detail: `Physical ${phys}/60, emotional ${emo}/20.${severe.length ? ` Severe (7–10): ${severe.join(", ")}.` : ""} Track the trend over time.`, tone: severe.length ? "danger" : s > 30 ? "warn" : "info" };
    },
    reference: "Watanabe SM et al. J Pain Symptom Manage 2011;41(2):456-468; Bruera E et al. J Palliat Care 1991;7(2):6-9"
  },
  {
    id: "pmr-acr-eular", number: 23, name: "ACR/EULAR Classification Criteria for Polymyalgia Rheumatica (PMR)", purpose: "Classifies polymyalgia rheumatica", kind: "score",
    keywords: ["polymyalgia rheumatica", "pmr", "acr", "eular", "shoulder pain", "hip pain", "esr", "crp"],
    fields: [chk("entry", "Entry: age ≥ 50, new bilateral shoulder aching, and abnormal CRP and/or ESR", 0), chk("stiff", "Morning stiffness > 45 min", 2), chk("hip", "Hip pain or limited hip range of motion", 1), chk("rf", "RF and ACPA both absent", 2), chk("other", "Absence of other joint pain", 1),
      chk("us", "Ultrasound done", 0), chk("us1", "US: ≥ 1 shoulder (subdeltoid bursitis, biceps tenosynovitis or glenohumeral synovitis) and ≥ 1 hip (synovitis or trochanteric bursitis)", 1), chk("us2", "US: both shoulders with subdeltoid bursitis, biceps tenosynovitis or glenohumeral synovitis", 1)],
    compute: (v) => {
      if (!v.c("entry")) return { value: "Not classifiable", detail: "Entry criteria not met.", tone: "info" };
      const us = v.c("us"), s = v.total() - (us ? 0 : (v.c("us1") ? 1 : 0) + (v.c("us2") ? 1 : 0)), cut = us ? 5 : 4;
      return s >= cut ? { value: `${s} points`, detail: `Classified as PMR (≥ ${cut}${us ? " of 8, with ultrasound" : " of 6, without ultrasound"}).`, tone: "danger" } : { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `Does not meet classification (< ${cut}).`, tone: "ok" };
    },
    reference: "Dasgupta B et al. Ann Rheum Dis 2012;71(4):484-492"
  },
  {
    id: "gap-ipf", number: 24, name: "GAP Index for Idiopathic Pulmonary Fibrosis (IPF) Mortality", purpose: "1-3 year mortality in IPF", kind: "score",
    keywords: ["gap index", "ipf", "idiopathic pulmonary fibrosis", "mortality", "fvc", "dlco", "interstitial lung disease"],
    fields: [sel("sex", "Sex", [["Female", 0], ["Male", 1]]), sel("age", "Age", [["≤ 60", 0], ["61–65", 1], ["> 65", 2]]), sel("fvc", "FVC % predicted", [["> 75", 0], ["50–75", 1], ["< 50", 2]]), sel("dlco", "DLCO % predicted", [["> 55", 0], ["36–55", 1], ["≤ 35", 2], ["Unable to perform", 3]])],
    compute: points([[3, "Stage I: mortality 5.6% / 10.9% / 16.3% at 1 / 2 / 3 years.", "ok"], [5, "Stage II: mortality 16.2% / 29.9% / 42.1% at 1 / 2 / 3 years.", "warn"], [8, "Stage III: mortality 39.2% / 62.1% / 76.8% at 1 / 2 / 3 years.", "danger"]]),
    reference: "Ley B et al. Ann Intern Med 2012;156(10):684-691"
  },
  {
    id: "abbey-pain", number: 25, name: "Abbey Pain Scale for Dementia Patients", purpose: "Pain in advanced dementia", kind: "score",
    keywords: ["abbey", "pain scale", "dementia", "nonverbal", "aged care"],
    fields: [sel("voc", "Vocalisation (whimpering, groaning, crying)", ABSENT3), sel("face", "Facial expression (tense, frowning, grimacing, frightened)", ABSENT3), sel("body", "Change in body language (fidgeting, rocking, guarding, withdrawn)", ABSENT3),
      sel("beh", "Behavioural change (more confused, refusing to eat)", ABSENT3), sel("phys", "Physiological change (temperature, pulse, BP, sweating, flushing, pallor)", ABSENT3), sel("phy2", "Physical change (skin tears, pressure areas, arthritis, contractures)", ABSENT3)],
    compute: points([[2, "No pain. Reassess about 1 h after any intervention.", "ok"], [7, "Mild pain.", "warn"], [13, "Moderate pain.", "warn"], [18, "Severe pain.", "danger"]]),
    reference: "Abbey J et al. Int J Palliat Nurs 2004;10(1):6-13"
  },
  {
    id: "asco-her2-negative", number: 26, name: "Chemotherapy and Targeted Therapy for Women with HER2-negative (or unknown) Advanced Breast Cancer", purpose: "ASCO advanced breast cancer guideline", kind: "score",
    keywords: ["her2-negative", "breast cancer", "metastatic breast cancer", "tnbc", "triple-negative", "sacituzumab", "trastuzumab deruxtecan", "parp", "asco", "guideline"],
    fields: [sel("grp", "Receptor group", [["Triple-negative (TNBC)", 0], ["Hormone-receptor-positive (HR+)", 1]]), yesNo("pdl1", "TNBC: PD-L1 positive"), yesNo("brca", "Germline BRCA1/2 mutation"),
      num("lines", "Prior lines of therapy for metastatic disease", ""), yesNo("etref", "HR+: no longer benefiting from endocrine therapy"), yesNo("low", "HER2-low (IHC 1+ or 2+/ISH-negative)"), yesNo("crisis", "Symptomatic or immediately life-threatening disease")],
    compute: (v) => {
      const g = v.s("grp");
      if (Number.isNaN(g)) return null;
      const lines = Number.isFinite(v.n("lines")) ? v.n("lines") : 0, yes = (k: string) => v.s(k) === 1, opts: string[] = [];
      const single = yes("crisis") ? "combination chemotherapy acceptable (symptomatic / life-threatening)" : "single-agent chemotherapy rather than combination";
      if (g === 0) {
        if (lines === 0) opts.push(yes("pdl1") ? "first line: immune checkpoint inhibitor + chemotherapy" : `first line: ${single}`);
        if (yes("brca")) opts.push("germline BRCA with prior chemotherapy: oral PARP inhibitor (olaparib or talazoparib)");
        if (lines >= 2) opts.push("≥ 2 prior therapies: sacituzumab govitecan");
      } else {
        if (!yes("etref")) opts.push("further endocrine therapy ± targeted therapy, or single-agent chemotherapy (shared decision)");
        else {
          opts.push(single);
          if (yes("brca") && lines <= 2) opts.push("germline BRCA: oral PARP inhibitor (lines 1–3)");
          if (lines >= 2) opts.push("≥ 2 prior chemotherapy lines: sacituzumab govitecan");
        }
      }
      if (yes("low") && lines >= 1 && (g === 0 || yes("etref"))) opts.push("HER2-low with ≥ 1 prior chemotherapy: trastuzumab deruxtecan");
      return { value: g === 0 ? "TNBC pathway" : "HR+ pathway", detail: `Options: ${opts.join("; ")}.`, tone: "info" };
    },
    summary: ["No fixed point for transition to hospice or best supportive care: decide jointly through ongoing goals-of-care conversations, starting early in metastatic disease."],
    reference: "Moy B et al. J Clin Oncol 2021;39(35):3938-3958; ASCO rapid updates 2022 and 2023"
  },
  {
    id: "c-diva", number: 29, name: "Comprehensive Difficult IV Access Scoring Tool (C-DIVA)", purpose: "Risk of difficult IV access", kind: "score",
    keywords: ["c-diva", "a-diva", "difficult iv access", "peripheral iv", "vascular access", "cannulation"],
    fields: [sel("vis", "Visual appearance of veins", [["Many visible", 0], ["Few visible", 1], ["None visible", 2]]), sel("pal", "Palpable veins", [["Many palpable", 0], ["Few palpable", 1], ["None palpable", 2]]),
      sel("hist", "History of difficult access", [["None", 0], ["Reported difficulty or recent missed attempts", 1], ["Major difficulty (previous central lines or PICCs)", 2]]), sel("clin", "Clinical factors", [["Not applicable", 0], ["Paediatric or urgent (ESI 3–4)", 1], ["Comorbidities or emergency (ESI 1–2)", 2]])],
    compute: points([[3, "Low risk: obtain IV access.", "ok"], [5, "Medium risk: access by a competent practitioner; consider the vascular access service.", "warn"], [8, "High risk: consider emergency alternatives (CVC, IO); consult the vascular access service now.", "danger"]]),
    reference: "van Loon FHJ et al. Medicine (Baltimore) 2016;95(16):e3428"
  },
  {
    id: "du-bois-ipf", number: 30, name: "du Bois Score for Idiopathic Pulmonary Fibrosis (IPF) Mortality", purpose: "1-year mortality in IPF", kind: "score",
    keywords: ["du bois", "ipf", "idiopathic pulmonary fibrosis", "1-year mortality", "fvc decline"],
    fields: [sel("age", "Age", [["< 60", 0], ["60–69", 4], ["≥ 70", 8]]), sel("hosp", "Respiratory hospitalisation in past 6 months", [["No", 0], ["Yes", 14]]), sel("fvc", "FVC % predicted", [["≥ 80", 0], ["66–79", 8], ["51–65", 13], ["≤ 50", 18]]), sel("dfvc", "24-week change in FVC % predicted", [["≥ −4.9%", 0], ["−5 to −9.9%", 10], ["≤ −10%", 21]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total();
      if (s === 46 || s === 50) return { value: `${s} points`, detail: "Mortality band for this total is not confirmed in the source (check du Bois 2011, Figure 2).", tone: "danger" };
      const bands: [number, string][] = [[4, "< 2%"], [14, "2–5%"], [21, "5–10%"], [29, "10–20%"], [33, "20–30%"], [37, "30–40%"], [40, "40–50%"], [43, "50–60%"], [45, "60–70%"], [49, "70–80%"], [99, "> 80%"]];
      const m = bands.find(([max]) => s <= max)![1];
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `Expected 1-year probability of death ${m}.`, tone: s <= 14 ? "ok" : s <= 29 ? "warn" : "danger" };
    },
    reference: "du Bois RM et al. Am J Respir Crit Care Med 2011;184(4):459-466"
  },
  {
    id: "iwg2-alzheimer", number: 31, name: "International Working Group (IWG) 2 Criteria for Alzheimer's Disease Diagnosis", purpose: "Diagnoses Alzheimer disease", kind: "score",
    keywords: ["iwg-2", "alzheimer", "alzheimer's disease", "dementia", "amyloid pet", "csf biomarkers", "amnestic"],
    fields: [chk("ex1", "Exclusion (history): sudden onset; early gait disturbance, seizures or major behavioural change", 0), chk("ex2", "Exclusion (clinical): focal neurology, early extrapyramidal signs, early hallucinations, cognitive fluctuations", 0),
      chk("ex3", "Exclusion: another condition severe enough to explain symptoms (non-AD dementia, depression, cerebrovascular, toxic / metabolic, MRI changes)", 0),
      chk("a1", "A: gradual progressive change in memory > 6 months", 0), chk("a2", "A: objective hippocampal-type amnestic syndrome", 0),
      chk("b1", "B: CSF low Aβ1-42 and raised P-tau or T-tau", 0), chk("b2", "B: amyloid PET increased tracer retention", 0), chk("b3", "B: autosomal dominant AD mutation (PSEN1, PSEN2, APP)", 0)],
    compute: (v) => {
      if (["ex1", "ex2", "ex3"].some((k) => v.c(k))) return { value: "Not typical AD", detail: "An exclusion criterion is present.", tone: "info" };
      const a = v.c("a1") && v.c("a2"), b = ["b1", "b2", "b3"].some((k) => v.c(k));
      return a && b ? { value: "Typical AD", detail: "Meets IWG-2 criteria for typical Alzheimer's disease.", tone: "danger" } : { value: "Criteria not met", detail: `${a ? "" : "Needs both Part A items. "}${b ? "" : "Needs ≥ 1 in-vivo biomarker (Part B)."}`.trim(), tone: "warn" };
    },
    reference: "Dubois B et al. Lancet Neurol 2014;13(6):614-629"
  },
  reuse(tools, "lansky", "pal-lansky", 32),
  {
    id: "malt-ipi", number: 33, name: "MALT Lymphoma Prognostic Index (MALT-IPI)", purpose: "Poor-outcome risk in MALT lymphoma", kind: "score",
    keywords: ["malt-ipi", "malt lymphoma", "marginal zone lymphoma", "lymphoma", "prognosis"],
    fields: [chk("age", "Age ≥ 70"), chk("ldh", "LDH > upper limit of normal"), chk("stage", "Ann Arbor stage III or IV")],
    compute: tally([[0, "Low risk: 5-year EFS 76.0%, PFS 56.8%, CSS 98.2%, OS 96.7%.", "ok"], [1, "Intermediate risk: 5-year EFS 48.4%, PFS 48.0%, CSS 94.7%, OS 81.7%.", "warn"], [3, "High risk: 5-year EFS 15.7%, PFS 22.7%, CSS 74.3%, OS 64.9%.", "danger"]]),
    reference: "Thieblemont C et al. Blood 2017;130(12):1409-1417"
  },
  {
    id: "manchester-sclc", number: 34, name: "Manchester Score for Prognosis in Small Cell Lung Cancer", purpose: "2-year survival in SCLC", kind: "score",
    keywords: ["manchester score", "sclc", "small cell lung cancer", "prognosis", "lung cancer"],
    fields: [chk("ldh", "LDH > upper limit of normal"), chk("na", "Sodium < 132 mmol/L"), chk("alp", "Alkaline phosphatase > 1.5 × ULN"), chk("bic", "Bicarbonate < 24 mmol/L"), chk("ext", "Extensive-stage disease"), chk("kps", "Karnofsky ≤ 50")],
    compute: tally([[1, "Good prognosis: 2-year survival 16.2%.", "ok"], [3, "Medium prognosis: 2-year survival 2.5%.", "warn"], [6, "Poor prognosis: 2-year survival 0%.", "danger"]]),
    reference: "Cerny T et al. Int J Cancer 1987;39(2):146-149"
  },
  {
    id: "nincds-adrda", number: 35, name: "NINCDS-ADRDA Criteria for Alzheimer's Disease", purpose: "Diagnoses Alzheimer disease", kind: "score",
    keywords: ["nincds-adrda", "alzheimer", "alzheimer's disease", "dementia", "probable ad", "possible ad"],
    fields: [chk("p1", "P1: dementia established by exam and documented by MMSE or similar, confirmed by neuropsychological tests", 0), chk("p2", "P2: deficits in ≥ 2 areas of cognition", 0), chk("p3", "P3: progressive worsening of memory and other cognition", 0), chk("p4", "P4: no disturbance of consciousness", 0),
      chk("p5", "P5: onset between ages 40 and 90", 0), chk("p6", "P6: no systemic or brain disease that could explain the deficits", 0), chk("h", "Histopathological evidence (biopsy or autopsy)", 0),
      chk("s1", "Possible: dementia without another sufficient cause, with variation in onset, presentation or course", 0), chk("s2", "Possible: second systemic or brain disorder able to cause dementia, not considered the cause", 0), chk("s3", "Possible: single, gradually progressive severe cognitive deficit, no other cause", 0)],
    compute: (v) => {
      const prob = ["p1", "p2", "p3", "p4", "p5", "p6"].every((k) => v.c(k));
      if (prob) return v.c("h") ? { value: "Definite AD", detail: "Probable AD criteria plus histopathological evidence.", tone: "danger" } : { value: "Probable AD", detail: "All probable AD criteria met.", tone: "danger" };
      if (["s1", "s2", "s3"].every((k) => v.c(k))) return { value: "Possible AD", detail: "Possible AD criteria met.", tone: "warn" };
      return { value: "Criteria not met", detail: "Neither probable nor possible AD criteria are fully met.", tone: "info" };
    },
    reference: "McKhann G et al. Neurology 1984;34(7):939-944"
  },
  {
    id: "nvps", number: 36, name: "Nonverbal Pain Scale (NVPS) for Nonverbal Patients", purpose: "Pain in patients unable to speak", kind: "score",
    keywords: ["nvps", "nonverbal pain scale", "pain", "icu", "ventilated", "sedated"],
    fields: [sel("face", "Face", [["No particular expression or smile", 0], ["Occasional grimace, tearing, frowning", 1], ["Frequent grimace, tearing, frowning", 2]]), sel("act", "Activity", [["Lying quietly, normal position", 0], ["Seeking attention by movement, or slow cautious movement", 1], ["Restless, excessive activity, withdrawal reflexes", 2]]),
      sel("guard", "Guarding", [["Lying quietly, no hands over body areas", 0], ["Splinting, tense", 1], ["Rigid, stiff", 2]]), sel("phys", "Physiology (vital signs)", [["Baseline unchanged", 0], ["SBP change > 20 or HR change > 20", 1], ["SBP change > 30 or HR change > 25", 2]]),
      sel("resp", "Respiratory", [["Baseline, synchronous with ventilator", 0], ["RR > 10 above baseline, 5% SpO2 drop or mild asynchrony", 1], ["RR > 20 above baseline, 10% SpO2 drop or severe asynchrony", 2]])],
    compute: points([[2, "No pain.", "ok"], [6, "Moderate pain: consider analgesia and reassess.", "warn"], [10, "Severe pain: treat and reassess.", "danger"]]),
    reference: "Odhner M et al. Dimens Crit Care Nurs 2003;22(6):260-267"
  },
  reuse(urology, "ssign", "pal-ssign", 38)
];

const AREA7: [string, number][] = [["0%", 0], ["1–9%", 1], ["10–29%", 2], ["30–49%", 3], ["50–69%", 4], ["70–89%", 5], ["90–100%", 6]];
const BODY4: [string, string][] = [["h", "Head/neck"], ["u", "Upper limbs"], ["t", "Trunk"], ["l", "Lower limbs"]];
const HSCORE_PROB: [number, string][] = [[90, "< 1%"], [100, "≈ 1%"], [110, "1–3%"], [120, "3–5%"], [130, "5–9%"], [140, "9–16%"], [150, "16–25%"], [160, "25–40%"], [170, "40–54%"], [180, "54–70%"], [190, "70–80%"], [200, "80–88%"], [210, "88–93%"], [220, "93–96%"], [230, "96–98%"], [240, "98–99%"], [Infinity, "> 99%"]];
const SLEDAI: [string, string, number][] = [
  ["seiz", "Recent-onset seizure (exclude metabolic, infectious, drug causes)", 8], ["psych", "Psychosis (exclude uraemia, drugs)", 8], ["obs", "Organic brain syndrome", 8], ["vis", "Visual disturbance (retinal changes of SLE, optic neuritis)", 8], ["cn", "Cranial nerve disorder (new sensory or motor neuropathy)", 8], ["head", "Lupus headache (severe, persistent, unresponsive to narcotic analgesia)", 8], ["cva", "New stroke (exclude atherosclerosis)", 8], ["vasc", "Vasculitis", 8],
  ["arth", "Arthritis (≥ 2 joints with pain and signs of inflammation)", 4], ["myo", "Myositis", 4], ["casts", "Urinary casts (heme-granular or RBC)", 4], ["haem", "Haematuria (> 5 RBC/hpf; exclude stone, infection, other cause)", 4], ["prot", "Proteinuria (> 0.5 g/24 h)", 4], ["pyuria", "Pyuria (> 5 WBC/hpf; exclude infection)", 4],
  ["rash", "Inflammatory rash", 2], ["alop", "Alopecia", 2], ["ulcer", "Mucosal ulcers (oral or nasal)", 2], ["pleur", "Pleurisy (pleuritic pain with rub, effusion or pleural thickening)", 2], ["peri", "Pericarditis", 2], ["comp", "Low complement (C3, C4 or CH50)", 2], ["dna", "Increased DNA binding (anti-dsDNA above normal)", 2],
  ["fever", "Fever > 38 °C (exclude infection)", 1], ["plt", "Thrombocytopenia (< 100 ×10⁹/L; exclude drugs)", 1], ["wbc", "Leukopenia (WBC < 3 ×10⁹/L; exclude drugs)", 1]];
const SLICC_CLIN: [string, string][] = [["acl", "Acute cutaneous lupus (malar, bullous, TEN variant, maculopapular, photosensitive or subacute cutaneous lupus)"], ["ccl", "Chronic cutaneous lupus (discoid, hypertrophic, panniculitis, mucosal, tumidus, chilblains, discoid/lichen planus overlap)"], ["ulc", "Oral or nasal ulcers (no other cause)"], ["alo", "Non-scarring alopecia (no other cause)"], ["syn", "Synovitis (≥ 2 swollen joints, or ≥ 2 tender joints with ≥ 30 min morning stiffness)"], ["ser", "Serositis (pleurisy or pericardial pain > 1 day, effusion, rub, or ECG pericarditis)"], ["ren", "Renal (urine protein ≥ 500 mg/24 h or RBC casts)"], ["neu", "Neurologic (seizures, psychosis, mononeuritis multiplex, myelitis, neuropathy, acute confusional state)"], ["hae", "Haemolytic anaemia"], ["leu", "Leukopenia (< 4,000/mm³) or lymphopenia (< 1,000/mm³), at least once"], ["thr", "Thrombocytopenia (< 100,000/mm³), at least once"]];
const SLICC_IMM: [string, string][] = [["ana", "ANA above reference range"], ["dsdna", "Anti-dsDNA above reference range (≥ 2× by ELISA)"], ["sm", "Anti-Sm"], ["apl", "Antiphospholipid antibody (lupus anticoagulant, false-positive RPR, medium/high-titre anticardiolipin or anti-β2-glycoprotein I)"], ["lowc", "Low complement (C3, C4 or CH50)"], ["coombs", "Direct Coombs positive (without haemolytic anaemia)"]];
const AIRQ: [string, string][] = [["q1", "Past 2 weeks: symptoms bothered you during the day on more than 4 days"], ["q2", "Past 2 weeks: woken you from sleep more than once"], ["q3", "Past 2 weeks: limited the activities you want to do every day"], ["q4", "Past 2 weeks: made you use your rescue inhaler or nebuliser every day"], ["q5", "Past 2 weeks: had to limit social activities because of asthma"], ["q6", "Past 2 weeks: asthma limited your ability to exercise"], ["q7", "Past 2 weeks: felt it was difficult to control your asthma"], ["q8", "Past 12 months: needed steroid pills or shots (e.g. prednisone)"], ["q9", "Past 12 months: emergency room or unplanned health care visit"], ["q10", "Past 12 months: stayed in hospital overnight"]];
const FAST_FIELDS = (kind: string): Field[] => [sel("five", "Reaction 5 years ago or less", [["No", 0], ["Yes or unknown", 2]]), sel("severe", `Anaphylaxis or angioedema, or severe cutaneous adverse reaction (SJS${kind === "pen" ? "/" : ", "}TEN, DRESS, AGEP, severe delayed rash with mucosal involvement)`, [["No", 0], ["Yes", 2]]), sel("tx", "Treatment required for the reaction", [["No", 0], ["Yes or unknown", 1]])];
const regionIndex = (items: [string, string[]][], weights: number[]) => (v: Values): number | null => {
  if (!v.allSelected()) return null;
  return BODY4.reduce((sum, [k], i) => sum + items.reduce((s, [ik]) => s + v.s(`${k}${ik}`), 0) * v.s(`${k}a`) * weights[i], 0);
};
const regionFields = (items: [string, string[]][]): Field[] => BODY4.flatMap(([k, name]) => [...items.map(([ik, levels]) => lvl(`${k}${ik}`, `${name}: ${levels[0]}`, levels.slice(1))), sel(`${k}a`, `${name}: area affected`, AREA7)]);
const PASI_SEV = ["None", "Slight", "Moderate", "Severe", "Very severe"];
const EASI_SEV = ["None", "Mild", "Moderate", "Severe"];
const PASI_ITEMS: [string, string[]][] = [["e", ["erythema", ...PASI_SEV]], ["i", ["induration (thickness)", ...PASI_SEV]], ["d", ["desquamation (scaling)", ...PASI_SEV]]];
const EASI_ITEMS: [string, string[]][] = [["r", ["redness", ...EASI_SEV]], ["th", ["thickness (induration, papulation, oedema)", ...EASI_SEV]], ["x", ["scratching (excoriation)", ...EASI_SEV]], ["li", ["lichenification", ...EASI_SEV]]];
/** Grade picked from a CTCAE-style table, with ASCO advice per grade. */
const gradeRow = (key: string, out: Record<number, [string, string]>) => (v: Values): ToolResult | null => {
  const g = v.s(key);
  if (!Number.isFinite(g)) return null;
  return { value: out[g][0], detail: out[g][1], tone: g >= 3 ? "danger" : "warn" };
};
const SM_MINOR_ICC: [string, string][] = [["morph", "> 25% of mast cells spindle-shaped or atypical immature (bone marrow or other extracutaneous organ)"], ["cd", "Mast cells express CD25, CD2 and/or CD30"], ["kit", "KIT D816V or other activating KIT mutation (marrow, blood or other extracutaneous organ)"], ["tryp", "Serum tryptase persistently > 20 ng/mL (not counted in SM with an associated myeloid neoplasm)"]];
const SM_MINOR_WHO: [string, string][] = [["morph", "≥ 25% of mast cells atypical (type I or II) on marrow smears, or spindle-shaped in infiltrates"], ["kit", "Activating KIT point mutation at codon 816 or other critical KIT region"], ["cd", "Mast cells express CD2 and/or CD25 and/or CD30"], ["tryp", "Baseline serum tryptase > 20 ng/mL (not counted with an unrelated myeloid neoplasm; adjust for hereditary α-tryptasaemia)"]];
const smCriteria = (needMinorWithMajor: boolean, minors: [string, string][]) => (v: Values): ToolResult => {
  const n = minors.filter(([k]) => v.c(k)).length, major = v.c("major");
  const met = (major && (!needMinorWithMajor || n >= 1)) || n >= 3;
  return { value: met ? "Criteria met" : "Criteria not met", detail: `Major criterion ${major ? "present" : "absent"}; ${n} of 4 minor criteria.${met ? " Systemic mastocytosis." : ""}`, tone: met ? "danger" : "ok" };
};

const allergy: Omit<Tool, "specialty">[] = [
  reuse(tools, "steroid-conversion", "all-steroid-conversion", 1),
  {
    id: "hscore", number: 2, name: "HScore for Reactive Hemophagocytic Syndrome", purpose: "Diagnoses reactive hemophagocytic syndrome", kind: "score",
    keywords: ["hscore", "hemophagocytic", "haemophagocytic", "hlh", "macrophage activation", "ferritin", "cytokine storm"],
    fields: [sel("imm", "Known underlying immunosuppression (HIV, or long-term glucocorticoids, ciclosporin, azathioprine)", [["No", 0], ["Yes", 18]]), sel("temp", "Temperature", [["< 38.4 °C (< 101.1 °F)", 0], ["38.4–39.4 °C (101.1–102.9 °F)", 33], ["> 39.4 °C (> 102.9 °F)", 49]]),
      sel("org", "Organomegaly", [["None", 0], ["Hepatomegaly or splenomegaly", 23], ["Hepatomegaly and splenomegaly", 38]]), sel("cyt", "Cytopenias (Hb ≤ 9.2 g/dL, WBC ≤ 5,000/mm³, platelets ≤ 110,000/mm³)", [["1 lineage", 0], ["2 lineages", 24], ["3 lineages", 34]]),
      sel("fer", "Ferritin", [["< 2,000 ng/mL", 0], ["2,000–6,000 ng/mL", 35], ["> 6,000 ng/mL", 50]]), sel("tg", "Triglycerides", [["< 132.7 mg/dL (< 1.5 mmol/L)", 0], ["132.7–354 mg/dL (1.5–4 mmol/L)", 44], ["> 354 mg/dL (> 4 mmol/L)", 64]]),
      sel("fib", "Fibrinogen", [["> 250 mg/dL (> 2.5 g/L)", 0], ["≤ 250 mg/dL (≤ 2.5 g/L)", 30]]), sel("ast", "AST", [["< 30 U/L", 0], ["≥ 30 U/L", 19]]), sel("bm", "Hemophagocytosis on bone marrow aspirate", [["No", 0], ["Yes", 35]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), p = HSCORE_PROB.find(([max]) => s <= max)![1];
      return { value: `${s} points`, detail: `Probability of hemophagocytic syndrome ${p}. ${s >= 169 ? "At or above" : "Below"} the best cut-off of 169 (sensitivity 93%, specificity 86%).`, tone: s >= 169 ? "danger" : s > 120 ? "warn" : "ok" };
    },
    reference: "Fardet L et al. Arthritis Rheumatol 2014;66(9):2613-2620"
  },
  {
    id: "sledai-2k", number: 3, name: "Systemic Lupus Erythematosus Disease Activity Index (SLEDAI-2K)", purpose: "Stratifies SLE severity", kind: "score",
    keywords: ["sledai", "sledai-2k", "lupus", "sle", "disease activity", "flare"],
    fields: SLEDAI.map(([k, l, p]) => chk(k, `${l} (${p})`, p)),
    compute: (v) => { const s = v.total(); return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: s >= 3 ? "At or above the 3–4 cut-off for active disease (linked to the need to increase therapy). Track the trend over time." : "Below the 3–4 cut-off for active disease. Track the trend over time.", tone: s >= 3 ? "warn" : "ok" }; },
    reference: "Gladman DD et al. J Rheumatol 2002;29(2):288-291"
  },
  {
    id: "pen-fast", number: 4, name: "Penicillin Allergy Decision Rule (PEN-FAST)", purpose: "Identifies low-risk penicillin allergies", kind: "score",
    keywords: ["pen-fast", "penfast", "penicillin", "allergy", "beta-lactam", "oral challenge", "delabel"],
    fields: FAST_FIELDS("pen"),
    compute: points([[0, "Very low risk: < 1% chance of a positive penicillin allergy test. Score < 3: may suit direct oral challenge (NPV 96%).", "ok"], [2, "Low risk: 5%. Score < 3: may suit direct oral challenge (NPV 96%).", "ok"], [3, "Moderate risk: 20%.", "warn"], [5, "High risk: 50%.", "danger"]]),
    reference: "Trubiano JA et al. JAMA Intern Med 2020;180(5):745-752"
  },
  {
    id: "pasi", number: 5, name: "Psoriasis Area and Severity Index (PASI)", purpose: "Quantifies psoriasis severity", kind: "score",
    keywords: ["pasi", "psoriasis", "area", "severity", "skin", "biologic"],
    fields: regionFields(PASI_ITEMS),
    compute: (v) => {
      const x = regionIndex(PASI_ITEMS, [0.1, 0.2, 0.3, 0.4])(v);
      if (x === null) return null;
      return { value: `PASI ${r(x, 1)}`, detail: "Range 0–72; higher = more severe. In trials, PASI 75/90/100 = 75/90/100% reduction from baseline.", tone: x === 0 ? "ok" : "info" };
    },
    reference: "Fredriksson T, Pettersson U. Dermatologica 1978;157(4):238-244"
  },
  {
    id: "easi", number: 6, name: "Eczema Area and Severity Index (EASI)", purpose: "Stratifies eczema severity", kind: "score",
    keywords: ["easi", "eczema", "atopic dermatitis", "area", "severity", "skin"],
    fields: [sel("age", "Age (sets region multipliers)", [["≥ 8 years", 0], ["0–7 years (head/neck 0.2, lower limbs 0.3)", 0]]), ...regionFields(EASI_ITEMS)],
    compute: (v) => {
      const x = regionIndex(EASI_ITEMS, v.raw("age") === "1" ? [0.2, 0.2, 0.3, 0.3] : [0.1, 0.2, 0.3, 0.4])(v);
      if (x === null) return null;
      return { value: `EASI ${r(x, 1)}`, detail: "Range 0–72; higher = more severe atopic dermatitis.", tone: x === 0 ? "ok" : "info" };
    },
    reference: "Hanifin JM et al. Exp Dermatol 2001;10(1):11-18"
  },
  {
    id: "regiscar", number: 7, name: "RegiSCAR Score for Drug Reaction with Eosinophilia and Systemic Symptoms (DRESS)", purpose: "Diagnoses DRESS", kind: "score",
    keywords: ["regiscar", "dress", "drug reaction", "eosinophilia", "systemic symptoms", "dihs", "rash"],
    fields: [sel("fever", "Fever ≥ 38.5 °C", [["No or unknown", -1], ["Yes", 0]]), sel("ln", "Enlarged lymph nodes (≥ 2 sites, > 1 cm)", [["No or unknown", 0], ["Yes", 1]]), sel("atyp", "Atypical lymphocytes", [["No or unknown", 0], ["Yes", 1]]),
      sel("eos", "Eosinophilia", [["< 700/µL or < 10%", 0], ["700–1,499/µL or 10–19.9%", 1], ["≥ 1,500/µL or ≥ 20%", 2]]), sel("bsa", "Skin rash extent > 50% BSA", [["No or unknown", 0], ["Yes", 1]]),
      sel("rash", "Rash with ≥ 2 of oedema, infiltration, purpura, scaling", [["No", -1], ["Yes", 1], ["Unknown", 0]]), sel("bx", "Biopsy suggesting DRESS", [["No", -1], ["Yes or unknown", 0]]),
      sel("organ", "Internal organs involved", [["None", 0], ["1", 1], ["≥ 2", 2]]), sel("res", "Resolution in ≥ 15 days", [["No or unknown", -1], ["Yes", 0]]),
      sel("alt", "Alternative diagnoses excluded (≥ 3 tests, e.g. ANA, blood culture, HAV/HBV/HCV, chlamydia/mycoplasma serology)", [["No or unknown", 0], ["Yes", 1]])],
    compute: points([[1, "No case of DRESS.", "ok"], [3, "Possible case.", "warn"], [5, "Probable case.", "danger"], [9, "Definite case.", "danger"]]),
    reference: "Kardaun SH et al. Br J Dermatol 2007;156(3):609-611"
  },
  reuse(tools, "pram", "all-pram", 8),
  {
    id: "slicc-2012", number: 9, name: "SLICC Criteria for Systemic Lupus Erythematosus (SLE)", purpose: "SLE diagnostic criteria", kind: "score",
    keywords: ["slicc", "lupus", "sle", "classification", "criteria", "ana", "anti-dsdna"],
    fields: [chk("nephritis", "Route A: biopsy-proven lupus nephritis"), chk("anaA", "Route A: ANA or anti-dsDNA positive"), ...SLICC_CLIN.map(([k, l]) => chk(k, `Clinical: ${l}`)), ...SLICC_IMM.map(([k, l]) => chk(k, `Immunological: ${l}`))],
    compute: (v) => {
      const routeA = v.c("nephritis") && v.c("anaA");
      const nc = SLICC_CLIN.filter(([k]) => v.c(k)).length, ni = SLICC_IMM.filter(([k]) => v.c(k)).length;
      const routeB = nc + ni >= 4 && nc >= 1 && ni >= 1;
      const met = routeA || routeB;
      return { value: met ? "Meets SLICC 2012" : "Does not meet", detail: `${routeA ? "Route A: biopsy-proven lupus nephritis with ANA or anti-dsDNA. " : ""}${nc} clinical and ${ni} immunological criteria${routeB ? " (route B: ≥ 4 with ≥ 1 of each)" : ""}. Criteria need not be present at the same time.`, tone: met ? "warn" : "ok" };
    },
    reference: "Petri M et al. Arthritis Rheum 2012;64(8):2677-2686"
  },
  reuse(tools, "pediatric-asthma-score", "all-pediatric-asthma-score", 10),
  {
    id: "ice-score", number: 11, name: "Immune Effector Cell Encephalopathy (ICE) Score", purpose: "Neurocognition during CAR T-cell therapy", kind: "score",
    keywords: ["ice", "immune effector cell encephalopathy", "car t", "car-t", "icans", "neurotoxicity", "encephalopathy"],
    fields: [chk("year", "Orientation: year"), chk("month", "Orientation: month"), chk("city", "Orientation: city"), chk("hosp", "Orientation: hospital"), sel("name", "Names 3 objects (e.g. clock, pen, button)", [["None", 0], ["One", 1], ["Two", 2], ["Three", 3]]),
      chk("cmd", "Follows simple commands (e.g. \"show me 2 fingers\")"), chk("write", "Writes a standard sentence"), chk("count", "Counts backwards from 100 by 10")],
    compute: points([[1, "Severe impairment (also severe if any seizure). ICANS ICE domain grade 3 (grade 4 if unarousable).", "danger"], [2, "Non-severe impairment. ICANS ICE domain grade 3 (ICE 0–2).", "danger"], [6, "Non-severe impairment. ICANS ICE domain grade 2 (ICE 3–6).", "warn"], [9, "Non-severe impairment. ICANS ICE domain grade 1 (ICE 7–9).", "warn"], [10, "No cognitive impairment.", "ok"]]),
    reference: "Lee DW et al. Biol Blood Marrow Transplant 2019;25(4):625-638"
  },
  {
    id: "aih-score", number: 12, name: "Revised Original Score for Autoimmune Hepatitis", purpose: "Autoimmune hepatitis diagnosis", kind: "score",
    keywords: ["autoimmune hepatitis", "aih", "iaihg", "revised original score", "liver", "ana", "sma", "lkm"],
    fields: [sel("sex", "Sex", [["Male", 0], ["Female", 2]]), sel("ratio", "ALP : AST (or ALT) ratio, each as multiples of ULN", [["< 1.5", 2], ["1.5–3.0", 0], ["> 3.0", -2]]), sel("glob", "Serum globulins or IgG (× ULN)", [["> 2.0", 3], ["1.5–2.0", 2], ["1.0–1.5", 1], ["< 1.0", 0]]),
      sel("ab", "ANA, SMA or LKM-1 titre", [["> 1:80", 3], ["1:80", 2], ["1:40", 1], ["< 1:40", 0]]), sel("ama", "AMA", [["Negative", 0], ["Positive", -4]]), sel("viral", "Viral hepatitis markers (IgM anti-HAV, HBsAg, IgM anti-HBc, anti-HCV, HCV RNA)", [["Negative", 3], ["Positive", -3]]),
      sel("drug", "Recent or current hepatotoxic drugs", [["No", 1], ["Yes", -4]]), sel("alc", "Average alcohol intake", [["< 25 g/day", 2], ["25–60 g/day", 0], ["> 60 g/day", -2]]),
      chk("ih", "Histology: interface hepatitis (+3)", 3), chk("lp", "Histology: predominantly lymphoplasmacytic infiltrate (+1)", 1), chk("ros", "Histology: rosetting (+1)", 1), chk("none3", "Histology: none of the three above (−5)", -5), chk("bil", "Histology: biliary changes (−3)", -3), chk("oth", "Histology: other changes suggesting another aetiology (−3)", -3),
      sel("ai", "Other autoimmune disease (patient or 1st-degree relative)", [["No", 0], ["Yes", 2]]),
      sel("opt", "Optional, only if ANA, SMA and LKM-1 are all negative", [["None or not applicable", 0], ["Other defined autoantibodies (pANCA, anti-LC1, anti-SLA, anti-ASGPR, anti-LP, anti-sulfatide)", 2], ["HLA-DR3 or DR4", 1]]),
      sel("tx", "Treatment status", [["Pre-treatment", 0], ["Post-treatment: complete response", 2], ["Post-treatment: relapse", 3]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const anyOfThree = v.c("ih") || v.c("lp") || v.c("ros");
      const s = v.total() + (v.c("none3") && anyOfThree ? 5 : 0), post = v.s("tx") > 0;
      const [def, prob] = post ? [17, 12] : [15, 10];
      const verdict = s > def ? "Definite AIH" : s >= prob ? "Probable AIH" : "AIH unlikely";
      return { value: `${s} ${Math.abs(s) === 1 ? "point" : "points"}`, detail: `${verdict} (${post ? "post" : "pre"}-treatment: > ${def} definite, ${prob}–${def} probable).${v.c("none3") && anyOfThree ? " The −5 was not applied because a listed histology feature is present." : ""}`, tone: s > def ? "danger" : s >= prob ? "warn" : "ok" };
    },
    reference: "Alvarez F et al. J Hepatol 1999;31(5):929-938"
  },
  {
    id: "uas", number: 13, name: "Urticaria Activity Score (UAS)", purpose: "Urticaria severity", kind: "score",
    keywords: ["uas", "uas7", "urticaria", "hives", "wheals", "pruritus", "itch", "chronic spontaneous urticaria"],
    fields: [sel("wheals", "Wheals (last 24 h)", [["None", 0], ["Mild (< 20 wheals)", 1], ["Moderate (20–50 wheals)", 2], ["Intense (> 50 wheals or large confluent areas)", 3]]), sel("itch", "Pruritus (last 24 h)", [["None", 0], ["Mild (present, not troublesome)", 1], ["Moderate (troublesome, no effect on daily activity or sleep)", 2], ["Intense (interferes with daily activity or sleep)", 3]]),
      num("uas7", "Optional: UAS7, sum of 7 consecutive daily scores (0–42)")],
    compute: (v) => {
      const u = v.n("uas7");
      if (Number.isFinite(u) && u >= 0 && u <= 42) {
        const practice = u === 0 ? "urticaria-free" : u <= 6 ? "well controlled" : u <= 15 ? "mild" : u <= 27 ? "moderate" : "severe";
        return { value: `UAS7 ${u}`, detail: `${u >= 11 ? "At or above" : "Below"} the UAS7 cut-off of 11 (sensitivity 74%, specificity 86%). Practice bands, not on MDCalc: ${practice}.`, tone: u >= 28 ? "danger" : u >= 11 ? "warn" : "ok" };
      }
      if (!v.allSelected()) return null;
      const d = v.s("wheals") + v.s("itch");
      return { value: `UAS ${d}`, detail: "Daily score (0–6). Add 7 consecutive daily scores for UAS7 (cut-off 11).", tone: d >= 4 ? "warn" : "info" };
    },
    reference: "Mlynek A et al. Allergy 2008;63(6):777-780"
  },
  {
    id: "respiratory-score-asthma", number: 14, name: "Respiratory Score for Asthma", purpose: "Paediatric asthma exacerbation severity", kind: "score",
    keywords: ["respiratory score", "seattle", "asthma", "exacerbation", "pediatric", "paediatric", "wheeze", "retractions"],
    fields: [sel("age", "Age", [["< 2 months", 0], ["2 months to < 1 year", 0], ["1 to < 2 years", 0], ["2–3 years", 0], ["4–5 years", 0], ["6–12 years", 0], ["> 12 years", 0]]), num("rr", "Respiratory rate", "/min"),
      sel("ret", "Retractions", [["None", 0], ["Intercostal", 1], ["Intercostal + substernal", 2], ["Intercostal + substernal + supraclavicular", 3]]),
      sel("dys", "Dyspnoea (wording by age)", [["Normal feeding, vocalisation, activity or play · ≥ 5 y: counts to ≥ 10 in one breath", 0], ["< 5 y: 1 of difficulty feeding/decreased appetite, decreased vocalisation, agitation/more coughing after play, hyperactivity · ≥ 5 y: counts 7–9", 1], ["< 5 y: 2 of these · ≥ 5 y: counts 4–6", 2], ["Stops feeding/eating, no vocalisation or stops playing, drowsy or confused · ≥ 5 y: counts ≤ 3", 3]]),
      sel("wh", "Wheezing", [["None", 0], ["End-expiratory only", 1], ["Expiratory (more than end-expiratory)", 2], ["Inspiratory and expiratory, and/or diminished breath sounds", 3]])],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("rr"))) return null;
      const [a, b] = [[60, 69], [50, 59], [40, 44], [34, 39], [30, 35], [26, 30], [23, 27]][Number(v.raw("age"))];
      const rr = v.n("rr") <= a ? 1 : v.n("rr") <= b ? 2 : 3;
      return band(v.total() + rr, [[4, "Low (Seattle Children's asthma pathway).", "ok"], [8, "Moderate.", "warn"], [12, "High.", "danger"]]);
    },
    reference: "Liu LL et al. Pediatr Pulmonol 2004;37(3):243-248"
  },
  reuse(tools, "kawasaki", "all-kawasaki", 15),
  reuse(tools, "api", "all-api", 16),
  reuse(tools, "pass", "all-pass", 17),
  {
    id: "rema", number: 18, name: "Spanish Network on Mastocytosis (REMA) Score", purpose: "Predicts mast cell clonality on marrow biopsy", kind: "score",
    keywords: ["rema", "mastocytosis", "mast cell", "clonal", "anaphylaxis", "tryptase", "bone marrow"],
    fields: [sel("sex", "Sex", [["Female", -1], ["Male", 1]]), sel("urt", "Urticaria and/or angioedema with episodes", [["No", 1], ["Yes", -2]]), noYes("sync", "Presyncope and/or syncope with episodes", 0, 3), sel("tryp", "Baseline serum tryptase", [["< 15 ng/mL", -1], ["15–25 ng/mL", 0], ["> 25 ng/mL", 2]])],
    compute: points([[1, "Low probability of clonal mast cell activation disease.", "ok"], [7, "High probability: consider a bone marrow study (KIT D816V, CD25, aggregates).", "danger"]]),
    reference: "Alvarez-Twose I et al. J Allergy Clin Immunol 2010;125(6):1269-1278"
  },
  {
    id: "icans", number: 19, name: "ICANS Consensus Grading for Adults", purpose: "Grades CAR T-cell neurotoxicity", kind: "score",
    keywords: ["icans", "car t", "car-t", "neurotoxicity", "astct", "immune effector cell", "encephalopathy", "grading"],
    fields: [sel("ice", "ICE score", [["10 (or not assessed)", 0], ["7–9", 1], ["3–6", 2], ["0–2", 3], ["0: unarousable, unable to perform ICE", 4]]), sel("cons", "Depressed level of consciousness (no other cause)", [["Alert", 0], ["Awakens spontaneously", 1], ["Awakens to voice", 2], ["Awakens only to tactile stimulus", 3], ["Unarousable or needs vigorous/repetitive stimuli; stupor or coma", 4]]),
      sel("seiz", "Seizure", [["None", 0], ["Any clinical seizure that resolves rapidly, or non-convulsive seizures on EEG that resolve with intervention", 3], ["Life-threatening prolonged seizure (> 5 min), or repetitive seizures without return to baseline", 4]]),
      sel("motor", "Motor findings", [["None", 0], ["Deep focal motor weakness (hemiparesis, paraparesis)", 4]]), sel("icp", "Raised ICP or cerebral oedema", [["None", 0], ["Focal/local oedema on neuroimaging", 3], ["Diffuse oedema; decerebrate/decorticate posturing; CN VI palsy; papilloedema; or Cushing's triad", 4]]),
      sel("death", "Death due to ICANS (no other principal cause)", [["No", 0], ["Yes", 5]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const g = Math.max(...["ice", "cons", "seiz", "motor", "icp", "death"].map((k) => v.s(k)));
      return { value: `Grade ${g}`, detail: g === 0 ? "No ICANS." : g === 5 ? "Death due to ICANS." : `ICANS grade ${g} (the most severe domain). Tremor, myoclonus and intracranial haemorrhage are graded by CTCAE.`, tone: g === 0 ? "ok" : g <= 2 ? "warn" : "danger" };
    },
    reference: "Lee DW et al. Biol Blood Marrow Transplant 2019;25(4):625-638"
  },
  {
    id: "maps", number: 20, name: "Mayo Alliance Prognostic System (MAPS)", purpose: "Systemic mastocytosis prognosis", kind: "score",
    keywords: ["maps", "mayo alliance", "mastocytosis", "systemic mastocytosis", "survival", "prognosis"],
    fields: [sel("type", "Systemic mastocytosis type", [["Indolent or smoldering SM", 0], ["Advanced SM", 2]]), sel("age", "Age", [["≤ 60 years", 0], ["> 60 years", 1]]), sel("plt", "Platelets", [["≥ 150 ×10⁹/L", 0], ["< 150 ×10⁹/L", 1]]), sel("alp", "Serum ALP", [["Within normal range", 0], ["Above normal", 1]]), noYes("mut", "Adverse mutation (ASXL1, RUNX1 and/or NRAS)", 0, 1)],
    compute: points([[2, "Low risk; median overall survival 198 months.", "ok"], [3, "Intermediate-1; median overall survival 85 months.", "warn"], [4, "Intermediate-2; median overall survival 36 months.", "danger"], [6, "High risk; median overall survival 12 months.", "danger"]]),
    reference: "Pardanani A et al. Blood Adv 2018;2(21):2964-2972"
  },
  reuse(ophthalmology, "sjogren-acr-eular", "all-sjogren-acr-eular", 21),
  {
    id: "airq", number: 22, name: "Asthma Impairment and Risk Questionnaire (AIRQ)", purpose: "Asthma impairment and risk", kind: "score",
    keywords: ["airq", "asthma", "control", "impairment", "risk", "questionnaire"],
    fields: AIRQ.map(([k, l]) => chk(k, l)),
    compute: tally([[1, "Well-controlled.", "ok"], [4, "Not well-controlled.", "warn"], [10, "Very poorly controlled.", "danger"]]),
    reference: "Murphy KR et al. J Allergy Clin Immunol Pract 2020;8(7):2263-2274"
  },
  reuse(tools, "mapi", "all-mapi", 23),
  {
    id: "sulf-fast", number: 24, name: "Trimethoprim-Sulfamethoxazole Allergy Decision Rule (SULF-FAST)", purpose: "Identifies low-risk sulfonamide allergies", kind: "score",
    keywords: ["sulf-fast", "sulffast", "sulfonamide", "sulpha", "sulfa", "trimethoprim", "cotrimoxazole", "bactrim", "allergy"],
    fields: FAST_FIELDS("sulf"),
    compute: points([[2, "Low risk: < 5% risk of a true sulfonamide antibiotic allergy.", "ok"], [5, "Elevated risk: > 20%.", "danger"]]),
    reference: "Waldron JL et al. JAMA Netw Open 2023;6(6):e2316776"
  },
  reuse(tools, "immunization-schedule", "all-immunization-schedule", 25),
  reuse(tools, "idsa-influenza", "all-idsa-influenza", 26),
  {
    id: "irae-diabetes", number: 28, name: "irAE Endocrine – Diabetes Mellitus", purpose: "Checkpoint-inhibitor hyperglycaemia grade", kind: "score",
    keywords: ["irae", "immune checkpoint", "icpi", "diabetes", "hyperglycaemia", "hyperglycemia", "t1dm", "dka", "asco", "immunotherapy"],
    fields: [sel("g", "Row that fits", [["G1: asymptomatic or mild; fasting glucose > 160 mg/dL (> 8.9 mmol/L); no ketosis or evidence of T1DM", 1], ["G2: moderate symptoms, able to do ADLs; fasting glucose > 160–250 mg/dL (8.9–13.9 mmol/L); ketosis or evidence of T1DM at any glucose", 2], ["G3: severe symptoms, medically significant or life-threatening, unable to do ADLs; fasting glucose > 250–500 mg/dL (13.9–27.8 mmol/L)", 3], ["G4: as G3 with fasting glucose > 500 mg/dL (> 27.8 mmol/L)", 4]])],
    compute: gradeRow("g", { 1: ["Grade 1", "May continue ICPi with close follow-up and labs; screen for T1DM if acute onset or ketosis."], 2: ["Grade 2", "May hold ICPi until glucose is controlled; titrate oral therapy or insulin (insulin for T1DM); urgent endocrinology if T1DM; admit if signs of DKA."], 3: ["Grade 3", "Hold ICPi until ≤ G1; urgent endocrinology; start insulin; admit if DKA concern or symptomatic."], 4: ["Grade 4", "Hold ICPi until ≤ G1; urgent endocrinology; start insulin; admit if DKA concern or symptomatic."] }),
    reference: "Brahmer JR et al. J Clin Oncol 2018;36(17):1714-1768"
  },
  {
    id: "irae-hypothyroidism", number: 29, name: "irAE Endocrine – Hypothyroidism", purpose: "Checkpoint-inhibitor hypothyroidism grade", kind: "score",
    keywords: ["irae", "immune checkpoint", "icpi", "hypothyroidism", "thyroid", "tsh", "asco", "immunotherapy"],
    fields: [sel("g", "Row that fits", [["G1: TSH < 10 mIU/L and asymptomatic", 1], ["G2: moderate symptoms, able to do ADLs; TSH persistently > 10 mIU/L", 2], ["G3–4: severe symptoms, medically significant or life-threatening, unable to do ADLs", 3]])],
    compute: gradeRow("g", { 1: ["Grade 1", "Continue ICPi; monitor TSH and free T4."], 2: ["Grade 2", "May hold ICPi until symptoms resolve; consider endocrinology; thyroid hormone if symptomatic or TSH persistently > 10 (4 weeks apart); TSH every 6–8 weeks while titrating."], 3: ["Grade 3–4", "Hold ICPi until resolved on replacement; endocrinology; admit for IV therapy if signs of myxoedema (bradycardia, hypothermia)."] }),
    reference: "Brahmer JR et al. J Clin Oncol 2018;36(17):1714-1768"
  },
  {
    id: "irae-hepatitis", number: 30, name: "irAE GI – Hepatitis", purpose: "Checkpoint-inhibitor hepatitis grade", kind: "score",
    keywords: ["irae", "immune checkpoint", "icpi", "hepatitis", "transaminitis", "ast", "alt", "bilirubin", "liver", "asco", "immunotherapy"],
    fields: [num("ast", "AST", "× ULN"), num("alt", "ALT", "× ULN"), num("bili", "Total bilirubin", "× ULN"), chk("sym", "Symptomatic liver dysfunction, fibrosis on biopsy, compensated cirrhosis, or reactivation of chronic hepatitis"), chk("decomp", "Decompensated liver function (ascites, coagulopathy, encephalopathy, coma)")],
    compute: (v) => {
      const t = Math.max(...[v.n("ast"), v.n("alt")].filter(Number.isFinite)), b = v.n("bili");
      if (!Number.isFinite(t) && !Number.isFinite(b) && !v.c("sym") && !v.c("decomp")) return null;
      const gt = t > 20 ? 4 : t > 5 ? 3 : t > 3 ? 2 : t > 1 ? 1 : 0, gb = b > 10 ? 4 : b > 3 ? 3 : b > 1.5 ? 2 : b > 1 ? 1 : 0;
      const g = Math.max(gt, gb, v.c("decomp") ? 4 : 0, v.c("sym") ? 3 : 0);
      const advice = ["Within the normal range; no hepatitis grade.", "Continue ICPi; labs 1–2 times weekly; exclude other causes.", "Hold ICPi; resume when ≤ G1 on prednisone ≤ 10 mg/day; prednisone 0.5–1 mg/kg/day if it persists 3–5 days with symptoms; labs every 3 days; avoid infliximab.", "Methylprednisolone 1–2 mg/kg; if refractory after 3 days consider mycophenolate or azathioprine (check TPMT); labs daily or every other day; inpatient if AST/ALT > 8× ULN and/or bilirubin > 3× ULN; avoid infliximab; taper over 4–6 weeks.", "Permanently discontinue ICPi; methylprednisolone 2 mg/kg/day; mycophenolate if refractory after 3 days; daily labs; inpatient; hepatology consult."][g];
      return { value: g === 0 ? "No grade" : `Grade ${g}`, detail: advice, tone: g === 0 ? "ok" : g >= 3 ? "danger" : "warn" };
    },
    reference: "Brahmer JR et al. J Clin Oncol 2018;36(17):1714-1768"
  },
  {
    id: "irae-pneumonitis", number: 31, name: "irAE Lung – Pneumonitis", purpose: "Checkpoint-inhibitor pneumonitis grade", kind: "score",
    keywords: ["irae", "immune checkpoint", "icpi", "pneumonitis", "lung", "asco", "immunotherapy"],
    fields: [sel("g", "Row that fits", [["G1: asymptomatic; one lobe or < 25% of lung parenchyma; clinical or diagnostic observations only", 1], ["G2: symptomatic; > 1 lobe or 25–50% of parenchyma; medical intervention indicated; limits instrumental ADL", 2], ["G3: severe symptoms; hospitalisation; all lobes or > 50% of parenchyma; limits self-care ADL; oxygen indicated", 3], ["G4: life-threatening respiratory compromise; urgent intervention (e.g. intubation)", 4]])],
    compute: gradeRow("g", { 1: ["Grade 1", "Hold ICPi if radiologic progression; repeat CT in 3–4 weeks; resume if improved; weekly review."], 2: ["Grade 2", "Hold ICPi until ≤ G1; prednisone 1–2 mg/kg/day, taper over 4–6 weeks; consider BAL and empirical antibiotics; if no improvement in 48–72 h treat as G3."], 3: ["Grade 3", "Permanently discontinue ICPi; IV (methyl)prednisolone 1–2 mg/kg/day; if no improvement in 48 h add infliximab 5 mg/kg, mycophenolate 1 g twice daily IV, IVIG or cyclophosphamide; admit."], 4: ["Grade 4", "Permanently discontinue ICPi; IV (methyl)prednisolone 1–2 mg/kg/day; if no improvement in 48 h add infliximab 5 mg/kg, mycophenolate 1 g twice daily IV, IVIG or cyclophosphamide; admit."] }),
    reference: "Brahmer JR et al. J Clin Oncol 2018;36(17):1714-1768"
  },
  {
    id: "irae-nephritis", number: 32, name: "irAE Renal – Nephritis", purpose: "Checkpoint-inhibitor nephritis grade", kind: "score",
    keywords: ["irae", "immune checkpoint", "icpi", "nephritis", "aki", "creatinine", "kidney", "asco", "immunotherapy"],
    fields: [num("cr", "Creatinine", "mg/dL"), num("base", "Baseline creatinine", "mg/dL"), chk("dial", "Dialysis indicated"), chk("life", "Life-threatening consequences")],
    compute: (v) => {
      const cr = v.n("cr"), base = v.n("base"), forced = v.c("dial") || v.c("life");
      if (!forced && !ok(cr, base)) return null;
      const ratio = cr / base;
      const g = forced ? 4 : ratio > 3 || cr > 4 ? 3 : ratio >= 2 ? 2 : ratio >= 1.5 || cr - base > 0.3 ? 1 : 0;
      const advice = ["Below the grade 1 threshold.", "Consider holding ICPi; look for other causes (contrast, drugs, fluids).", "Hold ICPi; nephrology; prednisone 0.5–1 mg/kg/day if no other cause; escalate to 1–2 mg/kg/day and stop ICPi permanently if worsening; taper over 4–6 weeks when ≤ G1.", "Permanently discontinue ICPi; nephrology; prednisone 1–2 mg/kg/day.", "Permanently discontinue ICPi; nephrology; prednisone 1–2 mg/kg/day."][g];
      return { value: g === 0 ? "No grade" : `Grade ${g}`, detail: `${ok(cr, base) ? `Creatinine ${r(ratio, 1)}× baseline. ` : ""}${advice} Check creatinine weekly; avoid biopsy until steroids are tried.`, tone: g === 0 ? "ok" : g >= 3 ? "danger" : "warn" };
    },
    reference: "Brahmer JR et al. J Clin Oncol 2018;36(17):1714-1768"
  },
  {
    id: "i-see", number: 33, name: "Index of Severity for Eosinophilic Esophagitis (I-SEE)", purpose: "Eosinophilic oesophagitis severity", kind: "score",
    keywords: ["i-see", "isee", "eosinophilic esophagitis", "eosinophilic oesophagitis", "eoe", "dysphagia", "food impaction"],
    fields: [sel("sym", "Symptoms", [["None", 0], ["Weekly", 1], ["Daily", 2], ["Multiple times per day or disrupting social functioning", 4]]), sel("imp", "Food impaction with ER visit or endoscopy", [["None", 0], ["Yes, age ≥ 18 years", 2], ["Yes, age < 18 years", 4]]),
      noYes("hosp", "Hospitalisation due to EoE", 0, 4), noYes("perf", "Oesophageal perforation", 0, 15), noYes("maln", "Malnutrition (BMI < 5th percentile or decreased growth trajectory)", 0, 15), noYes("pers", "Persistent inflammation needing elemental formula, systemic steroids or immunomodulators", 0, 15),
      sel("efe", "Oedema, furrows or exudates", [["None", 0], ["Localised", 1], ["Diffuse", 2]]), sel("eos", "Peak eosinophil count", [["< 15 eos/hpf", 0], ["15–60 eos/hpf", 1], ["> 60 eos/hpf", 2]]),
      sel("rings", "Rings or strictures", [["None", 0], ["Present, endoscope passes easily", 1], ["Needs dilation, or snug fit with a standard endoscope", 2], ["Cannot pass a standard endoscope, repeated dilations (adult), or any dilation (child < 18 y)", 15]]),
      noYes("bzh", "Basal zone hyperplasia or lamina propria fibrosis (or DEC/SEA if no lamina propria)", 0, 2)],
    compute: points([[0, "Inactive.", "ok"], [6, "Mild.", "warn"], [14, "Moderate.", "warn"], [999, "Severe.", "danger"]]),
    reference: "Dellon ES et al. Gastroenterology 2022;163(1):59-76"
  },
  {
    id: "sm-icc", number: 34, name: "ICC Criteria for Systemic Mastocytosis", purpose: "Mastocytosis diagnosis (ICC)", kind: "score",
    keywords: ["icc", "international consensus classification", "systemic mastocytosis", "mastocytosis", "mast cell", "kit d816v", "tryptase"],
    fields: [chk("major", "Major: multifocal dense infiltrates of tryptase- and/or CD117-positive mast cells (≥ 15 in aggregates) in marrow and/or another extracutaneous organ"), ...SM_MINOR_ICC.map(([k, l]) => chk(k, `Minor: ${l}`))],
    compute: smCriteria(false, SM_MINOR_ICC),
    reference: "Arber DA et al. Blood 2022;140(11):1200-1228"
  },
  {
    id: "mars", number: 36, name: "Mutation-Adjusted Risk Score (MARS)", purpose: "Risk in advanced systemic mastocytosis", kind: "score",
    keywords: ["mars", "mutation-adjusted risk score", "advanced systemic mastocytosis", "mastocytosis", "srsf2", "asxl1", "runx1", "survival"],
    fields: [sel("age", "Age", [["≤ 60 years", 0], ["> 60 years", 1]]), sel("hb", "Haemoglobin", [["≥ 10 g/dL", 0], ["< 10 g/dL", 1]]), sel("plt", "Platelets", [["≥ 100 ×10⁹/L", 0], ["< 100 ×10⁹/L", 1]]), sel("mut", "Adverse mutations (SRSF2, ASXL1 and/or RUNX1)", [["None", 0], ["One", 1], ["Two or more", 2]])],
    compute: points([[1, "Low risk: median overall survival not reached; leukaemia-free survival 12.4 years.", "ok"], [2, "Intermediate risk: median overall survival 4.3 years; leukaemia-free survival 3.9 years.", "warn"], [5, "High risk: median overall survival 1.9 years; leukaemia-free survival 1.4 years.", "danger"]]),
    reference: "Jawhar M et al. J Clin Oncol 2019;37(31):2846-2856"
  },
  reuse(tools, "pars", "all-pars", 37),
  {
    id: "piama", number: 38, name: "Prevention and Incidence of Asthma and Mite Allergy (PIAMA) Risk Score", purpose: "Asthma risk in school-age children", kind: "score",
    keywords: ["piama", "asthma", "preschool", "wheeze", "prediction", "school age", "children"],
    fields: [sel("sex", "Sex", [["Female", 0], ["Male", 2]]), noYes("edu", "Medium or low parental education", 0, 1), noYes("pa", "Parental asthma", 0, 4), noYes("pre", "Preterm birth (< 37 weeks)", 0, 1), sel("freq", "Wheezing frequency", [["1–3 times/year", 4], ["≥ 4 times/year", 7]]), noYes("wac", "Wheezing or dyspnoea apart from colds", 0, 2), noYes("ecz", "Eczema", 0, 6)],
    compute: points([[7, "≤ 5% risk of asthma at school age.", "ok"], [15, "6–22% risk of asthma at school age.", "warn"], [23, "25–60% risk of asthma at school age.", "danger"]]),
    reference: "Caudri D et al. J Allergy Clin Immunol 2009;124(5):903-910"
  },
  reuse(tools, "rse", "all-rse", 39),
  reuse(tools, "scorma", "all-scorma", 40),
  {
    id: "sm-who", number: 41, name: "WHO Criteria for Systemic Mastocytosis", purpose: "Mastocytosis diagnosis (WHO)", kind: "score",
    keywords: ["who", "systemic mastocytosis", "mastocytosis", "mast cell", "kit d816v", "tryptase"],
    fields: [chk("major", "Major: multifocal dense infiltrates of mast cells (≥ 15 in aggregates) in marrow and/or another extracutaneous organ"), ...SM_MINOR_WHO.map(([k, l]) => chk(k, `Minor: ${l}`))],
    compute: smCriteria(true, SM_MINOR_WHO),
    reference: "Khoury JD et al. Leukemia 2022;36(7):1703-1719"
  }
];

const EPDS: [string, string, string[]][] = [
  ["q1", "I have been able to laugh and see the funny side of things", ["As much as I always could", "Not quite so much now", "Definitely not so much now", "Not at all"]],
  ["q2", "I have looked forward with enjoyment to things", ["As much as I ever did", "Rather less than I used to", "Definitely less than I used to", "Hardly at all"]],
  ["q3", "I have blamed myself unnecessarily when things went wrong", ["No, never", "Not very often", "Yes, some of the time", "Yes, most of the time"]],
  ["q4", "I have been anxious or worried for no good reason", ["No, not at all", "Hardly ever", "Yes, sometimes", "Yes, very often"]],
  ["q5", "I have felt scared or panicky for no very good reason", ["No, not at all", "No, not much", "Yes, sometimes", "Yes, quite a lot"]],
  ["q6", "Things have been getting on top of me", ["No, I have been coping as well as ever", "No, most of the time I have coped quite well", "Yes, sometimes I haven't been coping as well as usual", "Yes, most of the time I haven't been able to cope"]],
  ["q7", "I have been so unhappy that I have had difficulty sleeping", ["Not at all", "Not very often", "Yes, sometimes", "Yes, most of the time"]],
  ["q8", "I have felt sad or miserable", ["Not at all", "Not very often", "Yes, quite often", "Yes, most of the time"]],
  ["q9", "I have been so unhappy that I have been crying", ["No, never", "Only occasionally", "Yes, quite often", "Yes, most of the time"]],
  ["q10", "The thought of harming myself has occurred to me", ["Never", "Hardly ever", "Sometimes", "Yes, quite often"]]];
const PUQE_COUNT: [string, number][] = [["None", 1], ["1–2", 2], ["3–4", 3], ["5–6", 4], ["≥ 7", 5]];
const HITS_FREQ: [string, number][] = [["Never", 1], ["Rarely", 2], ["Sometimes", 3], ["Fairly often", 4], ["Frequently", 5]];
const RMI_US: [string, string][] = [["multi", "Multilocular cyst"], ["solid", "Solid areas"], ["bilat", "Bilateral lesions"], ["asc", "Ascites"], ["mets", "Intra-abdominal metastases"]];
const IOTA: [string, string, number][] = [["b1", "B1: unilocular cyst", -3.41], ["b2", "B2: solid components present, largest < 7 mm", -2.25], ["b3", "B3: acoustic shadows", -1.66], ["b4", "B4: smooth multilocular tumour, largest diameter < 100 mm", -2.75], ["b5", "B5: no blood flow (colour score 1)", -1.86],
  ["m1", "M1: irregular solid tumour", 2.19], ["m2", "M2: ascites", 2.65], ["m3", "M3: at least 4 papillary structures", 1.53], ["m4", "M4: irregular multilocular solid tumour, largest diameter ≥ 100 mm", 0.98], ["m5", "M5: very strong blood flow (colour score 4)", 1.55], ["onc", "Scan done at an oncology centre (tertiary centre with a gynaecological oncology unit)", 0.92]];
const WAST_EXTRA: [string, string][] = [["q3", "Do arguments ever result in you feeling down or bad about yourself?"], ["q4", "Do arguments ever result in hitting, kicking or pushing?"], ["q5", "Do you ever feel frightened by what your partner says or does?"], ["q6", "Has your partner ever abused you physically?"], ["q7", "Has your partner ever abused you emotionally?"], ["q8", "Has your partner ever abused you sexually?"]];
const IPV_NEXT = "Validate, assess immediate safety (patient and dependents), make a safety plan, document, give resources (hotline, shelter, counselling) and follow up. Ask in private; know local reporting duties.";
const ipvResult = (positive: boolean, value: string, extra = ""): ToolResult => ({ value, detail: positive ? `Positive screen. ${IPV_NEXT}${extra}` : `Negative screen.${extra}`, tone: positive ? "danger" : "ok" });

const obgyn: Omit<Tool, "specialty">[] = [
  reuse(tools, "bmi-bsa", "ob-bmi-bsa", 1),
  reuse(tools, "pregnancy-due-dates", "ob-pregnancy-due-dates", 2),
  {
    id: "geneva-revised", number: 4, name: "Geneva Score (Revised) for Pulmonary Embolism", purpose: "PE pretest probability", kind: "score",
    keywords: ["geneva", "revised geneva", "pulmonary embolism", "pe", "pretest probability", "dvt", "ctpa", "d-dimer"],
    fields: [chk("age", "Age > 65", 1), chk("prior", "Previous DVT or PE", 3), chk("surg", "Surgery (general anaesthesia) or lower-limb fracture in the past month", 2), chk("malig", "Active malignancy (solid or haematologic, active or cured < 1 year)", 2), chk("pain", "Unilateral lower-limb pain", 3), chk("haem", "Haemoptysis", 2),
      sel("hr", "Heart rate", [["< 75", 0], ["75–94", 3], ["≥ 95", 5]]), chk("palp", "Pain on lower-limb deep venous palpation and unilateral oedema", 4)],
    compute: points([[3, "Low probability of PE (consider PERC).", "ok"], [10, "Intermediate: D-dimer (age-adjusted cut-off if > 50 y).", "warn"], [22, "High: proceed to CTPA.", "danger"]]),
    reference: "Le Gal G et al. Ann Intern Med 2006;144(3):165-171"
  },
  {
    id: "aa-gradient", number: 5, name: "A-a O2 Gradient", purpose: "Shunt and V/Q mismatch", kind: "calculator",
    keywords: ["a-a gradient", "aa gradient", "alveolar-arterial", "hypoxaemia", "hypoxemia", "abg", "pao2", "shunt", "v/q"],
    fields: [num("patm", "Atmospheric pressure (default 760)", "mmHg"), num("fio2", "FiO2 (21 for room air)", "%"), num("pao2", "PaO2", "mmHg"), num("paco2", "PaCO2", "mmHg"), num("age", "Age (optional, for expected gradient)", "years")],
    compute: (v) => {
      if (!ok(v.n("fio2"), v.n("pao2"), v.n("paco2"))) return null;
      const alv = (v.n("fio2") / 100) * (dflt(v.n("patm"), 760) - 47) - v.n("paco2") / 0.8, g = alv - v.n("pao2");
      const exp = ok(v.n("age")) ? v.n("age") / 4 + 4 : NaN, high = Number.isFinite(exp) && g > exp;
      return { value: `${r(g, 1)} mmHg`, detail: `Alveolar PAO2 ${r(alv, 1)} mmHg.${Number.isFinite(exp) ? ` Expected ≤ ${r(exp, 1)} mmHg for age: ${high ? "raised (V/Q mismatch, shunt or diffusion defect)" : "normal; hypoxaemia then suggests hypoventilation or low inspired O2"}.` : ""}`, tone: high ? "warn" : "info" };
    },
    reference: "Helmholz HF Jr. Chest 1979;75(6):748"
  },
  reuse(tools, "bishop", "ob-bishop", 7),
  {
    id: "epds", number: 9, name: "Edinburgh Postnatal Depression Scale (EPDS)", purpose: "Postnatal depression screen", kind: "score",
    keywords: ["epds", "edinburgh", "postnatal depression", "postpartum depression", "perinatal", "screening", "mood"],
    fields: EPDS.map(([k, l, o]) => lvl(k, `In the past 7 days: ${l}`, o)),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), harm = v.s("q10") >= 1;
      return { value: `${s} points`, detail: `${s >= 10 ? "Positive screen (≥ 10): refer for further psychiatric evaluation." : "Negative screen (< 10)."}${harm ? " Item 10 (self-harm) is positive: assess safety and suicide risk the same day, whatever the total." : ""}`, tone: harm ? "danger" : s >= 10 ? "warn" : "ok" };
    },
    reference: "Cox JL et al. Br J Psychiatry 1987;150:782-786"
  },
  {
    id: "vbac-mfmu", number: 10, name: "Vaginal Birth After Cesarean (MFMU)", purpose: "VBAC success chance", kind: "calculator",
    keywords: ["vbac", "mfmu", "tolac", "trial of labor", "trial of labour", "cesarean", "caesarean", "grobman"],
    fields: [num("age", "Age", "years"), num("wt", "Pre-pregnancy weight", "kg"), num("ht", "Height", "cm"), chk("arrest", "Previous caesarean was for an arrest disorder"), sel("hx", "Obstetric history", [["No prior vaginal delivery", 0], ["Vaginal delivery only before the caesarean", 1], ["Previous VBAC", 2]]), chk("htn", "Treated chronic hypertension")],
    compute: (v) => {
      if (!ok(v.n("age"), v.n("wt"), v.n("ht")) || !v.allSelected()) return null;
      const w = -5.952 - 0.023 * v.n("age") - 0.024 * v.n("wt") + 0.056 * v.n("ht") - (v.c("arrest") ? 0.597 : 0) + [0, 0.868, 1.869][v.s("hx")] - (v.c("htn") ? 0.966 : 0);
      const p = 100 / (1 + Math.exp(-w));
      return { value: `${r(p, 1)}%`, detail: "Predicted chance of successful VBAC (term singleton, one prior low transverse caesarean; race-free 2021 model).", tone: p >= 60 ? "ok" : "warn" };
    },
    reference: "Grobman WA et al. Am J Obstet Gynecol 2021;225(6):664.e1-664.e7"
  },
  {
    id: "puqe", number: 11, name: "PUQE Score", purpose: "Severity of nausea/vomiting in pregnancy", kind: "score",
    keywords: ["puqe", "nausea", "vomiting", "pregnancy", "hyperemesis", "morning sickness", "nvp"],
    fields: [sel("nau", "Nausea in the last 12 h", [["Not at all", 1], ["≤ 1 h", 2], ["2–3 h", 3], ["4–6 h", 4], ["> 6 h", 5]]), sel("vom", "Vomiting episodes in the last 12 h", PUQE_COUNT), sel("ret", "Retching (dry heaves) episodes in the last 12 h", PUQE_COUNT)],
    compute: points([[6, "Mild nausea and vomiting of pregnancy.", "ok"], [12, "Moderate.", "warn"], [15, "Severe: assess for dehydration, electrolyte abnormality and nutritional deficiency.", "danger"]]),
    reference: "Koren G et al. Eur J Obstet Gynecol Reprod Biol 2001;94(1):31-36"
  },
  reuse(tools, "basal-energy", "ob-basal-energy", 12),
  {
    id: "rmi-ovarian", number: 13, name: "Risk of Malignancy Index (RMI) for Ovarian Cancer", purpose: "Malignancy risk of adnexal mass", kind: "score",
    keywords: ["rmi", "risk of malignancy index", "ovarian cancer", "adnexal mass", "ca-125", "ca125", "ovarian cyst"],
    fields: [...RMI_US.map(([k, l]) => chk(k, `Ultrasound: ${l}`, 0)), sel("meno", "Menopausal status", [["Pre- or perimenopausal", 1], ["Postmenopausal (> 1 year amenorrhoea, or ≥ 50 after hysterectomy)", 3]]), num("ca", "CA-125", "U/mL")],
    compute: (v) => {
      const ca = v.n("ca");
      if (!v.allSelected() || !Number.isFinite(ca) || ca < 0) return null;
      const n = RMI_US.filter(([k]) => v.c(k)).length, u = n >= 2 ? 3 : 1, rmi = u * v.s("meno") * ca;
      return { value: `RMI ${r(rmi, 0)}`, detail: `U = ${u} (${n} feature${n === 1 ? "" : "s"}), M = ${v.s("meno")}. ${rmi >= 200 ? "≥ 200: high risk; refer to gynaecological oncology and image abdomen/pelvis (+ chest)." : "< 200: malignancy not excluded; manage by morphology, symptoms and menopausal status."}`, tone: rmi >= 200 ? "danger" : "ok" };
    },
    reference: "Jacobs I et al. Br J Obstet Gynaecol 1990;97(10):922-929"
  },
  reuse(sleep, "cage", "ob-cage", 14),
  {
    id: "iota-simple", number: 15, name: "IOTA Simple Rules Risk Assessment", purpose: "Adnexal mass malignancy on ultrasound", kind: "score",
    keywords: ["iota", "simple rules", "adnexal mass", "ovarian", "ultrasound", "malignancy", "ovarian cancer"],
    fields: IOTA.map(([k, l]) => chk(k, l, 0)),
    compute: (v) => {
      const x = IOTA.reduce((s, [k, , c]) => s + (v.c(k) ? c : 0), -0.97), p = 100 / (1 + Math.exp(-x));
      const [label, tone]: [string, Tone] = p < 1 ? ["Very low risk: ultrasound follow-up, or general gynaecology surgery if indicated.", "ok"] : p < 10 ? ["Low risk: general gynaecologist.", "ok"] : p < 30 ? ["Intermediate risk: consult gynaecological oncology; consider ADNEX or MRI O-RADS.", "warn"] : ["High risk: refer to gynaecological oncology; CT before surgery.", "danger"];
      return { value: `${r(p, 1)}%`, detail: `${label} If several masses, assess the most complex one.`, tone };
    },
    reference: "Timmerman D et al. Am J Obstet Gynecol 2016;214(4):424-437"
  },
  reuse(tools, "apgar", "ob-apgar", 16),
  reuse(tools, "vbac-flamm", "ob-vbac-flamm", 17),
  {
    id: "reid-colposcopic", number: 19, name: "Reid's Colposcopic Index (RCI)", purpose: "Grade of cervical lesions", kind: "score",
    keywords: ["reid", "rci", "colposcopy", "colposcopic", "cin", "cervical lesion", "cervix", "hpv"],
    fields: [sel("margin", "Margin", [["Condylomatous/micropapillary, indistinct or feathered margins, jagged or satellite lesions, acetowhitening beyond the transformation zone", 0], ["Regular lesions with smooth straight outlines, sharp peripheral margins", 1], ["Rolled peeling edges, internal borders between areas of differing appearance", 2]]),
      sel("colour", "Colour", [["Shiny snow-white, or indistinct semi-transparent acetowhitening", 0], ["Shiny off-white, intermediate white", 1], ["Dull oyster grey", 2]]),
      sel("vessels", "Vessels", [["Uniform fine calibre, poorly formed patterns, ill-defined fine punctation/mosaic", 0], ["Absent surface vessels after acetic acid", 1], ["Definite punctation or mosaic, dilated vessels in sharply demarcated patterns", 2]]),
      sel("iodine", "Iodine staining", [["Positive (mahogany brown) uptake, or negative uptake of a lesion scoring ≤ 2 above", 0], ["Partial uptake, variegated tortoise-shell", 1], ["Negative uptake (mustard yellow) of a lesion scoring ≥ 3 above", 2]])],
    compute: points([[2, "Low: HPV or CIN 1.", "ok"], [4, "Intermediate: CIN 1 or CIN 2; biopsy.", "warn"], [8, "High: CIN 2 or CIN 3; biopsy.", "danger"]]),
    reference: "Reid R, Scalzi P. Am J Obstet Gynecol 1985;153(6):611-618"
  },
  {
    id: "modified-bishop", number: 20, name: "Modified Bishop Score", purpose: "Vaginal delivery likelihood, extra parameters", kind: "score",
    keywords: ["modified bishop", "bishop", "labor induction", "labour induction", "cervix", "cervical length", "delivery"],
    fields: [sel("dil", "Dilation", [["Closed", 0], ["1–2 cm", 2], ["3–4 cm", 4], ["> 4 cm", 6]]), sel("len", "Cervical length (replaces effacement)", [["3 cm", 0], ["2 cm", 1], ["1 cm", 2], ["0 cm", 3]]), sel("sta", "Station", [["−3", 0], ["−2", 1], ["−1 or 0", 2], ["+1 or +2", 3]]), sel("pos", "Position", [["Posterior", 0], ["Mid-position", 1], ["Anterior", 2]]), sel("con", "Consistency", [["Firm", 0], ["Moderately firm", 1], ["Soft", 2]]),
      num("prior", "Prior vaginal deliveries (+1 each)"), chk("pe", "Pre-eclampsia (+1)", 1), chk("post", "Postdate pregnancy (−1)", -1), chk("nulli", "Nulliparity (−1)", -1), chk("pprom", "PPROM (−1)", -1)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const prior = Number.isFinite(v.n("prior")) && v.n("prior") > 0 ? Math.floor(v.n("prior")) : 0;
      return band(v.total() + prior, [[5, "Unfavourable cervix; cervical ripening may be needed.", "warn"], [7, "Indeterminate.", "info"], [99, "Favourable (≥ 8).", "ok"]]);
    },
    reference: "Lange AP et al. Obstet Gynecol 1982;60:137-147"
  },
  {
    id: "hits", number: 21, name: "HITS Score", purpose: "Detects intimate partner violence", kind: "score",
    keywords: ["hits", "intimate partner violence", "ipv", "domestic violence", "abuse", "screening"],
    fields: ([["hurt", "Physically hurt you"], ["insult", "Insulted you or talked down to you"], ["threat", "Threatened you with harm"], ["scream", "Screamed or cursed at you"]] as [string, string][]).map(([k, l]) => sel(k, `How often does your partner: ${l.toLowerCase()}?`, HITS_FREQ)),
    compute: (v) => (v.allSelected() ? ipvResult(v.total() > 10, `${v.total()} points`, " Positive is > 10 (> 11 suggested for men).") : null),
    reference: "Sherin KM et al. Fam Med 1998;30(7):508-512"
  },
  {
    id: "aas", number: 22, name: "Abuse Assessment Screen (AAS)", purpose: "Detects intimate partner violence", kind: "score",
    keywords: ["aas", "abuse assessment screen", "intimate partner violence", "ipv", "domestic violence", "pregnancy", "screening"],
    fields: [chk("ever", "Ever emotionally or physically abused by your partner or someone important to you?"), chk("hurt", "Within the last year, hit, slapped, kicked or otherwise physically hurt by someone?"), chk("sex", "Within the last year, has anyone forced you to have sexual activities?"), chk("afraid", "Are you afraid of your partner or anyone else?"), chk("preg", "If pregnant: hit, slapped, kicked or otherwise physically hurt during this pregnancy?")],
    compute: (v) => ipvResult(v.total() > 0, v.total() > 0 ? "Positive" : "Negative", v.total() > 0 ? "" : " If concern continues, ask again later."),
    reference: "McFarlane J et al. JAMA 1992;267(23):3176-3178"
  },
  {
    id: "bpp", number: 23, name: "Fetal Biophysical Profile (BPP) Score", purpose: "Need for urgent delivery", kind: "score",
    keywords: ["bpp", "biophysical profile", "fetal", "nst", "non-stress test", "amniotic fluid", "antenatal testing", "manning"],
    fields: [sel("br", "Fetal breathing (≥ 1 episode of rhythmic breathing ≥ 30 s in 30 min)", [["Present", 2], ["Absent", 0]]), sel("mv", "Fetal movement (≥ 3 discrete body or limb movements)", [["Present", 2], ["Absent", 0]]), sel("tone", "Fetal tone (≥ 1 extension with return to flexion)", [["Present", 2], ["Absent", 0]]),
      sel("afv", "Amniotic fluid (a pocket ≥ 2 cm in 2 perpendicular planes)", [["Normal", 2], ["Decreased (largest pocket ≤ 2 cm)", 0]]), sel("nst", "Non-stress test (≥ 2 accelerations of ≥ 15 bpm for ≥ 15 s in 20–40 min)", [["Reactive", 2], ["Non-reactive (0–1 acceleration)", 0], ["Not done", 0]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const us = v.s("br") + v.s("mv") + v.s("tone") + v.s("afv"), noNst = v.raw("nst") === "2", afv0 = v.s("afv") === 0;
      if (noNst) return us === 8 ? { value: "8/8", detail: "Normal: no fetal indication to intervene; repeat weekly (twice weekly in diabetes and post-term) or per protocol.", tone: "ok" } : { value: `${us}/8`, detail: "An NST can be skipped only when all four ultrasound items score 2. Do the NST.", tone: "warn" };
      const s = us + v.s("nst");
      const [d, tone]: [string, Tone] = s === 10 || (s === 8 && !afv0) ? ["Normal: no fetal indication to intervene; repeat weekly (twice weekly in diabetes and post-term) or per protocol.", "ok"]
        : s === 8 ? ["Decreased fluid: chronic asphyxia suspected; deliver.", "danger"]
        : s === 6 ? [afv0 ? "Possible asphyxia with abnormal fluid: deliver." : "Possible asphyxia: deliver if > 36 weeks with a favourable cervix; otherwise repeat, deliver if repeat ≤ 6, observe if > 6.", afv0 ? "danger" : "warn"]
        : s === 4 ? ["Probable asphyxia: repeat the same day; deliver if ≤ 6.", "danger"]
        : ["Almost certain asphyxia: deliver. Consult neonatology.", "danger"];
      return { value: `${s}/10`, detail: d, tone };
    },
    reference: "Manning FA et al. Am J Obstet Gynecol 1980;136(6):787-795"
  },
  reuse(urology, "periop-anticoagulation", "ob-periop-anticoagulation", 24),
  {
    id: "asco-endocrine-hr", number: 26, name: "Adjuvant Endocrine Therapy for HR-positive Breast Cancer", purpose: "ASCO guideline", kind: "score",
    keywords: ["adjuvant endocrine therapy", "breast cancer", "hr-positive", "tamoxifen", "aromatase inhibitor", "ovarian suppression", "asco", "guideline"],
    summary: ["Postmenopausal: tamoxifen 10 y, AI 5 y, tamoxifen 5 y then AI up to 5 y (total up to 10 y), or tamoxifen 2–3 y then AI up to 5 y (total 7–8 y).", "Pre/perimenopausal: tamoxifen 5 y; then tamoxifen to 10 y if still pre/perimenopausal or unknown, or tamoxifen to 10 y or AI up to 5 y if definitively postmenopausal.", "Extended therapy: offer extended AI to 10 y total if node-positive; node-negative by recurrence risk (not low-risk); never > 10 y total.", "Switches: AI stopped before 5 y → tamoxifen to 5 y total; intolerant of one AI → tamoxifen or another AI.", "Ovarian suppression (premenopausal): add for stage II–III where chemotherapy is advised, may add for higher-risk stage I–II; not for node-negative T1a/T1b; 5 years.", "Men: tamoxifen. Do not use CYP2D6 genotype; avoid strong CYP2D6 inhibitors (paroxetine, fluoxetine, bupropion) with tamoxifen."],
    reference: "Burstein HJ et al. J Clin Oncol 2019;37(5):423-438"
  },
  reuse(palliative, "asco-her2-negative", "ob-asco-her2-negative", 27),
  {
    id: "acep-early-pregnancy", number: 28, name: "ED Evaluation and Management in Early Pregnancy", purpose: "ACEP guideline", kind: "score",
    keywords: ["early pregnancy", "ectopic", "ectopic pregnancy", "beta-hcg", "hcg", "pelvic ultrasound", "vaginal bleeding", "acep", "guideline"],
    summary: ["Symptomatic pregnant patient (abdominal pain and/or vaginal bleeding), any β-hCG level: perform or obtain a pelvic ultrasound (Level B).", "Indeterminate ultrasound: do not use the β-hCG value to exclude ectopic pregnancy (Level B).", "Indeterminate ultrasound: obtain specialty consultation or arrange close outpatient follow-up (Level C)."],
    reference: "Hahn SA et al. Ann Emerg Med 2017;69(2):241-250"
  },
  reuse(radiology, "figo-ovarian", "ob-figo-ovarian", 29),
  {
    id: "esmo-hereditary-crc", number: 30, name: "Hereditary Colorectal Cancer Syndromes", purpose: "ESMO guideline", kind: "score",
    keywords: ["hereditary colorectal cancer", "lynch", "fap", "mutyh", "mmr", "msi", "polyposis", "esmo", "guideline"],
    summary: ["Test all CRCs for MMR deficiency (IHC and/or MSI); alternative: all CRC < 70 y and ≥ 70 y meeting revised Bethesda criteria.", "MLH1/PMS2 loss: test BRAF V600E or MLH1 promoter methylation first; if neither, germline testing. Loss of MSH2, MSH6 or PMS2: germline testing of the matching gene(s) (incl. EPCAM).", "> 10 adenomas: consider germline APC and/or MUTYH testing.", "Lynch: colonoscopy every 1–2 y from 20–25 y (or 5 y before the youngest case); yearly gynaecological exam, pelvic ultrasound and endometrial biopsy from 30–35 y; consider hysterectomy + BSO after childbearing; test and treat H. pylori.", "Classic FAP: sigmoidoscopy/colonoscopy every 1–2 y from 10–11 y, yearly once adenomas found; colectomy for heavy burden or high-grade dysplasia; OGD from 25–30 y by Spigelman stage; consider yearly thyroid ultrasound.", "Attenuated FAP and MUTYH-associated polyposis: colonoscopy every 2 y from 18–20 y (yearly once adenomas found). Familial CRC X: colonoscopy every 3–5 y from 5–10 y before the youngest case.", "After colectomy: rectum every 6–12 months; ileoanal pouch every 6 months to 5 y by polyp burden."],
    reference: "Stoffel EM et al. J Clin Oncol 2015;33(2):209-217"
  },
  {
    id: "hark", number: 31, name: "HARK", purpose: "Detects intimate partner violence", kind: "score",
    keywords: ["hark", "intimate partner violence", "ipv", "domestic violence", "abuse", "screening"],
    fields: [chk("h", "Humiliation: humiliated or emotionally abused by partner or ex-partner?"), chk("a", "Afraid: afraid of partner or ex-partner?"), chk("r", "Rape: raped or forced into any kind of sexual activity by partner or ex-partner?"), chk("k", "Kick: kicked, hit, slapped or otherwise physically hurt by partner or ex-partner?")],
    compute: (v) => ipvResult(v.total() > 0, `${v.total()} of 4`, " Within the last year; sensitivity 81%, specificity 95% in women; not validated in men."),
    reference: "Sohal H et al. BMC Fam Pract 2007;8:49"
  },
  reuse(transfusion, "iut-volume", "ob-iut-volume", 32),
  {
    id: "acg-liver-pregnancy", number: 33, name: "Liver Disease and Pregnancy", purpose: "ACG guideline", kind: "score",
    keywords: ["liver disease", "pregnancy", "cholestasis", "icp", "hellp", "aflp", "acute fatty liver", "hepatitis b", "acg", "guideline"],
    summary: ["Abnormal liver tests: same work-up as non-pregnant. Ultrasound for biliary disease; MRI without gadolinium in 2nd–3rd trimester; CT judiciously. Endoscopy safe, ideally in the 2nd trimester.", "Symptomatic gallstones: early laparoscopic cholecystectomy; ERCP if strongly indicated. Haemangioma/FNH: no surveillance; hepatic adenoma: ultrasound monitoring.", "Chronic liver disease: continue AIH therapy, UDCA for PBC and Wilson therapy; screen for varices in 2nd trimester if portal hypertension; after transplant continue all drugs except mycophenolate.", "HBV: HBIG + vaccine for the infant; tenofovir in 3rd trimester if HBV DNA > 200,000 IU/mL; no caesarean for HBV; breastfeeding allowed. HCV: screen if risk factors; no treatment in pregnancy.", "Acute hepatitis: test HAV, HBV, HEV, HSV; empiric acyclovir if HSV suspected.", "ICP: UDCA 10–15 mg/kg/day; deliver at 37 weeks. Pre-eclampsia with liver involvement is severe; HELLP: prompt delivery (consider platelets if 40,000–50,000); AFLP: prompt delivery and test mother and child for LCHAD deficiency."],
    reference: "Tran TT et al. Am J Gastroenterol 2016;111(2):176-194"
  },
  reuse(transfusion, "rhig-dose", "ob-rhig-dose", 34),
  {
    id: "sgo-neoadjuvant-ovarian", number: 35, name: "Neoadjuvant Chemotherapy for Advanced Ovarian Cancer", purpose: "SGO/ASCO guideline", kind: "score",
    keywords: ["neoadjuvant chemotherapy", "ovarian cancer", "nact", "cytoreduction", "debulking", "sgo", "asco", "guideline"],
    summary: ["Suspected stage IIIC–IV: a gynaecological oncologist decides primary cytoreductive surgery (PCS) candidacy before any therapy, with CT abdomen/pelvis and chest imaging.", "High perioperative risk or low chance of cytoreduction to < 1 cm → neoadjuvant chemotherapy (NACT).", "Fit with a high chance of < 1 cm cytoreduction at acceptable morbidity → PCS preferred; fit and potentially resectable → NACT or PCS both acceptable.", "Before NACT: histological confirmation (core biopsy preferred); cytology with CA-125:CEA > 25 only if biopsy is impossible.", "NACT: platinum/taxane doublet; interval cytoreductive surgery after ≤ 4 cycles if response or stable disease.", "Progression on NACT: alternative chemotherapy, trial or end-of-life care; surgery only for palliation."],
    reference: "Wright AA et al. J Clin Oncol 2016;34(28):3460-3473"
  },
  {
    id: "ovat", number: 36, name: "Ongoing Violence Assessment Tool (OVAT)", purpose: "Detects intimate partner violence in ED", kind: "score",
    keywords: ["ovat", "ongoing violence", "intimate partner violence", "ipv", "domestic violence", "emergency", "screening"],
    fields: [chk("weapon", "Past month: has your partner threatened you with a weapon?"), chk("beaten", "Past month: has your partner beaten you so badly that you had to seek medical care?"), chk("kill", "Past month: has your partner acted like they would like to kill you?"), sel("respect", "Past month: has your partner had no respect for your feelings?", [["Never", 1], ["Rarely", 2], ["Occasionally", 3], ["Frequently", 4], ["Very frequently", 5]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const pos = v.c("weapon") || v.c("beaten") || v.c("kill") || v.s("respect") >= 3;
      return ipvResult(pos, pos ? "Positive" : "Negative", pos ? " Assess imminent danger (lethality, weapon access, children) and keep the patient safe on site." : "");
    },
    reference: "Weiss SJ et al. Violence Vict 2003;18(2):131-141"
  },
  {
    id: "astro-endometrial", number: 37, name: "Postoperative Radiation Therapy for Endometrial Cancer", purpose: "ASTRO guideline", kind: "score",
    keywords: ["endometrial cancer", "radiation therapy", "radiotherapy", "brachytherapy", "ebrt", "adjuvant", "astro", "guideline"],
    summary: ["IA G1–2 endometrioid without intermediate/high-risk factors: no adjuvant RT.", "IB G1–2 or myoinvasive IA G3 without high-risk factors: vaginal brachytherapy (VBT); with high-risk factors (substantial LVSI): EBRT (conditional).", "IB G3 or stage II endometrioid: EBRT. Myoinvasive IA high-risk histology: VBT ± chemotherapy; IB–II high-risk histology: EBRT + chemotherapy (conditional).", "Stage III–IVA any histology: EBRT + chemotherapy (conditional); systemic therapy recommended.", "Technique: IMRT with daily IGRT; EBRT 45–50.4 Gy in 1.8–2 Gy fractions; VBT to the proximal third to half of the vagina; VBT boost if cervical stromal involvement or close/positive margin.", "Molecular testing recommended: TP53-mutated → chemotherapy + RT; MMRd or POLE-mutant (IB–IIIC2) → RT without chemotherapy (conditional)."],
    reference: "Harkenrider MM et al. Pract Radiat Oncol 2023;13(1):41-65"
  },
  {
    id: "acp-breast-screening", number: 39, name: "Screening for Breast Cancer in Average-Risk Women", purpose: "ACP guideline", kind: "score",
    keywords: ["breast cancer screening", "mammography", "mammogram", "average risk", "acp", "guideline"],
    fields: [num("age", "Age", "years"), yesNo("avg", "Average risk (no prior breast cancer or high-risk lesion, no BRCA or other high-risk mutation, no chest radiation at a young age)"), yesNo("le", "Life expectancy ≤ 10 years")],
    compute: (v) => {
      const a = v.n("age");
      if (!ok(a) || !v.allSelected()) return null;
      if (v.s("avg") === 0) return { value: "Not covered", detail: "Not average risk: use a high-risk screening pathway.", tone: "warn" };
      const [val, d, tone]: [string, string, Tone] = a >= 75 || v.s("le") === 1 ? ["Stop screening", "Age ≥ 75 or life expectancy ≤ 10 years: stop screening.", "info"] : a >= 50 ? ["Biennial mammography", "Age 50–74: offer mammography every 2 years.", "ok"] : a >= 40 ? ["Discuss", "Age 40–49: discuss benefits and harms of mammography; harms outweigh benefits for most.", "info"] : ["Not recommended", "Under 40: the statement does not recommend screening.", "info"];
      return { value: val, detail: `${d} Do not use clinical breast examination for screening. (USPSTF 2024: mammography every 2 years from 40 to 74.)`, tone };
    },
    reference: "Qaseem A et al. Ann Intern Med 2019;170(8):547-560"
  },
  {
    id: "swede", number: 40, name: "Swede Score", purpose: "High-grade cervical lesions", kind: "score",
    keywords: ["swede", "colposcopy", "colposcopic", "cin", "cin2", "cervical lesion", "cervix"],
    fields: [sel("aceto", "Aceto uptake", [["None or transparent", 0], ["Shady, milky", 1], ["Distinct, opaque white", 2]]), sel("marg", "Margins and surface", [["Diffuse", 0], ["Sharp but irregular, jagged, geographical satellites", 1], ["Sharp and even, difference in surface level (incl. cuffing)", 2]]), sel("vess", "Vessels", [["Fine, regular", 0], ["Absent", 1], ["Coarse or atypical", 2]]),
      sel("size", "Lesion size", [["< 5 mm", 0], ["5–15 mm or 2 quadrants", 1], ["> 15 mm, 3–4 quadrants, or endocervically undefined", 2]]), sel("iod", "Iodine staining", [["Brown", 0], ["Faintly or patchy yellow", 1], ["Distinct yellow", 2]])],
    compute: points([[7, "< 8: biopsy based on clinical suspicion (≥ 4–5 often proposed as a biopsy threshold).", "warn"], [10, "≥ 8: concerning for a high-grade lesion (CIN 2+); consider excisional treatment at the same visit.", "danger"]]),
    reference: "Strander B et al. Acta Obstet Gynecol Scand 2005;84(10):1013-1017"
  },
  {
    id: "vaco", number: 41, name: "VACO Index for COVID-19 Mortality", purpose: "30-day COVID mortality", kind: "score",
    keywords: ["vaco", "covid", "covid-19", "sars-cov-2", "mortality", "charlson", "prognosis"],
    fields: [num("age", "Age", "years"), sex, sel("dm", "Diabetes", [["None", 0], ["Without complications", 1], ["With complications", 2]]), chk("copd", "Chronic pulmonary disease"), chk("renal", "Renal disease", 2), chk("pvd", "Peripheral vascular disease"), chk("chf", "Congestive heart failure"), chk("dem", "Dementia"),
      sel("ca", "Cancer", [["None", 0], ["Non-skin cancer", 2], ["Metastatic", 6]]), chk("stroke", "Stroke"), sel("liver", "Liver disease", [["None", 0], ["Mild", 1], ["Moderate to severe", 3]]), chk("mi", "Myocardial infarction"), chk("pud", "Peptic ulcer disease"), chk("para", "Paralysis"), chk("aids", "AIDS", 6), chk("rheum", "Rheumatologic disease")],
    compute: (v) => {
      const age = v.n("age");
      if (!ok(age) || age < 20 || !v.allSelected()) return null;
      const cci = v.total() - v.s("sex");
      const ageT = age < 50 ? -2.228678713 : age < 55 ? 0 : age < 60 ? 0.400599289 : age < 65 ? 0.941322019 : age < 70 ? 1.295007128 : age < 75 ? 1.629533438 : age < 80 ? 1.763345763 : age < 90 ? 1.927443543 : 2.018752269;
      const cciT = age >= 85 ? 1.529325519 : cci === 0 ? 0 : cci <= 3 ? 0.612122574 : cci <= 5 ? 0.825072847 : cci <= 9 ? 0.956099733 : 1.395164653;
      const x = ageT + (v.s("sex") === 1 ? 0.322291449 : 0) + cciT + (v.c("mi") || v.c("pvd") ? 0.267265312 : 0) - 4.216058062, p = 100 / (1 + Math.exp(-x));
      const [lab, tone]: [string, Tone] = p < 8.75 ? ["Lower risk (bottom 50%)", "ok"] : p < 16.05 ? ["Moderate risk", "warn"] : p < 21.25 ? ["High risk", "danger"] : ["Extreme risk", "danger"];
      return { value: `${r(p, 1)}%`, detail: `${lab}: 30-day all-cause mortality after COVID-19 (Charlson ${cci}). Derived early in the pandemic in VA patients; may overestimate current mortality.`, tone };
    },
    reference: "King JT Jr et al. PLoS One 2020;15(11):e0241825"
  },
  {
    id: "wast", number: 42, name: "Woman Abuse Screening Tool (WAST)", purpose: "Detects intimate partner violence", kind: "score",
    keywords: ["wast", "woman abuse screening tool", "intimate partner violence", "ipv", "domestic violence", "abuse", "screening"],
    fields: [sel("q1", "In general, how would you describe your relationship?", [["No tension", 1], ["Some tension", 2], ["A lot of tension", 3]]), sel("q2", "Do you and your partner work out arguments with:", [["No difficulty", 1], ["Some difficulty", 2], ["Great difficulty", 3]]),
      ...WAST_EXTRA.map(([k, l]) => sel(k, `If both answers above are the last option: ${l}`, [["Never", 1], ["Sometimes", 2], ["Often", 3]]))],
    compute: (v) => {
      const s1 = v.s("q1"), s2 = v.s("q2");
      if (!Number.isFinite(s1) || !Number.isFinite(s2)) return null;
      if (s1 < 3 || s2 < 3) return ipvResult(false, `${s1 + s2} points`, " WAST-Short not positive; the additional questions are not needed.");
      const extra = WAST_EXTRA.map(([k]) => v.s(k));
      if (extra.some((x) => !Number.isFinite(x))) return { value: "Short form positive", detail: "Both short-form answers are the highest option: answer the 6 additional questions.", tone: "warn" };
      const s = s1 + s2 + extra.reduce((a, b) => a + b, 0);
      return ipvResult(s >= 13, `${s} points`, " Positive is ≥ 13.");
    },
    reference: "Brown JB et al. Fam Med 1996;28(6):422-428"
  }
];

const PHOENIX_MAP: [number, number][] = [[31, 17], [39, 25], [44, 31], [45, 32], [49, 36], [52, 38]];
const MAS: [string, string, string[]][] = [["act", "Activity", ["Moves all 4 extremities voluntarily or on command", "Moves 2 extremities", "Unable to move extremities"]], ["resp", "Respiration", ["Breathes deeply and coughs freely", "Dyspnoea, shallow or limited breathing", "Apnoeic"]], ["circ", "Circulation", ["BP ± 20 mmHg of pre-anaesthetic level", "BP ± 20–50 mmHg", "BP ± > 50 mmHg"]], ["cons", "Consciousness", ["Fully awake", "Arousable on calling", "Not responding"]], ["sat", "O2 saturation", ["Maintains SpO2 > 92% on room air", "Needs O2 to keep SpO2 > 90%", "SpO2 < 90% even with O2"]]];
const PARSAP: [string, string, string[]][] = [["dress", "Dressing", ["Dry and clean", "Wet but stationary or marked", "Growing area of wetness"]], ["pain", "Pain", ["Pain free", "Mild pain handled by oral medication", "Severe pain needing parenteral medication"]], ["amb", "Ambulation", ["Able to stand up and walk straight", "Vertigo when erect", "Dizziness when supine"]], ["feed", "Fasting/feeding", ["Able to drink fluids", "Nauseated", "Nausea and vomiting"]], ["urine", "Urine output", ["Has voided", "Unable to void but comfortable", "Unable to void and uncomfortable"]]];
const sel210 = (k: string, l: string, o: string[]) => sel(k, l, [[o[0], 2], [o[1], 1], [o[2], 0]]);

/** Critical Care (Pediatric) tools not already in the Pediatrics list; shown under Pediatrics. */
const pedsCritical: Omit<Tool, "specialty">[] = [
  {
    id: "map", number: 101, name: "Mean Arterial Pressure (MAP)", purpose: "Calculates mean arterial pressure", kind: "calculator",
    keywords: ["map", "mean arterial pressure", "blood pressure", "perfusion", "haemodynamics", "hemodynamics", "shock"],
    fields: [num("sbp", "Systolic BP", "mmHg"), num("dbp", "Diastolic BP", "mmHg")],
    compute: (v) => {
      if (!ok(v.n("sbp"), v.n("dbp"))) return null;
      const m = (v.n("sbp") + 2 * v.n("dbp")) / 3;
      return { value: `${r(m, 1)} mmHg`, detail: "MAP ≥ 60 mmHg is generally needed for organ perfusion (adult septic shock target ≥ 65). In children use age-specific targets (see Phoenix Sepsis Score MAP bands).", tone: m < 60 ? "warn" : "info" };
    },
    reference: "MDCalc calc/74 (standard haemodynamic formula)"
  },
  reuse(allergy, "hscore", "ped-hscore", 102),
  {
    id: "mentzer", number: 103, name: "Mentzer Index", purpose: "Beta thalassaemia vs iron deficiency", kind: "calculator",
    keywords: ["mentzer", "thalassaemia", "thalassemia", "iron deficiency", "microcytic anaemia", "microcytic anemia", "mcv", "rbc"],
    fields: [num("mcv", "MCV", "fL"), num("rbc", "RBC count", "×10¹²/L")],
    compute: (v) => {
      if (!ok(v.n("mcv"), v.n("rbc"))) return null;
      const m = r(v.n("mcv") / v.n("rbc"), 1);
      return { value: `${m}`, detail: `${m < 13 ? "< 13: beta thalassaemia trait more likely; confirm with haemoglobin electrophoresis." : m > 13 ? "> 13: iron deficiency anaemia more likely; confirm with iron studies." : "13: indeterminate."} Screening index only.`, tone: "info" };
    },
    reference: "Mentzer WC Jr. Lancet 1973;1(7808):882"
  },
  {
    id: "winters", number: 104, name: "Winters' Formula for Metabolic Acidosis Compensation", purpose: "Expected pCO2 in metabolic acidosis", kind: "calculator",
    keywords: ["winters", "winter's formula", "metabolic acidosis", "compensation", "pco2", "paco2", "bicarbonate", "abg"],
    fields: [num("hco3", "Bicarbonate", "mmol/L"), num("pco2", "Measured PaCO2 (optional)", "mmHg")],
    compute: (v) => {
      if (!ok(v.n("hco3"))) return null;
      const e = 1.5 * v.n("hco3") + 8, lo = r(e - 2, 1), hi = r(e + 2, 1), p = v.n("pco2");
      const cmp = ok(p) ? (p > e + 2 ? " Measured PaCO2 is above the range: concomitant respiratory acidosis." : p < e - 2 ? " Measured PaCO2 is below the range: concomitant respiratory alkalosis." : " Measured PaCO2 is within the range: appropriate respiratory compensation.") : "";
      return { value: `${lo}–${hi} mmHg`, detail: `Expected PaCO2 ${r(e, 1)} ± 2 mmHg. Use only in a primary metabolic acidosis.${cmp}`, tone: ok(p) && (p > e + 2 || p < e - 2) ? "warn" : "info" };
    },
    reference: "Albert MS, Dell RB, Winters RW. Ann Intern Med 1967;66(2):312-322"
  },
  {
    id: "sodium-deficit", number: 105, name: "Sodium Deficit in Hyponatremia", purpose: "Sodium deficit amount", kind: "calculator",
    keywords: ["sodium deficit", "hyponatraemia", "hyponatremia", "sodium", "total body water", "hypertonic saline"],
    fields: [sex, sel("grp", "Age group", [["Child", 0], ["Adult", 0]]), num("wt", "Weight", "kg"), num("na", "Serum sodium", "mmol/L"), num("goal", "Desired sodium", "mmol/L")],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("wt"), v.n("na"), v.n("goal"))) return null;
      const f = v.raw("grp") === "0" || v.s("sex") === 1 ? 0.6 : 0.5, tbw = v.n("wt") * f, d = tbw * (v.n("goal") - v.n("na"));
      return { value: `${r(d, 0)} mmol`, detail: `Total body water ${r(tbw, 1)} L (factor ${f}). Raise sodium by no more than about 8–10 mmol/L in 24 h (6–8 if high risk of osmotic demyelination); use the Sodium Correction Rate calculator to choose the fluid and rate.`, tone: "info" };
    },
    reference: "Adrogue HJ, Madias NE. N Engl J Med 2000;342(21):1581-1589"
  },
  {
    id: "parkland", number: 106, name: "Parkland Formula for Burns", purpose: "24-hour burn fluid requirement", kind: "calculator",
    keywords: ["parkland", "burns", "burn", "fluid resuscitation", "tbsa", "lactated ringer", "rule of nines"],
    fields: [num("wt", "Weight", "kg"), num("tbsa", "TBSA burned (partial and full thickness only)", "%")],
    compute: (v) => {
      if (!ok(v.n("wt"), v.n("tbsa"))) return null;
      const t = 4 * v.n("wt") * v.n("tbsa");
      return { value: `${fmt(t)} mL / 24 h`, detail: `First 8 h from the burn: ${fmt(t / 2)} mL (${fmt(t / 16)} mL/h); next 16 h: ${fmt(t / 2)} mL (${fmt(t / 32)} mL/h). Lactated Ringer's. Titrate to urine output 0.5–1 mL/kg/h in children < 30 kg; children also need dextrose maintenance fluid.`, tone: "info" };
    },
    reference: "Baxter CR, Shires T. Ann N Y Acad Sci 1968;150(3):874-894"
  },
  {
    id: "phoenix-sepsis", number: 107, name: "Phoenix Sepsis Score", purpose: "Sepsis and septic shock in children", kind: "score",
    keywords: ["phoenix", "sepsis", "septic shock", "pediatric sepsis", "paediatric sepsis", "organ dysfunction", "picu"],
    fields: [sel("age", "Age", [["< 1 month", 0], ["1–11 months", 0], ["1 to < 2 years", 0], ["2 to < 5 years", 0], ["5 to < 12 years", 0], ["12–17 years", 0]]),
      sel("sup", "Respiratory support", [["None", 0], ["Any support other than invasive ventilation", 0], ["Invasive mechanical ventilation (IMV)", 0]]), num("pao2", "PaO2", "mmHg"), num("spo2", "SpO2 (used only if ≤ 97%)", "%"), num("fio2", "FiO2", "fraction"),
      sel("vaso", "Vasoactive agents", [["None", 0], ["1", 0], ["≥ 2", 0]]), num("lac", "Lactate", "mmol/L"), num("map", "Mean arterial pressure", "mmHg"),
      num("plt", "Platelets", "×10³/µL"), num("inr", "INR"), num("dd", "D-dimer", "mg/L FEU"), num("fib", "Fibrinogen", "mg/dL"), num("gcs", "GCS"), chk("pupils", "Both pupils fixed", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const sup = Number(v.raw("sup")), fio = v.n("fio2") > 1 ? v.n("fio2") / 100 : v.n("fio2");
      const pf = ok(v.n("pao2"), fio) ? v.n("pao2") / fio : NaN, sf = ok(v.n("spo2"), fio) && v.n("spo2") <= 97 ? v.n("spo2") / fio : NaN;
      let resp = 0;
      if (sup > 0 && (pf < 400 || sf < 292)) resp = 1;
      if (sup === 2) { if (pf < 100 || sf < 148) resp = 3; else if (pf <= 200 || sf <= 220) resp = 2; }
      const [m0, m1] = PHOENIX_MAP[Number(v.raw("age"))], mp = v.n("map"), lac = v.n("lac");
      const cv = Number(v.raw("vaso")) + (lac >= 11 ? 2 : lac >= 5 ? 1 : 0) + (!Number.isFinite(mp) ? 0 : mp >= m0 ? 0 : mp >= m1 ? 1 : 2);
      const coag = Math.min(2, [v.n("plt") < 100, v.n("inr") > 1.3, v.n("dd") > 2, v.n("fib") < 100].filter(Boolean).length);
      const neuro = v.c("pupils") ? 2 : v.n("gcs") <= 10 ? 1 : 0, t = resp + cv + coag + neuro;
      const verdict = t >= 2 ? (cv >= 1 ? "Septic shock (sepsis with cardiovascular subscore ≥ 1)" : "Sepsis") : "Does not meet Phoenix sepsis criteria";
      return { value: `${t} ${t === 1 ? "point" : "points"}`, detail: `${verdict}, if infection is suspected. Respiratory ${resp}, cardiovascular ${cv}, coagulation ${coag}, neurological ${neuro}. Use the worst values in the first 24 h; missing data score 0.`, tone: t >= 2 ? "danger" : "ok" };
    },
    reference: "Schlapbach LJ et al. JAMA 2024;331(8):665-674"
  },
  {
    id: "ttkg", number: 108, name: "Transtubular Potassium Gradient (TTKG)", purpose: "Assesses hyper/hypokalaemia", kind: "calculator",
    keywords: ["ttkg", "transtubular potassium gradient", "potassium", "hypokalaemia", "hyperkalaemia", "hypokalemia", "hyperkalemia", "aldosterone"],
    fields: [num("uk", "Urine potassium", "mmol/L"), num("sk", "Serum potassium", "mmol/L"), num("uosm", "Urine osmolality", "mOsm/kg"), num("sosm", "Serum osmolality", "mOsm/kg"), num("una", "Urine sodium (optional, validity check)", "mmol/L")],
    compute: (v) => {
      if (!ok(v.n("uk"), v.n("sk"), v.n("uosm"), v.n("sosm"))) return null;
      const t = (v.n("uk") * v.n("sosm")) / (v.n("sk") * v.n("uosm"));
      const valid = v.n("uosm") > v.n("sosm") && (!Number.isFinite(v.n("una")) || v.n("una") > 25);
      return { value: `${r(t, 1)}`, detail: `${valid ? "" : "Not interpretable: needs urine osmolality > serum osmolality and urine sodium > 25 mmol/L. "}Normal diet ≈ 8–9. Hypokalaemia: < 3 non-renal loss, > 7 renal wasting. Hyperkalaemia: < 7 (especially < 5) suggests hypoaldosteronism or resistance; > 10 is a normal response. Interpret with caution (urea recycling).`, tone: valid ? "info" : "warn" };
    },
    reference: "West ML et al. Miner Electrolyte Metab 1986;12(4):234-238"
  },
  reuse(allergy, "respiratory-score-asthma", "ped-respiratory-score", 109),
  {
    id: "aldrete", number: 110, name: "Aldrete Score", purpose: "Readiness for PACU discharge", kind: "score",
    keywords: ["aldrete", "pacu", "recovery", "post-anaesthesia", "post-anesthesia", "discharge", "parsap", "anaesthesia"],
    fields: [...MAS.map(([k, l, o]) => sel210(k, l, o)), ...PARSAP.map(([k, l, o]) => sel210(k, `Optional PARSAP: ${l.toLowerCase()}`, o))],
    compute: (v) => {
      const mas = MAS.map(([k]) => v.s(k));
      if (mas.some((x) => !Number.isFinite(x))) return null;
      const m = mas.reduce((a, b) => a + b, 0), zero = mas.includes(0), ex = PARSAP.map(([k]) => v.s(k));
      const p = ex.every(Number.isFinite) ? m + ex.reduce((a, b) => a + b, 0) : NaN;
      const ready = m >= 9 && !zero;
      return { value: Number.isFinite(p) ? `MAS ${m} · PARSAP ${p}` : `MAS ${m}`, detail: `${ready ? "MAS ≥ 9: ready for Phase II or inpatient unit if clinically stable." : "MAS < 9 or an item scores 0: find the cause and continue PACU-level monitoring."}${Number.isFinite(p) ? (p >= 18 ? " PARSAP ≥ 18: fit for discharge home if pain controlled, minimal PONV, safe walking and an escort." : " PARSAP < 18: not yet fit for discharge home.") : ""} Pain, PONV, bleeding and the surgical site are checked separately.`, tone: ready ? "ok" : "warn" };
    },
    reference: "Aldrete JA. J Clin Anesth 1995;7(1):89-91"
  },
  reuse(radiology, "chalice", "ped-chalice", 111),
  {
    id: "wound-closure", number: 112, name: "Wound Closure Classification", purpose: "Classifies wound closure types", kind: "score",
    keywords: ["wound closure", "primary intention", "secondary intention", "tertiary intention", "delayed primary closure", "laceration", "wound"],
    fields: [sel("w", "Wound", [["Clean, minimal tissue loss (e.g. surgical wound, clean laceration)", 1], ["Significant tissue loss, devitalised edges, ulceration or abscess cavity", 2], ["Grossly contaminated, with or without tissue loss", 3]])],
    compute: (v) => {
      const w = v.s("w");
      if (!Number.isFinite(w)) return null;
      return [{ value: "Primary intention", detail: "Close at presentation with sutures, staples, adhesive or tape.", tone: "ok" as Tone }, { value: "Secondary intention", detail: "Leave open to heal by granulation, contraction and epithelialisation.", tone: "info" as Tone }, { value: "Tertiary intention", detail: "Delayed primary closure: clean, debride and observe; close after about 3–5 days once clean.", tone: "warn" as Tone }][w - 1];
    },
    reference: "Leaper DJ, Harding KG. Wounds: Biology and Management. OUP 1998"
  }
];

const OPIOIDS: [string, number][] = [["Codeine (mg)", 0.15], ["Dihydrocodeine (mg)", 0.25], ["Fentanyl transdermal patch (mcg/h)", 2.4], ["Fentanyl buccal/sublingual/lozenge (mcg)", 0.13], ["Fentanyl nasal spray (mcg)", 0.16], ["Hydrocodone (mg)", 1], ["Hydromorphone (mg)", 5], ["Levorphanol (mg)", 11], ["Meperidine (mg)", 0.1], ["Methadone (mg)", 4.7], ["Morphine (mg)", 1], ["Oxycodone (mg)", 1.5], ["Oxymorphone (mg)", 3], ["Pentazocine (mg)", 0.37], ["Tapentadol (mg)", 0.4], ["Tramadol (mg)", 0.2]];
const opioidRow = (n: number): Field[] => [sel(`o${n}`, `Opioid ${n}`, OPIOIDS.map(([l], i) => [l, i + 1])), num(`d${n}`, `Opioid ${n}: dose per administration (patch: mcg/h)`), num(`n${n}`, `Opioid ${n}: doses per day`)];
const CIWAB_Q = ["Do you feel irritable?", "Do you feel fatigued?", "Do you feel tense?", "Do you have difficulty concentrating?", "Do you have any loss of appetite?", "Any numbness or burning on your face, hands or feet?", "Do you feel your heart racing (palpitations)?", "Does your head feel full or achy?", "Do you feel any muscle aches or stiffness?", "Do you feel anxious, nervous or jittery?", "Do you feel upset?", "How restful was your sleep last night?", "Do you feel weak?", "Do you think you didn't have enough sleep last night?", "Any visual disturbances (light sensitivity, blurred vision)?", "Are you fearful?", "Have you been worrying about possible misfortunes lately?"];
const CIWAB_SCALE = ["Not at all", "A little", "Moderately", "Quite a bit", "Extremely"];
const ORT_ITEMS: [string, string, number, number][] = [["fa", "Family history: alcohol abuse", 1, 3], ["fi", "Family history: illegal drug abuse", 2, 3], ["fp", "Family history: prescription drug abuse", 4, 4], ["pa", "Personal history: alcohol abuse", 3, 3], ["pi", "Personal history: illegal drug abuse", 4, 4], ["pp", "Personal history: prescription drug abuse", 5, 5], ["age", "Age 16–45 years", 1, 1], ["sa", "History of preadolescent sexual abuse", 3, 0], ["psy", "ADD, OCD, bipolar disorder or schizophrenia", 2, 2], ["dep", "Depression", 1, 1]];
const ALCOHOLS: [string, number, number][] = [["Ethanol", 0.79, 4.6], ["Methanol", 0.79, 3.2], ["Ethylene glycol", 1.11, 6.2], ["Isopropanol", 0.79, 6.0]];
const DIRE: [string, string, string[]][] = [
  ["dx", "Diagnosis", ["Benign chronic condition, minimal objective findings or no definite diagnosis", "Slowly progressive condition with moderate pain, or fixed condition with moderate objective findings", "Advanced condition with severe pain and objective findings"]],
  ["intract", "Intractability", ["Few therapies tried, passive role", "Most customary treatments tried but not fully engaged, or barriers present", "Fully engaged in appropriate treatments with inadequate response"]],
  ["psych", "Risk: psychological", ["Serious personality dysfunction or mental illness interfering with care", "Personality or mental health interferes moderately", "Good communication, no significant dysfunction or mental illness"]],
  ["chem", "Risk: chemical health", ["Active or very recent illicit drug use, excessive alcohol or prescription drug abuse", "Uses medications to cope with stress, or chemical dependence in remission", "No chemical dependence history, not drug-focused"]],
  ["rel", "Risk: reliability", ["Numerous problems (misuse, missed appointments)", "Occasional difficulties but generally reliable", "Highly reliable"]],
  ["soc", "Risk: social support", ["Life in chaos, little support, loss of most life roles", "Reduction in some relationships and roles", "Supportive relationships, working or in school, no isolation"]],
  ["eff", "Efficacy", ["Poor function or minimal relief despite moderate–high doses", "Moderate benefit, or insufficient information", "Good improvement in pain, function and quality of life on stable doses"]]
];
const GMAWS: [string, string, string[]][] = [
  ["tremor", "Tremor", ["None", "Present with arms extended", "Present with arms at rest"]],
  ["sweat", "Sweating", ["None", "Moist skin", "Drenching sweat"]],
  ["halluc", "Hallucinations", ["None", "Uncertain, or reported but not distressed", "Present and distressed"]],
  ["orient", "Orientation", ["Oriented", "Uncertain or disoriented in one domain", "Disoriented in ≥ 2 domains"]],
  ["agit", "Agitation", ["None", "Anxious or restless", "Distressed or pacing"]]
];

/** Toxicology tools; shared tools are reused under a tox- prefix. */
const toxicology: Omit<Tool, "specialty">[] = [
  reuse(rehab, "cockcroft-gault", "tox-cockcroft-gault", 1),
  {
    id: "qtc", number: 2, name: "Corrected QT Interval (QTc)", purpose: "Corrects QT for heart rate extremes", kind: "calculator",
    keywords: ["qtc", "qt interval", "corrected qt", "bazett", "fridericia", "framingham", "hodges", "torsades", "ecg", "long qt"],
    fields: [num("hr", "Heart rate", "beats/min"), num("qt", "QT interval", "ms"), sel("formula", "Formula", [["Bazett", 0], ["Fridericia", 1], ["Framingham", 2], ["Hodges", 3]]), sex],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("hr"), v.n("qt"))) return null;
      const hr = v.n("hr"), qt = v.n("qt"), rr = 60 / hr;
      const all = [qt / Math.sqrt(rr), qt / Math.cbrt(rr), qt + 154 * (1 - rr), qt + 1.75 * (hr - 60)].map((x) => r(x, 0));
      const q = all[v.s("formula")], lim = v.s("sex") === 1 ? 450 : 460;
      const verdict = q > 500 ? "> 500 ms: high risk of torsades de pointes; review QT-prolonging drugs, K+, Mg2+ and Ca2+." : q > lim ? `Prolonged (> ${lim} ms).` : q < 350 ? "Short QT (< 350 ms)." : "Normal.";
      return { value: `${q} ms`, detail: `${verdict} Bazett ${all[0]}, Fridericia ${all[1]}, Framingham ${all[2]}, Hodges ${all[3]} ms. Bazett over-corrects above 100/min and under-corrects below 60/min; prefer Fridericia or Framingham at extremes. With QRS > 120 ms, consider the JT interval.`, tone: q > 500 ? "danger" : q > lim || q < 350 ? "warn" : "ok" };
    },
    reference: "Bazett HC. Heart 1920;7:353-370. Fridericia LS. Acta Med Scand 1920;53:469-486. Sagie A et al. Am J Cardiol 1992;70(7):797-801. Hodges M et al. J Am Coll Cardiol 1983;1:694"
  },
  {
    id: "mme", number: 3, name: "Morphine Milligram Equivalents (MME) Calculator", purpose: "Total daily MME", kind: "calculator",
    keywords: ["mme", "morphine milligram equivalents", "morphine equivalent", "opioid", "opioid dose", "cdc", "overdose risk", "naloxone"],
    fields: [...opioidRow(1), ...opioidRow(2), ...opioidRow(3)],
    compute: (v) => {
      let total = 0, rows = 0;
      for (const n of [1, 2, 3]) {
        const o = v.s(`o${n}`);
        if (!Number.isFinite(o)) continue;
        const factor = OPIOIDS[o - 1][1], patch = o === 3;
        if (!ok(v.n(`d${n}`)) || (!patch && !ok(v.n(`n${n}`)))) return null;
        total += v.n(`d${n}`) * (patch ? 1 : v.n(`n${n}`)) * factor;
        rows++;
      }
      if (rows === 0) return null;
      const t = r(total, 1);
      return { value: `${t} MME/day`, detail: `${t >= 90 ? "≥ 90 MME/day: substantially higher overdose risk; avoid escalating without careful justification." : t >= 50 ? "≥ 50 MME/day: increased overdose risk; reassess benefits and risks and offer naloxone." : "< 50 MME/day."} For risk assessment only: do not use MME to convert one opioid to another. Buprenorphine is not included. Methadone uses the single CDC 2022 factor (4.7).`, tone: t >= 90 ? "danger" : t >= 50 ? "warn" : "ok" };
    },
    reference: "Dowell D et al. CDC Clinical Practice Guideline for Prescribing Opioids for Pain, 2022. MMWR Recomm Rep 2022;71(3):1-95"
  },
  reuse(tools, "steroid-conversion", "tox-steroid-conversion", 4),
  {
    id: "gcs", number: 5, name: "Glasgow Coma Scale (GCS)", purpose: "Coma severity from eye, verbal, motor response", kind: "score",
    keywords: ["gcs", "glasgow coma scale", "coma", "consciousness", "head injury", "eye verbal motor", "intubate"],
    fields: [
      sel("e", "Eye opening", [["Spontaneously", 4], ["To sound", 3], ["To pressure", 2], ["None", 1], ["Not testable (e.g. eyes swollen shut)", 0]]),
      sel("v", "Verbal response", [["Oriented", 5], ["Confused", 4], ["Words", 3], ["Sounds", 2], ["None", 1], ["Not testable (e.g. intubated)", 0]]),
      sel("m", "Motor response", [["Obeys commands", 6], ["Localising", 5], ["Normal flexion", 4], ["Abnormal flexion", 3], ["Extension", 2], ["None", 1]])
    ],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const e = v.s("e"), vb = v.s("v"), m = v.s("m"), comp = `E${e || "NT"} V${vb || "T"} M${m}`;
      if (e === 0 || vb === 0) return { value: comp, detail: "A component is not testable: report the components rather than a single total (e.g. 10T when intubated). Motor score is the most predictive.", tone: "info" };
      const t = e + vb + m;
      return { value: `GCS ${t}`, detail: `${comp}. ${t <= 8 ? "3–8: severe (GCS ≤ 8: consider airway protection)." : t <= 12 ? "9–12: moderate." : "13–15: mild."} In poisoning a low GCS may be reversible (opioids, sedatives) and predicts outcome less well than in trauma.`, tone: t <= 8 ? "danger" : t <= 12 ? "warn" : "ok" };
    },
    reference: "Teasdale G, Jennett B. Lancet 1974;2(7872):81-84. Teasdale G et al. Lancet Neurol 2014;13(8):844-854"
  },
  {
    id: "serum-osmolality", number: 6, name: "Serum Osmolality/Osmolarity", purpose: "Expected osmolarity vs measured, for unmeasured compounds", kind: "calculator",
    keywords: ["osmolality", "osmolarity", "osmolal gap", "osmolar gap", "toxic alcohol", "methanol", "ethylene glycol", "sodium", "glucose", "bun"],
    fields: [num("na", "Sodium", "mEq/L"), num("glu", "Glucose", "mg/dL"), num("bun", "BUN", "mg/dL"), num("etoh", "Ethanol (optional)", "mg/dL"), num("meas", "Measured osmolality (optional)", "mOsm/kg")],
    compute: (v) => {
      if (!ok(v.n("na"), v.n("glu"), v.n("bun"))) return null;
      const calc = 2 * v.n("na") + v.n("glu") / 18 + v.n("bun") / 2.8 + (ok(v.n("etoh")) ? v.n("etoh") / 3.7 : 0), c = r(calc, 0);
      if (!ok(v.n("meas"))) return { value: `${c} mOsm/kg`, detail: "Calculated osmolarity; normal about 275–295. Enter the measured osmolality to get the osmolal gap.", tone: "info" };
      const gap = r(v.n("meas") - calc, 0);
      return { value: `Gap ${gap} mOsm/kg`, detail: `Calculated ${c} mOsm/kg. ${gap > 10 ? "Gap > 10: unmeasured osmoles, e.g. toxic alcohols, ethanol (if not entered), mannitol, ketoacidosis, lactic acidosis, renal failure." : "Gap within about −10 to +10."} A normal gap does not exclude toxic alcohol ingestion. Rough level (mg/dL): gap × 3.2 methanol, × 6.2 ethylene glycol, × 6.0 isopropanol.`, tone: gap > 10 ? "warn" : "ok" };
    },
    reference: "Purssell RA et al. Ann Emerg Med 2001;38(6):653-659. Kraut JA, Kurtz I. Clin J Am Soc Nephrol 2008;3(1):208-225"
  },
  {
    id: "anion-gap", number: 7, name: "Serum Anion Gap", purpose: "Evaluates metabolic acidosis", kind: "calculator",
    keywords: ["anion gap", "metabolic acidosis", "hagma", "delta ratio", "delta gap", "albumin corrected", "mudpiles", "gold markk"],
    fields: [num("na", "Sodium", "mEq/L"), num("cl", "Chloride", "mEq/L"), num("hco3", "Bicarbonate", "mEq/L"), num("alb", "Albumin (optional)", "g/dL"), num("k", "Potassium (optional; only if your lab includes K+)", "mEq/L")],
    compute: (v) => {
      if (!ok(v.n("na"), v.n("cl"), v.n("hco3"))) return null;
      const hco3 = v.n("hco3"), ag = v.n("na") + (ok(v.n("k")) ? v.n("k") : 0) - v.n("cl") - hco3;
      const cag = ok(v.n("alb")) ? ag + 2.5 * (4 - v.n("alb")) : ag, parts = [`Anion gap ${r(ag, 0)}`];
      if (ok(v.n("alb"))) parts.push(`albumin-corrected ${r(cag, 0)}`);
      if (cag > 12 && hco3 < 24) {
        const dr = r((cag - 12) / (24 - hco3), 1);
        parts.push(`delta ratio ${dr} (${dr < 0.4 ? "normal-gap hyperchloraemic acidosis" : dr < 0.8 ? "mixed HAGMA + NAGMA" : dr <= 2 ? "pure HAGMA" : "HAGMA with metabolic alkalosis or compensated respiratory acidosis"})`);
      }
      const msg = cag > 12 ? "Elevated: high anion gap metabolic acidosis (GOLD MARRK: glycols, 5-oxoproline, L- and D-lactate, methanol, aspirin, renal failure, rhabdomyolysis, ketoacidosis; also iron, isoniazid, cyanide, metformin, CO)." : cag < 3 ? "Low: hypoalbuminaemia, lithium, bromide or iodide, paraproteinaemia." : "Normal about 3–11 (use your lab's range).";
      return { value: `${r(cag, 0)} mEq/L`, detail: `${parts.join("; ")}. ${msg}`, tone: cag > 12 ? "warn" : "ok" };
    },
    reference: "Kraut JA, Madias NE. Clin J Am Soc Nephrol 2007;2(1):162-174. Figge J et al. Crit Care Med 1998;26(11):1807-1810"
  },
  {
    id: "maddrey", number: 8, name: "Maddrey's Discriminant Function for Alcoholic Hepatitis", purpose: "Prognosis and steroid benefit in alcoholic hepatitis", kind: "calculator",
    keywords: ["maddrey", "discriminant function", "alcoholic hepatitis", "steroids", "prednisolone", "liver", "bilirubin", "prothrombin time"],
    fields: [num("pt", "Patient prothrombin time", "s"), num("ptc", "Control prothrombin time", "s"), num("bili", "Total bilirubin", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("pt"), v.n("ptc"), v.n("bili"))) return null;
      const d = r(4.6 * (v.n("pt") - v.n("ptc")) + v.n("bili"), 1);
      return { value: `${d}`, detail: d >= 32 ? "≥ 32: severe alcoholic hepatitis; 1-month mortality about 30–50% untreated. Consider prednisolone 40 mg/day for 28 days if no contraindication (infection, GI bleeding, renal failure); reassess at day 7 with the Lille model." : "< 32: mild to moderate; 1-month mortality about 0–10%; steroids not indicated.", tone: d >= 32 ? "danger" : "ok" };
    },
    reference: "Maddrey WC et al. Gastroenterology 1978;75(2):193-199. Carithers RL et al. Ann Intern Med 1989;110(9):685-690"
  },
  {
    id: "abg-analyzer", number: 9, name: "Arterial Blood Gas (ABG) Analyzer", purpose: "Interprets ABG", kind: "calculator",
    keywords: ["abg", "arterial blood gas", "acid base", "acidosis", "alkalosis", "compensation", "a-a gradient", "anion gap", "ph", "paco2"],
    fields: [num("ph", "pH"), num("paco2", "PaCO2", "mmHg"), num("hco3", "HCO3", "mEq/L"), sel("chron", "Respiratory disorder", [["Acute", 0], ["Chronic", 1]]),
      num("na", "Sodium (optional)", "mEq/L"), num("cl", "Chloride (optional)", "mEq/L"), num("alb", "Albumin (optional)", "g/dL"),
      num("pao2", "PaO2 (optional)", "mmHg"), num("fio2", "FiO2 (optional)", "fraction"), num("age", "Age (optional)", "years")],
    compute: (v) => {
      const ph = v.n("ph"), pc = v.n("paco2"), h = v.n("hco3");
      if (!ok(ph, pc, h)) return null;
      const chronic = v.raw("chron") === "1", out: string[] = [];
      let primary = "Normal acid–base status", tone: Tone = "ok";
      if (ph < 7.35) {
        tone = "warn";
        if (h < 22 && pc > 45) primary = "Mixed metabolic and respiratory acidosis";
        else if (h < 22) { primary = "Metabolic acidosis"; const e = 1.5 * h + 8; out.push(`Expected PaCO2 ${r(e - 2, 1)}–${r(e + 2, 1)} (Winters): ${pc > e + 2 ? "added respiratory acidosis" : pc < e - 2 ? "added respiratory alkalosis" : "appropriate compensation"}`); }
        else if (pc > 45) { primary = `${chronic ? "Chronic" : "Acute"} respiratory acidosis`; const e = 24 + ((pc - 40) / 10) * (chronic ? 3.5 : 1); out.push(`Expected HCO3 about ${r(e, 1)}: ${h > e + 2 ? "added metabolic alkalosis" : h < e - 2 ? "added metabolic acidosis" : "appropriate compensation"}`); }
        else primary = "Acidaemia without a clear primary pattern; recheck values";
      } else if (ph > 7.45) {
        tone = "warn";
        if (h > 26 && pc < 35) primary = "Mixed metabolic and respiratory alkalosis";
        else if (h > 26) { primary = "Metabolic alkalosis"; const e = 0.7 * (h - 24) + 40; out.push(`Expected PaCO2 ${r(e - 2, 1)}–${r(e + 2, 1)}: ${pc > e + 2 ? "added respiratory acidosis" : pc < e - 2 ? "added respiratory alkalosis" : "appropriate compensation"}`); }
        else if (pc < 35) { primary = `${chronic ? "Chronic" : "Acute"} respiratory alkalosis`; const e = 24 - ((40 - pc) / 10) * (chronic ? 5 : 2); out.push(`Expected HCO3 about ${r(e, 1)}: ${h > e + 2 ? "added metabolic alkalosis" : h < e - 2 ? "added metabolic acidosis" : "appropriate compensation"}`); }
        else primary = "Alkalaemia without a clear primary pattern; recheck values";
      } else if ((pc > 45 || pc < 35) && (h > 26 || h < 22)) { primary = "Normal pH with abnormal PaCO2 and HCO3: probable mixed disorder"; tone = "warn"; }
      if (ok(v.n("na"), v.n("cl"))) {
        const ag = v.n("na") - v.n("cl") - h, cag = ok(v.n("alb")) ? ag + 2.5 * (4 - v.n("alb")) : ag;
        out.push(`Anion gap ${r(cag, 0)}${ok(v.n("alb")) ? " (albumin-corrected)" : ""}${cag > 12 && h < 24 ? `, delta ratio ${r((cag - 12) / (24 - h), 1)}` : ""}`);
      }
      if (ok(v.n("pao2"), v.n("fio2"))) {
        const fio = v.n("fio2") > 1 ? v.n("fio2") / 100 : v.n("fio2"), aa = fio * 713 - pc / 0.8 - v.n("pao2");
        out.push(`A–a gradient ${r(aa, 0)} mmHg${ok(v.n("age")) ? ` (expected on room air about ${r(v.n("age") / 4 + 4, 0)})` : ""}`);
      }
      return { value: primary, detail: `${out.length ? out.join(". ") + ". " : ""}Toxicology patterns: salicylates = respiratory alkalosis + HAGMA; toxic alcohols, metformin, iron, cyanide = HAGMA; opioids and sedatives = respiratory acidosis.`, tone };
    },
    reference: "Berend K, de Vries AP, Gans RO. N Engl J Med 2014;371(15):1434-1445. Albert MS et al. Ann Intern Med 1967;66(2):312-322"
  },
  reuse(palliative, "cows", "tox-cows", 11),
  reuse(pedsCritical, "winters", "tox-winters", 13),
  {
    id: "lille", number: 14, name: "Lille Model for Alcoholic Hepatitis", purpose: "Mortality in steroid-refractory alcoholic hepatitis", kind: "calculator",
    keywords: ["lille", "alcoholic hepatitis", "steroid response", "corticosteroids", "prednisolone", "day 7 bilirubin", "liver"],
    fields: [num("age", "Age", "years"), num("alb", "Albumin, day 0", "g/L"), num("b0", "Bilirubin, day 0", "µmol/L"), num("b7", "Bilirubin, day 7", "µmol/L"), num("cr", "Creatinine, day 0", "mg/dL"), num("pt", "Prothrombin time, day 0", "s")],
    compute: (v) => {
      if (!ok(v.n("age"), v.n("alb"), v.n("b0"), v.n("b7"), v.n("cr"), v.n("pt"))) return null;
      const R = 3.19 - 0.101 * v.n("age") + 0.147 * v.n("alb") + 0.0165 * (v.n("b0") - v.n("b7")) - 0.206 * (v.n("cr") > 1.3 ? 1 : 0) - 0.0065 * v.n("b0") - 0.0096 * v.n("pt");
      const l = r(Math.exp(-R) / (1 + Math.exp(-R)), 2);
      return { value: `${l}`, detail: `${l >= 0.45 ? "≥ 0.45: non-responder to corticosteroids; 6-month survival about 25%; consider stopping steroids." : "< 0.45: responder; 6-month survival about 85%; continue steroids to complete 28 days."} Refined: complete responder ≤ 0.16, partial 0.16–0.56, null ≥ 0.56.`, tone: l >= 0.45 ? "danger" : "ok" };
    },
    reference: "Louvet A et al. Hepatology 2007;45(6):1348-1354. Mathurin P et al. Gut 2011;60(2):255-260"
  },
  reuse(rehab, "pawss", "tox-pawss", 15),
  {
    id: "ciwa-b", number: 16, name: "Clinical Institute Withdrawal Assessment Scale-Benzodiazepines (CIWA-B)", purpose: "Benzodiazepine withdrawal severity", kind: "score",
    keywords: ["ciwa-b", "ciwa", "benzodiazepine withdrawal", "benzodiazepine", "withdrawal", "taper"],
    fields: [
      ...CIWAB_Q.map((q, i) => sel(`q${i + 1}`, `${i + 1}. ${q}`, (i === 11 ? [...CIWAB_SCALE].reverse() : CIWAB_SCALE).map((l, j) => [l, j] as [string, number]))),
      sel("q18", "18. Behaviour (observer)", [["None, normal activity", 0], ["Restless", 1], ["Between restless and pacing", 2], ["Paces back and forth, unable to sit still", 3], ["Unable to remain seated", 4]]),
      sel("q19", "19. Tremor, arms extended (observer)", [["None", 0], ["Not visible, can be felt in fingers", 1], ["Visible but mild", 2], ["Moderate with arms extended", 3], ["Severe with arms not extended", 4]]),
      sel("q20", "20. Sweating, feel palms (observer)", [["None visible", 0], ["Barely perceptible, palms moist", 1], ["Palms and forehead moist, reports armpit sweating", 2], ["Beads of sweat on forehead", 3], ["Severe drenching sweats", 4]])
    ],
    compute: points([[0, "No withdrawal symptoms. Serial scores are more useful than a single score.", "ok"], [20, "1–20: mild withdrawal. Use serial scores to guide the pace of taper.", "ok"], [40, "21–40: moderate withdrawal.", "warn"], [60, "41–60: severe withdrawal.", "danger"], [80, "61–80: very severe withdrawal.", "danger"]]),
    reference: "Busto UE, Sykora K, Sellers EM. J Clin Psychopharmacol 1989;9(6):412-416"
  },
  reuse(tools, "acetaminophen-nac", "tox-acetaminophen-nac", 17),
  reuse(sleep, "cage", "tox-cage", 18),
  reuse(tools, "pgcs", "tox-pgcs", 19),
  {
    id: "carg-tt", number: 20, name: "Cancer and Aging Research Group Chemotherapy Toxicity Tool (CARG-TT)", purpose: "Severe chemo toxicity risk in older patients", kind: "score",
    keywords: ["carg", "carg-tt", "chemotherapy toxicity", "geriatric oncology", "older adults", "elderly", "chemo"],
    fields: [chk("age", "Age ≥ 72 years", 2), chk("gigu", "Cancer type GI or GU", 2), chk("std", "Standard dosing (not reduced) at first cycle", 2), chk("poly", "Polychemotherapy (> 1 drug)", 2),
      chk("hb", "Haemoglobin < 11 g/dL (male) or < 10 g/dL (female)", 3), chk("crcl", "Creatinine clearance < 34 mL/min (Jelliffe, ideal weight)", 3), chk("hear", "Hearing fair, poor or totally deaf", 2),
      chk("fall", "≥ 1 fall in the last 6 months", 3), chk("meds", "Needs some help or unable to take own medications", 1), chk("walk", "Walking one block limited somewhat or a lot", 2),
      chk("social", "Decreased social activity because of physical or emotional health", 1)],
    compute: tally([[5, "0–5: low risk (about 30%) of grade 3–5 chemotherapy toxicity.", "ok"], [9, "6–9: intermediate risk (about 52%).", "warn"], [23, "10–23: high risk (about 83%). Discuss risks; consider dose reduction, closer monitoring or a geriatric assessment.", "danger"]]),
    reference: "Hurria A et al. J Clin Oncol 2011;29(25):3457-3465. Hurria A et al. J Clin Oncol 2016;34(20):2366-2371"
  },
  {
    id: "kings-college", number: 21, name: "King's College Criteria for Acetaminophen Toxicity", purpose: "Who needs urgent liver transplant referral", kind: "score",
    keywords: ["king's college", "kings college", "acetaminophen", "paracetamol", "liver failure", "transplant", "hepatic encephalopathy"],
    fields: [num("ph", "Arterial pH (after fluid resuscitation)"), num("inr", "INR"), num("cr", "Creatinine", "mg/dL"), sel("he", "Hepatic encephalopathy grade", [["None", 0], ["Grade I", 1], ["Grade II", 2], ["Grade III", 3], ["Grade IV", 4]]),
      num("lac4", "Arterial lactate at about 4 h (optional)", "mmol/L"), num("lac12", "Arterial lactate after fluid resuscitation, about 12 h (optional)", "mmol/L")],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("ph"))) return null;
      const why: string[] = [];
      if (v.n("ph") < 7.3) why.push("arterial pH < 7.30");
      if (v.n("inr") > 6.5 && v.n("cr") > 3.4 && v.s("he") >= 3) why.push("INR > 6.5, creatinine > 3.4 mg/dL and grade III–IV encephalopathy");
      if (v.n("lac4") > 3.5) why.push("lactate > 3.5 mmol/L at 4 h (modified)");
      if (v.n("lac12") > 3) why.push("lactate > 3.0 mmol/L after resuscitation (modified)");
      return why.length
        ? { value: "Criteria met", detail: `Met by ${why.join("; ")}. Poor prognosis without transplant: refer urgently to a liver transplant centre.`, tone: "danger" }
        : { value: "Criteria not met", detail: "Does not guarantee survival (high specificity, modest sensitivity); reassess serially. The three-part criterion must be met within 24 hours.", tone: "ok" };
    },
    reference: "O'Grady JG et al. Gastroenterology 1989;97(2):439-445. Bernal W et al. Lancet 2002;359(9306):558-563"
  },
  {
    id: "phenytoin-correction", number: 22, name: "Phenytoin (Dilantin) Correction for Albumin/Renal Failure", purpose: "Corrects phenytoin level", kind: "calculator",
    keywords: ["phenytoin", "dilantin", "albumin", "sheiner-tozer", "winter-tozer", "corrected phenytoin", "drug level", "renal failure"],
    fields: [num("level", "Measured total phenytoin", "mcg/mL"), num("alb", "Albumin", "g/dL"), noYes("renal", "CrCl < 10 mL/min or on dialysis", 0, 1), sel("coef", "Coefficient (normal renal function)", [["0.2 (Sheiner-Tozer)", 0.2], ["0.275 (bromocresol green at 37 °C)", 0.275]])],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("level"), v.n("alb"))) return null;
      const c = r(v.n("level") / ((v.s("renal") === 1 ? 0.1 : v.s("coef")) * v.n("alb") + 0.1), 1);
      return { value: `${c} mcg/mL`, detail: `Corrected total phenytoin. Therapeutic 10–20. ${c > 50 ? "> 50: coma, seizures." : c > 40 ? "> 40: lethargy, confusion." : c > 30 ? "> 30: ataxia, slurred speech." : c > 20 ? "> 20: nystagmus." : c < 10 ? "Below the therapeutic range." : "Within the therapeutic range."} Measure a free level when possible (therapeutic 1–2 mcg/mL).`, tone: c > 20 ? "danger" : c < 10 ? "warn" : "ok" };
    },
    reference: "Sheiner LB, Tozer TN. Clinical Pharmacology 1978. Kiang TK, Ensom MH. Clin Pharmacokinet 2016;55(4):421-434"
  },
  {
    id: "ort", number: 23, name: "Opioid Risk Tool (ORT) for Narcotic Abuse", purpose: "Opioid-related aberrant behavior risk", kind: "score",
    keywords: ["ort", "opioid risk tool", "opioid misuse", "aberrant behaviour", "aberrant behavior", "chronic pain", "substance abuse"],
    fields: [sex, ...ORT_ITEMS.map(([k, l]) => chk(k, l, 0))],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const male = v.s("sex") === 1, s = ORT_ITEMS.reduce((a, [k, , fem, mal]) => a + (v.c(k) ? (male ? mal : fem) : 0), 0);
      return band(s, [[3, "0–3: low risk (about 6%) of aberrant opioid-related behaviour.", "ok"], [7, "4–7: moderate risk (about 28%).", "warn"], [26, "≥ 8: high risk (about 91%). Scale monitoring (urine drug testing, PDMP, agreements) to risk.", "danger"]]);
    },
    reference: "Webster LR, Webster RM. Pain Med 2005;6(6):432-442"
  },
  reuse(tools, "wat-1", "tox-wat-1", 24),
  {
    id: "abic", number: 26, name: "ABIC Score for Alcoholic Hepatitis", purpose: "Survival in alcoholic hepatitis", kind: "calculator",
    keywords: ["abic", "alcoholic hepatitis", "age bilirubin inr creatinine", "survival", "liver"],
    fields: [num("age", "Age", "years"), num("bili", "Total bilirubin", "mg/dL"), num("inr", "INR"), num("cr", "Creatinine", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("age"), v.n("bili"), v.n("inr"), v.n("cr"))) return null;
      const s = r(v.n("age") * 0.1 + v.n("bili") * 0.08 + v.n("inr") * 0.8 + v.n("cr") * 0.3, 2);
      return { value: `${s}`, detail: s >= 9 ? "≥ 9.0: high risk; 90-day survival about 25%." : s >= 6.71 ? "6.71–8.99: intermediate risk; 90-day survival about 70%." : "< 6.71: low risk; 90-day survival about 100%.", tone: s >= 9 ? "danger" : s >= 6.71 ? "warn" : "ok" };
    },
    reference: "Dominguez M et al. Am J Gastroenterol 2008;103(11):2747-2756"
  },
  {
    id: "antivenom-crofab", number: 27, name: "Antivenom Dosing Algorithm", purpose: "Doses CroFab antivenom for pit viper bites", kind: "score",
    keywords: ["antivenom", "crofab", "fabav", "snakebite", "snake bite", "pit viper", "rattlesnake", "crotalid", "envenomation"],
    fields: [sel("step", "Current situation", [["No signs of envenomation (dry bite)", 0], ["Signs of envenomation: initial dose", 1], ["Severe or life-threatening envenomation: initial dose", 2], ["Not controlled 1 h after a dose", 3], ["Initial control achieved", 4], ["Recurrence after control", 5]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const out: [string, string][] = [
        ["No antivenom", "Observe ≥ 8 h (12–24 h for rattlesnake, with lab checks); repeat labs before discharge."],
        ["4–6 vials IV", "Give over 60 min; reassess 1 h after the dose. Initial control = local progression halted, coagulation improving, systemic signs resolved."],
        ["8–12 vials IV", "Give over 60 min; reassess 1 h after the dose."],
        ["Repeat 4–6 vials IV", "Repeat until initial control is achieved."],
        ["2 vials every 6 h × 3 doses", "Maintenance at 6, 12 and 18 h; may be omitted with close observation by an expert."],
        ["2 vials IV", "Additional dose as needed for recurrence."]
      ];
      const [value, detail] = out[v.s("step")];
      return { value, detail: `${detail} Same dose for adults and children (not weight-based). Mark the leading edge of swelling every 15–30 min; avoid cutting, suction, ice, tourniquets and NSAIDs. Anavip uses a different schedule. Contact poison control.`, tone: v.s("step") === 0 ? "ok" : "warn" };
    },
    reference: "Lavonas EJ et al. BMC Emerg Med 2011;11:2. CroFab prescribing information"
  },
  {
    id: "atropine-dosing", number: 28, name: "Atropine Dosing for Cholinesterase Inhibitor Toxicity", purpose: "Atropine dose for cholinesterase inhibitor toxicity", kind: "calculator",
    keywords: ["atropine", "organophosphate", "carbamate", "cholinesterase inhibitor", "nerve agent", "atropinisation", "atropinization", "pralidoxime"],
    fields: [sel("pt", "Patient", [["Adult", 0], ["Child", 1]]), num("wt", "Weight (child)", "kg"), num("prev", "Previous bolus dose (blank if none yet)", "mg"), noYes("atro", "Atropinised (clear chest, HR > 80, SBP > 80, dry axillae)", 0, 1), num("load", "Total loading dose given so far", "mg")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const child = v.s("pt") === 1, wt = v.n("wt");
      if (child && !ok(wt)) return null;
      if (v.s("atro") === 1) {
        if (!ok(v.n("load"))) return null;
        const L = v.n("load");
        return { value: child ? `${r(0.02 * wt, 2)}–${r(0.08 * wt, 2)} mg/h` : `${r(0.1 * L, 1)}–${r(0.2 * L, 1)} mg/h`, detail: `Maintenance infusion (${child ? "0.02–0.08 mg/kg/h" : "10–20% of the total loading dose per hour"}). Signs of atropine toxicity (confusion, hyperthermia, absent bowel sounds, urinary retention): stop, then restart at about 70–80% of the rate. Give pralidoxime for organophosphates.`, tone: "info" };
      }
      if (ok(v.n("prev"))) return { value: `${r(v.n("prev") * 2, 1)} mg IV`, detail: "Not atropinised: double the previous dose and reassess in 5 min. The endpoint is drying of respiratory secretions, not heart rate or pupil size; tachycardia is not a contraindication.", tone: "warn" };
      return child
        ? { value: `${r(Math.min(1, Math.max(0.1, 0.02 * wt)), 2)} mg IV`, detail: "Initial bolus 0.02 mg/kg (minimum 0.1 mg, maximum single dose 1 mg in children, 2–3 mg in adolescents). Reassess every 5 min; double the dose if not atropinised.", tone: "info" }
        : { value: "1–2 mg IV", detail: "Initial bolus (up to 3 mg in severe toxicity). Reassess every 5 min; double the dose (2 → 4 → 8 → 16 mg) until atropinised.", tone: "info" };
    },
    reference: "Eddleston M, Buckley NA, Eyer P, Dawson AH. Lancet 2008;371(9612):597-607. Eddleston M et al. Crit Care 2004;8(6):R391-R397"
  },
  reuse(rehab, "bam", "tox-bam", 29),
  {
    id: "crash", number: 30, name: "Chemotherapy Risk Assessment Scale for High-Age Patients (CRASH) Score", purpose: "Chemo toxicity risk in older patients", kind: "score",
    keywords: ["crash", "chemotherapy toxicity", "geriatric oncology", "older adults", "elderly", "chemo", "max2"],
    fields: [sel("chemo", "Chemotherapy toxicity (MAX2 index)", [["Low", 0], ["Intermediate", 1], ["High", 2]]), sel("dbp", "Diastolic BP", [["≤ 72 mmHg", 0], ["> 72 mmHg", 1]]), sel("iadl", "IADL score", [["26–29", 0], ["10–25", 1]]), sel("ldh", "LDH", [["0–459 U/L", 0], ["> 459 U/L", 2]]),
      sel("ecog", "ECOG performance status", [["0", 0], ["1–2", 1], ["3–4", 2]]), sel("mmse", "MMSE", [["30", 0], ["< 30", 2]]), sel("mna", "Mini Nutritional Assessment", [["28–30", 0], ["< 28", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const c = v.s("chemo"), heme = v.s("dbp") + v.s("iadl") + v.s("ldh") + c, non = v.s("ecog") + v.s("mmse") + v.s("mna") + c, comb = v.total();
      const pick = (s: number, b: [number, string][]) => (b.find(([m]) => s <= m) ?? b[b.length - 1])[1];
      const cat = pick(comb, [[3, "low (about 50%)"], [6, "intermediate-low (about 58%)"], [9, "intermediate-high (about 77%)"], [12, "high (about 79%)"]]);
      return { value: `${comb} points`, detail: `Combined risk ${cat}. Hematologic subscore ${heme}: ${pick(heme, [[1, "low (about 7%)"], [3, "intermediate-low (about 23%)"], [5, "intermediate-high (about 54%)"], [6, "high (about 100%)"]])} grade ≥ 4 toxicity. Non-hematologic subscore ${non}: ${pick(non, [[2, "low (about 33%)"], [4, "intermediate-low (about 46%)"], [6, "intermediate-high (about 67%)"], [8, "high (about 93%)"]])} grade ≥ 3 toxicity.`, tone: comb >= 7 ? "danger" : comb >= 4 ? "warn" : "ok" };
    },
    reference: "Extermann M et al. Cancer 2012;118(13):3377-3386"
  },
  {
    id: "digifab", number: 32, name: "DigiFab (Digoxin Immune Fab-Ovine) Dosing for Digoxin Poisoning", purpose: "Doses DigiFab for digoxin poisoning", kind: "calculator",
    keywords: ["digifab", "digoxin", "digoxin immune fab", "digibind", "digoxin toxicity", "antidote", "cardiac glycoside"],
    fields: [sel("sc", "Scenario", [["Known amount ingested", 0], ["Known serum digoxin level", 1], ["Acute, amount and level unknown", 2], ["Chronic, amount and level unknown", 3]]), sel("pt", "Patient", [["Adult", 0], ["Child", 1]]),
      num("mg", "Amount ingested (tablets × mg per tablet)", "mg"), num("lvl", "Serum digoxin (≥ 6 h after last dose)", "ng/mL"), num("wt", "Weight", "kg")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const sc = v.s("sc"), child = v.s("pt") === 1;
      let vials: number;
      if (sc === 0) { if (!ok(v.n("mg"))) return null; vials = Math.ceil((v.n("mg") * 0.8) / 0.5); }
      else if (sc === 1) { if (!ok(v.n("lvl"), v.n("wt"))) return null; vials = Math.ceil((v.n("lvl") * v.n("wt")) / 100); }
      else vials = sc === 2 ? 10 : child ? 1 : 6;
      return { value: `${vials} vial${vials === 1 ? "" : "s"} (${vials * 40} mg)`, detail: `${sc === 0 ? "Assumes 80% oral bioavailability (use 100% for liquid capsules or IV digoxin). " : sc === 2 ? "Give 10 more if the response is inadequate. " : ""}Infuse IV over 30 min (bolus in cardiac arrest). Total digoxin levels are uninterpretable after Fab; monitor K+.`, tone: "warn" };
    },
    reference: "DigiFab prescribing information. Chan BS, Buckley NA. Clin Toxicol 2014;52(8):824-836"
  },
  {
    id: "dire", number: 33, name: "DIRE Score for Opioid Treatment", purpose: "Compliance with chronic opioid treatment", kind: "score",
    keywords: ["dire", "opioid", "chronic opioid therapy", "long-term opioids", "chronic pain", "opioid compliance"],
    fields: DIRE.map(([k, l, o]) => sel(k, l, o.map((x, i) => [x, i + 1]))),
    compute: points([[13, "7–13: not a suitable candidate for long-term opioid analgesia.", "warn"], [21, "14–21: may be a good candidate for long-term opioid analgesia.", "ok"]]),
    reference: "Belgrade MJ, Schamber CD, Lindgren BR. J Pain 2006;7(9):671-681"
  },
  reuse(rehab, "dast-10", "tox-dast-10", 34),
  {
    id: "ethanol-estimate", number: 36, name: "Estimated Ethanol (and Toxic Alcohol) Serum Concentration Based on Ingestion", purpose: "Predicts ethanol concentration from ingestion", kind: "calculator",
    keywords: ["ethanol", "alcohol level", "blood alcohol", "methanol", "ethylene glycol", "isopropanol", "widmark", "toxic alcohol", "ingestion"],
    fields: [sel("alc", "Alcohol", ALCOHOLS.map(([l], i) => [l, i])), num("vol", "Volume ingested", "mL"), num("pct", "Concentration", "% v/v"), num("wt", "Weight", "kg"), num("vd", "Volume of distribution (optional, default 0.6)", "L/kg")],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("vol"), v.n("pct"), v.n("wt"))) return null;
      const [name, dens, mw] = ALCOHOLS[v.s("alc")], g = v.n("vol") * (v.n("pct") / 100) * dens, c = r((g * 100) / (dflt(v.n("vd"), 0.6) * v.n("wt")), 0);
      const toxic = v.s("alc") !== 0, note = toxic ? (v.s("alc") !== 3 && c >= 20 ? "≥ 20 mg/dL: start fomepizole; consider haemodialysis for high levels or acidosis." : "") : c > 300 ? "> 300 mg/dL: risk of coma and respiratory depression in non-tolerant patients." : c >= 80 ? "≥ 80 mg/dL: above the US legal driving limit." : "";
      return { value: `${c} mg/dL`, detail: `${name}: ${r(g, 1)} g ingested; peak about ${r(c / mw, 1)} mmol/L. ${note ? note + " " : ""}Worst case (complete absorption, no metabolism); actual levels are lower.${toxic ? "" : " Ethanol elimination about 15–20 mg/dL/h."}`, tone: (toxic && v.s("alc") !== 3 && c >= 20) || c > 300 ? "danger" : c >= 80 ? "warn" : "info" };
    },
    reference: "Widmark EMP 1932. Barceloux DG et al. J Toxicol Clin Toxicol 1999;37(5):537-560; 2002;40(4):415-446"
  },
  {
    id: "fomepizole", number: 37, name: "Fomepizole Dosing", purpose: "Doses fomepizole for methanol/ethylene glycol", kind: "calculator",
    keywords: ["fomepizole", "antizol", "methanol", "ethylene glycol", "toxic alcohol", "antifreeze", "antidote", "haemodialysis", "hemodialysis"],
    fields: [num("wt", "Weight", "kg"), sel("dose", "Dose number", [["1 (loading)", 0], ["2–5", 1], ["6 onward", 2]]), noYes("hd", "On haemodialysis", 0, 1)],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("wt"))) return null;
      const perKg = v.s("dose") === 1 ? 10 : 15, mg = r(perKg * v.n("wt"), 0), hd = v.s("hd") === 1;
      return { value: `${fmt(mg)} mg IV`, detail: `${perKg} mg/kg, ${hd ? "every 4 h during haemodialysis. At start of HD: no dose if < 6 h since the last dose, otherwise give the next scheduled dose. At end of HD: give half the next dose if the last dose was 1–3 h before, or the full dose if > 3 h; then resume every 12 h." : v.s("dose") === 0 ? "then 10 mg/kg every 12 h for 4 doses." : "every 12 h."} Infuse over 30 min in ≥ 100 mL NS or D5W. Continue until the level is < 20 mg/dL and the patient is asymptomatic with normal pH.`, tone: "info" };
    },
    reference: "Antizol prescribing information. Brent J et al. N Engl J Med 1999;340(11):832-838; 2001;344(6):424-429"
  },
  {
    id: "gahs", number: 38, name: "Glasgow Alcoholic Hepatitis Score", purpose: "Mortality in alcoholic hepatitis", kind: "score",
    keywords: ["gahs", "glasgow alcoholic hepatitis", "alcoholic hepatitis", "steroids", "mortality", "liver"],
    fields: [sel("age", "Age", [["< 50 years", 1], ["≥ 50 years", 2]]), sel("wbc", "WBC", [["< 15 ×10⁹/L", 1], ["≥ 15 ×10⁹/L", 2]]), sel("urea", "Urea", [["< 5 mmol/L (BUN < 14 mg/dL)", 1], ["≥ 5 mmol/L (BUN ≥ 14 mg/dL)", 2]]),
      sel("inr", "INR (or PT ratio)", [["< 1.5", 1], ["1.5–2.0", 2], ["> 2.0", 3]]), sel("bili", "Bilirubin", [["< 125 µmol/L (< 7.3 mg/dL)", 1], ["125–250 µmol/L (7.3–14.6 mg/dL)", 2], ["> 250 µmol/L (> 14.6 mg/dL)", 3]])],
    compute: points([[8, "< 9: lower risk; 28-day survival about 87% (84-day about 79%); no clear benefit from steroids.", "ok"], [12, "≥ 9: high risk; 28-day survival about 46% untreated. With Maddrey DF ≥ 32, corticosteroids improve survival (about 78% vs 52% at 28 days).", "danger"]]),
    reference: "Forrest EH et al. Gut 2005;54(8):1174-1179. Forrest EH et al. Gut 2007;56(12):1743-1746"
  },
  {
    id: "gmaws", number: 39, name: "Glasgow Modified Alcohol Withdrawal Scale (GMAWS)", purpose: "Monitors alcohol withdrawal severity", kind: "score",
    keywords: ["gmaws", "glasgow", "alcohol withdrawal", "withdrawal", "diazepam", "lorazepam", "benzodiazepine", "symptom triggered"],
    fields: GMAWS.map(([k, l, o]) => sel(k, l, o.map((x, i) => [x, i]))),
    compute: points([[0, "0: no benzodiazepine; reassess in 2 h.", "ok"], [3, "1–3: diazepam 10 mg PO/IV (or lorazepam 2 mg); reassess in 2 h.", "info"], [8, "4–8: diazepam 20 mg PO/IV (or lorazepam 4 mg); reassess in 1 h. Escalate if ≥ 8 for > 1 h.", "warn"], [10, "9–10: diazepam 20 mg (or lorazepam 4 mg); reassess in 1 h and seek senior review.", "danger"]]),
    reference: "McPherson A, Benson G, Forrest EH. Alcohol Alcohol 2012;47(6):712-718"
  },
  {
    id: "hiet", number: 40, name: "High-dose Insulin Euglycemia Therapy (HIET)", purpose: "Insulin dosing for CCB/beta blocker overdose", kind: "calculator",
    keywords: ["hiet", "high dose insulin", "hdi", "calcium channel blocker", "beta blocker", "ccb overdose", "insulin euglycaemia", "insulin euglycemia"],
    fields: [num("wt", "Weight", "kg"), num("glu", "Serum glucose", "mg/dL"), num("k", "Serum potassium (optional)", "mEq/L")],
    compute: (v) => {
      if (!ok(v.n("wt"), v.n("glu"))) return null;
      const w = v.n("wt"), k = v.n("k");
      const dex = v.n("glu") < 250 ? `Dextrose bolus ${r(Math.min(0.5 * w, 25), 1)} g (0.5 g/kg, max 25 g; adult 25 g = 50 mL D50, child D25 2 mL/kg). ` : "Glucose ≥ 250 mg/dL: no dextrose bolus needed. ";
      return { value: `${r(w, 0)} units bolus`, detail: `Regular insulin 1 unit/kg IV, then ${r(w, 0)} units/h (1 unit/kg/h; range 0.5–1), titrated up every 10–15 min by 1–2 units/kg/h to a maximum of about ${r(10 * w, 0)} units/h. ${dex}Dextrose infusion ${r(0.5 * w, 1)} g/h (0.5 g/kg/h), titrated to glucose 100–250 mg/dL. ${ok(k) && k < 2.8 ? "K+ < 2.8: replace potassium. " : ""}Keep K+ 2.8–3.5 mEq/L; check glucose every 15–30 min and K+ hourly. Endpoint: MAP > 65 mmHg and adequate perfusion.`, tone: "info" };
    },
    reference: "Engebretsen KM et al. Clin Toxicol 2011;49(4):277-283. St-Onge M et al. Crit Care Med 2017;45(3):e306-e315"
  },
  {
    id: "naloxone-drip", number: 42, name: "Naloxone Drip Dosing", purpose: "Doses naloxone for opioid overdose", kind: "calculator",
    keywords: ["naloxone", "narcan", "naloxone infusion", "naloxone drip", "opioid overdose", "methadone", "fentanyl", "respiratory depression"],
    fields: [num("bolus", "Effective bolus dose", "mg"), num("conc", "Infusion concentration (optional, default 4 mcg/mL)", "mcg/mL")],
    compute: (v) => {
      if (!ok(v.n("bolus"))) return null;
      const mgh = (2 / 3) * v.n("bolus"), c = dflt(v.n("conc"), 4);
      return { value: `${r(mgh, 2)} mg/h`, detail: `${fmt((mgh * 1000) / c)} mL/h at ${c} mcg/mL (e.g. 4 mg in 1,000 mL NS = 4 mcg/mL). Rebolus ${r(v.n("bolus") / 2, 2)} mg about 15 min after starting. Titrate to RR ≥ 12 and normal SpO2, not full consciousness. If withdrawal develops, stop for 30 min and restart at half the rate; observe ≥ 2 h after stopping.`, tone: "info" };
    },
    reference: "Goldfrank LR et al. Ann Emerg Med 1986;15(5):566-570. Boyer EW. N Engl J Med 2012;367(2):146-155"
  },
  {
    id: "ort-oud", number: 43, name: "Revised Opioid Risk Tool (ORT-OUD)", purpose: "Opioid abuse risk in chronic pain", kind: "score",
    keywords: ["ort-oud", "revised opioid risk tool", "opioid use disorder", "oud", "opioid risk", "chronic pain"],
    fields: [chk("fa", "Family history of alcohol abuse"), chk("fi", "Family history of illegal drug abuse"), chk("fp", "Family history of prescription drug abuse"), chk("pa", "Personal history of alcohol abuse"), chk("pi", "Personal history of illegal drug abuse"), chk("pp", "Personal history of prescription drug abuse"), chk("age", "Age 16–45 years"), chk("psy", "ADD, OCD, bipolar disorder or schizophrenia"), chk("dep", "Depression")],
    compute: tally([[2, "0–2: low risk of developing opioid use disorder.", "ok"], [9, "≥ 3: high risk; consider closer monitoring (PDMP, urine drug testing, more frequent visits), non-opioid options, naloxone and addiction referral if indicated.", "danger"]]),
    reference: "Cheatle MD et al. J Pain 2019;20(7):842-851"
  },
  reuse(tools, "crafft", "tox-crafft", 44)
];

type Item = [string, string, [string, number][]];
const items = (list: Item[]) => list.map(([k, l, op]) => sel(k, l, op));
const steps = (labels: string[], start = 0, step = 1): [string, number][] => labels.map((l, i) => [l, start + i * step]);
const pctAt = (s: number, table: number[], from = 0) => table[Math.min(Math.max(s - from, 0), table.length - 1)];
const VASC_RISK = [0.2, 0.6, 2.2, 3.2, 4.8, 7.2, 9.7, 11.2, 10.8, 12.2];
const NIH_ARM: [string, number][] = [["No drift", 0], ["Drift, does not hit bed", 1], ["Some effort against gravity", 2], ["No effort against gravity", 3], ["No movement", 4], ["Amputation or joint fusion (UN)", 0]];
const NIHSS_ITEMS: Item[] = [
  ["i1a", "1a. Level of consciousness", [["Alert", 0], ["Arouses to minor stimulation", 1], ["Needs repeated stimulation or pain", 2], ["Reflex posturing or unresponsive", 3]]],
  ["i1b", "1b. LOC questions (month, age)", [["Both correct", 0], ["One correct (or dysarthric, intubated, language barrier)", 1], ["Neither correct (aphasic or stuporous)", 2]]],
  ["i1c", "1c. LOC commands (eyes, grip)", [["Both correct", 0], ["One correct", 1], ["Neither correct", 2]]],
  ["i2", "2. Best gaze", [["Normal", 0], ["Partial gaze palsy", 1], ["Forced deviation", 2]]],
  ["i3", "3. Visual fields", [["No visual loss", 0], ["Partial hemianopia", 1], ["Complete hemianopia", 2], ["Bilateral hemianopia or blind", 3]]],
  ["i4", "4. Facial palsy", [["Normal", 0], ["Minor", 1], ["Partial (lower face)", 2], ["Complete (upper and lower)", 3]]],
  ["i5a", "5a. Motor, left arm (10 s)", NIH_ARM], ["i5b", "5b. Motor, right arm (10 s)", NIH_ARM],
  ["i6a", "6a. Motor, left leg (5 s)", NIH_ARM], ["i6b", "6b. Motor, right leg (5 s)", NIH_ARM],
  ["i7", "7. Limb ataxia", [["Absent (or paralysed, cannot understand)", 0], ["Present in one limb", 1], ["Present in two limbs", 2]]],
  ["i8", "8. Sensory", [["Normal", 0], ["Mild-moderate loss", 1], ["Severe or total loss (coma, quadriplegic)", 2]]],
  ["i9", "9. Best language", [["Normal", 0], ["Mild-moderate aphasia", 1], ["Severe aphasia", 2], ["Mute, global aphasia or coma", 3]]],
  ["i10", "10. Dysarthria", [["Normal", 0], ["Mild-moderate", 1], ["Severe or mute", 2], ["Intubated or other barrier (UN)", 0]]],
  ["i11", "11. Extinction and inattention", [["None", 0], ["One modality", 1], ["Profound or > 1 modality", 2]]]
];
const MNIH_LIMB: [string, number][] = [["No drift", 0], ["Drift before end of hold", 1], ["Falls before end of hold", 2], ["No effort against gravity", 3], ["No movement", 4]];
const MNIHSS_ITEMS: Item[] = [
  ["i1b", "1b. LOC questions", [["Both correct", 0], ["One correct", 1], ["Neither correct", 2]]], ["i1c", "1c. LOC commands", [["Both correct", 0], ["One correct", 1], ["Neither correct", 2]]],
  ["i2", "2. Gaze", [["Normal", 0], ["Partial palsy", 1], ["Total palsy", 2]]], ["i3", "3. Visual fields", [["None", 0], ["Partial hemianopia", 1], ["Complete hemianopia", 2], ["Bilateral", 3]]],
  ["i5a", "5a. Left arm (10 s)", MNIH_LIMB], ["i5b", "5b. Right arm (10 s)", MNIH_LIMB], ["i6a", "6a. Left leg (5 s)", MNIH_LIMB], ["i6b", "6b. Right leg (5 s)", MNIH_LIMB],
  ["i8", "8. Sensory", [["Normal", 0], ["Abnormal", 1]]], ["i9", "9. Language", [["Normal", 0], ["Mild aphasia", 1], ["Severe aphasia", 2], ["Mute or global", 3]]],
  ["i11", "11. Extinction or neglect", [["None", 0], ["Mild", 1], ["Severe", 2]]]
];
const BARTHEL: Item[] = [
  ["feed", "Feeding", [["Unable", 0], ["Needs help (cutting, spreading)", 5], ["Independent", 10]]], ["bath", "Bathing", [["Dependent", 0], ["Independent", 5]]],
  ["groom", "Grooming", [["Needs help", 0], ["Independent (face, hair, teeth, shaving)", 5]]], ["dress", "Dressing", [["Dependent", 0], ["Needs help, does about half", 5], ["Independent", 10]]],
  ["bowel", "Bowels", [["Incontinent or needs enemas", 0], ["Occasional accident", 5], ["Continent", 10]]], ["bladder", "Bladder", [["Incontinent, or catheterised and unable to manage", 0], ["Occasional accident", 5], ["Continent", 10]]],
  ["toilet", "Toilet use", [["Dependent", 0], ["Needs some help", 5], ["Independent", 10]]], ["transfer", "Transfers (bed to chair and back)", [["Unable", 0], ["Major help (1–2 people), can sit", 5], ["Minor help", 10], ["Independent", 15]]],
  ["mob", "Mobility (level surfaces)", [["Immobile or < 50 yd", 0], ["Wheelchair independent > 50 yd", 5], ["Walks with help of one person > 50 yd", 10], ["Independent (may use aid) > 50 yd", 15]]],
  ["stairs", "Stairs", [["Unable", 0], ["Needs help", 5], ["Independent", 10]]]
];
const BF_SCORED = ["Excitement", "Immobility or stupor", "Mutism", "Staring", "Posturing or catalepsy", "Grimacing", "Echopraxia or echolalia", "Stereotypy", "Mannerisms", "Verbigeration", "Rigidity", "Negativism"];
const BF_FIELDS: Field[] = [
  ...BF_SCORED.map((l, i) => sel(`b${i + 1}`, `${i + 1}. ${l}`, steps(["Absent", "Mild", "Moderate", "Severe"]))),
  sel("b13", "13. Waxy flexibility", [["Absent", 0], ["Present", 3]]),
  sel("b14", "14. Withdrawal (food, fluid, interaction)", steps(["Absent", "Mild", "Moderate", "Severe"])),
  sel("b15", "15. Impulsivity", steps(["Absent", "Mild", "Moderate", "Severe"])), sel("b16", "16. Automatic obedience", steps(["Absent", "Mild", "Moderate", "Severe"])),
  ...["Mitgehen", "Gegenhalten", "Ambitendency", "Grasp reflex", "Perseveration"].map((l, i) => sel(`b${i + 17}`, `${i + 17}. ${l}`, [["Absent", 0], ["Present", 3]])),
  sel("b22", "22. Combativeness", steps(["Absent", "Mild", "Moderate", "Severe"])),
  sel("b23", "23. Autonomic abnormality (temp, BP, pulse, RR, diaphoresis)", [["None", 0], ["One abnormal", 1], ["Two abnormal", 2], ["Three or more abnormal", 3]])
];
const AIMS_AREAS = ["Face (muscles of facial expression)", "Lips and perioral area", "Jaw", "Tongue", "Upper extremities (not tremor)", "Lower extremities", "Trunk: neck, shoulders, hips"];
const AIMS_SEV = steps(["None", "Minimal (may be extreme normal)", "Mild", "Moderate", "Severe"]);
const HAMD4 = (l: string, k: string) => sel(k, l, steps(["0 – absent", "1", "2", "3", "4 – most severe"]));
const HAMD2 = (l: string, k: string) => sel(k, l, steps(["0 – absent", "1", "2 – most severe"]));
const MFIS_Q = ["Less alert", "Difficulty paying attention for long periods", "Unable to think clearly", "Clumsy and uncoordinated", "Forgetful", "Had to pace physical activities", "Less motivated to do anything requiring physical effort", "Less motivated to participate in social activities", "Limited in ability to do things away from home", "Trouble maintaining physical effort for long periods", "Difficulty making decisions", "Less motivated to do anything requiring thinking", "Muscles felt weak", "Physically uncomfortable", "Trouble finishing tasks requiring thinking", "Difficulty organising thoughts", "Less able to complete tasks requiring physical effort", "Thinking slowed down", "Trouble concentrating", "Limited physical activities", "Needed to rest more often or for longer"];
const FREQ5 = steps(["Never", "Rarely", "Sometimes", "Often", "Almost always"]);
const ALSFRS: Item[] = ([
  ["a1", "1. Speech", ["Normal", "Detectable disturbance", "Intelligible with repeating", "Speech combined with non-vocal communication", "Loss of useful speech"]],
  ["a2", "2. Salivation", ["Normal", "Slight excess, night-time drooling", "Moderately excessive, minimal drooling", "Marked excess with some drooling", "Marked drooling, needs constant tissue"]],
  ["a3", "3. Swallowing", ["Normal", "Early problems, occasional choking", "Dietary consistency changes", "Needs supplemental tube feeding", "Nil by mouth (exclusively tube fed)"]],
  ["a4", "4. Handwriting", ["Normal", "Slow or sloppy, all words legible", "Not all words legible", "Can grip pen but unable to write", "Unable to grip pen"]],
  ["a5", "5. Cutting food and handling utensils (or fasteners if gastrostomy)", ["Normal", "Somewhat slow and clumsy, no help needed", "Can do most, some help needed", "Food must be cut by someone, can still feed slowly", "Needs to be fed"]],
  ["a6", "6. Dressing and hygiene", ["Normal", "Independent, decreased efficiency", "Intermittent help or substitute methods", "Needs attendant for self-care", "Total dependence"]],
  ["a7", "7. Turning in bed and adjusting bed clothes", ["Normal", "Slow and clumsy, no help", "Can turn alone with great difficulty", "Can initiate but not turn alone", "Helpless"]],
  ["a8", "8. Walking", ["Normal", "Early ambulation difficulties", "Walks with assistance", "Non-ambulatory functional movement only", "No purposeful leg movement"]],
  ["a9", "9. Climbing stairs", ["Normal", "Slow", "Mild unsteadiness or fatigue", "Needs assistance", "Cannot do"]],
  ["a10", "10. Dyspnoea", ["None", "Occurs when walking", "Occurs with eating, bathing or dressing", "Occurs at rest", "Significant difficulty, considering mechanical support"]],
  ["a11", "11. Orthopnoea", ["None", "Some difficulty sleeping, ≤ 2 pillows", "Needs > 2 pillows", "Can only sleep sitting up", "Unable to sleep"]],
  ["a12", "12. Respiratory insufficiency", ["None", "Intermittent BiPAP", "Continuous BiPAP at night", "Continuous BiPAP day and night", "Invasive ventilation"]]
] as [string, string, string[]][]).map(([k, l, o]) => [k, l, o.map((x, i) => [x, 4 - i] as [string, number])]);
const WEBSTER = ["Bradykinesia of hands", "Rigidity", "Posture", "Upper extremity swing", "Gait", "Tremor", "Facies", "Seborrhoea", "Speech", "Self-care"];
const MGADL: Item[] = ([
  ["talk", "Talking", ["Normal", "Intermittent slurring or nasal speech", "Constant slurring or nasal, but understandable", "Difficult to understand"]],
  ["chew", "Chewing", ["Normal", "Fatigue with solid food", "Fatigue with soft food", "Gastric tube"]],
  ["swal", "Swallowing", ["Normal", "Rare episode of choking", "Frequent choking needing diet change", "Gastric tube"]],
  ["breath", "Breathing", ["Normal", "Short of breath with exertion", "Short of breath at rest", "Ventilator dependence"]],
  ["brush", "Brushing teeth or combing hair", ["None", "Extra effort, no rest periods", "Rest periods needed", "Cannot do one of these"]],
  ["chair", "Arising from a chair", ["None", "Mild, sometimes uses arms", "Moderate, always uses arms", "Severe, needs help"]],
  ["diplo", "Double vision", ["None", "Occurs, not daily", "Daily, not constant", "Constant"]],
  ["ptosis", "Eyelid droop", ["None", "Occurs, not daily", "Daily, not constant", "Constant"]]
] as [string, string, string[]][]).map(([k, l, o]) => [k, l, steps(o)]);
const IMPACT_K: Record<string, { c: number[]; age: number[]; motor: number[][]; pup: number[][]; ct?: number[][]; extra?: number[][]; lab?: number[][] }> = {
  core: { c: [-3.109, -2.644], age: [0.034, 0.038], motor: [[0, 0], [0.390, 0.632], [0.797, 1.266], [1.397, 2.078], [1.447, 1.393], [0.522, 0.885]], pup: [[0, 0], [0.514, 0.592], [1.239, 1.216]] },
  ext: { c: [-3.787, -3.023], age: [0.032, 0.033], motor: [[0, 0], [0.313, 0.575], [0.746, 1.185], [1.207, 1.852], [1.205, 1.218], [0.425, 0.837]], pup: [[0, 0], [0.334, 0.442], [0.970, 1.003]], ct: [[-0.298, -0.530], [0, 0], [0.774, 0.543], [0.651, 0.497]], extra: [[0.606, 0.567], [-0.379, -0.572], [0.237, 0.316], [0.667, 0.614]] },
  lab: { c: [-3.184, -2.470], age: [0.020, 0.029], motor: [[0, 0], [0.310, 0.548], [0.778, 1.186], [1.109, 1.801], [0.965, 1.105], [0.462, 0.059]], pup: [[0, 0], [0.090, 0.201], [0.533, 0.712]], ct: [[-0.150, -0.567], [0, 0], [0.715, 0.508], [0.807, 0.571]], extra: [[0.740, 0.666], [-0.510, -0.687], [0.360, 0.396], [0.366, 0.440]], lab: [[0.097, 0.085], [-0.086, -0.092]] }
};
const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const guide = (id: string, number: number, name: string, purpose: string, keywords: string[], summary: string[], reference: string): Omit<Tool, "specialty"> => ({ id, number, name, purpose, kind: "score", keywords, summary, reference });
const anyCrit = (keys: string[], v: Values) => keys.filter((k) => v.c(k));

/** Neurology tools; shared tools are reused under a neuro- prefix. */
const neurology: Omit<Tool, "specialty">[] = [
  {
    id: "cha2ds2-vasc", number: 1, name: "CHA₂DS₂-VASc Score for Atrial Fibrillation Stroke Risk", purpose: "Stroke risk in atrial fibrillation", kind: "score",
    keywords: ["cha2ds2-vasc", "chads vasc", "atrial fibrillation", "af", "stroke risk", "anticoagulation", "doac", "warfarin"],
    fields: [sel("age", "Age", [["< 65", 0], ["65–74", 1], ["≥ 75", 2]]), sel("sex", "Sex", [["Male", 0], ["Female", 1]]), chk("chf", "Congestive heart failure history"), chk("htn", "Hypertension history"), chk("stroke", "Prior stroke, TIA or thromboembolism", 2), chk("vasc", "Vascular disease (prior MI, PAD or aortic plaque)"), chk("dm", "Diabetes")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), e = s - v.s("sex");
      const rec = e === 0 ? "Low risk: no antithrombotic therapy." : e === 1 ? "Consider oral anticoagulation." : "Oral anticoagulation recommended.";
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `Annual stroke/TIA/TE risk about ${VASC_RISK[s]}%. ${rec} (Women: the sex point alone is low risk; anticoagulate at ≥ 3.) Aspirin alone is not recommended.`, tone: e === 0 ? "ok" : e === 1 ? "warn" : "danger" };
    },
    reference: "Lip GYH et al. Chest 2010;137(2):263-272. Friberg L et al. Eur Heart J 2012;33(12):1500-1510. Joglar JA et al. Circulation 2024;149:e1-e156"
  },
  {
    id: "nihss", number: 2, name: "NIH Stroke Scale/Score (NIHSS)", purpose: "Quantifies stroke severity and tracks neuro change", kind: "score",
    keywords: ["nihss", "nih stroke scale", "stroke severity", "stroke", "thrombolysis", "lvo", "neuro exam"],
    fields: items(NIHSS_ITEMS),
    compute: points([[0, "0: no stroke symptoms.", "ok"], [4, "1–4: minor stroke. Disabling deficits (e.g. aphasia, hemianopia) can still justify thrombolysis.", "info"], [15, "5–15: moderate stroke. ≥ 6 within 6 h raises suspicion of LVO (CTA).", "warn"], [20, "16–20: moderate-severe stroke. Consider LVO.", "danger"], [42, "21–42: severe stroke. A rise of ≥ 4 points means neurological deterioration.", "danger"]]),
    reference: "Brott T et al. Stroke 1989;20(7):864-870. Lyden P et al. Stroke 1994;25(11):2220-2226"
  },
  reuse(tools, "steroid-conversion", "neuro-steroid-conversion", 3),
  {
    id: "has-bled", number: 4, name: "HAS-BLED Score for Major Bleeding Risk", purpose: "Major bleeding risk on anticoagulation in AF", kind: "score",
    keywords: ["has-bled", "hasbled", "bleeding risk", "anticoagulation", "atrial fibrillation", "warfarin", "doac"],
    fields: [chk("h", "Hypertension: uncontrolled, SBP > 160 mmHg"), chk("ren", "Abnormal renal function: dialysis, transplant or Cr > 2.26 mg/dL"), chk("liv", "Abnormal liver function: cirrhosis, or bilirubin > 2× ULN with AST/ALT/ALP > 3× ULN"), chk("s", "Stroke history"), chk("b", "Prior major bleeding or predisposition"), chk("l", "Labile INR (TTR < 60%)"), chk("e", "Elderly: age > 65"), chk("drug", "Antiplatelets or NSAIDs"), chk("alc", "Alcohol ≥ 8 drinks per week")],
    compute: (v) => {
      const s = v.total(), rate = [1.13, 1.02, 1.88, 3.74, 8.7, 12.5][s];
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `${rate !== undefined ? `Major bleeding about ${rate} per 100 patient-years.` : "≥ 6: insufficient data (very high risk)."} ${s >= 3 ? "High risk: caution and regular review." : "Low-moderate risk."} A high score is not a reason to withhold anticoagulation; correct modifiable risks (BP, labile INR, drugs, alcohol).`, tone: s >= 3 ? "danger" : "ok" };
    },
    reference: "Pisters R et al. Chest 2010;138(5):1093-1100. Lip GYH et al. J Am Coll Cardiol 2011;57(2):173-180"
  },
  reuse(toxicology, "gcs", "neuro-gcs", 5),
  reuse(tools, "pecarn-head", "neuro-pecarn-head", 6),
  {
    id: "cha2ds2-va", number: 7, name: "CHA₂DS₂-VA Score for Atrial Fibrillation Stroke Risk", purpose: "AF stroke risk without the sex criterion", kind: "score",
    keywords: ["cha2ds2-va", "atrial fibrillation", "af", "stroke risk", "anticoagulation", "esc 2024"],
    fields: [sel("age", "Age", [["< 65", 0], ["65–74", 1], ["≥ 75", 2]]), chk("chf", "Chronic heart failure"), chk("htn", "Hypertension"), chk("stroke", "Prior stroke, TIA or arterial thromboembolism", 2), chk("vasc", "Vascular disease (prior MI, PAD or aortic plaque)"), chk("dm", "Diabetes mellitus")],
    compute: points([[0, "0: low risk; oral anticoagulation not recommended.", "ok"], [1, "1: oral anticoagulation should be considered (Class IIa).", "warn"], [8, "≥ 2: oral anticoagulation recommended (Class I).", "danger"]]),
    reference: "Van Gelder IC et al. 2024 ESC Guidelines for AF. Eur Heart J 2024;45(36):3314-3414"
  },
  {
    id: "abcd2", number: 8, name: "ABCD² Score for TIA", purpose: "Stroke risk after suspected TIA", kind: "score",
    keywords: ["abcd2", "abcd", "tia", "transient ischaemic attack", "transient ischemic attack", "stroke risk"],
    fields: [chk("age", "Age ≥ 60 years"), chk("bp", "BP ≥ 140/90 mmHg at first assessment"), sel("clin", "Clinical features", [["Other", 0], ["Speech disturbance without weakness", 1], ["Unilateral weakness", 2]]), sel("dur", "Duration", [["< 10 min", 0], ["10–59 min", 1], ["≥ 60 min", 2]]), chk("dm", "Diabetes")],
    compute: points([[3, "0–3: low risk. Stroke risk 1.0% at 2 days, 1.2% at 7 days, 3.1% at 90 days.", "ok"], [5, "4–5: moderate risk. 4.1% / 5.9% / 9.8% at 2 / 7 / 90 days.", "warn"], [7, "6–7: high risk. 8.1% / 11.7% / 17.8% at 2 / 7 / 90 days.", "danger"]]),
    reference: "Johnston SC et al. Lancet 2007;369(9558):283-292"
  },
  {
    id: "canadian-ct-head", number: 9, name: "Canadian CT Head Injury/Trauma Rule", purpose: "Rules out head CT need in minor head trauma", kind: "score",
    keywords: ["canadian ct head", "cchr", "head injury", "minor head injury", "head ct", "concussion", "trauma"],
    fields: [chk("x1", "Exclusion: age < 16", 0), chk("x2", "Exclusion: anticoagulant or bleeding disorder", 0), chk("x3", "Exclusion: seizure after injury", 0), chk("x4", "Exclusion: obvious open skull fracture", 0),
      chk("h1", "High risk: GCS < 15 at 2 h after injury", 0), chk("h2", "High risk: suspected open or depressed skull fracture", 0), chk("h3", "High risk: signs of basal skull fracture", 0), chk("h4", "High risk: vomiting ≥ 2 episodes", 0), chk("h5", "High risk: age ≥ 65", 0),
      chk("m1", "Medium risk: retrograde amnesia ≥ 30 min before impact", 0), chk("m2", "Medium risk: dangerous mechanism (pedestrian struck, ejected, fall > 3 ft or > 5 stairs)", 0)],
    compute: (v) => {
      if (anyCrit(["x1", "x2", "x3", "x4"], v).length) return { value: "Rule not applicable", detail: "An exclusion is present: decide on imaging by clinical judgement.", tone: "warn" };
      if (anyCrit(["h1", "h2", "h3", "h4", "h5"], v).length) return { value: "CT head indicated", detail: "High-risk factor: high risk for neurosurgical intervention.", tone: "danger" };
      if (anyCrit(["m1", "m2"], v).length) return { value: "CT head indicated", detail: "Medium-risk factor: risk of brain injury on CT.", tone: "warn" };
      return { value: "CT not required", detail: "No risk factors. Applies to GCS 13–15 with witnessed LOC, amnesia or disorientation, age ≥ 16.", tone: "ok" };
    },
    reference: "Stiell IG et al. Lancet 2001;357(9266):1391-1396. Stiell IG et al. JAMA 2005;294(12):1511-1518"
  },
  {
    id: "barthel", number: 10, name: "Barthel Index for Activities of Daily Living (ADL)", purpose: "Functional independence, mainly after stroke", kind: "score",
    keywords: ["barthel", "adl", "activities of daily living", "functional independence", "stroke", "rehabilitation"],
    fields: items(BARTHEL),
    compute: points([[20, "0–20: total dependence.", "danger"], [60, "21–60: severe dependence.", "danger"], [90, "61–90: moderate dependence.", "warn"], [99, "91–99: slight dependence.", "info"], [100, "100: independent.", "ok"]]),
    reference: "Mahoney FI, Barthel DW. Md State Med J 1965;14:61-65. Shah S et al. J Clin Epidemiol 1989;42(8):703-709"
  },
  reuse(tools, "sodium-correction-rate", "neuro-sodium-correction-rate", 11),
  {
    id: "bfcrs", number: 12, name: "Bush-Francis Catatonia Rating Scale", purpose: "Screens for and grades catatonia", kind: "score",
    keywords: ["bush-francis", "bfcrs", "bfcsi", "catatonia", "lorazepam challenge", "ect", "malignant catatonia"],
    fields: BF_FIELDS,
    compute: (v) => {
      if (!v.allSelected()) return null;
      const screen = Array.from({ length: 14 }, (_, i) => v.s(`b${i + 1}`)).filter((x) => x > 0).length, t = v.total();
      return { value: `${t} points`, detail: `Screen (items 1–14): ${screen} present — ${screen >= 2 ? "catatonia likely." : "screen negative."} Total measures severity (no fixed bands); a fall of ≥ 50% after lorazepam supports catatonia. Consider ECT if no benzodiazepine response or malignant catatonia.`, tone: screen >= 2 ? "danger" : "ok" };
    },
    reference: "Bush G, Fink M, Petrides G, Dowling F, Francis A. Acta Psychiatr Scand 1996;93(2):129-136"
  },
  {
    id: "urine-protein-estimate", number: 13, name: "Urinary Protein Excretion Estimation", purpose: "24-hour proteinuria from spot protein/creatinine ratio", kind: "calculator",
    keywords: ["upcr", "protein creatinine ratio", "proteinuria", "24 hour urine protein", "nephrotic", "urine protein"],
    fields: [num("prot", "Urine protein (spot)", "mg/dL"), num("cr", "Urine creatinine (spot)", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("prot"), v.n("cr"))) return null;
      const g = r(v.n("prot") / v.n("cr"), 2);
      return { value: `${g} g/day`, detail: `${g > 3.5 ? "> 3.5: nephrotic-range proteinuria." : g >= 0.5 ? "0.5–3.5: significant proteinuria." : g >= 0.15 ? "0.15–0.5: low-grade proteinuria." : "< 0.15: normal."} Less accurate at extremes of muscle mass and with changing renal function.`, tone: g > 3.5 ? "danger" : g >= 0.15 ? "warn" : "ok" };
    },
    reference: "Ginsberg JM et al. N Engl J Med 1983;309(25):1543-1546"
  },
  {
    id: "rope", number: 14, name: "Risk of Paradoxical Embolism (RoPE) Score", purpose: "Identifies stroke-related PFO in cryptogenic stroke", kind: "score",
    keywords: ["rope", "pfo", "patent foramen ovale", "cryptogenic stroke", "paradoxical embolism", "pfo closure"],
    fields: [chk("nhtn", "No history of hypertension"), chk("ndm", "No history of diabetes"), chk("nst", "No prior stroke or TIA"), chk("nsm", "Non-smoker"), chk("cort", "Cortical infarct on imaging"), sel("age", "Age", [["18–29", 5], ["30–39", 4], ["40–49", 3], ["50–59", 2], ["60–69", 1], ["≥ 70", 0]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), [prev, af] = s <= 3 ? [23, 0] : ([[35, 38], [34, 34], [47, 62], [54, 72], [67, 84]][s - 4] ?? [73, 88]);
      return { value: `${s} points`, detail: `PFO prevalence ${prev}%, PFO-attributable fraction ${af}%. Higher score = stroke more likely caused by the PFO (more benefit from closure); use with PASCAL.`, tone: s >= 7 ? "danger" : s >= 4 ? "warn" : "ok" };
    },
    reference: "Kent DM et al. Neurology 2013;81(7):619-625"
  },
  reuse(radiology, "ich-score", "neuro-ich-score", 15),
  {
    id: "chads2", number: 16, name: "CHADS₂ Score for Atrial Fibrillation Stroke Risk", purpose: "Stroke risk in atrial fibrillation", kind: "score",
    keywords: ["chads2", "chads", "atrial fibrillation", "stroke risk", "anticoagulation"],
    fields: [chk("c", "CHF history"), chk("h", "Hypertension history"), chk("a", "Age ≥ 75"), chk("d", "Diabetes mellitus"), chk("s", "Prior stroke or TIA", 2)],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `Adjusted annual stroke rate ${[1.9, 2.8, 4.0, 5.9, 8.5, 12.5, 18.2][s]}%. ${s === 0 ? "Low risk." : s === 1 ? "Moderate risk." : "High risk."} Superseded by CHA₂DS₂-VASc / CHA₂DS₂-VA; use those when CHADS₂ is 0–1.`, tone: s === 0 ? "ok" : s === 1 ? "warn" : "danger" };
    },
    reference: "Gage BF et al. JAMA 2001;285(22):2864-2870"
  },
  {
    id: "canadian-cspine", number: 17, name: "Canadian C-Spine Rule", purpose: "Clears C-spine without imaging in alert, stable trauma patients", kind: "score",
    keywords: ["canadian c-spine", "c-spine", "cervical spine", "neck injury", "imaging", "trauma", "ccr"],
    fields: [chk("h1", "High risk: age ≥ 65", 0), chk("h2", "High risk: dangerous mechanism (fall ≥ 3 ft/5 stairs, axial load, high-speed MVC, rollover/ejection, motorised recreational vehicle, bicycle collision)", 0), chk("h3", "High risk: paraesthesias in extremities", 0),
      chk("l1", "Low risk: simple rear-end MVC", 0), chk("l2", "Low risk: sitting position in ED", 0), chk("l3", "Low risk: ambulatory at any time", 0), chk("l4", "Low risk: delayed onset of neck pain", 0), chk("l5", "Low risk: no midline C-spine tenderness", 0),
      chk("rot", "Able to actively rotate neck 45° left and right", 0)],
    compute: (v) => {
      if (anyCrit(["h1", "h2", "h3"], v).length) return { value: "Imaging indicated", detail: "High-risk factor present.", tone: "danger" };
      if (!anyCrit(["l1", "l2", "l3", "l4", "l5"], v).length) return { value: "Imaging indicated", detail: "No low-risk factor: range of motion cannot be safely assessed.", tone: "warn" };
      if (!v.c("rot")) return { value: "Imaging indicated", detail: "Unable to rotate the neck 45° left and right.", tone: "warn" };
      return { value: "No imaging required", detail: "Clinically cleared. Sensitivity 99–100% for clinically important C-spine injury; for alert (GCS 15), stable patients ≥ 16 y.", tone: "ok" };
    },
    reference: "Stiell IG et al. JAMA 2001;286(15):1841-1848. Stiell IG et al. N Engl J Med 2003;349(26):2510-2518"
  },
  {
    id: "canadian-syncope", number: 18, name: "Canadian Syncope Risk Score", purpose: "30-day serious adverse events after syncope", kind: "score",
    keywords: ["canadian syncope", "csrs", "syncope", "faint", "serious adverse events", "ed disposition"],
    fields: [chk("vv", "Predisposition to vasovagal symptoms (warm crowded place, prolonged standing, fear, emotion, pain)", -1), chk("hd", "History of heart disease", 1), chk("sbp", "Any SBP < 90 or > 180 mmHg", 2), chk("trop", "Elevated troponin (> 99th percentile)", 2), chk("axis", "Abnormal QRS axis (< −30° or > 100°)", 1), chk("qrs", "QRS duration > 130 ms", 1), chk("qtc", "QTc > 480 ms", 2),
      sel("dx", "ED diagnosis", [["Neither", 0], ["Vasovagal syncope", -2], ["Cardiac syncope", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), p = pctAt(s, [0.4, 0.7, 1.2, 1.9, 3.1, 5.1, 8.1, 12.9, 19.7, 28.9, 40.3, 52.8, 65.0, 75.5, 83.6], -3);
      const cat = s <= -2 ? "Very low" : s <= 0 ? "Low" : s <= 3 ? "Medium" : s <= 5 ? "High" : "Very high";
      return { value: `${s} points`, detail: `${cat} risk: 30-day serious adverse event risk ${p}%. ${s <= 0 ? "May be considered for discharge." : "Further investigation, monitoring or admission."}`, tone: s <= 0 ? "ok" : s <= 3 ? "warn" : "danger" };
    },
    reference: "Thiruganasambandamoorthy V et al. CMAJ 2016;188(12):E289-E298"
  },
  reuse(rehab, "mrs", "neuro-mrs", 19),
  reuse(radiology, "nexus-head-ct", "neuro-nexus-head-ct", 20),
  reuse(rehab, "berg-balance", "neuro-berg-balance", 21),
  {
    id: "moca", number: 22, name: "Montreal Cognitive Assessment (MoCA)", purpose: "Screens for mild cognitive impairment", kind: "score",
    keywords: ["moca", "montreal cognitive assessment", "cognitive impairment", "mci", "dementia", "cognition", "screening"],
    fields: [num("vis", "Visuospatial/executive (0–5)"), num("nam", "Naming (0–3)"), num("att", "Attention (0–6)"), num("lang", "Language (0–3)"), num("abs", "Abstraction (0–2)"), num("rec", "Delayed recall (0–5)"), num("ori", "Orientation (0–6)"), chk("edu", "Education ≤ 12 years (+1)", 0)],
    compute: (v) => {
      const keys: [string, number][] = [["vis", 5], ["nam", 3], ["att", 6], ["lang", 3], ["abs", 2], ["rec", 5], ["ori", 6]];
      if (keys.some(([k, m]) => !Number.isFinite(v.n(k)) || v.n(k) < 0 || v.n(k) > m)) return null;
      const t = Math.min(30, keys.reduce((a, [k]) => a + v.n(k), 0) + (v.c("edu") ? 1 : 0));
      return { value: `${t} / 30`, detail: `${t >= 26 ? "≥ 26: normal." : t >= 18 ? "18–25: mild cognitive impairment." : t >= 10 ? "10–17: moderate cognitive impairment." : "< 10: severe cognitive impairment."} Screening only; abnormal results need a full work-up.`, tone: t >= 26 ? "ok" : t >= 18 ? "warn" : "danger" };
    },
    reference: "Nasreddine ZS et al. J Am Geriatr Soc 2005;53(4):695-699"
  },
  {
    id: "nexus-cspine", number: 24, name: "NEXUS Criteria for C-Spine Imaging", purpose: "Clinically clears cervical spine fracture", kind: "score",
    keywords: ["nexus", "c-spine", "cervical spine", "neck injury", "imaging", "trauma", "nsaid"],
    fields: [chk("n", "Focal neurological deficit"), chk("s", "Posterior midline cervical tenderness"), chk("a", "Altered consciousness (GCS < 15, disoriented, delayed response)"), chk("i", "Intoxication"), chk("d", "Distracting painful injury")],
    compute: anyOf("Imaging indicated", "A NEXUS criterion is present: C-spine imaging indicated (CT preferred in adults).", "No imaging required", "All five absent: low risk. Sensitivity 99.6%; use caution at age ≥ 65."),
    reference: "Hoffman JR et al. N Engl J Med 2000;343(2):94-99"
  },
  {
    id: "four-score", number: 25, name: "FOUR (Full Outline of UnResponsiveness) Score", purpose: "Grades coma severity; alternative to GCS", kind: "score",
    keywords: ["four score", "full outline of unresponsiveness", "coma", "consciousness", "brainstem reflexes", "intubated"],
    fields: items([
      ["eye", "Eye response", [["Eyelids open or opened, tracking or blinking to command", 4], ["Eyelids open but not tracking", 3], ["Eyelids closed, open to loud voice", 2], ["Eyelids closed, open to pain", 1], ["Eyelids remain closed with pain", 0]]],
      ["motor", "Motor response", [["Thumbs-up, fist or peace sign", 4], ["Localising to pain", 3], ["Flexion response to pain", 2], ["Extension response to pain", 1], ["No response or generalised myoclonus status", 0]]],
      ["brain", "Brainstem reflexes", [["Pupil and corneal reflexes present", 4], ["One pupil wide and fixed", 3], ["Pupil or corneal reflexes absent", 2], ["Pupil and corneal reflexes absent", 1], ["Pupil, corneal and cough reflexes absent", 0]]],
      ["resp", "Respiration", [["Not intubated, regular breathing", 4], ["Not intubated, Cheyne-Stokes", 3], ["Not intubated, irregular", 2], ["Breathes above ventilator rate", 1], ["Breathes at ventilator rate or apnoea", 0]]]
    ]),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total();
      return { value: `${s} / 16`, detail: s === 0 ? "All components 0: consider brain death evaluation." : "Lower score = deeper coma and higher mortality. No validated cut-offs; follow the trend.", tone: s === 0 ? "danger" : s <= 8 ? "warn" : "info" };
    },
    reference: "Wijdicks EFM et al. Ann Neurol 2005;58(4):585-593"
  },
  guide("ischemic-stroke-collection", 26, "Ischemic Stroke", "Tools for stroke recognition, diagnosis, treatment and follow-up", ["ischaemic stroke", "ischemic stroke", "stroke collection", "stroke pathway", "lvo", "thrombolysis"], [
    "Prehospital recognition and LVO triage: ROSIER, CP-SSS, LAMS, RACE, FAST-ED.",
    "Severity: NIHSS, Modified NIHSS, Pediatric NIHSS. Imaging: ASPECTS.",
    "Acute treatment: Contraindications to IV thrombolysis, tPA (alteplase) dosing, Tenecteplase dosing, PRE score.",
    "Haemorrhage risk after thrombolysis: HAT, SEDAN. Early care: Barnes Jewish Hospital Stroke Dysphagia Screen.",
    "Prognosis: ASTRAL, THRIVE, PLAN, Modified SOAR. Function: Modified Rankin Scale, mRS-9Q, Barthel Index.",
    "Aetiology: ASCOD, ESUS criteria, RoPE, PASCAL. Secondary prevention in AF: CHA₂DS₂-VASc, CHA₂DS₂-VA, HAS-BLED; TIA: ABCD².",
    "Search any of these names in Neurology to open them."
  ], "MDCalc collection \"Ischemic Stroke\""),
  reuse(ophthalmology, "sjogren-acr-eular", "neuro-sjogren-acr-eular", 27),
  {
    id: "2helps2b", number: 28, name: "2HELPS2B Score", purpose: "Seizure risk in acutely ill patients on continuous EEG", kind: "score",
    keywords: ["2helps2b", "eeg", "continuous eeg", "ceeg", "seizure risk", "lpd", "birds", "neurocritical care"],
    fields: [chk("birds", "Brief potentially ictal rhythmic discharges (B(I)RDs)", 2), chk("lpd", "LPD, LRDA or BIPD", 1), chk("sz", "Prior seizure (remote or recent)", 1), chk("sed", "Sporadic epileptiform discharges", 1), chk("hz", "Frequency > 2 Hz for any periodic or rhythmic pattern", 1), chk("plus", "Plus features (superimposed rhythmic, sharp or fast activity)", 1)],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `72-hour seizure risk ${["< 5%", "12%", "27%", "50%", "73%", "88%", "> 95%", "> 95%"][s]}. ${s === 0 ? "About 1 h of screening EEG may suffice." : "Continue cEEG for at least 12–24 h."}`, tone: s === 0 ? "ok" : s <= 2 ? "warn" : "danger" };
    },
    reference: "Struck AF et al. JAMA Neurol 2017;74(12):1419-1424. Struck AF et al. Ann Neurol 2020;87(4):618-624"
  },
  {
    id: "six-mwd", number: 29, name: "6 Minute Walk Distance", purpose: "Reference walk distance as functional measure", kind: "calculator",
    keywords: ["6 minute walk", "six minute walk", "6mwd", "6mwt", "walk test", "functional capacity", "enright"],
    fields: [sex, num("age", "Age", "years"), num("ht", "Height", "cm"), num("wt", "Weight", "kg"), num("dist", "Distance walked (optional)", "m")],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("age"), v.n("ht"), v.n("wt"))) return null;
      const m = v.s("sex") === 1, h = v.n("ht"), a = v.n("age"), w = v.n("wt");
      const p = m ? 7.57 * h - 5.02 * a - 1.76 * w - 309 : 2.11 * h - 2.29 * w - 5.78 * a + 667, lln = p - (m ? 153 : 139), d = v.n("dist");
      const cmp = ok(d) ? ` Walked ${fmt(d)} m = ${r((d / p) * 100, 0)}% predicted${d < lln ? ", below the lower limit of normal (reduced functional capacity)" : ""}.` : "";
      return { value: `${fmt(p)} m`, detail: `Predicted 6MWD; lower limit of normal ${fmt(lln)} m.${cmp} Validated for age 40–80.`, tone: ok(d) && d < lln ? "warn" : "info" };
    },
    reference: "Enright PL, Sherrill DL. Am J Respir Crit Care Med 1998;158(5 Pt 1):1384-1387"
  },
  reuse(palliative, "abbey-pain", "neuro-abbey-pain", 30),
  reuse(radiology, "abc-2", "neuro-abc-2", 31),
  {
    id: "aims", number: 32, name: "Abnormal Involuntary Movement Scale (AIMS)", purpose: "Measures tardive dyskinesia movements", kind: "score",
    keywords: ["aims", "abnormal involuntary movement scale", "tardive dyskinesia", "antipsychotic", "dyskinesia", "vmat2"],
    fields: [...AIMS_AREAS.map((l, i) => sel(`m${i + 1}`, `${i + 1}. ${l}`, AIMS_SEV)), sel("g8", "8. Overall severity (recorded, not totalled)", AIMS_SEV), sel("g9", "9. Incapacitation (recorded)", AIMS_SEV), sel("g10", "10. Patient awareness or distress (recorded)", AIMS_SEV)],
    compute: (v) => {
      const m = Array.from({ length: 7 }, (_, i) => v.s(`m${i + 1}`));
      if (m.some((x) => !Number.isFinite(x))) return null;
      const t = m.reduce((a, b) => a + b, 0), td = m.filter((x) => x >= 2).length >= 2 || m.some((x) => x >= 3);
      return { value: `${t} / 28`, detail: `${td ? "Positive for probable tardive dyskinesia (≥ 2 in two areas or ≥ 3 in one). Consider dose reduction, switching, or a VMAT2 inhibitor." : "No evidence of tardive dyskinesia by Schooler-Kane criteria."} Repeat every 6–12 months on antipsychotics.`, tone: td ? "danger" : "ok" };
    },
    reference: "Guy W. ECDEU Assessment Manual for Psychopharmacology, 1976:534-537. Schooler NR, Kane JM. Arch Gen Psychiatry 1982;39(4):486-487"
  },
  {
    id: "arc-hbr", number: 33, name: "Academic Research Consortium for High Bleeding Risk (ARC-HBR) Criteria", purpose: "High bleeding risk in PCI patients", kind: "score",
    keywords: ["arc-hbr", "high bleeding risk", "pci", "dapt", "stent", "bleeding"],
    fields: [...["Long-term oral anticoagulation anticipated", "Severe CKD (eGFR < 30 or dialysis)", "Hb < 11 g/dL", "Spontaneous bleeding needing hospitalisation/transfusion in past 6 months (or recurrent)", "Platelets < 100 ×10⁹/L", "Chronic bleeding diathesis", "Cirrhosis with portal hypertension", "Active malignancy within 12 months", "Previous spontaneous ICH, traumatic ICH within 12 months, or brain AVM", "Moderate-severe ischaemic stroke (NIHSS ≥ 5) within 6 months", "Non-deferrable major surgery on DAPT", "Major surgery or trauma within 30 days before PCI"].map((l, i) => chk(`M${i}`, `Major: ${l}`, 0)),
      ...["Age ≥ 75", "Moderate CKD (eGFR 30–59)", "Hb 11.0–12.9 g/dL (men) or 11.0–11.9 g/dL (women)", "Spontaneous bleeding needing hospitalisation/transfusion within 12 months (not major)", "Long-term oral NSAIDs or steroids", "Any ischaemic stroke not meeting the major criterion"].map((l, i) => chk(`m${i}`, `Minor: ${l}`, 0))],
    compute: (v) => {
      const maj = Array.from({ length: 12 }, (_, i) => v.c(`M${i}`)).filter(Boolean).length, min = Array.from({ length: 6 }, (_, i) => v.c(`m${i}`)).filter(Boolean).length;
      const hbr = maj >= 1 || min >= 2;
      return { value: hbr ? "High bleeding risk" : "Not high bleeding risk", detail: `${maj} major, ${min} minor criteria. ${hbr ? "1-year BARC 3/5 bleeding ≥ 4% (or ICH ≥ 1%): consider shorter DAPT, PPI, and avoid potent P2Y12 inhibitors where appropriate." : "HBR needs ≥ 1 major or ≥ 2 minor criteria."}`, tone: hbr ? "danger" : "ok" };
    },
    reference: "Urban P et al. Circulation 2019;140(3):240-261"
  },
  reuse(radiology, "aspects", "neuro-aspects", 34),
  guide("brain-mets-guideline", 35, "Anticonvulsant Prophylaxis and Steroid Use in Adults With Metastatic Brain Tumors", "CNS guideline (ASCO/SNO endorsed)", ["brain metastases", "anticonvulsant prophylaxis", "antiseizure", "dexamethasone", "steroids", "asco", "sno"], [
    "Seizure-free, no resection: prophylactic antiseizure drugs NOT recommended.",
    "Seizure-free after craniotomy: routine post-craniotomy antiseizure drugs NOT recommended; if started peri-operatively, stop within about 1 week.",
    "Has had a seizure: treat as epilepsy (antiseizure medication indicated).",
    "Asymptomatic, no mass effect: insufficient evidence to recommend steroids.",
    "Mild symptoms from mass effect: corticosteroids for temporary relief; dexamethasone 4–8 mg/day.",
    "Moderate-severe symptoms or raised ICP: corticosteroids; consider ≥ 16 mg/day in divided doses.",
    "Use dexamethasone at the minimum effective dose (often ≤ 4 mg/day), avoid night-time doses, and taper as quickly as tolerated."
  ], "Ryken TC et al. J Neurooncol 2019;143(3):455-465. Vogelbaum MA et al. J Clin Oncol 2022;40(5):492-516"),
  reuse(radiology, "ascod", "neuro-ascod", 36),
  {
    id: "astral", number: 37, name: "ASTRAL Score for Ischemic Stroke", purpose: "90-day poor outcome after ischemic stroke", kind: "score",
    keywords: ["astral", "ischaemic stroke", "ischemic stroke", "prognosis", "90-day outcome", "mrs"],
    fields: [num("age", "Age", "years"), num("nihss", "NIHSS on admission"), chk("t3", "> 3 h from onset or last seen well to admission", 2), chk("vf", "New visual field defect", 2), chk("glu", "Glucose > 131 or < 66 mg/dL", 1), chk("loc", "Impaired consciousness", 3)],
    compute: (v) => {
      if (!ok(v.n("age")) || !Number.isFinite(v.n("nihss"))) return null;
      const s = Math.floor(v.n("age") / 5) + v.n("nihss") + v.total();
      const cut = s >= 38 ? "≥ 38: sensitivity 31%, specificity 98%, PPV 87% for poor outcome." : s >= 31 ? "≥ 31: sensitivity 60%, specificity 90%, PPV 76%." : s >= 23 ? "≥ 23: sensitivity 85%, specificity 66%, PPV 56%." : s >= 18 ? "≥ 18: sensitivity 97%, specificity 29%, PPV 41%." : "< 18: poor outcome less likely (NPV 95% at the 18 cut-point).";
      return { value: `${s} points`, detail: `Poor outcome = mRS 3–6 at 90 days. ${cut} Do not use to withhold acute treatment.`, tone: s >= 31 ? "danger" : s >= 18 ? "warn" : "ok" };
    },
    reference: "Ntaios G et al. Neurology 2012;78(24):1916-1922"
  },
  {
    id: "atria-bleeding", number: 38, name: "ATRIA Bleeding Risk Score", purpose: "Bleeding risk on warfarin", kind: "score",
    keywords: ["atria", "bleeding risk", "warfarin", "atrial fibrillation", "anticoagulation"],
    fields: [chk("anaemia", "Anaemia (Hb < 13 g/dL men, < 12 g/dL women)", 3), chk("renal", "Severe renal disease (eGFR < 30 or dialysis)", 3), chk("age", "Age ≥ 75", 2), chk("bleed", "Prior haemorrhage", 1), chk("htn", "Hypertension", 1)],
    compute: tally([[3, "0–3: low risk; major haemorrhage 0.76%/yr.", "ok"], [4, "4: intermediate risk; 2.6%/yr.", "warn"], [10, "5–10: high risk; 5.8%/yr.", "danger"]]),
    reference: "Fang MC et al. J Am Coll Cardiol 2011;58(4):395-401"
  },
  {
    id: "atria-stroke", number: 39, name: "ATRIA Stroke Risk Score", purpose: "Stroke risk in atrial fibrillation", kind: "score",
    keywords: ["atria", "stroke risk", "atrial fibrillation", "anticoagulation"],
    fields: [chk("prior", "Prior stroke", 0), sel("age", "Age", [["< 65", 0], ["65–74", 1], ["75–84", 2], ["≥ 85", 3]]), chk("f", "Female", 0), chk("dm", "Diabetes", 0), chk("chf", "CHF", 0), chk("htn", "Hypertension", 0), chk("prot", "Proteinuria on dipstick", 0), chk("egfr", "eGFR < 45 or ESRD", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const ap = (v.c("prior") ? [8, 7, 7, 9] : [0, 3, 5, 6])[v.s("age")], s = ap + ["f", "dm", "chf", "htn", "prot", "egfr"].filter((k) => v.c(k)).length;
      return { value: `${s} points`, detail: s <= 5 ? "0–5: low risk (< 1%/yr thromboembolism off warfarin)." : s === 6 ? "6: moderate risk (1 to < 2%/yr)." : "7–15: high risk (≥ 2%/yr): anticoagulation favoured.", tone: s <= 5 ? "ok" : s === 6 ? "warn" : "danger" };
    },
    reference: "Singer DE et al. J Am Heart Assoc 2013;2(3):e000250"
  },
  {
    id: "awol", number: 40, name: "AWOL Score for Delirium", purpose: "Risk of in-hospital delirium", kind: "score",
    keywords: ["awol", "delirium", "delirium risk", "inpatient", "world backwards", "orientation"],
    fields: [chk("a", "Age ≥ 80"), chk("w", "Unable to spell \"world\" backward"), chk("o", "Not oriented to city, state, county, hospital and floor"), chk("l", "Illness severity moderate, severe or moribund (nursing assessment)")],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `In-hospital delirium risk about ${["2", "5", "11", "23", "64"][s]}% (approximate). ${s >= 2 ? "High risk: start delirium prevention (reorientation, sleep, mobilisation, avoid deliriogenic drugs, hearing/vision aids)." : "Lower risk."}`, tone: s >= 2 ? "danger" : "ok" };
    },
    reference: "Douglas VC et al. J Hosp Med 2013;8(9):493-499"
  },
  {
    id: "bjh-dysphagia", number: 41, name: "Barnes Jewish Hospital Stroke Dysphagia Screen", purpose: "Safe swallowing after stroke", kind: "score",
    keywords: ["dysphagia screen", "barnes jewish", "swallow screen", "stroke", "aspiration", "water swallow"],
    fields: [chk("gcs", "GCS < 13", 0), chk("face", "Facial asymmetry or weakness", 0), chk("tongue", "Tongue asymmetry or weakness", 0), chk("palate", "Palatal asymmetry or weakness", 0), chk("asp", "Signs of aspiration on 3 oz water swallow (cough, throat clearing, voice change)", 0)],
    compute: (v) => anyCrit(["gcs", "face", "tongue", "palate", "asp"], v).length
      ? { value: "Fail", detail: "Nil by mouth; refer to speech-language pathology. (Do the water swallow only if all step-1 items are absent.)", tone: "danger" }
      : { value: "Pass", detail: "May start regular diet. Sensitivity 94%, NPV about 93%.", tone: "ok" },
    reference: "Edmiaston J et al. J Stroke Cerebrovasc Dis 2010;19(2):91-97"
  },
  {
    id: "bps", number: 42, name: "Behavioral Pain Scale (BPS) for Pain Assessment in Intubated Patients", purpose: "Pain in intubated patients", kind: "score",
    keywords: ["bps", "behavioral pain scale", "behavioural pain scale", "intubated", "icu", "pain assessment", "ventilator"],
    fields: items([
      ["face", "Facial expression", [["Relaxed", 1], ["Partially tightened (brow lowering)", 2], ["Fully tightened (eyelid closing)", 3], ["Grimacing", 4]]],
      ["limbs", "Upper limbs", [["No movement", 1], ["Partially bent", 2], ["Fully bent with finger flexion", 3], ["Permanently retracted", 4]]],
      ["vent", "Compliance with ventilation", [["Tolerating movement", 1], ["Coughing but tolerating ventilation most of the time", 2], ["Fighting ventilator", 3], ["Unable to control ventilation", 4]]]
    ]),
    compute: points([[3, "3: no pain.", "ok"], [5, "4–5: mild pain.", "info"], [11, "≥ 6: unacceptable pain; treat (analgesia first) and reassess.", "warn"], [12, "12: maximum pain.", "danger"]]),
    reference: "Payen JF et al. Crit Care Med 2001;29(12):2258-2263"
  },
  {
    id: "boston-syncope", number: 43, name: "Boston Syncope Criteria", purpose: "Adverse event risk in ED syncope", kind: "score",
    keywords: ["boston syncope", "syncope", "faint", "ed disposition", "adverse outcome"],
    fields: [chk("acs", "Signs of acute coronary syndrome (chest pain, ischaemic or other ECG changes, dyspnoea)"), chk("cond", "Signs of conduction disease (multiple syncope, palpitations, exertional syncope, QT > 500, AV/IV block)"), chk("hx", "Worrisome cardiac history (CAD, cardiomyopathy, HF, VT/VF, pacemaker/ICD, antidysrhythmics)"), chk("valve", "Valvular heart disease"), chk("fam", "Family history of sudden death, HOCM, Brugada or long QT"), chk("vol", "Volume depletion (GI bleed, Hct < 30%, uncorrected dehydration)"), chk("vitals", "Persistent abnormal vitals > 15 min (RR > 24, SpO2 < 90%, HR < 50 or > 100, SBP < 90)"), chk("cns", "Primary CNS event (SAH, stroke)")],
    compute: anyOf("Not low risk", "A criterion is present: admit or further evaluation.", "Low risk", "No criteria: low risk of adverse outcome; may be considered for discharge. Sensitivity 97%, specificity 62%."),
    reference: "Grossman SA et al. J Emerg Med 2007;33(3):233-239"
  },
  reuse(radiology, "brain-met-velocity", "neuro-brain-met-velocity", 44),
  {
    id: "cts-6", number: 45, name: "Carpal Tunnel Syndrome-6 (CTS-6)", purpose: "Likelihood of carpal tunnel syndrome", kind: "score",
    keywords: ["cts-6", "carpal tunnel", "median nerve", "phalen", "tinel", "hand numbness"],
    fields: [chk("num", "Numbness mostly in thumb, index, middle and/or ring finger", 3.5), chk("noct", "Nocturnal numbness (wakes from sleep)", 4), chk("then", "Thenar atrophy or weakness", 5), chk("phal", "Positive Phalen test", 5), chk("tpd", "Loss of 2-point discrimination (> 5 mm) in median digits", 4.5), chk("tin", "Positive Tinel sign at the carpal tunnel", 4)],
    compute: tally([[11.5, "< 12: CTS less likely; consider other diagnoses or electrodiagnostic studies.", "ok"], [26, "≥ 12: CTS likely (probability about 80% or higher).", "danger"]]),
    reference: "Graham B et al. J Hand Surg Am 2006;31(6):919-924"
  },
  reuse(tools, "catch", "neuro-catch", 46),
  {
    id: "cpp", number: 47, name: "Cerebral Perfusion Pressure", purpose: "Calculates brain perfusion pressure", kind: "calculator",
    keywords: ["cpp", "cerebral perfusion pressure", "icp", "intracranial pressure", "map", "tbi"],
    fields: [num("map", "MAP (or enter SBP and DBP)", "mmHg"), num("sbp", "SBP (optional)", "mmHg"), num("dbp", "DBP (optional)", "mmHg"), num("icp", "ICP", "mmHg")],
    compute: (v) => {
      const map = ok(v.n("map")) ? v.n("map") : ok(v.n("sbp"), v.n("dbp")) ? (v.n("sbp") + 2 * v.n("dbp")) / 3 : NaN, icp = v.n("icp");
      if (!ok(map) || !Number.isFinite(icp)) return null;
      const c = r(map - icp, 0);
      return { value: `${c} mmHg`, detail: `MAP ${r(map, 0)} − ICP ${icp}. ${c < 60 ? "< 60: risk of cerebral ischaemia." : c <= 70 ? "60–70: severe TBI target range." : "> 70: above the TBI target; aggressive fluids/pressors to keep CPP > 70 risk ARDS."}${icp > 22 ? " ICP > 22 mmHg needs treatment." : ""}`, tone: c < 60 || icp > 22 ? "danger" : "ok" };
    },
    reference: "Carney N et al. Neurosurgery 2017;80(1):6-15"
  },
  reuse(radiology, "chalice", "neuro-chalice", 48),
  reuse(radiology, "chip-rule", "neuro-chip-rule", 49),
  {
    id: "cp-sss", number: 50, name: "Cincinnati Prehospital Stroke Severity Scale (CP-SSS)", purpose: "Predicts LVO and severe stroke", kind: "score",
    keywords: ["cp-sss", "cincinnati", "prehospital stroke", "lvo", "large vessel occlusion", "ems"],
    fields: [chk("gaze", "Conjugate gaze deviation", 2), chk("loc", "Incorrect on ≥ 1 LOC question AND does not follow ≥ 1 command", 1), chk("arm", "Cannot hold one or both arms up for 10 s", 1)],
    compute: tally([[1, "0–1: LVO less likely; nearest stroke centre for thrombolysis evaluation.", "ok"], [4, "≥ 2: predicts severe stroke (NIHSS ≥ 15) and LVO; consider direct transport to a thrombectomy-capable centre.", "danger"]]),
    reference: "Katz BS et al. Stroke 2015;46(6):1508-1512. Kummer BR et al. Stroke 2016;47(4):1084-1088"
  },
  {
    id: "cam-icu", number: 52, name: "Confusion Assessment Method for the ICU (CAM-ICU)", purpose: "Detects delirium in ICU", kind: "score",
    keywords: ["cam-icu", "delirium", "icu delirium", "confusion assessment", "rass", "abcdef"],
    fields: [sel("rass", "Current RASS", steps(["+4", "+3", "+2", "+1", "0", "−1", "−2", "−3", "−4", "−5"], 4, -1)), chk("f1", "Feature 1: acute change or fluctuating mental status", 0), chk("f2", "Feature 2: inattention (> 2 errors on SAVEAHAART)", 0), chk("f4", "Feature 4: disorganised thinking (> 1 error on questions and command)", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const rass = v.s("rass");
      if (rass <= -4) return { value: "Unable to assess", detail: "RASS −4 or −5 (coma): reassess later.", tone: "warn" };
      const pos = v.c("f1") && v.c("f2") && (rass !== 0 || v.c("f4"));
      return pos ? { value: "CAM-ICU positive", detail: "Delirium present: look for causes (drugs, sepsis, hypoxia, metabolic), minimise benzodiazepines, ABCDEF bundle.", tone: "danger" } : { value: "CAM-ICU negative", detail: "No delirium now. Screen each shift.", tone: "ok" };
    },
    reference: "Ely EW et al. JAMA 2001;286(21):2703-2710"
  },
  {
    id: "ivt-contraindications", number: 53, name: "Contraindications to Intravenous Thrombolysis (IVT) for Ischemic Stroke", purpose: "IVT inclusion/exclusion criteria", kind: "score",
    keywords: ["thrombolysis", "ivt", "alteplase", "tenecteplase", "tpa contraindications", "stroke", "exclusion criteria"],
    fields: [chk("e1", "Eligibility: age ≥ 18", 0), chk("e2", "Eligibility: ischaemic stroke causing a neurological deficit", 0), chk("e3", "Eligibility: onset (last known well) < 4.5 h", 0),
      ...["CT: extensive hypodensity or acute haemorrhage", "Moderate-severe TBI or neurosurgery within 14 days; spinal cord injury within 3 months", "Intra-axial neoplasm", "Infective endocarditis", "Severe coagulopathy (INR > 1.7, aPTT > 40 s, PT > 15 s) or platelets < 100,000", "Aortic arch dissection", "Amyloid-related imaging abnormalities (ARIA)"].map((l, i) => chk(`a${i}`, `Absolute: ${l}`, 0)),
      ...["Pre-existing disability or frailty", "DOAC within 48 h", "Ischaemic stroke within 3 months", "Prior ICH", "Major non-CNS trauma 14 days–3 months or surgery within 10 days", "GI/GU bleeding within 21 days", "Intracranial arterial dissection or vascular malformation", "Recent or concurrent STEMI, acute pericarditis, or LA/LV thrombus", "Systemic active malignancy", "Pregnancy or postpartum", "Dural procedure or non-compressible arterial puncture within 7 days", "Moderate-severe TBI or neurosurgery 14 days–3 months"].map((l, i) => chk(`r${i}`, `Relative: ${l}`, 0))],
    compute: (v) => {
      const abs = Array.from({ length: 7 }, (_, i) => v.c(`a${i}`)).filter(Boolean).length, rel = Array.from({ length: 12 }, (_, i) => v.c(`r${i}`)).filter(Boolean).length;
      const bp = " Also: BP < 185/110 before and < 180/105 for 24 h after; correct glucose < 50 mg/dL first.";
      if (!(v.c("e1") && v.c("e2") && v.c("e3"))) return { value: "Not eligible", detail: `Tick all three eligibility criteria to use this pathway.${bp}`, tone: "warn" };
      if (abs) return { value: "IVT contraindicated", detail: `${abs} absolute contraindication${abs > 1 ? "s" : ""}.${bp}`, tone: "danger" };
      if (rel) return { value: "Consider with caution", detail: `${rel} relative contraindication${rel > 1 ? "s" : ""}: individual risk/benefit review.${bp}`, tone: "warn" };
      return { value: "Eligible for IVT", detail: `No contraindications ticked: alteplase or tenecteplase.${bp}`, tone: "ok" };
    },
    reference: "Powers WJ et al. Stroke 2019;50(12):e344-e418, and the 2026 AHA/ASA acute ischemic stroke guideline update"
  },
  reuse(tools, "capd", "neuro-capd", 54),
  guide("acep-psych", 55, "Critical Issues in the Diagnosis and Management of the Adult Psychiatric Patient in the Emergency Department", "ACEP guideline", ["acep", "psychiatric", "suicidal ideation", "medical clearance", "agitation", "ketamine", "psychosis"], [
    "Suicidal ideation: do not use current risk-assessment tools alone to identify low-risk patients safe for discharge; rely on psychiatric assessment and judgement (Level C).",
    "Laboratory testing: not routinely needed in alert, cooperative patients with normal vital signs and non-contributory history and exam (Level C).",
    "New-onset psychosis without focal deficit: use individual risk factors to decide on brain imaging; no routine CT (Level C).",
    "Severe agitation with violence or aggression: ketamine is one option for immediate sedation (Level C)."
  ], "Nazarian DJ et al. Ann Emerg Med 2017;69(4):480-498"),
  guide("acep-asymptomatic-bp", 56, "Critical Issues in the Evaluation and Management of Adult Patients in the Emergency Department With Asymptomatic Elevated Blood Pressure", "ACEP guideline", ["acep", "asymptomatic hypertension", "elevated blood pressure", "hypertensive urgency", "blood pressure"], [
    "Screening: routine tests for acute target organ injury (creatinine, urinalysis, ECG) are not required (Level C); with poor follow-up, a serum creatinine may change disposition.",
    "Treatment: routine ED medical intervention is not required (Level C); with poor follow-up, the emergency physician may treat in the ED and/or start long-term therapy (consensus).",
    "All patients: refer for outpatient follow-up (consensus).",
    "Avoid rapid BP lowering in the ED, which may be harmful."
  ], "Wolf SJ et al. Ann Emerg Med 2013;62(1):59-68"),
  guide("acep-headache", 57, "Critical Issues in the Evaluation and Management of Adult Patients Presenting to the Emergency Department With Acute Headache", "ACEP guideline", ["acep", "headache", "subarachnoid haemorrhage", "subarachnoid hemorrhage", "sah", "ottawa sah", "lumbar puncture"], [
    "Use the Ottawa SAH Rule to rule out SAH (high sensitivity, low specificity) (Level B); do not use a single sign such as neck stiffness to rule it out (Level C).",
    "A normal non-contrast head CT on a ≥ 3rd-generation scanner within 6 h of onset, with a normal neuro exam, rules out non-traumatic SAH (Level B).",
    "After a negative CT, if still at risk: LP or CT angiography can safely rule out SAH (Level C); choose by shared decision making.",
    "Prefer non-opioid medications for acute primary headache (Level C)."
  ], "Godwin SA et al. Ann Emerg Med 2019;74(4):e41-e74"),
  guide("acep-tia", 58, "Critical Issues in the Evaluation of Adult Patients With Suspected Transient Ischemic Attack in the Emergency Department", "ACEP guideline", ["acep", "tia", "transient ischaemic attack", "transient ischemic attack", "abcd2", "carotid"], [
    "Do not rely on risk scores (e.g. ABCD²) alone to identify patients safe for discharge (Level B).",
    "If MRI is not readily available, non-contrast head CT is reasonable initially; when feasible obtain MRI with DWI and cervical vascular imaging (carotid US, CTA or MRA) (Level C).",
    "Patients without high-risk conditions may be evaluated with a rapid ED-based diagnostic protocol (Level C).",
    "High-risk conditions (abnormal CT, embolic source, hypercoagulable state, crescendo TIA, significant carotid stenosis): admit or expedited specialist evaluation."
  ], "Lo BM et al. Ann Emerg Med 2016;68(3):354-370"),
  guide("acep-mild-tbi", 59, "Critical Issues in the Management of Adult Patients Presenting to the Emergency Department With Mild Traumatic Brain Injury", "ACEP guideline", ["acep", "mild tbi", "concussion", "head injury", "anticoagulant", "canadian ct head", "postconcussive"], [
    "Use the Canadian CT Head Rule (Level B); NEXUS Head CT or New Orleans Criteria may be used but are less specific (Level B).",
    "Do not use decision tools to exclude CT in patients on anticoagulants or antiplatelets other than aspirin (Level C).",
    "Anticoagulated/antiplatelet patients with a negative initial CT and normal exam: no routine repeat CT or admission (Level C); give delayed-bleeding instructions and consider fall-risk and anticoagulation review (consensus).",
    "Postconcussive syndrome: consider referral when risk factors are present; no tool or biomarker reliably predicts it; give concussion-specific discharge instructions."
  ], "Valente JH et al. Ann Emerg Med 2023;81(5):e63-e105"),
  guide("acep-seizure", 60, "Critical Issues in the Management of Adult Patients Presenting to the Emergency Department With Seizures", "ACEP guideline", ["acep", "seizure", "first seizure", "status epilepticus", "levetiracetam", "fosphenytoin", "valproate", "antiseizure"], [
    "First provoked seizure: need not start antiseizure medication in the ED; treat the precipitant (Level C).",
    "First unprovoked seizure without brain disease or injury: need not start antiseizure medication in the ED (Level C).",
    "First unprovoked seizure with remote brain disease or injury: may start in the ED or defer in coordination with other providers (Level C).",
    "Refractory to adequately dosed benzodiazepines: fosphenytoin, levetiracetam or valproate, with similar efficacy (Level A).",
    "Need not admit patients with a first unprovoked seizure who have returned to baseline (Level C). Resume antiseizure medication IV or oral at the physician's discretion (Level C)."
  ], "ACEP Clinical Policies Subcommittee on Seizures. Ann Emerg Med 2024;84(1):e1-e12"),
  {
    id: "ms-disease-steps", number: 61, name: "Disease Steps for Multiple Sclerosis", purpose: "MS progression by ambulation", kind: "score",
    keywords: ["disease steps", "multiple sclerosis", "ms", "ambulation", "disability", "cane"],
    fields: [sel("step", "Disease step", [["0 – Normal: functionally normal, no limitation", 0], ["1 – Mild disability: no visible gait abnormality", 1], ["2 – Moderate disability: visibly abnormal gait, no aid", 2], ["3 – Early cane: intermittent unilateral support", 3], ["4 – Late cane: dependent on unilateral support for 25 ft", 4], ["5 – Bilateral support needed for 25 ft", 5], ["6 – Confined to wheelchair or scooter", 6], ["U – Unclassifiable", -1]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.s("step");
      return s < 0 ? { value: "Step U", detail: "Does not fit the categories.", tone: "info" } : { value: `Step ${s}`, detail: `Higher step = greater ambulatory disability. Roughly: step 3 ≈ EDSS 6.0, step 5 ≈ EDSS 6.5, step 6 ≈ EDSS ≥ 7.`, tone: s >= 5 ? "danger" : s >= 3 ? "warn" : "ok" };
    },
    reference: "Hohol MJ, Orav EJ, Weiner HL. Neurology 1995;45(2):251-255"
  },
  {
    id: "dapt-score", number: 63, name: "Dual Antiplatelet Therapy (DAPT) Score", purpose: "Benefit of prolonged DAPT after stent", kind: "score",
    keywords: ["dapt score", "dual antiplatelet", "pci", "stent", "clopidogrel", "prolonged dapt"],
    fields: [sel("age", "Age", [["< 65", 0], ["65–74", -1], ["≥ 75", -2]]), chk("smk", "Current smoker (within 1 year)"), chk("dm", "Diabetes"), chk("mi", "MI at presentation"), chk("prior", "Prior PCI or prior MI"), chk("ptx", "Paclitaxel-eluting stent"), chk("small", "Stent diameter < 3 mm"), chk("chf", "CHF or LVEF < 30%", 2), chk("vg", "Vein graft stent", 2)],
    compute: points([[1, "< 2: prolonged DAPT not recommended (more bleeding, NNH ≈ 64; little ischaemic benefit).", "warn"], [10, "≥ 2: prolonged DAPT (to 30 months) likely favourable (NNT ≈ 34 for MI/stent thrombosis; NNH ≈ 272).", "ok"]]),
    reference: "Yeh RW et al. JAMA 2016;315(16):1735-1749"
  },
  {
    id: "delta-p", number: 64, name: "Dutch-English LEMS Tumor Association Prediction (DELTA-P) Score", purpose: "SCLC likelihood in Lambert-Eaton syndrome", kind: "score",
    keywords: ["delta-p", "lems", "lambert-eaton", "sclc", "small cell lung cancer", "paraneoplastic"],
    fields: [chk("d", "Bulbar weakness (dysarthria, dysphagia, chewing difficulty, neck weakness)"), chk("e", "Erectile dysfunction (men only)"), chk("l", "Weight loss ≥ 5%"), chk("t", "Tobacco use at onset"), chk("a", "Age at onset ≥ 50"), chk("p", "Karnofsky ≤ 60")],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `Probability of SCLC ${[0, 2.6, 16.7, 83.9, 93.5, 100, 100][s]}%. ${s <= 1 ? "Repeat screening at 6 months, stop if negative." : s === 2 ? "Screen every 6 months for ≥ 2 years." : "Repeat at 3 months, then every 6 months for ≥ 2 years (CT chest, FDG-PET)."}`, tone: s >= 3 ? "danger" : s === 2 ? "warn" : "ok" };
    },
    reference: "Titulaer MJ et al. J Clin Oncol 2011;29(7):902-908"
  },
  {
    id: "egsys", number: 65, name: "EGSYS (Evaluation of Guidelines in SYncope Study) Score for Syncope", purpose: "Likelihood of cardiac syncope", kind: "score",
    keywords: ["egsys", "syncope", "cardiac syncope", "palpitations", "faint"],
    fields: [chk("ecg", "Abnormal ECG and/or heart disease", 3), chk("palp", "Palpitations before syncope", 4), chk("eff", "Syncope during effort", 3), chk("sup", "Syncope in supine position", 2), chk("auto", "Autonomic prodromes (nausea/vomiting)", -1), chk("pred", "Predisposing factors (warm crowded place, prolonged standing, fear/pain/emotion)", -1)],
    compute: tally([[2, "< 3: cardiac cause unlikely.", "ok"], [12, "≥ 3: cardiac syncope likely (sensitivity 92–95%); higher 2-year mortality; refer to cardiology or admit.", "danger"]]),
    reference: "Del Rosso A et al. Heart 2008;94(12):1620-1626"
  },
  {
    id: "esus", number: 66, name: "Embolic Stroke of Undetermined Source (ESUS) Criteria", purpose: "Diagnoses ESUS", kind: "score",
    keywords: ["esus", "embolic stroke of undetermined source", "cryptogenic stroke", "occult af", "pfo"],
    fields: [chk("nl", "Non-lacunar ischaemic stroke on CT or MRI"), chk("ns", "No ≥ 50% stenosis in arteries supplying the ischaemic area"), chk("nc", "No major cardioembolic source"), chk("no", "No other specific cause (arteritis, dissection, vasospasm, drug misuse)")],
    compute: allOf(4, "Embolic stroke of undetermined source (with minimum work-up done). Look for occult AF, PFO, aortic arch plaque, cancer. Antiplatelet therapy is standard (DOACs showed no benefit).", "Not ESUS: classify by the identified mechanism."),
    reference: "Hart RG et al. Lancet Neurol 2014;13(4):429-438"
  },
  {
    id: "face-drops", number: 67, name: "FACE DROPS", purpose: "Lyme facial palsy vs Bell palsy", kind: "score",
    keywords: ["face drops", "lyme", "bell palsy", "facial palsy", "facial nerve", "tick"],
    fields: [chk("f", "Fever ≥ 38.0 °C", 8), chk("a", "Aches: arthralgia or myalgia", 6), chk("c", "Cephalalgia (headache other than ear pain)", 3), chk("e", "Exhaustion (unusual fatigue)", 4), chk("d", "Dermatomal or radicular signs", 3), chk("o", "Otalgia or post-auricular pain (ipsilateral)", -1), chk("s", "Stiff neck", 3)],
    compute: tally([[4, "≤ 4: Bell palsy more likely; consider corticosteroids.", "ok"], [27, "≥ 5: Lyme-associated facial palsy more likely; test for Lyme and treat with antibiotics.", "warn"]]),
    reference: "FACE DROPS derivation and validation study (MDCalc calculator 10629)"
  },
  reuse(radiology, "fast-ed", "neuro-fast-ed", 68),
  {
    id: "fisher-sah", number: 69, name: "Fisher Grading Scale for Subarachnoid Hemorrhage (SAH)", purpose: "Vasospasm risk from CT blood in SAH", kind: "score",
    keywords: ["fisher", "subarachnoid haemorrhage", "subarachnoid hemorrhage", "sah", "vasospasm", "aneurysm"],
    fields: [sel("g", "Initial CT", [["1 – No subarachnoid blood", 1], ["2 – Diffuse or vertical layers < 1 mm", 2], ["3 – Localised clot and/or vertical layer ≥ 1 mm", 3], ["4 – Intracerebral or intraventricular clot, diffuse or no SAH", 4]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const g = v.s("g");
      return { value: `Grade ${g}`, detail: `Symptomatic vasospasm risk: ${["low (about 0–21%)", "low (about 0–25%)", "highest (about 23–96%)", "low-moderate (about 0–35%)"][g - 1]}. The Modified Fisher scale gives better graded prediction.`, tone: g === 3 ? "danger" : "info" };
    },
    reference: "Fisher CM, Kistler JP, Davis JM. Neurosurgery 1980;6(1):1-9"
  },
  reuse(radiology, "func-score", "neuro-func-score", 70),
  {
    id: "garfield-af", number: 71, name: "GARFIELD-AF", purpose: "Mortality, stroke, bleeding in AF", kind: "calculator",
    keywords: ["garfield-af", "garfield", "atrial fibrillation", "mortality", "stroke", "bleeding", "risk model"],
    fields: [sel("sex", "Sex", [["Male", 0], ["Female", 1]]), num("age", "Age", "years"), num("wt", "Weight", "kg"), num("hr", "Pulse", "bpm"), num("dbp", "Diastolic BP", "mmHg"),
      sel("eth", "Ethnicity", [["Caucasian", 0], ["Hispanic/Latino", 1], ["Asian", 2], ["Black, mixed or other", 3]]), sel("oac", "Oral anticoagulant", [["None", 0], ["NOAC", 1], ["VKA", 2]]),
      chk("hf", "Heart failure", 0), chk("vasc", "Vascular disease", 0), chk("st", "Prior stroke/TIA", 0), chk("bl", "History of bleeding", 0), chk("car", "Carotid occlusive disease", 0), chk("dm", "Diabetes", 0), chk("ckd", "Moderate-severe CKD", 0), chk("dem", "Dementia", 0), chk("smk", "Current smoker", 0), chk("ap", "Antiplatelet therapy", 0)],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("age"), v.n("wt"), v.n("hr"), v.n("dbp"))) return null;
      const c = (k: string) => (v.c(k) ? 1 : 0), age = v.n("age"), wt = v.n("wt"), hr = v.n("hr"), dbp = v.n("dbp"), eth = v.s("eth"), oac = v.s("oac");
      const noac = oac === 1 ? 1 : 0, vka = oac === 2 ? 1 : 0;
      const xd = -0.306202287 * v.s("sex") + 0.693789082 * c("hf") + 0.306120964 * c("vasc") + 0.26585298 * c("st") + 0.385407386 * c("bl") + 0.280133213 * c("dm") + 0.377903886 * c("ckd") + 0.489453313 * c("dem") + 0.345481149 * c("smk")
        - 0.414591263 * noac - 0.18593561 * vka + [0, 0.157023564, -0.609609055, 0.375675102][eth] + (age <= 65 ? 0.031050027 : 0.064594824) * (age - 65)
        + (wt <= 75 ? -0.021535182 * (wt - 75) : 0) + (hr <= 120 ? 0.007678035 * (hr - 120) : 0) + (dbp <= 80 ? -0.019304333 * (dbp - 80) : 0);
      const xs = 0.233182644 * c("hf") + 0.197919709 * c("vasc") + 0.800863063 * c("st") + 0.29883967 * c("bl") + 0.211995445 * c("dm") + 0.349516938 * c("ckd") + 0.513221391 * c("dem") + 0.478831506 * c("smk") - 0.572199357 * noac - 0.352373263 * vka + 0.039138147 * (age - 65) + (dbp > 80 ? 0.01590016 * (dbp - 80) : 0);
      const xb = 0.168950627 * c("vasc") + 0.782237771 * c("bl") + 0.316245771 * c("car") + 0.498686574 * c("ckd") + 0.24232543 * noac + 0.609713354 * vka + 0.236620846 * c("ap") + 0.176898047 * c("dm") + 0.043476276 * (age - 65) + 0.004167103 * (hr - 120);
      const risk = (x: number, s0: number[]) => s0.map((s) => r((1 - Math.pow(s, Math.exp(x))) * 100, 1));
      const [d6, d1, d2] = risk(xd, [0.9879, 0.9791, 0.9625]), [s6, s1, s2] = risk(xs, [0.9956, 0.9925, 0.9876]), [b6, b1, b2] = risk(xb, [0.9969, 0.9947, 0.9917]);
      return { value: `Death ${d1}% at 1 y`, detail: `All-cause death ${d6}% / ${d1}% / ${d2}%; ischaemic stroke/SE ${s6}% / ${s1}% / ${s2}%; major bleeding ${b6}% / ${b1}% / ${b2}% (6 months / 1 year / 2 years).`, tone: "info" };
    },
    reference: "Fox KAA et al. BMJ Open 2017;7(12):e017157"
  },
  {
    id: "gcs-pupils", number: 72, name: "GCS-Pupils Score", purpose: "GCS plus pupil reactivity", kind: "score",
    keywords: ["gcs-p", "gcs pupils", "glasgow coma scale", "pupil reactivity", "tbi", "head injury", "prognosis"],
    fields: items([
      ["e", "Eye", [["Spontaneous", 4], ["To voice", 3], ["To pain", 2], ["None / not assessable", 1]]],
      ["v", "Verbal", [["Oriented", 5], ["Confused", 4], ["Inappropriate words", 3], ["Incomprehensible sounds", 2], ["None / intubated", 1]]],
      ["m", "Motor", [["Obeys", 6], ["Localises", 5], ["Withdraws", 4], ["Abnormal flexion", 3], ["Extension", 2], ["None", 1]]],
      ["p", "Pupils unreactive to light", [["Neither", 0], ["One", 1], ["Both", 2]]]
    ]),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const g = v.s("e") + v.s("v") + v.s("m"), gp = g - v.s("p");
      const pts: [number, number][] = [[1, 74], [3, 52], [6, 30], [10, 13], [15, 3]];
      let mort = 74;
      for (let i = 1; i < pts.length; i++) if (gp <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; mort = y0 + ((Math.max(gp, x0) - x0) / (x1 - x0)) * (y1 - y0); break; }
      return { value: `GCS-P ${gp}`, detail: `GCS ${g} − pupil score ${v.s("p")}. Approximate 6-month mortality ${r(mort, 0)}% (interpolated from the published curve).`, tone: gp <= 8 ? "danger" : gp <= 12 ? "warn" : "ok" };
    },
    reference: "Brennan PM, Murray GD, Teasdale GM. J Neurosurg 2018;128(6):1612-1620"
  },
  reuse(rehab, "go-far", "neuro-go-far", 73),
  {
    id: "gi-gpa", number: 74, name: "Graded Prognostic Assessment for Gastrointestinal Cancer (GI-GPA)", purpose: "Survival with GI cancer brain metastases", kind: "score",
    keywords: ["gi-gpa", "graded prognostic assessment", "brain metastases", "gastrointestinal cancer", "survival", "radiosurgery"],
    fields: [sel("age", "Age", [["≥ 60", 0], ["< 60", 0.5]]), sel("kps", "Karnofsky performance status", [["< 80", 0], ["80", 1], ["90–100", 2]]), sel("ecm", "Extracranial metastases", [["Present", 0], ["Absent", 0.5]]), sel("bm", "Number of brain metastases", [["> 3", 0], ["2–3", 0.5], ["1", 1]])],
    compute: points([[1, "0–1.0: median survival 3 months.", "danger"], [2, "1.5–2.0: median survival 4 months.", "warn"], [3, "2.5–3.0: median survival 10 months.", "info"], [4, "3.5–4.0: median survival 13 months.", "ok"]]),
    reference: "Sperduto PW et al. J Clin Oncol 2012;30(4):419-425"
  },
  {
    id: "ham-d", number: 75, name: "Hamilton Depression Rating Scale (HAM-D)", purpose: "Depression severity", kind: "score",
    keywords: ["ham-d", "hamd", "hamilton", "depression", "depression severity", "hdrs"],
    fields: [HAMD4("1. Depressed mood", "dep"), HAMD4("2. Feelings of guilt", "guilt"), HAMD4("3. Suicide", "sui"), HAMD2("4. Insomnia: early", "ie"), HAMD2("5. Insomnia: middle", "im"), HAMD2("6. Insomnia: late", "il"), HAMD4("7. Work and interests", "work"), HAMD4("8. Retardation", "ret"), HAMD2("9. Agitation", "agit"), HAMD4("10. Psychic anxiety", "pa"), HAMD4("11. Somatic anxiety", "sa"), HAMD2("12. Somatic: gastrointestinal", "gi"), HAMD2("13. Somatic: general", "gen"), HAMD2("14. Genital symptoms", "genit"), HAMD4("15. Hypochondriasis", "hypo"), HAMD2("16. Weight loss", "wl"), HAMD2("17. Insight", "ins")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const b = band(v.total(), [[7, "0–7: normal / remission.", "ok"], [13, "8–13: mild depression.", "info"], [18, "14–18: moderate depression.", "warn"], [22, "19–22: severe depression.", "danger"], [52, "≥ 23: very severe depression.", "danger"]]);
      return v.s("sui") >= 2 ? { ...b, detail: `${b.detail} Suicide item ≥ 2: immediate risk assessment.`, tone: "danger" } : b;
    },
    reference: "Hamilton M. J Neurol Neurosurg Psychiatry 1960;23(1):56-62. Zimmerman M et al. J Affect Disord 2013;150(2):384-388"
  },
  reuse(radiology, "hat-score", "neuro-hat-score", 76),
  {
    id: "hints", number: 77, name: "HINTS for Stroke in Acute Vestibular Syndrome", purpose: "Stroke in acute vestibular syndrome", kind: "score",
    keywords: ["hints", "head impulse", "nystagmus", "test of skew", "vertigo", "posterior circulation stroke", "vestibular neuritis"],
    fields: [sel("hit", "Head impulse test", [["Abnormal (corrective saccade): reassuring", 0], ["Normal or untestable: worrying", 1]]), sel("nys", "Nystagmus", [["Direction-fixed horizontal: reassuring", 0], ["Direction-changing, vertical or torsional: worrying", 1]]), sel("skew", "Test of skew", [["Absent: reassuring", 0], ["Skew deviation present: worrying", 1]]), chk("hear", "New hearing loss (HINTS plus)", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      return v.total() > 0 || v.c("hear")
        ? { value: "Central cause suspected", detail: "Dangerous HINTS (INFARCT) or new hearing loss: urgent MRI with DWI (may be negative < 48 h) and neurology review.", tone: "danger" }
        : { value: "Peripheral cause likely", detail: "All three reassuring: vestibular neuritis likely. Only valid for acute continuous vertigo with nystagmus; any other neuro deficit or severe truncal ataxia is central until proven otherwise.", tone: "ok" };
    },
    reference: "Kattah JC et al. Stroke 2009;40(11):3504-3510. Newman-Toker DE et al. Acad Emerg Med 2013;20(10):986-996"
  },
  {
    id: "hunt-hess", number: 78, name: "Hunt & Hess Classification of Subarachnoid Hemorrhage", purpose: "SAH severity and mortality", kind: "score",
    keywords: ["hunt hess", "hunt and hess", "subarachnoid haemorrhage", "subarachnoid hemorrhage", "sah", "aneurysm"],
    fields: [sel("g", "Clinical grade", [["1 – Asymptomatic or mild headache, slight nuchal rigidity", 1], ["2 – Moderate-severe headache, nuchal rigidity, only cranial nerve palsy", 2], ["3 – Drowsiness, confusion or mild focal deficit", 3], ["4 – Stupor, moderate-severe hemiparesis", 4], ["5 – Deep coma, decerebrate rigidity, moribund", 5]]), chk("sys", "Serious systemic disease or severe vasospasm on angiography (+1 grade)", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const g = Math.min(5, v.s("g") + (v.c("sys") ? 1 : 0));
      return { value: `Grade ${g}`, detail: `Historical mortality about ${[11, 26, 37, 71, 100][g - 1]}% (modern series far lower). ${g <= 3 ? "Grades 1–3: early aneurysm repair." : "Grades 4–5: poor grade."}`, tone: g >= 4 ? "danger" : g === 3 ? "warn" : "info" };
    },
    reference: "Hunt WE, Hess RM. J Neurosurg 1968;28(1):14-20"
  },
  reuse(allergy, "ice-score", "neuro-ice-score", 79),
  reuse(allergy, "icans", "neuro-icans", 80),
  {
    id: "impact-tbi", number: 81, name: "IMPACT Score for Outcomes in Head Injury", purpose: "6-month outcome after moderate-severe TBI", kind: "calculator",
    keywords: ["impact", "tbi", "traumatic brain injury", "head injury", "prognosis", "mortality", "marshall"],
    fields: [sel("model", "Model", [["Core", 0], ["Extended (+ CT and secondary insults)", 1], ["Lab (+ glucose and haemoglobin)", 2]]), num("age", "Age", "years"),
      sel("motor", "Motor score", [["Obeys or localises (6/5)", 0], ["Withdraws (4)", 1], ["Abnormal flexion (3)", 2], ["Extension (2)", 3], ["None (1)", 4], ["Not testable", 5]]), sel("pup", "Pupils", [["Both reactive", 0], ["One reactive", 1], ["Neither reactive", 2]]),
      sel("ct", "Marshall CT (extended/lab)", [["Diffuse I", 0], ["Diffuse II", 1], ["Diffuse III or IV", 2], ["Mass lesion V or VI", 3]]), chk("tsah", "Traumatic SAH", 0), chk("edh", "Epidural haematoma", 0), chk("hyp", "Hypoxia", 0), chk("hypo", "Hypotension", 0),
      num("glu", "Glucose (lab model)", "mmol/L"), num("hb", "Haemoglobin (lab model)", "g/dL")],
    compute: (v) => {
      const m = v.s("model");
      if (!Number.isFinite(m) || !Number.isFinite(v.s("motor")) || !Number.isFinite(v.s("pup")) || !ok(v.n("age"))) return null;
      const k = IMPACT_K[["core", "ext", "lab"][m]];
      if (m > 0 && !Number.isFinite(v.s("ct"))) return null;
      if (m === 2 && !ok(v.n("glu"), v.n("hb"))) return null;
      const out = [0, 1].map((j) => {
        let x = k.c[j] + k.age[j] * v.n("age") + k.motor[v.s("motor")][j] + k.pup[v.s("pup")][j];
        if (k.ct && k.extra) { x += k.ct[v.s("ct")][j]; ["tsah", "edh", "hyp", "hypo"].forEach((key, i) => { if (v.c(key)) x += k.extra![i][j]; }); }
        if (k.lab) x += k.lab[0][j] * v.n("glu") + k.lab[1][j] * v.n("hb");
        return r(logistic(x) * 100, 1);
      });
      return { value: `${out[0]}% mortality`, detail: `6-month mortality ${out[0]}%; unfavourable outcome (GOS 1–3) ${out[1]}%. For counselling and research; not for withdrawal decisions on its own.`, tone: out[0] >= 50 ? "danger" : out[0] >= 20 ? "warn" : "info" };
    },
    reference: "Steyerberg EW et al. PLoS Med 2008;5(8):e165"
  },
  reuse(tools, "infant-scalp-score", "neuro-infant-scalp-score", 82),
  reuse(palliative, "iwg2-alzheimer", "neuro-iwg2-alzheimer", 83),
  {
    id: "jones-arf", number: 84, name: "Jones Criteria for Acute Rheumatic Fever Diagnosis", purpose: "Diagnoses acute rheumatic fever", kind: "score",
    keywords: ["jones criteria", "acute rheumatic fever", "arf", "rheumatic heart disease", "strep", "chorea", "carditis"],
    fields: [sel("pop", "Population risk", [["Low risk", 0], ["Moderate/high risk", 1]]), chk("gas", "Evidence of preceding group A strep infection", 0), chk("prior", "Prior ARF or RHD", 0),
      chk("M1", "Major: carditis (clinical or subclinical)", 0), chk("M2", "Major: chorea", 0), chk("M3", "Major: erythema marginatum", 0), chk("M4", "Major: subcutaneous nodules", 0), chk("M5", "Major: arthritis (low risk: polyarthritis; mod/high: mono/poly-arthritis or polyarthralgia)", 0),
      chk("m1", "Minor: prolonged PR interval (if carditis not counted)", 0), chk("m2", "Minor: arthralgia (low risk: poly; mod/high: mono)", 0), chk("m3", "Minor: fever (low risk ≥ 38.5 °C; mod/high ≥ 38.0 °C)", 0), chk("m4", "Minor: ESR ≥ 60 (low risk) or ≥ 30 (mod/high) and/or CRP ≥ 3.0 mg/dL", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const M = ["M1", "M2", "M3", "M4", "M5"].filter((k) => v.c(k)).length, m = ["m1", "m2", "m3", "m4"].filter((k) => v.c(k)).length;
      if (!v.c("gas")) return v.c("M2") || v.c("M1") ? { value: "Possible ARF", detail: "No GAS evidence, but isolated chorea or indolent carditis may suffice.", tone: "warn" } : { value: "Criteria not met", detail: "Evidence of preceding GAS infection is required.", tone: "ok" };
      const met = M >= 2 || (M >= 1 && m >= 2) || (v.c("prior") && m >= 3);
      return met ? { value: "ARF criteria met", detail: `${M} major, ${m} minor. Echocardiography for all; start secondary penicillin prophylaxis.`, tone: "danger" } : { value: "Criteria not met", detail: `${M} major, ${m} minor. Needs 2 major, or 1 major + 2 minor (recurrent: also 3 minor).`, tone: "ok" };
    },
    reference: "Gewitz MH et al. Circulation 2015;131(20):1806-1818"
  },
  reuse(rehab, "katz-adl", "neuro-katz-adl", 85),
  {
    id: "lams", number: 86, name: "Los Angeles Motor Scale (LAMS)", purpose: "Field stroke severity", kind: "score",
    keywords: ["lams", "los angeles motor scale", "prehospital stroke", "lvo", "ems"],
    fields: items([["face", "Facial droop", [["Absent", 0], ["Present", 1]]], ["arm", "Arm drift", [["Absent", 0], ["Drifts down", 1], ["Falls rapidly", 2]]], ["grip", "Grip strength", [["Normal", 0], ["Weak grip", 1], ["No grip", 2]]]]),
    compute: points([[3, "< 4: LVO less likely but stroke still possible; nearest stroke centre.", "ok"], [5, "≥ 4: LVO likely (sensitivity about 81%, specificity 89%); consider a thrombectomy-capable centre.", "danger"]]),
    reference: "Llanes JN et al. Prehosp Emerg Care 2004;8(1):46-50. Nazliel B et al. Stroke 2008;39(8):2264-2267"
  },
  reuse(radiology, "mcdonald-2017", "neuro-mcdonald-2017", 87),
  {
    id: "midas", number: 88, name: "Migraine Disability Assessment (MIDAS)", purpose: "Headache-related disability", kind: "score",
    keywords: ["midas", "migraine", "headache", "disability", "migraine disability"],
    fields: [num("q1", "Days missed work or school (3 months)"), num("q2", "Days work/school productivity halved (not counted above)"), num("q3", "Days no household work"), num("q4", "Days household productivity halved (not counted above)"), num("q5", "Days missed family, social or leisure activities")],
    compute: (v) => {
      const q = ["q1", "q2", "q3", "q4", "q5"].map((k) => v.n(k));
      if (q.some((x) => !Number.isFinite(x) || x < 0)) return null;
      const s = q.reduce((a, b) => a + b, 0);
      return { value: `${s} days`, detail: s <= 5 ? "Grade I: little or no disability." : s <= 10 ? "Grade II: mild disability." : s <= 20 ? "Grade III: moderate disability; consider preventive therapy." : `Grade IV${s > 40 ? "b" : "a"}: severe disability; consider preventive therapy and specialist referral.`, tone: s <= 5 ? "ok" : s <= 10 ? "info" : s <= 20 ? "warn" : "danger" };
    },
    reference: "Stewart WF et al. Neurology 2001;56(6 Suppl 1):S20-S28"
  },
  {
    id: "mtoq-4", number: 89, name: "Migraine Treatment Optimization Questionnaire-4 (mTOQ-4)", purpose: "Effectiveness of migraine treatment", kind: "score",
    keywords: ["mtoq-4", "mtoq", "migraine", "acute treatment", "triptan", "treatment efficacy"],
    fields: ["Pain-free within 2 h for most attacks", "One dose relieves headache for 24 h", "Comfortable planning daily activities", "Feels in control enough to return to normal function"].map((l, i) => sel(`q${i + 1}`, l, steps(["Never or rarely", "Less than half the time", "Half the time or more"]))),
    compute: points([[0, "0: very poor treatment efficacy; optimise acute therapy and consider prevention.", "danger"], [5, "1–5: poor efficacy; optimise acute therapy (dose, formulation, earlier use, triptan/gepant/combination).", "warn"], [7, "6–7: moderate efficacy.", "info"], [8, "8: maximum treatment efficacy.", "ok"]]),
    reference: "Lipton RB et al. Headache 2009;49(8):1132-1143. Lipton RB et al. Neurology 2015;84(7):688-695"
  },
  {
    id: "mbig", number: 90, name: "Modified Brain Injury Guideline (mBIG)", purpose: "Management of TBI", kind: "score",
    keywords: ["mbig", "brain injury guideline", "big", "tbi", "intracranial haemorrhage", "subdural", "head ct"],
    fields: [...["On anticoagulant or antiplatelet", "Abnormal neuro exam", "Epidural haematoma", "Intraventricular haemorrhage", "Displaced skull fracture", "SDH ≥ 8 mm", "IPH ≥ 8 mm or multiple", "SAH bihemispheric or > 3 mm thick"].map((l, i) => chk(`b3${i}`, `mBIG 3: ${l}`, 0)),
      ...["Blood alcohol > 80 mg/dL", "Non-displaced skull fracture", "SDH > 4 to < 8 mm", "IPH > 4 to < 8 mm (single)", "SAH one hemisphere, > 3 sulci or 1–3 mm"].map((l, i) => chk(`b2${i}`, `mBIG 2: ${l}`, 0))],
    compute: (v) => {
      const c3 = Array.from({ length: 8 }, (_, i) => v.c(`b3${i}`)).some(Boolean), c2 = Array.from({ length: 5 }, (_, i) => v.c(`b2${i}`)).some(Boolean);
      if (c3) return { value: "mBIG 3", detail: "Admit with repeat head CT and neurosurgical consultation (standard care).", tone: "danger" };
      if (c2) return { value: "mBIG 2", detail: "Admit to general floor 24–48 h; 2-hourly neuro checks; no routine repeat CT or neurosurgery consult.", tone: "warn" };
      return { value: "mBIG 1", detail: "No admission: 6 h ED observation with 2-hourly neuro checks; no repeat CT or neurosurgery consult; discharge if GCS 15.", tone: "ok" };
    },
    reference: "Joseph B et al. J Trauma Acute Care Surg 2014;76(4):965-969. Khan AD et al. J Trauma Acute Care Surg 2020;89(4):658-664"
  },
  reuse(radiology, "denver-bcvi", "neuro-denver-bcvi", 91),
  {
    id: "mfis", number: 92, name: "Modified Fatigue Impact Scale (MFIS)", purpose: "Impact of fatigue on daily life", kind: "score",
    keywords: ["mfis", "fatigue", "multiple sclerosis", "ms fatigue", "fatigue impact"],
    fields: MFIS_Q.map((q, i) => sel(`q${i + 1}`, `${i + 1}. ${q}`, FREQ5)),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const sum = (ks: number[]) => ks.reduce((a, k) => a + v.s(`q${k}`), 0);
      const p = sum([4, 6, 7, 10, 13, 14, 17, 20, 21]), c = sum([1, 2, 3, 5, 11, 12, 15, 16, 18, 19]), s = sum([8, 9]), t = p + c + s;
      return { value: `${t} / 84`, detail: `Physical ${p}/36, cognitive ${c}/40, psychosocial ${s}/8. ${t >= 38 ? "≥ 38: clinically significant fatigue in MS." : "Below the common 38-point threshold."}`, tone: t >= 38 ? "warn" : "ok" };
    },
    reference: "Fisk JD et al. Clin Infect Dis 1994;18(Suppl 1):S79-S83. MS Council for Clinical Practice Guidelines, 1998"
  },
  {
    id: "modified-fisher", number: 93, name: "Modified Fisher Grading Scale for Subarachnoid Hemorrhage (SAH)", purpose: "SAH severity and vasospasm risk on CT", kind: "score",
    keywords: ["modified fisher", "subarachnoid haemorrhage", "subarachnoid hemorrhage", "sah", "vasospasm", "delayed cerebral ischaemia"],
    fields: [sel("sah", "Subarachnoid blood", [["None", 0], ["Thin (< 1 mm)", 1], ["Thick (≥ 1 mm)", 2]]), chk("ivh", "Intraventricular haemorrhage in both lateral ventricles", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.s("sah"), ivh = v.c("ivh"), g = s === 2 ? (ivh ? 4 : 3) : ivh ? 2 : s === 1 ? 1 : 0;
      return { value: `Grade ${g}`, detail: `Symptomatic vasospasm risk about ${[0, 24, 33, 33, 40][g]}%. Higher grade also predicts delayed cerebral ischaemia.`, tone: g >= 3 ? "danger" : g >= 1 ? "warn" : "ok" };
    },
    reference: "Frontera JA et al. Neurosurgery 2006;59(1):21-27"
  },
  {
    id: "hoehn-yahr", number: 94, name: "Modified Hoehn and Yahr Scale for Parkinson's Disease", purpose: "Parkinson symptom severity", kind: "score",
    keywords: ["hoehn and yahr", "hoehn yahr", "parkinson", "parkinson's disease", "staging", "postural instability"],
    fields: [sel("st", "Stage", [["0 – No signs of disease", 0], ["1 – Unilateral involvement only", 1], ["1.5 – Unilateral and axial involvement", 1.5], ["2 – Bilateral, no impairment of balance", 2], ["2.5 – Mild bilateral, recovery on pull test", 2.5], ["3 – Mild-moderate bilateral; some postural instability; independent", 3], ["4 – Severe disability; can still walk or stand unassisted", 4], ["5 – Wheelchair-bound or bedridden unless aided", 5]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.s("st");
      return { value: `Stage ${s}`, detail: s >= 4 ? "Advanced disease: consider advanced therapies or palliative input." : s >= 3 ? "Postural instability: falls risk; physiotherapy and home safety." : "Higher stage = greater motor disability.", tone: s >= 4 ? "danger" : s >= 3 ? "warn" : "info" };
    },
    reference: "Hoehn MM, Yahr MD. Neurology 1967;17(5):427-442. Goetz CG et al. Mov Disord 2004;19(9):1020-1028"
  },
  {
    id: "mnihss", number: 95, name: "Modified NIH Stroke Scale/Score (mNIHSS)", purpose: "Shortened validated NIHSS", kind: "score",
    keywords: ["mnihss", "modified nihss", "nih stroke scale", "stroke severity", "stroke"],
    fields: items(MNIHSS_ITEMS),
    compute: (v) => (v.allSelected() ? { value: `${v.total()} / 31`, detail: "Higher = more severe stroke; better inter-rater reliability than the full NIHSS. No severity bands: follow the trend (a rise means deterioration).", tone: "info" } : null),
    reference: "Meyer BC et al. Stroke 2002;33(5):1261-1266"
  },
  {
    id: "mrs-9q", number: 96, name: "Modified Rankin Score-9Q (mRS-9Q)", purpose: "Function in neurological disease", kind: "score",
    keywords: ["mrs-9q", "modified rankin", "rankin", "structured interview", "stroke outcome", "disability"],
    fields: [chk("q1", "1. Has symptoms that bother them", 0), chk("q2", "2. Cannot do the same work as before", 0), chk("q3", "3. Cannot keep up with hobbies", 0), chk("q4", "4. Has not maintained ties to friends and family", 0), chk("q5", "5. Needs help making a simple meal, doing chores or managing money", 0), chk("q6", "6. Needs help shopping or travelling close to home", 0), chk("q7", "7. Needs another person to help them walk", 0), chk("q8", "8. Needs help eating, toileting or bathing", 0), chk("q9", "9. Stays in bed most of the day and needs constant nursing care", 0)],
    compute: (v) => {
      const m = v.c("q9") ? 5 : v.c("q7") || v.c("q8") ? 4 : v.c("q5") || v.c("q6") ? 3 : v.c("q2") || v.c("q3") || v.c("q4") ? 2 : v.c("q1") ? 1 : 0;
      return { value: `mRS ${m}`, detail: `${["No symptoms.", "No significant disability.", "Slight disability.", "Moderate disability: needs some help, walks unaided.", "Moderately severe: needs help to walk and with bodily needs.", "Severe: bedbound, constant care."][m]} Good outcome is usually mRS 0–2. (mRS 6 = death.)`, tone: m <= 2 ? "ok" : m === 3 ? "warn" : "danger" };
    },
    reference: "Patel N et al. Stroke 2012;43(4):1159-1162"
  },
  {
    id: "msoar", number: 97, name: "Modified SOAR Score for Stroke", purpose: "Short-term mortality in ischemic stroke", kind: "score",
    keywords: ["soar", "msoar", "modified soar", "stroke mortality", "oxfordshire", "ocsp"],
    fields: [sel("type", "Stroke type", [["Infarct", 0], ["Haemorrhage", 1]]), sel("ocsp", "Oxfordshire class", [["LACS or PACS", 0], ["POCS", 1], ["TACS", 2]]), sel("age", "Age", [["≤ 65", 0], ["66–85", 1], ["> 85", 2]]), sel("mrs", "Pre-stroke mRS", [["0–2", 0], ["3–4", 1], ["5", 2]]), sel("nih", "NIHSS", [["0–4", 0], ["5–10", 1], ["≥ 11", 2]])],
    compute: points([[2, "Lower short-term mortality.", "ok"], [5, "3–5: clearly increased short-term mortality.", "warn"], [9, "> 5: mortality rises steeply. Not a reason to limit acute treatment.", "danger"]]),
    reference: "Myint PK et al. Int J Stroke 2014;9(3):278-283. Abdul-Rahim AH et al. Int J Stroke 2015;10(Suppl A100):148-150"
  },
  {
    id: "mg-adl", number: 98, name: "Myasthenia Gravis Activities of Daily Living (MG-ADL)", purpose: "Myasthenia gravis severity", kind: "score",
    keywords: ["mg-adl", "myasthenia gravis", "myasthenia", "ptosis", "diplopia", "bulbar"],
    fields: items(MGADL),
    compute: points([[1, "0–1: minimal symptom expression (treatment goal).", "ok"], [24, "Higher = more disability. A change of ≥ 2 points is clinically meaningful.", "warn"]]),
    reference: "Wolfe GI et al. Neurology 1999;52(7):1487-1489. Muppidi S et al. Muscle Nerve 2011;44(5):727-731"
  },
  {
    id: "mgfa", number: 99, name: "Myasthenia Gravis Foundation of America (MGFA) Clinical Classification", purpose: "Classifies myasthenia gravis severity", kind: "score",
    keywords: ["mgfa", "myasthenia gravis", "myasthenia", "myasthenic crisis", "classification"],
    fields: [sel("cls", "Class", [["I – Ocular weakness only", 1], ["II – Mild non-ocular weakness", 2], ["III – Moderate non-ocular weakness", 3], ["IV – Severe non-ocular weakness", 4], ["V – Intubation (not routine post-op)", 5]]), sel("sub", "Subclass (II–IV)", [["a – Predominantly limb and/or axial", 0], ["b – Predominantly oropharyngeal and/or respiratory", 1]])],
    compute: (v) => {
      const c = v.s("cls");
      if (!Number.isFinite(c)) return null;
      const sub = c >= 2 && c <= 4 ? (v.s("sub") === 1 ? "b" : v.s("sub") === 0 ? "a" : "") : "";
      if (c >= 2 && c <= 4 && !sub) return null;
      return { value: `Class ${["I", "II", "III", "IV", "V"][c - 1]}${sub}`, detail: c === 5 ? "Myasthenic crisis." : sub === "b" ? "Bulbar/respiratory predominance: close respiratory monitoring (FVC, NIF)." : "Describes the most severe weakness now; not for measuring treatment response (use MG-ADL or QMG).", tone: c === 5 || sub === "b" ? "danger" : c >= 3 ? "warn" : "info" };
    },
    reference: "Jaretzki A 3rd et al. Neurology 2000;55(1):16-23"
  },
  reuse(sports, "ndi", "neuro-ndi", 100),
  {
    id: "neuropathic-pain-scale", number: 101, name: "Neuropathic Pain Scale (NPS)", purpose: "Neuropathic pain severity", kind: "score",
    keywords: ["nps", "neuropathic pain scale", "neuropathic pain", "neuropathy", "pain"],
    fields: ["Intense", "Sharp", "Hot", "Dull", "Cold", "Sensitive (skin to light touch)", "Itchy", "Unpleasant", "Deep pain", "Surface pain"].map((l, i) => num(`p${i + 1}`, `${i + 1}. ${l} (0–10)`)),
    compute: (v) => {
      const x = Array.from({ length: 10 }, (_, i) => v.n(`p${i + 1}`));
      if (x.some((n) => !Number.isFinite(n) || n < 0 || n > 10)) return null;
      return { value: `${x.reduce((a, b) => a + b, 0)} / 100`, detail: "No diagnostic cut-off; higher = more severe neuropathic pain. Item-level change is more informative than the total.", tone: "info" };
    },
    reference: "Galer BS, Jensen MP. Neurology 1997;48(2):332-338"
  },
  {
    id: "new-orleans-head", number: 102, name: "New Orleans/Charity Head Trauma/Injury Rule", purpose: "Who can skip imaging after head trauma", kind: "score",
    keywords: ["new orleans", "charity", "head injury", "head ct", "minor head injury", "concussion"],
    fields: [chk("ha", "Headache"), chk("vom", "Vomiting"), chk("age", "Age > 60"), chk("intox", "Drug or alcohol intoxication"), chk("amn", "Persistent anterograde amnesia"), chk("trauma", "Visible trauma above the clavicle"), chk("sz", "Seizure")],
    compute: anyOf("CT head indicated", "A criterion is present.", "CT not required", "No criteria (sensitivity 100% for injury on CT). Applies only to GCS 15; use the Canadian CT Head Rule for GCS 13–15."),
    reference: "Haydel MJ et al. N Engl J Med 2000;343(2):100-105"
  },
  reuse(palliative, "nincds-adrda", "neuro-nincds-adrda", 103),
  {
    id: "oesil", number: 105, name: "OESIL Score for Syncope", purpose: "12-month mortality after syncope", kind: "score",
    keywords: ["oesil", "syncope", "mortality", "faint"],
    fields: [chk("age", "Age > 65"), chk("cv", "Cardiovascular disease history"), chk("np", "Syncope without prodrome"), chk("ecg", "Abnormal ECG")],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `12-month mortality ${[0, 0.8, 19.6, 34.7, 57.1][s]}%. ${s >= 2 ? "High risk: admission or urgent cardiac evaluation." : "Low risk."}`, tone: s >= 2 ? "danger" : "ok" };
    },
    reference: "Colivicchi F et al. Eur Heart J 2003;24(9):811-819"
  },
  {
    id: "ottawa-sah", number: 106, name: "Ottawa Subarachnoid Hemorrhage (SAH) Rule for Headache Evaluation", purpose: "Rules out SAH in headache", kind: "score",
    keywords: ["ottawa sah", "subarachnoid haemorrhage", "subarachnoid hemorrhage", "sah", "thunderclap headache", "headache"],
    fields: [chk("age", "Age ≥ 40"), chk("neck", "Neck pain or stiffness"), chk("loc", "Witnessed loss of consciousness"), chk("ex", "Onset during exertion"), chk("tc", "Thunderclap (instantly peaking) pain"), chk("flex", "Limited neck flexion on examination")],
    compute: anyOf("SAH not ruled out", "A criterion is present: CT (within 6 h of onset) with or without LP or CTA.", "SAH ruled out", "No criteria (sensitivity 100%). Only for alert patients ≥ 15 y with new severe atraumatic headache peaking within 1 h."),
    reference: "Perry JJ et al. JAMA 2013;310(12):1248-1255. Perry JJ et al. CMAJ 2017;189(45):E1379-E1385"
  },
  {
    id: "onls", number: 107, name: "Overall Neuropathy Limitations Scale (ONLS)", purpose: "Peripheral neuropathy severity", kind: "score",
    keywords: ["onls", "neuropathy", "peripheral neuropathy", "cidp", "guillain-barre", "gbs", "disability"],
    fields: [sel("arm", "Arm grade", [["0 – Normal", 0], ["1 – Minor symptoms, no function affected", 1], ["2 – Affects but does not prevent any function", 2], ["3 – Prevents at least one but not all functions", 3], ["4 – Prevents all functions, purposeful movement possible", 4], ["5 – No purposeful arm movement", 5]]),
      sel("leg", "Leg grade", [["0 – Not affected", 0], ["1 – Affected, gait normal", 1], ["2 – Walks independently, gait abnormal", 2], ["3 – Unilateral support for 10 m", 3], ["4 – Bilateral support for 10 m", 4], ["5 – Wheelchair; can stand and walk 1 m with one helper", 5], ["6 – Wheelchair; cannot walk 1 m, some purposeful leg movement", 6], ["7 – No purposeful leg movement", 7]])],
    compute: (v) => (v.allSelected() ? { value: `${v.total()} / 12`, detail: `Arm ${v.s("arm")}, leg ${v.s("leg")}. 0 = no limitation; a change of ≥ 1 point is clinically meaningful in immune neuropathies.`, tone: v.total() >= 6 ? "warn" : "info" } : null),
    reference: "Graham RC, Hughes RAC. J Neurol Neurosurg Psychiatry 2006;77(8):973-976"
  },
  reuse(palliative, "painad", "neuro-painad", 108),
  reuse(tools, "uc-davis-head", "neuro-uc-davis-head", 109),
  reuse(tools, "pgcs", "neuro-pgcs", 110),
  reuse(tools, "nexus-ii-peds", "neuro-nexus-ii-peds", 111),
  reuse(tools, "pednihss", "neuro-pednihss", 112),
  {
    id: "pascal", number: 113, name: "PFO-Associated Stroke Causal Likelihood (PASCAL) Classification System", purpose: "Likelihood stroke is due to PFO", kind: "score",
    keywords: ["pascal", "pfo", "patent foramen ovale", "pfo closure", "cryptogenic stroke", "rope"],
    fields: [num("rope", "RoPE score (0–10)"), chk("hr", "High-risk PFO feature (large shunt and/or atrial septal aneurysm)", 0)],
    compute: (v) => {
      const s = v.n("rope");
      if (!Number.isFinite(s) || s < 0 || s > 10) return null;
      const n = (s >= 7 ? 1 : 0) + (v.c("hr") ? 1 : 0);
      return [{ value: "Unlikely", detail: "PFO closure not beneficial (HR 1.14); focus on other causes and medical therapy.", tone: "ok" as Tone }, { value: "Possible", detail: "Consider closure (HR 0.38, 2-year ARR 2.1%).", tone: "warn" as Tone }, { value: "Probable", detail: "Closure recommended in most (HR 0.10); shared decision with cardiology.", tone: "danger" as Tone }][n];
    },
    reference: "Kent DM et al. JAMA 2021;326(22):2277-2286"
  },
  {
    id: "phases", number: 114, name: "PHASES Score", purpose: "5-year intracranial aneurysm rupture risk", kind: "score",
    keywords: ["phases", "aneurysm", "intracranial aneurysm", "rupture risk", "unruptured aneurysm"],
    fields: [sel("pop", "Population", [["North American or European (non-Finnish)", 0], ["Japanese", 3], ["Finnish", 5]]), chk("htn", "Hypertension"), chk("age", "Age ≥ 70"), sel("size", "Aneurysm size", [["< 7.0 mm", 0], ["7.0–9.9 mm", 3], ["10.0–19.9 mm", 6], ["≥ 20 mm", 10]]), chk("sah", "Earlier SAH from another aneurysm"), sel("site", "Site", [["ICA", 0], ["MCA", 2], ["ACA, PComm or posterior circulation", 4]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), risk = pctAt(s, [0.4, 0.4, 0.4, 0.7, 0.9, 1.3, 1.7, 2.4, 3.2, 4.3, 5.3, 7.2, 17.8]);
      return { value: `${s} points`, detail: `5-year rupture risk ${risk}%. Weigh against treatment risk in shared decision with neurosurgery.`, tone: s >= 10 ? "danger" : s >= 5 ? "warn" : "ok" };
    },
    reference: "Greving JP et al. Lancet Neurol 2014;13(1):59-66"
  },
  reuse(toxicology, "phenytoin-correction", "neuro-phenytoin-correction", 115),
  {
    id: "pre-score", number: 116, name: "Pittsburgh Response to Endovascular therapy (PRE) Score", purpose: "Benefit of endovascular therapy in LVO stroke", kind: "calculator",
    keywords: ["pre score", "pittsburgh", "thrombectomy", "endovascular", "lvo", "aspects"],
    fields: [num("age", "Age", "years"), num("nihss", "NIHSS"), num("asp", "ASPECTS (0–10)")],
    compute: (v) => {
      const a = v.n("age"), n = v.n("nihss"), s = v.n("asp");
      if (!ok(a) || !Number.isFinite(n) || !Number.isFinite(s)) return null;
      const p = a + 2 * n - 10 * s;
      return { value: `${p}`, detail: `${p >= 50 ? "≥ 50: least likely to benefit; good outcome not changed by reperfusion." : p >= -24 ? "−24 to +49: most benefit from reperfusion if TICI 2b/3 achieved." : "Lower score = more likely good outcome."} Adjunct only; not a reason by itself to withhold thrombectomy.`, tone: p >= 50 ? "warn" : "info" };
    },
    reference: "Rangaraju S et al. Stroke 2015;46(3):685-690. Rangaraju S et al. J Neurointerv Surg 2016;8(11):1138-1143"
  },
  {
    id: "plan-score", number: 117, name: "PLAN Score for Stroke", purpose: "Mortality and disability in ischemic stroke", kind: "score",
    keywords: ["plan score", "stroke prognosis", "mortality", "dependency", "ischaemic stroke"],
    fields: [chk("dep", "Pre-admission dependence", 1.5), chk("ca", "Cancer", 1.5), chk("chf", "CHF", 1), chk("af", "Atrial fibrillation", 1), chk("loc", "Reduced level of consciousness", 5), num("age", "Age", "years"), chk("arm", "Arm weakness, significant or total", 2), chk("leg", "Leg weakness, significant or total", 2), chk("neg", "Neglect or aphasia", 1)],
    compute: (v) => {
      if (!ok(v.n("age"))) return null;
      const s = v.total() + Math.min(Math.floor(v.n("age") / 10), 10);
      return { value: `${s} points`, detail: `Higher = higher risk of 30-day and 1-year death and severe dependency (mRS 5–6). ${s >= 15 ? "Risk rises steeply above about 14–15." : ""} Do not use to support or withhold reperfusion therapy.`, tone: s >= 15 ? "danger" : s >= 10 ? "warn" : "info" };
    },
    reference: "O'Donnell MJ et al. Arch Intern Med 2012;172(20):1548-1556"
  },
  {
    id: "race-scale", number: 118, name: "Rapid Arterial oCclusion Evaluation (RACE) Scale for Stroke", purpose: "Predicts LVO in acute stroke", kind: "score",
    keywords: ["race", "race scale", "lvo", "prehospital stroke", "large vessel occlusion", "ems"],
    fields: [sel("face", "Facial palsy", [["Absent", 0], ["Mild", 1], ["Moderate-severe", 2]]), sel("arm", "Arm motor", [["Normal or mild", 0], ["Moderate (some effort against gravity)", 1], ["Severe (no effort against gravity)", 2]]), sel("leg", "Leg motor", [["Normal or mild", 0], ["Moderate", 1], ["Severe", 2]]), sel("gaze", "Head and gaze deviation", [["Absent", 0], ["Present", 1]]),
      sel("side", "Side of hemiparesis", [["Right (score aphasia)", 0], ["Left (score agnosia)", 1]]), sel("aph", "Aphasia (right hemiparesis)", [["Performs both tasks", 0], ["Performs one", 1], ["Performs neither", 2]]), sel("agn", "Agnosia (left hemiparesis)", [["Recognises arm and impairment", 0], ["Does not recognise arm or impairment", 1], ["Recognises neither", 2]])],
    compute: (v) => {
      const side = v.s("side");
      if (!["face", "arm", "leg", "gaze"].every((k) => Number.isFinite(v.s(k))) || !Number.isFinite(side)) return null;
      const last = v.s(side === 0 ? "aph" : "agn");
      if (!Number.isFinite(last)) return null;
      const s = v.s("face") + v.s("arm") + v.s("leg") + v.s("gaze") + last;
      return band(s, [[4, "≤ 4: LVO less likely; stroke still possible.", "ok"], [9, "≥ 5: LVO likely (sensitivity 85%, specificity 68%); consider a thrombectomy-capable centre.", "danger"]]);
    },
    reference: "Perez de la Ossa N et al. Stroke 2014;45(1):87-91"
  },
  {
    id: "rcvs2", number: 119, name: "RCVS₂ Score for Reversible Cerebral Vasoconstriction Syndrome", purpose: "Distinguishes RCVS from other arteriopathies", kind: "score",
    keywords: ["rcvs2", "rcvs", "reversible cerebral vasoconstriction", "thunderclap headache", "pacns", "vasculitis"],
    fields: [chk("tc", "Thunderclap headache (recurrent or single)", 5), chk("ica", "Intracranial carotid involvement", -2), chk("trig", "Vasoconstrictive trigger (postpartum, SSRIs, cannabis, cocaine, decongestants, triptans)", 3), chk("f", "Female", 1), chk("sah", "Subarachnoid haemorrhage", 1)],
    compute: tally([[2, "≤ 2: RCVS unlikely; consider another arteriopathy (e.g. PACNS).", "ok"], [4, "3–4: equivocal; use clinical judgement.", "warn"], [10, "≥ 5: RCVS likely (sensitivity 90%, specificity 99%).", "danger"]]),
    reference: "Rocha EA et al. Neurology 2019;92(7):e639-e647"
  },
  {
    id: "rosier", number: 120, name: "Recognition of Stroke in the Emergency Room (ROSIER) Scale", purpose: "Stroke vs stroke mimic", kind: "score",
    keywords: ["rosier", "stroke mimic", "stroke recognition", "emergency", "stroke"],
    fields: [chk("loc", "Loss of consciousness or syncope", -1), chk("sz", "Seizure activity", -1), chk("face", "Asymmetric facial weakness"), chk("arm", "Asymmetric arm weakness"), chk("leg", "Asymmetric leg weakness"), chk("speech", "Speech disturbance"), chk("vf", "Visual field defect")],
    compute: tally([[0, "≤ 0: stroke unlikely but not excluded; consider mimics (seizure, syncope, migraine, sepsis). Exclude hypoglycaemia first.", "warn"], [5, "≥ 1: stroke likely (sensitivity 93%, specificity 83%); activate the stroke pathway.", "danger"]]),
    reference: "Nor AM et al. Lancet Neurol 2005;4(11):727-734"
  },
  {
    id: "alsfrs-r", number: 122, name: "Revised Amyotrophic Lateral Sclerosis Functional Rating Scale (ALSFRS-R)", purpose: "ALS severity incl. respiratory function", kind: "score",
    keywords: ["alsfrs-r", "alsfrs", "als", "amyotrophic lateral sclerosis", "motor neurone disease", "mnd"],
    fields: [...items(ALSFRS), num("mo", "Months since symptom onset (optional)")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const sub = (ks: number[]) => ks.reduce((a, k) => a + v.s(`a${k}`), 0), t = v.total(), mo = v.n("mo");
      const rate = ok(mo) ? (48 - t) / mo : NaN;
      return { value: `${t} / 48`, detail: `Bulbar ${sub([1, 2, 3])}, fine motor ${sub([4, 5, 6])}, gross motor ${sub([7, 8, 9])}, respiratory ${sub([10, 11, 12])} (each /12).${Number.isFinite(rate) ? ` Progression ${r(rate, 2)} points/month (${rate < 0.5 ? "slow" : rate <= 1 ? "intermediate" : "fast"}).` : ""} Respiratory decline should prompt FVC/SNIP testing and NIV discussion.`, tone: t >= 40 ? "info" : t >= 24 ? "warn" : "danger" };
    },
    reference: "Cedarbaum JM et al. J Neurol Sci 1999;169(1-2):13-21. Kimura F et al. Neurology 2006;66(2):265-267"
  },
  reuse(radiology, "mcdonald-2010", "neuro-mcdonald-2010", 123),
  {
    id: "rass", number: 124, name: "Richmond Agitation-Sedation Scale (RASS)", purpose: "Agitation and sedation level", kind: "score",
    keywords: ["rass", "richmond", "agitation", "sedation", "icu", "delirium"],
    fields: [sel("r", "Level", [["+4 Combative", 4], ["+3 Very agitated", 3], ["+2 Agitated", 2], ["+1 Restless", 1], ["0 Alert and calm", 0], ["−1 Drowsy", -1], ["−2 Light sedation", -2], ["−3 Moderate sedation", -3], ["−4 Deep sedation", -4], ["−5 Unarousable", -5]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.s("r");
      return { value: `RASS ${s > 0 ? "+" : ""}${s}`, detail: s >= 2 ? "Look for pain, delirium or withdrawal." : s <= -4 ? "CAM-ICU cannot be assessed; reassess later." : s <= 0 && s >= -2 ? "Within the usual ICU target (0 to −2)." : "Outside the usual 0 to −2 target unless deeper sedation is indicated.", tone: s >= 2 || s <= -4 ? "danger" : s <= 0 && s >= -2 ? "ok" : "warn" };
    },
    reference: "Sessler CN et al. Am J Respir Crit Care Med 2002;166(10):1338-1344. Ely EW et al. JAMA 2003;289(22):2983-2991"
  },
  {
    id: "rose-syncope", number: 125, name: "ROSE (Risk Stratification of Syncope in the Emergency Department) Rule", purpose: "1-month serious outcome after syncope", kind: "score",
    keywords: ["rose", "syncope", "braces", "bnp", "faint", "ed disposition"],
    fields: [chk("b", "BNP ≥ 300 pg/mL, or bradycardia ≤ 50 bpm"), chk("r", "Faecal occult blood on rectal exam"), chk("a", "Haemoglobin ≤ 9 g/dL"), chk("c", "Chest pain with syncope"), chk("e", "Q wave on ECG (not lead III)"), chk("s", "SpO2 ≤ 94% on room air")],
    compute: anyOf("High risk", "A criterion is present: admit (1-month serious outcome).", "Low risk", "No criteria: NPV 98.5% for 1-month serious outcome."),
    reference: "Reed MJ et al. J Am Coll Cardiol 2010;55(8):713-721"
  },
  {
    id: "sf-syncope", number: 126, name: "San Francisco Syncope Rule", purpose: "7-day serious outcome after syncope", kind: "score",
    keywords: ["san francisco syncope", "sfsr", "chess", "syncope", "faint"],
    fields: [chk("c", "CHF history"), chk("h", "Haematocrit < 30%"), chk("e", "Abnormal ECG (new changes or non-sinus rhythm)"), chk("s", "Shortness of breath"), chk("sbp", "SBP < 90 mmHg at triage")],
    compute: anyOf("Not low risk", "A criterion is present: further evaluation or admission.", "Low risk", "Low risk for 7-day serious outcome (external validation showed lower sensitivity; use with judgement)."),
    reference: "Quinn JV et al. Ann Emerg Med 2004;43(2):224-232. Quinn J et al. Ann Emerg Med 2006;47(5):448-454"
  },
  {
    id: "schwab-england", number: 127, name: "Schwab and England Activities of Daily Living (ADL) Scale", purpose: "Function in Parkinson disease", kind: "score",
    keywords: ["schwab and england", "schwab england", "adl", "parkinson", "parkinson's disease", "independence"],
    fields: [sel("lvl", "Level", [["100% – Completely independent, essentially normal", 100], ["90% – Completely independent, some slowness", 90], ["80% – Independent in most chores, takes twice as long", 80], ["70% – Not completely independent, 3–4× as long", 70], ["60% – Some dependency, most chores exceedingly slowly", 60], ["50% – Help with half of chores", 50], ["40% – Very dependent, does few alone", 40], ["30% – With effort does a few chores alone", 30], ["20% – Nothing alone, severe invalid", 20], ["10% – Totally dependent, helpless", 10], ["0% – Vegetative functions not functioning, bedridden", 0]])],
    compute: (v) => (v.allSelected() ? { value: `${v.s("lvl")}%`, detail: "Higher = more independent. A fall of ≥ 10% between visits is clinically meaningful. Can be rated in on and off states.", tone: v.s("lvl") >= 80 ? "ok" : v.s("lvl") >= 50 ? "warn" : "danger" } : null),
    reference: "Schwab RS, England AC. Third Symposium on Parkinson's Disease. Edinburgh: Livingstone, 1969:152-157"
  },
  {
    id: "sich-score", number: 128, name: "Secondary Intracerebral Hemorrhage (sICH) Score", purpose: "Likelihood of vascular cause of ICH", kind: "score",
    keywords: ["sich", "secondary ich", "intracerebral haemorrhage", "intracerebral hemorrhage", "vascular malformation", "angiography"],
    fields: [sel("ncct", "NCCT probability of vascular cause", [["Low (deep location, no high-probability features)", 0], ["Indeterminate", 1], ["High (enlarged vessels/calcifications, or venous sinus hyperattenuation)", 2]]), sel("age", "Age", [["≥ 71", 0], ["46–70", 1], ["18–45", 2]]), chk("f", "Female"), chk("nh", "Neither hypertension nor impaired coagulation")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total();
      return { value: `${s} points`, detail: `Vascular cause in ${["0%", "1.6%", "7.8%", "18.8%", "39.0%", "79.2%", "very high"][s]}. ${s >= 3 ? "Consider catheter angiography even if CTA is negative." : "With a negative CTA, catheter angiography is usually not justified."}`, tone: s >= 3 ? "danger" : "ok" };
    },
    reference: "Delgado Almandoz JE et al. Stroke 2010;41(1):54-60. Delgado Almandoz JE et al. J Neurointerv Surg 2012;4(1):10-15"
  },
  {
    id: "sedan", number: 129, name: "SEDAN Score for Post-tPA Hemorrhage", purpose: "Symptomatic ICH risk after tPA", kind: "score",
    keywords: ["sedan", "thrombolysis", "tpa", "alteplase", "symptomatic ich", "haemorrhage risk"],
    fields: [sel("glu", "Glucose on admission", [["< 145 mg/dL", 0], ["145–216 mg/dL", 1], ["> 216 mg/dL", 2]]), chk("ei", "Early infarct signs on CT"), chk("hd", "Hyperdense cerebral artery sign"), chk("age", "Age > 75"), chk("nih", "NIHSS ≥ 10")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `Symptomatic ICH risk ${pctAt(s, [1.4, 2.9, 8.5, 12.2, 21.7, 33.3])}%. For counselling and monitoring; not a reason by itself to withhold thrombolysis.`, tone: s >= 3 ? "danger" : s === 2 ? "warn" : "ok" };
    },
    reference: "Strbian D et al. Ann Neurol 2012;71(5):634-641"
  },
  {
    id: "setscore", number: 130, name: "SETscore", purpose: "Tracheostomy need in neurocritical care", kind: "score",
    keywords: ["setscore", "tracheostomy", "neurocritical care", "ventilation", "icu"],
    fields: [chk("dys", "Dysphagia", 4), chk("asp", "Observed aspiration", 3), chk("gcs", "GCS < 10 on admission", 3), chk("bs", "Brainstem lesion", 4), chk("cer", "Space-occupying cerebellar lesion", 3), chk("mca", "Ischaemic infarct > 2/3 MCA territory", 4), chk("ich", "ICH volume > 25 mL", 4), chk("dif", "Diffuse lesion", 3), chk("hyd", "Hydrocephalus", 4), chk("ns", "Neurosurgical intervention", 2), chk("resp", "Additional respiratory disease", 3), chk("pf", "PaO2/FiO2 < 150", 2), chk("apache", "APACHE II acute physiology score > 20", 4), chk("lis", "Lung injury score > 1", 2), chk("sep", "Sepsis", 3)],
    compute: tally([[7, "< 8: tracheostomy less likely.", "ok"], [10, "8–10: likely tracheostomy by the MDCalc ≥ 8 threshold.", "warn"], [48, "> 10: likely need for tracheostomy and prolonged ventilation (derivation cut-off).", "danger"]]),
    reference: "Schonenberger S et al. Neurocrit Care 2010;12(1):87-94"
  },
  {
    id: "mfis-5", number: 131, name: "Shortened Modified Fatigue Impact Scale (MFIS)", purpose: "Short version of MFIS", kind: "score",
    keywords: ["mfis-5", "mfis", "fatigue", "multiple sclerosis", "ms fatigue"],
    fields: [["q1", "Been less alert"], ["q9", "Limited in ability to do things away from home"], ["q10", "Trouble maintaining physical effort for long periods"], ["q17", "Less able to complete tasks requiring physical effort"], ["q19", "Trouble concentrating"]].map(([k, l]) => sel(k, l, FREQ5)),
    compute: points([[20, "Higher = greater impact of fatigue; no validated cut-off. Use the full MFIS for subscales.", "info"]]),
    reference: "Multiple Sclerosis Council for Clinical Practice Guidelines. Fatigue and Multiple Sclerosis. Paralyzed Veterans of America, 1998"
  },
  {
    id: "sms-motor", number: 132, name: "Simplified Motor Score (SMS)", purpose: "Simpler alternative to GCS in head trauma", kind: "score",
    keywords: ["sms", "simplified motor score", "head trauma", "tbi", "gcs alternative"],
    fields: [sel("m", "Best motor response", [["Obeys commands", 2], ["Localises pain", 1], ["Withdraws to pain or worse", 0]])],
    compute: (v) => (v.allSelected() ? (v.s("m") < 2 ? { value: `SMS ${v.s("m")}`, detail: "< 2: higher risk of important TBI, intubation, neurosurgery and death; prompt head CT and trauma team evaluation.", tone: "danger" } : { value: "SMS 2", detail: "Obeys commands.", tone: "ok" }) : null),
    reference: "Gill M et al. Ann Emerg Med 2007;49(4):403-407. Thompson DO et al. J Trauma 2011;70(4):922-925"
  },
  reuse(rehab, "sins", "neuro-sins", 133),
  reuse(sleep, "stanford-sleepiness", "neuro-stanford-sleepiness", 134),
  {
    id: "slics", number: 135, name: "Subaxial Injury Classification and Severity Scale (SLICS)", purpose: "Classifies subaxial C-spine injury and guides treatment", kind: "score",
    keywords: ["slics", "subaxial", "cervical spine injury", "c-spine", "spine surgery", "discoligamentous"],
    fields: [sel("morph", "Morphology", [["No abnormality", 0], ["Compression", 1], ["Burst", 2], ["Distraction", 3], ["Rotation or translation", 4]]), sel("dlc", "Discoligamentous complex", [["Intact", 0], ["Indeterminate", 1], ["Disrupted", 2]]), sel("neuro", "Neurological status", [["Intact", 0], ["Root injury", 1], ["Complete cord injury", 2], ["Incomplete cord injury", 3]]), chk("cc", "Continuous cord compression with neuro deficit", 1)],
    compute: points([[3, "< 4: non-operative management.", "ok"], [4, "4: equivocal (surgeon judgement).", "warn"], [10, "≥ 5: operative management.", "danger"]]),
    reference: "Vaccaro AR et al. Spine 2007;32(21):2365-2374"
  },
  {
    id: "sudbury-vertigo", number: 136, name: "Sudbury Vertigo Risk Score", purpose: "Serious central cause of vertigo", kind: "score",
    keywords: ["sudbury", "vertigo", "dizziness", "posterior circulation stroke", "bppv", "central vertigo"],
    fields: [chk("m", "Male", 1), chk("age", "Age > 65", 1), chk("dm", "Diabetes", 1), chk("htn", "Hypertension", 3), chk("ms", "Motor or sensory deficit", 5), chk("cer", "Cerebellar deficit (diplopia, dysarthria, dysphagia, dysmetria, ataxia, central nystagmus)", 6), chk("bppv", "BPPV diagnosis (positive Dix-Hallpike or supine roll)", -5)],
    compute: tally([[4, "< 5: low risk; imaging generally unnecessary without red flags.", "ok"], [8, "5–8: moderate risk; MRI (± vascular imaging) if a peripheral cause is uncertain.", "warn"], [17, "> 8: high risk; expedite MRI/CTA and neurology review.", "danger"]]),
    reference: "Ohle R et al. Sudbury Vertigo Risk Score derivation and validation, 2024 (MDCalc calculator 10614)"
  },
  {
    id: "tnk-dosing", number: 137, name: "Tenecteplase (TNK) Dosing for Ischemic Stroke Calculator", purpose: "Tenecteplase dose for stroke", kind: "calculator",
    keywords: ["tenecteplase", "tnk", "thrombolysis", "stroke", "dosing"],
    fields: [num("wt", "Weight", "kg")],
    compute: (v) => {
      if (!ok(v.n("wt"))) return null;
      const mg = r(Math.min(0.25 * v.n("wt"), 25), 1), ml = r(mg / 5, 1);
      return { value: `${mg} mg (${ml} mL)`, detail: `0.25 mg/kg, max 25 mg; single IV bolus over 5 s at 5 mg/mL. From a 50 mg/10 mL vial, discard ${r(10 - ml, 1)} mL. Stroke dose is half the STEMI dose. Check IVT contraindications first.`, tone: "info" };
    },
    reference: "Campbell BCV et al. N Engl J Med 2018;378(17):1573-1582. Powers WJ et al. Stroke 2019;50:e344-e418"
  },
  {
    id: "tdn-grade", number: 138, name: "Therapy-Disability-Neurology (TDN) Grade", purpose: "Grades complications, originally in neurosurgery", kind: "score",
    keywords: ["tdn", "therapy disability neurology", "complications", "neurosurgery", "adverse event"],
    fields: [sel("t", "Therapy needed", [["T0 – No treatment beyond allowed", 0], ["T1 – Drugs, transfusion or TPN", 1], ["T2 – Surgical, endoscopic or radiological intervention", 2], ["T3 – Life-threatening, intensive care", 3], ["T4 – Death", 4]]), chk("d1", "Hinders at least one activity of daily living", 0), chk("d2", "Hinders walking or attending own bodily needs", 0), chk("d3", "Bedridden, needs constant help, incontinent", 0), chk("n", "New neurological deficit from the event", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.s("t"), d = t === 4 || !v.c("d1") ? 0 : !v.c("d2") ? 1 : !v.c("d3") ? 2 : 3;
      return { value: `T${t}${t < 4 ? `-D${d}` : ""}${v.c("n") ? "-N" : ""}`, detail: "Higher T and D = more severe adverse event; N marks a new neurological deficit. For audit, M&M review and quality improvement.", tone: t >= 3 || d >= 2 ? "danger" : t >= 1 ? "warn" : "ok" };
    },
    reference: "Terrapon APR et al. Neurosurgery 2021;89(3):474-482"
  },
  {
    id: "tlics", number: 139, name: "Thoracolumbar Injury Classification and Severity Scale (TLICS)", purpose: "Classifies thoracolumbar injury and guides treatment", kind: "score",
    keywords: ["tlics", "thoracolumbar", "spine injury", "burst fracture", "spine surgery", "plc"],
    fields: [sel("m", "Morphology", [["None", 0], ["Compression", 1], ["Burst", 2], ["Translational or rotational", 3], ["Distraction", 4]]), sel("n", "Neurological status", [["Intact", 0], ["Nerve root", 2], ["Complete cord injury", 2], ["Incomplete cord injury", 3], ["Cauda equina", 3]]), sel("plc", "Posterior ligamentous complex", [["Intact", 0], ["Injury suspected or indeterminate", 2], ["Injured", 3]])],
    compute: points([[3, "≤ 3: non-operative management.", "ok"], [4, "4: operative or non-operative (surgeon judgement).", "warn"], [10, "≥ 5: operative management (stabilisation).", "danger"]]),
    reference: "Vaccaro AR et al. Spine 2005;30(20):2325-2333"
  },
  {
    id: "thrive", number: 140, name: "THRIVE Score for Stroke Outcome", purpose: "Prognosis after ischemic stroke", kind: "score",
    keywords: ["thrive", "thrive-c", "stroke outcome", "ischaemic stroke", "prognosis", "mrs"],
    fields: [num("age", "Age", "years"), num("nihss", "NIHSS"), chk("htn", "Hypertension", 0), chk("dm", "Diabetes", 0), chk("af", "Atrial fibrillation", 0), sel("lvo", "Large vessel occlusion (THRIVE-c)", [["No or unknown", 0], ["Yes", 1]]), num("asp", "ASPECTS (optional, THRIVE-c)"), chk("evt", "Endovascular therapy planned (THRIVE-c)", 0)],
    compute: (v) => {
      const age = v.n("age"), n = v.n("nihss");
      if (!ok(age) || !Number.isFinite(n)) return null;
      const cds = ["htn", "dm", "af"].filter((k) => v.c(k)).length, s = (age >= 80 ? 2 : age >= 60 ? 1 : 0) + (n >= 21 ? 4 : n >= 11 ? 2 : 0) + cds;
      const c1 = cds === 1 ? 1 : 0, c2 = cds === 2 ? 1 : 0, c3 = cds === 3 ? 1 : 0, evt = v.c("evt") ? 1 : 0, asp = v.n("asp");
      const x = v.s("lvo") !== 1 ? 4.942 - 0.035 * age - 0.19 * n - 0.105 * c1 - 0.408 * c2 - 0.702 * c3
        : Number.isFinite(asp) ? 1.828 - 0.031 * age - 0.097 * n - 0.462 * c1 - 0.419 * c2 - 1.798 * c3 + 0.848 * evt + 0.153 * asp
        : 2.864 - 0.025 * age - 0.106 * n - 0.469 * c1 - 0.502 * c2 - 1.665 * c3 + 0.753 * evt;
      const cat = s <= 2 ? "0–2: good outcome about 65%, mortality about 6%." : s <= 5 ? "3–5: good outcome about 40%, mortality about 16%." : "6–9: good outcome about 10%, mortality about 45%.";
      return { value: `${s} points`, detail: `${cat} THRIVE-c probability of good outcome (mRS 0–2 at 90 days) ${r(logistic(x) * 100, 0)}%. Prognosis only; not for selecting reperfusion therapy.`, tone: s >= 6 ? "danger" : s >= 3 ? "warn" : "ok" };
    },
    reference: "Flint AC et al. Stroke 2010;41(12):2759-2764. Flint AC et al. Stroke 2013;44(12):3365-3369"
  },
  {
    id: "tpa-dosing", number: 141, name: "tPA (Alteplase) Dosing for Ischemic Stroke Calculator", purpose: "Alteplase dose for stroke", kind: "calculator",
    keywords: ["tpa", "alteplase", "thrombolysis", "stroke", "dosing", "rt-pa"],
    fields: [num("wt", "Weight", "kg")],
    compute: (v) => {
      if (!ok(v.n("wt"))) return null;
      const t = r(Math.min(0.9 * v.n("wt"), 90), 1);
      return { value: `${t} mg total`, detail: `Bolus ${r(t * 0.1, 1)} mg IV over 1 min, then ${r(t * 0.9, 1)} mg over 60 min (1 mg = 1 mL). Discard ${r(100 - t, 1)} mg from a 100 mg vial. 0.9 mg/kg, max 90 mg. BP < 185/110 before and < 180/105 for 24 h after.`, tone: "info" };
    },
    reference: "NINDS rt-PA Stroke Study Group. N Engl J Med 1995;333(24):1581-1587. Powers WJ et al. Stroke 2019;50:e344-e418"
  },
  {
    id: "triss", number: 142, name: "Trauma Score and Injury Severity Score (TRISS)", purpose: "Trauma survival probability", kind: "calculator",
    keywords: ["triss", "trauma score", "injury severity score", "iss", "rts", "survival probability"],
    fields: [sel("type", "Trauma type", [["Blunt", 0], ["Penetrating", 1]]), num("rts", "Revised Trauma Score (0–7.8408)"), num("iss", "Injury Severity Score (1–75)"), num("age", "Age", "years")],
    compute: (v) => {
      if (!v.allSelected() || !Number.isFinite(v.n("rts")) || !ok(v.n("iss"), v.n("age"))) return null;
      const [b0, b1, b2, b3] = v.s("type") === 1 ? [-0.6029, 1.143, -0.1516, -2.6676] : [-1.247, 0.9544, -0.0768, -1.9052];
      const p = r(logistic(b0 + b1 * v.n("rts") + b2 * v.n("iss") + b3 * (v.n("age") > 54 ? 1 : 0)) * 100, 1);
      return { value: `${p}% survival`, detail: "Ps < 50% with survival = unexpected survivor; Ps > 50% with death = unexpected death (peer review). For quality assurance and research, not individual decisions.", tone: p < 50 ? "danger" : p < 90 ? "warn" : "ok" };
    },
    reference: "Boyd CR, Tolson MA, Copes WS. J Trauma 1987;27(4):370-378. Champion HR et al. J Trauma 1990;30(11):1356-1365"
  },
  {
    id: "trunk-impairment", number: 143, name: "Trunk Impairment Scale", purpose: "Disability after stroke or Parkinson disease", kind: "score",
    keywords: ["trunk impairment scale", "tis", "trunk control", "sitting balance", "stroke rehabilitation"],
    fields: [sel("s1", "Static 1: holds starting position 10 s without support", [["No (TIS = 0)", 0], ["Yes", 2]]), sel("s2", "Static 2: therapist crosses unaffected leg over hemiplegic leg, holds 10 s", [["Falls or needs arms", 0], ["Maintains", 2]]), sel("s3", "Static 3: patient crosses unaffected leg over hemiplegic leg", [["Falls", 0], ["Cannot without arm support", 1], ["Trunk displaced > 10 cm or assists with hand", 2], ["No displacement or help", 3]]),
      chk("d1", "Dynamic 1: touches bed with hemiplegic elbow and returns", 0), chk("d2", "Dynamic 2: (repeat) appropriate shortening/lengthening", 0), chk("d3", "Dynamic 3: (repeat) without compensation", 0), chk("d4", "Dynamic 4: touches bed with unaffected elbow", 0), chk("d5", "Dynamic 5: shortening/lengthening", 0), chk("d6", "Dynamic 6: without compensation", 0), chk("d7", "Dynamic 7: lifts pelvis on hemiplegic side with shortening/lengthening", 0), chk("d8", "Dynamic 8: without compensation", 0), chk("d9", "Dynamic 9: lifts pelvis on unaffected side", 0), chk("d10", "Dynamic 10: without compensation", 0),
      sel("c1", "Coordination 1: rotates upper trunk 6 times", [["Hemiplegic side not moved 3×", 0], ["Asymmetrical", 1], ["Symmetrical", 2]]), chk("c2", "Coordination 2: repeats within 6 s symmetrically", 0), sel("c3", "Coordination 3: rotates lower trunk 6 times", [["Hemiplegic side not moved 3×", 0], ["Asymmetrical", 1], ["Symmetrical", 2]]), chk("c4", "Coordination 4: repeats within 6 s symmetrically", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      if (v.s("s1") === 0) return { value: "0 / 23", detail: "Cannot hold the starting position: TIS total 0.", tone: "danger" };
      const c = (k: string) => (v.c(k) ? 1 : 0), chain = (ks: string[]) => { let s = 0; for (const k of ks) { if (!v.c(k)) break; s++; } return s; };
      const st = v.s("s1") + v.s("s2") + v.s("s3"), dy = chain(["d1", "d2", "d3"]) + chain(["d4", "d5", "d6"]) + chain(["d7", "d8"]) + chain(["d9", "d10"]);
      const co = v.s("c1") + (v.s("c1") > 0 ? c("c2") : 0) + v.s("c3") + (v.s("c3") > 0 ? c("c4") : 0), t = st + dy + co;
      return { value: `${t} / 23`, detail: `Static ${st}/7, dynamic ${dy}/10, coordination ${co}/6. Higher = better trunk control. Take the best of up to 3 attempts per item.`, tone: t >= 16 ? "ok" : t >= 10 ? "warn" : "danger" };
    },
    reference: "Verheyden G et al. Clin Rehabil 2004;18(3):326-334"
  },
  {
    id: "webster-pd", number: 144, name: "Webster Rating Scale for Parkinson's Disease", purpose: "Parkinson disability", kind: "score",
    keywords: ["webster", "parkinson", "parkinson's disease", "disability", "rating scale"],
    fields: WEBSTER.map((l, i) => sel(`w${i + 1}`, `${i + 1}. ${l}`, steps(["Normal", "Mild/early", "Moderate", "Severe"]))),
    compute: points([[0, "0: no disability.", "ok"], [10, "1–10: early illness.", "info"], [20, "11–20: moderate disability.", "warn"], [30, "21–30: severe or advanced disease.", "danger"]]),
    reference: "Webster DD. Mod Treat 1968;5(2):257-282"
  },
  reuse(palliative, "west-haven", "neuro-west-haven", 145)
];

const GUPTA_PROC = ["Anorectal", "Aortic", "Bariatric", "Brain", "Breast", "Cardiac", "ENT (except thyroid/parathyroid)", "Foregut or hepatopancreatobiliary", "Gallbladder, appendix, adrenal or spleen", "Hernia (ventral, inguinal, femoral)", "Intestinal", "Neck (thyroid/parathyroid)", "Obstetric/gynecologic", "Orthopedic/non-vascular extremity", "Other abdominal", "Peripheral vascular", "Skin", "Spine", "Non-esophageal thoracic", "Vein", "Urology"];
const GUPTA_RF_PROC = [-1.353, 1.0781, -1.0112, 0.7336, -2.6462, 0.2744, 0.106, 0.9694, -0.5668, 0, 0.5737, -0.5271, -1.2431, -0.8577, 0.2416, -0.2389, -0.3206, -0.522, 0.6715, -2.008, 0.3093];
const GUPTA_PN_PROC = [-0.847, 0.7178, -0.6282, 0.6841, -2.3318, 0.1382, -0.3665, 1.066, -0.3951, 0, 0.6169, -0.0872, -0.4101, -0.5415, 0.4021, -0.4519, -0.5075, -0.5672, 0.8901, -1.476, 0.1076];
const gProc = (vals: number[]) => sel("proc", "Procedure type", GUPTA_PROC.map((l, i) => [l, vals[i]] as [string, number]));
const OPIATE_EQ: [string, number][] = [["Morphine oral", 25], ["Morphine parenteral", 10], ["Buprenorphine SL", 0.4], ["Buprenorphine parenteral", 0.3], ["Codeine oral", 200], ["Codeine parenteral", 100], ["Fentanyl parenteral", 0.15], ["Hydrocodone oral", 25], ["Hydromorphone parenteral", 2], ["Hydromorphone oral", 5], ["Meperidine oral", 300], ["Meperidine parenteral", 100], ["Oxycodone oral", 20], ["Oxycodone parenteral", 10], ["Oxymorphone parenteral", 1], ["Oxymorphone oral", 10], ["Tapentadol oral", 100], ["Tramadol oral", 120], ["Tramadol parenteral", 100]];
const CIWA7 = (k: string, l: string, a: string[]) => sel(k, l, [[`0 – ${a[0]}`, 0], [`1 – ${a[1]}`, 1], ["2", 2], ["3", 3], [`4 – ${a[2]}`, 4], ["5", 5], ["6", 6], [`7 – ${a[3]}`, 7]]);
const DIST7 = (k: string, l: string) => sel(k, l, steps(["None", "Very mild", "Mild", "Moderate", "Moderately severe hallucinations", "Severe hallucinations", "Extremely severe hallucinations", "Continuous hallucinations"]));
const COMM_Q = ["Trouble thinking clearly or memory problems", "People complain you are not completing tasks", "Went to someone other than your prescriber for pain relief", "Took medications differently from prescribed", "Seriously thought about hurting yourself", "Time spent thinking about opioid medications", "Been in an argument", "Trouble controlling your anger", "Needed to take pain medication belonging to someone else", "Worried about how you are handling your medications", "Others worried about how you are handling your medications", "Emergency phone call or clinic visit without appointment", "Gotten angry with people", "Took more medication than prescribed", "Borrowed pain medication from someone else", "Used pain medicine for symptoms other than pain", "Visited the emergency room"];
const P4 = (k: string, l: string, o: [string, number][]) => sel(k, l, o);

/** Anesthesiology tools; shared tools are reused under an anes- prefix. */
const anesthesiology: Omit<Tool, "specialty">[] = [
  reuse(pedsCritical, "map", "anes-map", 1),
  {
    id: "rcri", number: 2, name: "Revised Cardiac Risk Index (RCRI)", purpose: "Risk of major cardiac event after noncardiac surgery", kind: "score",
    keywords: ["rcri", "revised cardiac risk index", "lee index", "preoperative", "cardiac risk", "noncardiac surgery"],
    fields: [chk("surg", "High-risk surgery (intraperitoneal, intrathoracic or suprainguinal vascular)"), chk("ihd", "Ischaemic heart disease (prior MI, positive stress test, angina, nitrates or Q waves)"), chk("chf", "Congestive heart failure"), chk("cvd", "Cerebrovascular disease (stroke or TIA)"), chk("ins", "Pre-operative insulin treatment"), chk("cr", "Pre-operative creatinine > 2 mg/dL (> 176.8 µmol/L)")],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `Major cardiac event risk ${["0.5", "1.1", "5", "10"][Math.min(s, 3)]}%${s >= 3 ? " or more" : ""}. ${s > 1 ? "2024 ACC/AHA: elevated risk." : "Low risk."}${s >= 1 ? " CCS 2017: consider pre-operative NT-proBNP/BNP; if NT-proBNP ≥ 300 ng/L or BNP ≥ 92 ng/L, ECG in PACU and daily troponin for 48–72 h." : ""}`, tone: s === 0 ? "ok" : s === 1 ? "warn" : "danger" };
    },
    reference: "Lee TH et al. Circulation 1999;100(10):1043-1049"
  },
  {
    id: "stop-bang", number: 3, name: "STOP-BANG Score", purpose: "Screens for obstructive sleep apnea", kind: "score",
    keywords: ["stop-bang", "stop bang", "obstructive sleep apnoea", "obstructive sleep apnea", "osa", "snoring", "preoperative"],
    fields: [chk("s", "Snores loudly (louder than talking or heard through closed doors)"), chk("t", "Tired, fatigued or sleepy during the day"), chk("o", "Observed to stop breathing during sleep"), chk("p", "High blood pressure (or treated)"), chk("b", "BMI > 35 kg/m²"), chk("a", "Age > 50"), chk("n", "Neck circumference > 40 cm"), chk("g", "Male sex")],
    compute: tally([[2, "0–2: low risk of OSA.", "ok"], [4, "3–4: intermediate (high risk by the MDCalc ≥ 3 cut-off). Reduce opioids, extubate fully awake, extended PACU monitoring, CPAP available; refer for polysomnography.", "warn"], [8, "5–8: high risk of OSA. Reduce opioids, extubate fully awake, extended PACU monitoring, CPAP available; refer for polysomnography.", "danger"]]),
    reference: "Chung F et al. Anesthesiology 2008;108(5):812-821"
  },
  {
    id: "ariscat", number: 4, name: "ARISCAT Score", purpose: "Postoperative pulmonary complication risk", kind: "score",
    keywords: ["ariscat", "canet", "postoperative pulmonary complications", "ppc", "preoperative", "lung"],
    fields: [sel("age", "Age", [["≤ 50", 0], ["51–80", 3], ["> 80", 16]]), sel("spo2", "Pre-operative SpO₂ (room air)", [["≥ 96%", 0], ["91–95%", 8], ["≤ 90%", 24]]), chk("inf", "Respiratory infection in the last month", 17), chk("anaemia", "Pre-operative anaemia (Hb ≤ 10 g/dL)", 11), sel("inc", "Surgical incision", [["Peripheral", 0], ["Upper abdominal", 15], ["Intrathoracic", 24]]), sel("dur", "Duration of surgery", [["< 2 h", 0], ["2–3 h", 16], ["> 3 h", 23]]), chk("em", "Emergency procedure", 8)],
    compute: points([[25, "< 26: low risk; pulmonary complications 1.6%.", "ok"], [44, "26–44: intermediate risk; 13.3%.", "warn"], [123, "≥ 45: high risk; 42.1% (respiratory failure, infection, effusion, atelectasis, pneumothorax, bronchospasm, aspiration).", "danger"]]),
    reference: "Canet J et al. Anesthesiology 2010;113(6):1338-1350"
  },
  reuse(palliative, "dasi", "anes-dasi", 5),
  reuse(palliative, "charlson", "anes-charlson", 6),
  {
    id: "ciwa-ar", number: 7, name: "CIWA-Ar for Alcohol Withdrawal", purpose: "Severity of alcohol withdrawal", kind: "score",
    keywords: ["ciwa-ar", "ciwa", "alcohol withdrawal", "benzodiazepine", "delirium tremens", "withdrawal"],
    fields: [CIWA7("nv", "Nausea and vomiting", ["None", "Mild nausea, no vomiting", "Intermittent nausea with dry heaves", "Constant nausea, frequent dry heaves and vomiting"]), CIWA7("tremor", "Tremor", ["None", "Not visible, felt fingertip to fingertip", "Moderate with arms extended", "Severe, even with arms not extended"]), CIWA7("sweat", "Paroxysmal sweats", ["None", "Palms moist", "Beads of sweat on forehead", "Drenching sweats"]), CIWA7("anx", "Anxiety", ["At ease", "Mildly anxious", "Moderately anxious or guarded", "Acute panic state"]), CIWA7("agit", "Agitation", ["Normal activity", "Somewhat more than normal", "Moderately fidgety and restless", "Paces or thrashes constantly"]),
      DIST7("tact", "Tactile disturbances"), DIST7("aud", "Auditory disturbances"), DIST7("vis", "Visual disturbances"), sel("head", "Headache or fullness in head", steps(["None", "Very mild", "Mild", "Moderate", "Moderately severe", "Severe", "Very severe", "Extremely severe"])),
      sel("ori", "Orientation and clouding of sensorium", [["0 – Oriented, can do serial additions", 0], ["1 – Cannot do serial additions or unsure of date", 1], ["2 – Date off by ≤ 2 days", 2], ["3 – Date off by > 2 days", 3], ["4 – Disoriented to place or person", 4]])],
    compute: points([[8, "≤ 8: absent or minimal withdrawal.", "ok"], [19, "9–19: mild to moderate withdrawal; symptom-triggered benzodiazepines (many protocols start at 8–10).", "warn"], [67, "≥ 20: severe withdrawal; consider ICU-level care. Follow local protocol.", "danger"]]),
    reference: "Sullivan JT et al. Br J Addict 1989;84(11):1353-1357"
  },
  {
    id: "opiate-conversion", number: 8, name: "Opiate Conversion Calculator", purpose: "Converts between opioids by morphine equivalents", kind: "calculator",
    keywords: ["opiate conversion", "opioid conversion", "equianalgesic", "morphine equivalent", "oxycodone", "hydromorphone", "rotation"],
    fields: [sel("from", "From", OPIATE_EQ.map(([l], i) => [l, i] as [string, number])), num("dose", "Total daily dose of current opioid", "mg/day"), sel("to", "To", OPIATE_EQ.map(([l], i) => [l, i] as [string, number]))],
    compute: (v) => {
      const a = v.s("from"), b = v.s("to"), d = v.n("dose");
      if (!Number.isFinite(a) || !Number.isFinite(b) || !ok(d)) return null;
      const c = d * (OPIATE_EQ[b][1] / OPIATE_EQ[a][1]), fx = (x: number) => (x < 10 ? r(x, 2) : r(x, 1));
      return { value: `${fx(c)} mg/day`, detail: `${OPIATE_EQ[b][0]}. Reduce 25–50% for incomplete cross-tolerance: ${fx(c * 0.5)}–${fx(c * 0.75)} mg/day. Not for methadone or transdermal fentanyl (non-linear). Ratios differ between references; titrate to effect.`, tone: "info" };
    },
    reference: "MDCalc Opiate Conversion Calculator. McPherson ML. Demystifying Opioid Conversion Calculations, 2010"
  },
  {
    id: "sofa-2", number: 9, name: "SOFA-2 Score", purpose: "ICU organ dysfunction (updated SOFA)", kind: "score",
    keywords: ["sofa-2", "sofa 2", "sofa", "organ dysfunction", "icu", "sepsis", "2025"],
    fields: [sel("brain", "Brain (GCS)", [["15, or thumbs-up/fist/peace sign", 0], ["13–14, localising, or drugs for delirium", 1], ["9–12, or withdrawal to pain", 2], ["6–8, or flexion to pain", 3], ["3–5, extension, no response or generalised myoclonus", 4]]),
      sel("resp", "Respiratory (PaO₂:FiO₂, mm Hg)", [["> 300", 0], ["≤ 300", 1], ["≤ 225", 2], ["≤ 150 with advanced ventilatory support", 3], ["≤ 75 with advanced support, or ECMO", 4]]),
      sel("cv", "Cardiovascular", [["MAP ≥ 70, no vasoactive", 0], ["MAP < 70, no vasoactive", 1], ["NE+Epi ≤ 0.2 µg/kg/min, or any other vasopressor/inotrope", 2], ["NE+Epi > 0.2–0.4, or low dose with any other agent", 3], ["NE+Epi > 0.4, medium dose with other agent, or mechanical support", 4]]),
      sel("liver", "Liver (bilirubin, mg/dL)", [["≤ 1.2", 0], ["≤ 3.0", 1], ["≤ 6.0", 2], ["≤ 12.0", 3], ["> 12.0", 4]]),
      sel("kid", "Kidney", [["Creatinine ≤ 1.2 mg/dL", 0], ["≤ 2.0, or UO < 0.5 mL/kg/h for 6–12 h", 1], ["≤ 3.5, or UO < 0.5 mL/kg/h for ≥ 12 h", 2], ["> 3.5, UO < 0.3 mL/kg/h ≥ 24 h, or anuria ≥ 12 h", 3], ["Receiving or meets criteria for RRT", 4]]),
      sel("plt", "Haemostasis (platelets ×10³/µL)", [["> 150", 0], ["≤ 150", 1], ["≤ 100", 2], ["≤ 80", 3], ["≤ 50", 4]])],
    compute: (v) => (v.allSelected() ? { value: `${v.total()} / 24`, detail: "Higher = more organ dysfunction and higher ICU mortality. Use worst values over 24 h. Without advanced ventilatory support, respiratory max is 2. Not validated in children or outside the ICU; not an individual mortality calculator.", tone: v.total() >= 11 ? "danger" : v.total() >= 6 ? "warn" : "info" } : null),
    reference: "Moreno R et al. SOFA-2. JAMA 2025"
  },
  {
    id: "local-anesthetic-dose", number: 10, name: "Local Anesthetic Dosing Calculator", purpose: "Maximum safe local anesthetic dose", kind: "calculator",
    keywords: ["local anaesthetic", "local anesthetic", "lidocaine", "bupivacaine", "ropivacaine", "max dose", "last", "toxicity"],
    fields: [sel("drug", "Drug", [["Bupivacaine / levobupivacaine", 0], ["Lidocaine", 1], ["Mepivacaine", 2], ["Prilocaine", 3], ["Ropivacaine", 4]]), num("wt", "Weight (ideal or lean)", "kg"), sel("conc", "Concentration", [["0.2% (ropivacaine)", 0.2], ["0.25%", 0.25], ["0.5%", 0.5], ["0.75%", 0.75], ["1%", 1], ["1.5%", 1.5], ["2%", 2], ["3%", 3], ["4%", 4]]), chk("epi", "With epinephrine", 0)],
    compute: (v) => {
      const d = v.s("drug"), c = v.s("conc"), w = v.n("wt");
      if (!Number.isFinite(d) || !Number.isFinite(c) || !ok(w)) return null;
      const perKg = (v.c("epi") ? [2, 7, 7, 6, 3] : [2, 5, 5, 6, 3])[d], mg = Math.round(perKg * w);
      return { value: `${mg} mg (${r(mg / (c * 10), 1)} mL)`, detail: `${perKg} mg/kg at ${c}% (${c * 10} mg/mL). Subtract any local anaesthetic already given. Watch for LAST (perioral numbness, tinnitus, seizures, arrhythmia); have 20% lipid emulsion available.`, tone: "info" };
    },
    reference: "MDCalc Local Anesthetic Dosing Calculator (Long B et al. 2022)"
  },
  {
    id: "gupta-resp-failure", number: 11, name: "Gupta Postoperative Respiratory Failure Risk", purpose: "Risk of ventilation > 48 h or unplanned intubation within 30 days", kind: "calculator",
    keywords: ["gupta", "postoperative respiratory failure", "reintubation", "prolonged ventilation", "preoperative", "nsqip"],
    fields: [sel("fs", "Functional status", [["Independent", 0], ["Partially dependent", 0.7678], ["Totally dependent", 1.4046]]), sel("asa", "ASA class", [["1", -3.5265], ["2", -2.0008], ["3", -0.6201], ["4", 0.2441], ["5", 0]]), sel("sep", "Sepsis", [["None", -0.784], ["SIRS", 0], ["Sepsis", 0.2752], ["Septic shock", 0.9035]]), sel("em", "Emergency", [["No", -0.5739], ["Yes", 0]]), gProc(GUPTA_RF_PROC)],
    compute: (v) => (v.allSelected() ? { value: `${r(logistic(-1.7397 + v.total()) * 100, 1)}%`, detail: "Predicted risk of ventilation > 48 h or unplanned intubation within 30 days. No fixed cut-off; higher risk supports lung-protective strategies, regional anaesthesia and closer monitoring.", tone: "info" } : null),
    reference: "Gupta H et al. Chest 2011;140(5):1207-1215"
  },
  {
    id: "asa-ps", number: 12, name: "ASA Physical Status Classification", purpose: "Preoperative physical status", kind: "score",
    keywords: ["asa", "asa physical status", "asa class", "preoperative", "anaesthesia risk", "anesthesia risk"],
    fields: [sel("c", "Class", [["I – Normal healthy patient", 1], ["II – Mild systemic disease (smoker, pregnancy, BMI 30–40, controlled DM/HTN)", 2], ["III – Severe systemic disease (poorly controlled DM/HTN, COPD, BMI ≥ 40, dialysis, MI/CVA > 3 months)", 3], ["IV – Constant threat to life (recent MI/CVA/stent < 3 months, sepsis, DIC, ARDS, severe EF reduction)", 4], ["V – Moribund, not expected to survive without the operation", 5], ["VI – Brain-dead organ donor", 6]]), chk("e", "Emergency (E)", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const c = v.s("c");
      return { value: `ASA ${["I", "II", "III", "IV", "V", "VI"][c - 1]}${v.c("e") ? "E" : ""}`, detail: "Higher class = higher perioperative risk. ASA is not a risk score by itself: combine with surgery type, functional status and other tools.", tone: c >= 4 ? "danger" : c === 3 ? "warn" : "ok" };
    },
    reference: "ASA Physical Status Classification System (last amended 2020)"
  },
  {
    id: "allowable-blood-loss", number: 13, name: "Maximum Allowable Blood Loss (ABL)", purpose: "Blood loss allowed before transfusion", kind: "calculator",
    keywords: ["allowable blood loss", "abl", "mabl", "transfusion", "estimated blood volume", "ebv", "gross formula"],
    fields: [sel("grp", "Patient group", [["Adult man (75 mL/kg)", 75], ["Adult woman (65 mL/kg)", 65], ["Infant (80 mL/kg)", 80], ["Neonate (85 mL/kg)", 85], ["Premature neonate (96 mL/kg)", 96]]), num("wt", "Weight", "kg"), num("hi", "Initial Hb (or Hct)", "g/dL"), num("hf", "Lowest acceptable Hb (or Hct)", "g/dL")],
    compute: (v) => {
      const g = v.s("grp"), w = v.n("wt"), hi = v.n("hi"), hf = v.n("hf");
      if (!Number.isFinite(g) || !ok(w, hi, hf) || hi <= hf) return null;
      const ebv = w * g;
      return { value: `${fmt((ebv * (hi - hf)) / ((hi + hf) / 2))} mL`, detail: `Estimated blood volume ${fmt(ebv)} mL. Maximum loss before the transfusion threshold, assuming isovolaemic replacement.`, tone: "info" };
    },
    reference: "Gross JB. Anesthesiology 1983;58(3):277-280"
  },
  {
    id: "gupta-pneumonia", number: 14, name: "Gupta Postoperative Pneumonia Risk", purpose: "Risk of postoperative pneumonia", kind: "calculator",
    keywords: ["gupta", "postoperative pneumonia", "pneumonia risk", "preoperative", "nsqip"],
    fields: [num("age", "Age", "years"), sel("copd", "COPD", [["No", -0.4553], ["Yes", 0]]), sel("fs", "Functional status", [["Independent", 0], ["Partially dependent", 0.7653], ["Totally dependent", 0.94]]), sel("asa", "ASA class", [["1", -3.0225], ["2", -1.6057], ["3", -0.4915], ["4", 0.0123], ["5", 0]]), sel("sep", "Sepsis", [["None", -0.7641], ["SIRS", 0], ["Sepsis", -0.0842], ["Septic shock", 0.1048]]), sel("smk", "Smoking within last year", [["No", -0.4306], ["Yes", 0]]), gProc(GUPTA_PN_PROC)],
    compute: (v) => (v.allSelected() && ok(v.n("age")) ? { value: `${r(logistic(-2.8977 + 0.0144 * v.n("age") + v.total()) * 100, 1)}%`, detail: "Predicted postoperative pneumonia risk. If high: shorter procedures where possible, pulmonary prophylaxis, closer monitoring.", tone: "info" } : null),
    reference: "Gupta H et al. Mayo Clin Proc 2013;88(11):1241-1249"
  },
  {
    id: "sf-ratio", number: 15, name: "SpO2/FiO2 Ratio", purpose: "Noninvasive oxygenation index", kind: "calculator",
    keywords: ["spo2/fio2", "s/f ratio", "sf ratio", "oxygenation", "ards", "pf ratio"],
    fields: [num("spo2", "SpO₂", "%"), num("fio2", "FiO₂ (% or fraction)")],
    compute: (v) => {
      const s = v.n("spo2"), fr = v.n("fio2");
      if (!ok(s, fr)) return null;
      const sf = Math.round(s / (fr <= 1 ? fr : fr / 100));
      return { value: `${sf}`, detail: `Lower = worse oxygenation. S/F 315 ≈ P/F 300; S/F 235 ≈ P/F 200. Kigali/Berlin-modified ARDS uses S/F ≤ 315. Most reliable when SpO₂ ≤ 97%.`, tone: sf <= 235 ? "danger" : sf <= 315 ? "warn" : "ok" };
    },
    reference: "Rice TW et al. Chest 2007;132(2):410-417"
  },
  {
    id: "apfel", number: 16, name: "Apfel Score for PONV", purpose: "Risk of postoperative nausea and vomiting", kind: "score",
    keywords: ["apfel", "ponv", "postoperative nausea", "vomiting", "antiemetic"],
    fields: [chk("f", "Female sex"), chk("ns", "Non-smoker"), chk("hx", "History of motion sickness or PONV"), chk("op", "Postoperative opioids planned")],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `24-h PONV risk ${[10, 21, 39, 61, 79][s]}%. ${s >= 2 ? "Multimodal antiemetic prophylaxis." : "Consider prophylaxis as risk rises."}`, tone: s >= 3 ? "danger" : s === 2 ? "warn" : "ok" };
    },
    reference: "Apfel CC et al. Anesthesiology 1999;91(3):693-700"
  },
  {
    id: "possum", number: 17, name: "POSSUM", purpose: "Operative morbidity and mortality", kind: "calculator",
    keywords: ["possum", "p-possum", "surgical mortality", "morbidity", "physiological score", "operative severity"],
    fields: [P4("age", "Age", [["≤ 60", 1], ["61–70", 2], ["≥ 71", 4]]), P4("card", "Cardiac", [["No failure", 1], ["Diuretic, digoxin, antianginal or antihypertensive", 2], ["Peripheral oedema, warfarin, borderline cardiomegaly", 4], ["Raised JVP, cardiomegaly", 8]]), P4("resp", "Respiratory", [["No dyspnoea", 1], ["Exertional dyspnoea or mild COPD", 2], ["Limiting dyspnoea or moderate COPD", 4], ["Dyspnoea at rest, fibrosis or consolidation", 8]]),
      P4("sbp", "Systolic BP (mm Hg)", [["110–130", 1], ["131–170 or 100–109", 2], ["≥ 171 or 90–99", 4], ["≤ 89", 8]]), P4("hr", "Heart rate (bpm)", [["50–80", 1], ["81–100 or 40–49", 2], ["101–120", 4], ["≥ 121 or ≤ 39", 8]]), P4("gcs", "GCS", [["15", 1], ["12–14", 2], ["9–11", 4], ["≤ 8", 8]]),
      P4("hb", "Haemoglobin (g/dL)", [["13–16", 1], ["11.5–12.9 or 16.1–17", 2], ["10–11.4 or 17.1–18", 4], ["≤ 9.9 or ≥ 18.1", 8]]), P4("wbc", "WBC (×10⁹/L)", [["4–10", 1], ["10.1–20 or 3.1–3.9", 2], ["≥ 20.1 or ≤ 3", 4]]), P4("urea", "Urea (mmol/L)", [["≤ 7.5", 1], ["7.6–10", 2], ["10.1–15", 4], ["≥ 15.1", 8]]),
      P4("na", "Sodium (mmol/L)", [["≥ 136", 1], ["131–135", 2], ["126–130", 4], ["≤ 125", 8]]), P4("k", "Potassium (mmol/L)", [["3.5–5.0", 1], ["3.2–3.4 or 5.1–5.3", 2], ["2.9–3.1 or 5.4–5.9", 4], ["≤ 2.8 or ≥ 6.0", 8]]), P4("ecg", "ECG", [["Normal", 1], ["AF rate 60–90", 2], ["Other abnormal rhythm, ≥ 5 ectopics/min, Q waves or ST/T changes", 8]]),
      P4("sev", "Operative severity", [["Minor", 1], ["Moderate", 2], ["Major", 4], ["Major+", 8]]), P4("nproc", "Number of procedures", [["1", 1], ["2", 4], ["> 2", 8]]), P4("ebl", "Blood loss (mL)", [["≤ 100", 1], ["101–500", 2], ["501–999", 4], ["≥ 1000", 8]]), P4("soil", "Peritoneal soiling", [["None", 1], ["Minor (serous)", 2], ["Local pus", 4], ["Free bowel content, pus or blood", 8]]), P4("mal", "Malignancy", [["None", 1], ["Primary only", 2], ["Nodal metastases", 4], ["Distant metastases", 8]]), P4("mode", "Mode of surgery", [["Elective", 1], ["Emergency, resuscitation > 2 h possible", 4], ["Emergency within 2 h", 8]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const ps = ["age", "card", "resp", "sbp", "hr", "gcs", "hb", "wbc", "urea", "na", "k", "ecg"].reduce((a, k) => a + v.s(k), 0), os = v.total() - ps;
      const pct = (x: number) => r(logistic(x) * 100, 1), mort = pct(-7.04 + 0.13 * ps + 0.16 * os), pp = pct(-9.065 + 0.1692 * ps + 0.155 * os);
      return { value: `P-POSSUM mortality ${pp}%`, detail: `PS ${ps}, OS ${os}. Morbidity ${pct(-5.91 + 0.16 * ps + 0.19 * os)}%; POSSUM mortality ${mort}% (over-predicts in low-risk patients; P-POSSUM preferred). Not for trauma surgery.`, tone: pp >= 10 ? "danger" : pp >= 5 ? "warn" : "info" };
    },
    reference: "Copeland GP et al. Br J Surg 1991;78(3):355-360. Prytherch DR et al. Br J Surg 1998;85(9):1217-1220"
  },
  reuse(sleep, "cage", "anes-cage", 18),
  {
    id: "drip", number: 19, name: "Drug Resistance in Pneumonia (DRIP) Score", purpose: "Need for broad-spectrum antibiotics in pneumonia", kind: "score",
    keywords: ["drip", "drug resistance in pneumonia", "pneumonia", "broad-spectrum", "mrsa", "pseudomonas", "antibiotics"],
    fields: [chk("abx", "Major: antibiotic use within 60 days", 2), chk("ltc", "Major: long-term care resident", 2), chk("tube", "Major: tube feeding", 2), chk("dr", "Major: prior drug-resistant pneumonia within 1 year", 2), chk("hosp", "Minor: hospitalisation within 60 days"), chk("cpd", "Minor: chronic pulmonary disease"), chk("fs", "Minor: poor functional status (KPS < 70 or non-ambulatory)"), chk("ppi", "Minor: H2 blocker or PPI within 14 days"), chk("wound", "Minor: active wound care at admission"), chk("mrsa", "Minor: MRSA colonisation within 1 year")],
    compute: tally([[3, "< 4: low risk of drug-resistant pathogen; usually treat without broad-spectrum coverage.", "ok"], [14, "≥ 4: high risk; broad-spectrum coverage more likely needed.", "danger"]]),
    reference: "Webb BJ et al. Antimicrob Agents Chemother 2016;60(5):2652-2663"
  },
  reuse(palliative, "rdos", "anes-rdos", 21),
  {
    id: "fat-free-mass", number: 22, name: "Fat Free Mass (FFM)", purpose: "Lean body mass for drug dosing", kind: "calculator",
    keywords: ["fat free mass", "ffm", "lean body mass", "lbm", "janmahasatian", "obesity dosing"],
    fields: [sex, num("wt", "Weight", "kg"), num("ht", "Height", "cm")],
    compute: (v) => {
      const w = v.n("wt"), h = v.n("ht");
      if (!v.allSelected() || !ok(w, h)) return null;
      const bmi = w / (h / 100) ** 2, m = v.s("sex") === 1;
      return { value: `${r((9270 * w) / ((m ? 6680 : 8780) + (m ? 216 : 244) * bmi), 1)} kg`, detail: `BMI ${r(bmi, 1)}. Dosing weight for many anaesthetic drugs in obesity (induction agents, opioids, local anaesthetics).`, tone: "info" };
    },
    reference: "Janmahasatian S et al. Clin Pharmacokinet 2005;44(10):1051-1065"
  },
  {
    id: "intraop-fluids", number: 23, name: "Intraoperative Fluid Dosing in Adults", purpose: "Hour-by-hour intraoperative fluid plan", kind: "calculator",
    keywords: ["intraoperative fluids", "fluid dosing", "npo deficit", "maintenance", "4-2-1", "surgical trauma"],
    fields: [num("wt", "Weight", "kg"), num("npo", "NPO time", "h"), sel("tr", "Surgical trauma", [["Minimal (hernia, laparoscopy) – 3 mL/kg/h", 3], ["Moderate (open cholecystectomy/appendectomy) – 5 mL/kg/h", 5], ["Severe (bowel resection) – 7 mL/kg/h", 7]])],
    compute: (v) => {
      const w = v.n("wt"), n = v.n("npo");
      if (!ok(w) || !Number.isFinite(n) || n < 0 || !v.allSelected()) return null;
      const m = w + 40, def = m * n, t = v.s("tr") * w;
      return { value: `Hour 1: ${fmt(def / 2 + m)} mL`, detail: `Maintenance ${fmt(m)} mL/h, NPO deficit ${fmt(def)} mL, trauma loss ${fmt(t)} mL/h. Hour 2: ${fmt(def / 4 + m + t)} mL; hour 3: ${fmt(def / 4 + m + t)} mL; hour 4 onward: ${fmt(m + t)} mL/h. Replace blood loss separately. Traditional liberal approach; goal-directed or restrictive strategies are often preferred.`, tone: "info" };
    },
    reference: "MDCalc Intraoperative Fluid Dosing in Adults (Corcoran T et al. Anesth Analg 2012)"
  },
  {
    id: "nhfs", number: 24, name: "Nottingham Hip Fracture Score (NHFS)", purpose: "30-day mortality after hip fracture surgery", kind: "score",
    keywords: ["nottingham hip fracture", "nhfs", "hip fracture", "mortality", "orthogeriatric"],
    fields: [sel("age", "Age", [["≤ 65", 0], ["66–85", 3], ["≥ 86", 4]]), chk("m", "Male sex"), chk("hb", "Admission Hb ≤ 10 g/dL"), chk("amts", "Abbreviated Mental Test score ≤ 6/10"), chk("inst", "Living in an institution"), chk("com", "≥ 2 comorbidities"), chk("mal", "Malignancy in the last 20 years")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), p = r(100 / (1 + Math.exp(5.012 - 0.481 * s)), 1);
      return { value: `${s} points`, detail: `30-day mortality ${p}%. For shared decisions, timing and level of care; it does not clear or exclude a patient for surgery.`, tone: p >= 10 ? "danger" : p >= 5 ? "warn" : "ok" };
    },
    reference: "Maxwell MJ et al. Br J Anaesth 2008;101(4):511-517. Moppett IK et al. 2012 update"
  },
  {
    id: "baws", number: 25, name: "Brief Alcohol Withdrawal Scale (BAWS)", purpose: "Alcohol withdrawal severity with diazepam protocol", kind: "score",
    keywords: ["baws", "brief alcohol withdrawal scale", "alcohol withdrawal", "diazepam", "benzodiazepine"],
    fields: [sel("tr", "Tremor", steps(["None", "Felt, not visible", "Moderate with arms extended", "At rest"])), sel("sw", "Sweats", steps(["None", "Mild, barely visible", "Beads of sweat", "Drenching"])), sel("ag", "Agitation", steps(["Calm (RASS 0)", "Restless/anxious (RASS +1)", "Agitated (RASS +2)", "Very agitated or combative (RASS +3/+4)"])), sel("or", "Orientation", steps(["Oriented ×3", "Disoriented to time or place (not both)", "Disoriented to time and place", "Disoriented to person"])), sel("ha", "Hallucinations", steps(["None", "Mild, reality testing intact", "Moderate", "Severe, responding to internal stimuli"]))],
    compute: points([[2, "< 3: diazepam 5 mg PRN (q4h up to 6 doses day 1, q6h up to 4 day 2, q8h up to 3 day 3); reassess q4h for 24 h then q6h.", "ok"], [5, "3–5: diazepam 10 mg q4h until BAWS < 3 (up to 10 doses); reassess q4h.", "warn"], [8, "6–8: diazepam 20 mg q2h until BAWS < 6 (up to 3 doses; first dose 10 mg if benzo-naive); reassess q2h; notify physician if > 5 after 6 h.", "danger"], [15, "> 8: diazepam 20 mg and notify physician.", "danger"]]),
    reference: "Rastegar DA et al. J Hosp Med 2017;12(4):238-243"
  },
  reuse(palliative, "abbey-pain", "anes-abbey-pain", 26),
  reuse(tools, "bops", "anes-bops", 27),
  reuse(neurology, "bps", "anes-bps", 28),
  reuse(tools, "cheops", "anes-cheops", 30),
  reuse(palliative, "c-diva", "anes-c-diva", 31),
  {
    id: "comm", number: 32, name: "Current Opioid Misuse Measure (COMM)", purpose: "Opioid misuse in patients on long-term opioids", kind: "score",
    keywords: ["comm", "current opioid misuse measure", "opioid misuse", "chronic opioids", "aberrant behaviour"],
    fields: COMM_Q.map((q, i) => sel(`q${i + 1}`, `${i + 1}. ${q}`, steps(["Never", "Seldom", "Sometimes", "Often", "Very often"]))),
    compute: points([[8, "< 9: not suggestive of misuse.", "ok"], [68, "≥ 9: positive for misuse. Evaluate tapering or alternatives, behavioural health or addiction referral, closer monitoring (urine drug testing, more visits).", "danger"]]),
    reference: "Butler SF et al. Pain 2007;130(1-2):144-156"
  },
  {
    id: "egri", number: 33, name: "El-Ganzouri Risk Index (EGRI)", purpose: "Difficult airway prediction", kind: "score",
    keywords: ["egri", "el-ganzouri", "difficult airway", "difficult intubation", "airway assessment"],
    fields: [sel("mo", "Mouth opening", [["≥ 4 cm", 0], ["< 4 cm", 1]]), sel("tmd", "Thyromental distance", [["> 6.5 cm", 0], ["6.0–6.5 cm", 1], ["< 6.0 cm", 2]]), sel("mall", "Modified Mallampati", [["I", 0], ["II", 1], ["III", 2], ["IV", 2]]), sel("neck", "Neck movement", [["> 90°", 0], ["80–90°", 1], ["< 80°", 2]]), sel("prog", "Able to prognath (advance lower jaw)", [["Yes", 0], ["No", 1]]), sel("wt", "Weight", [["< 90 kg", 0], ["90–110 kg", 1], ["> 110 kg", 2]]), sel("hx", "History of difficult intubation", [["None", 0], ["Questionable", 1], ["Definite", 2]])],
    compute: points([[3, "< 4: lower risk of difficult laryngoscopy/intubation.", "ok"], [12, "≥ 4: predicts difficult intubation; plan video laryngoscopy, awake intubation, backup devices.", "danger"]]),
    reference: "El-Ganzouri AR et al. Anesth Analg 1996;82(6):1197-1204"
  },
  reuse(tools, "heaven", "anes-heaven", 35),
  {
    id: "mallampati", number: 36, name: "Modified Mallampati Classification", purpose: "Oropharyngeal view for airway assessment", kind: "score",
    keywords: ["mallampati", "modified mallampati", "airway assessment", "difficult airway", "samsoon young"],
    fields: [sel("c", "View (seated, mouth open, tongue out, no phonation)", [["I – Faucial pillars, soft palate and uvula visible", 1], ["II – Pillars and soft palate visible, uvula masked", 2], ["III – Only soft palate visible", 3], ["IV – Soft palate not visible", 4]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const c = v.s("c");
      return { value: `Class ${["I", "II", "III", "IV"][c - 1]}`, detail: `${c <= 2 ? "Lower predicted difficulty." : "Higher risk of difficult laryngoscopy."} Poor accuracy alone: combine with other airway signs (e.g. EGRI) and plan alternatives (LMA, bougie, video laryngoscope).`, tone: c <= 2 ? "ok" : "warn" };
    },
    reference: "Samsoon GL, Young JR. Anaesthesia 1987;42(5):487-490"
  },
  reuse(neurology, "neuropathic-pain-scale", "anes-neuropathic-pain-scale", 37),
  reuse(palliative, "nvps", "anes-nvps", 38),
  guide("procedural-sedation-guideline", 39, "Procedural Sedation and Analgesia in the ED", "ACEP clinical policy", ["procedural sedation", "psa", "acep", "ketamine", "propofol", "etomidate", "capnography", "fasting"], [
    "Fasting (Level B): do not delay ED procedural sedation based on fasting time; fasting has not been shown to reduce emesis or aspiration.",
    "Capnography (Level B): may be used with pulse oximetry and clinical assessment to detect hypoventilation and apnoea earlier.",
    "Personnel (Level C): a nurse or other qualified person should continuously monitor the patient, besides the clinician doing the procedure.",
    "Level A: ketamine is safe in children; propofol is safe in children and adults.",
    "Level B: etomidate is safe in adults; propofol + ketamine is safe in children and adults.",
    "Level C: ketamine is safe in adults; alfentanil is safe in adults; etomidate is safe in children."
  ], "Godwin SA et al. Ann Emerg Med 2014;63(2):247-258"),
  reuse(toxicology, "ort-oud", "anes-ort-oud", 40),
  reuse(neurology, "sms-motor", "anes-sms-motor", 41),
  reuse(sleep, "stanford-sleepiness", "anes-stanford-sleepiness", 42),
  {
    id: "surgical-apgar", number: 43, name: "Surgical Apgar Score (SAS)", purpose: "Postoperative complication risk from intraoperative data", kind: "score",
    keywords: ["surgical apgar", "sas", "postoperative complications", "intraoperative", "blood loss", "gawande"],
    fields: [sel("ebl", "Estimated blood loss", [["> 1000 mL", 0], ["601–1000 mL", 1], ["101–600 mL", 2], ["≤ 100 mL", 3]]), sel("map", "Lowest MAP", [["< 40 mm Hg", 0], ["40–54", 1], ["55–69", 2], ["≥ 70", 3]]), sel("hr", "Lowest heart rate", [["> 85", 0], ["76–85", 1], ["66–75", 2], ["56–65", 3], ["≤ 55", 4], ["Pathologic bradyarrhythmia or asystole", 0]])],
    compute: points([[4, "0–4: very high risk (about 56–59% major complications, 14% death). Close observation, low threshold for work-up.", "danger"], [6, "5–6: elevated risk. Close observation, low threshold for work-up.", "warn"], [8, "7–8: intermediate risk; usual care.", "info"], [10, "9–10: low risk (about 4% complications, about 0% death).", "ok"]]),
    reference: "Gawande AA et al. J Am Coll Surg 2007;204(2):201-208"
  },
  reuse(tools, "flacc", "anes-flacc", 44),
  reuse(tools, "tonsillectomy-guideline", "anes-tonsillectomy-guideline", 45),
  {
    id: "vexus", number: 46, name: "Venous Excess Ultrasound (VExUS) Score", purpose: "Venous congestion grade by ultrasound", kind: "score",
    keywords: ["vexus", "venous excess ultrasound", "venous congestion", "pocus", "ivc", "portal vein", "hepatic vein"],
    fields: [sel("ivc", "IVC diameter", [["< 2 cm", 0], ["≥ 2 cm", 1]]), sel("hv", "Hepatic vein Doppler", [["S > D (normal)", 0], ["S < D, antegrade (mild)", 1], ["Systolic flow reversal (severe)", 2]]), sel("pv", "Portal vein pulsatility", [["< 30% (normal)", 0], ["30–< 50% (mild)", 1], ["≥ 50% (severe)", 2]]), sel("rv", "Intrarenal venous Doppler", [["Continuous monophasic (normal)", 0], ["Discontinuous biphasic (mild)", 1], ["Discontinuous monophasic, D only (severe)", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const sev = ["hv", "pv", "rv"].filter((k) => v.s(k) === 2).length, g = v.s("ivc") === 0 ? 0 : sev === 0 ? 1 : sev === 1 ? 2 : 3;
      return { value: `Grade ${g}`, detail: `${["No congestion.", "Mild congestion.", "Moderate congestion: consider diuresis/decongestion.", "Severe congestion: consider diuresis/decongestion (linked to AKI after cardiac surgery)."][g]} Portal pulsatility = (Vmax − Vmin) / Vmax × 100.`, tone: g >= 2 ? "danger" : g === 1 ? "warn" : "ok" };
    },
    reference: "Beaubien-Souligny W et al. Ultrasound J 2020;12(1):16"
  }
];

const NSURG_REUSE: [number, string][] = [[1, "neuro-gcs"], [2, "neuro-ich-score"], [4, "neuro-nexus-head-ct"], [5, "neuro-berg-balance"], [6, "gcs-pupils"], [7, "phases"], [8, "neuro-aspects"], [9, "ottawa-sah"], [10, "alsfrs-r"], [11, "mbig"], [12, "hunt-hess"], [13, "modified-fisher"], [14, "tnk-dosing"], [15, "mrs-9q"], [16, "tlics"], [17, "neuro-denver-bcvi"], [18, "neuro-fast-ed"], [19, "neuro-catch"], [20, "neuro-func-score"], [21, "triss"], [22, "hints"], [23, "rcvs2"], [24, "fisher-sah"], [25, "impact-tbi"], [26, "neuro-ascod"], [27, "neuro-brain-met-velocity"], [28, "cpp"], [29, "neuro-chalice"], [30, "neuro-chip-rule"], [31, "acep-mild-tbi"], [32, "esus"], [33, "gi-gpa"], [34, "neuro-hat-score"], [35, "neuro-infant-scalp-score"], [36, "mfis"], [38, "neuro-uc-davis-head"], [42, "setscore"], [43, "mfis-5"], [44, "slics"], [45, "tdn-grade"]];
const nsurgId = (id: string) => `nsurg-${id.replace(/^neuro-/, "")}`;
const BRAIN_MET_BANDS: [number, string][] = [[79, "< 4%"], [89, "4%"], [124, "5%"], [162, "10%"], [187, "15%"], [212, "21%"], [237, "27%"], [262, "38%"], [293, "47%"]];
const DOACS = ["Apixaban", "Rivaroxaban", "Edoxaban", "Dabigatran"];

/** Neurosurgery tools; tools shared with Neurology are reused under an nsurg- prefix. */
const neurosurgery: Omit<Tool, "specialty">[] = ([
  ...NSURG_REUSE.map(([n, id]) => reuse(neurology, id, nsurgId(id), n)),
  {
    id: "aub-has2", number: 3, name: "American University of Beirut (AUB)-HAS2 Cardiovascular Risk Index", purpose: "30-day cardiovascular risk before noncardiac surgery", kind: "score",
    keywords: ["aub-has2", "aub has2", "cardiovascular risk", "preoperative", "noncardiac surgery", "beirut"],
    fields: [chk("hd", "History of heart disease (MI, angioplasty, cardiac surgery, HF, AF, or moderate/severe valve disease)"), chk("sx", "Current angina or dyspnoea"), chk("age", "Age ≥ 75"), chk("hb", "Haemoglobin < 12 g/dL"), chk("vasc", "Vascular surgery"), chk("em", "Emergency surgery")],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: `30-day death, MI or stroke ${["0.3", "1.6", "5.6", "11", "17.5"][Math.min(s, 4)]}%. ${s <= 1 ? "Low risk: no further cardiac testing; optimise therapy for known heart disease." : `${s <= 3 ? "Intermediate" : "High"} risk: consider baseline ECG and optimise CV treatment; BNP/troponin, stress test, echo or cardiology only if symptomatic or it would change management.`} A high score should not delay urgent surgery.`, tone: s <= 1 ? "ok" : s <= 3 ? "warn" : "danger" };
    },
    reference: "Dakik HA et al. J Am Coll Cardiol 2019;73(24):3067-3078. Dakik HA et al. J Am Heart Assoc 2020;9(10):e016228"
  },
  {
    id: "breast-ca-brain-mets", number: 37, name: "Nomogram for Breast Cancer Brain Metastasis", purpose: "Brain metastasis risk in stage IV breast cancer", kind: "score",
    keywords: ["breast cancer", "brain metastasis", "nomogram", "graesslin", "her2", "stage iv"],
    fields: [sel("age", "Age", [["10–14", 100], ["15–24", 88], ["25–34", 77], ["35–44", 65], ["45–54", 55], ["55–64", 45], ["65–74", 34], ["75–84", 22], ["85–94", 10], ["95–100", 0]]), sel("grade", "Histological grade", [["1–2", 0], ["3", 25]]), sel("rec", "Receptor status", [["ER+ or PR+ / HER2−", 0], ["ER−/HER2−", 20], ["HER2+", 60]]), sel("delay", "Months from diagnosis to first metastasis", [["0–9", 73], ["10–21", 70], ["22–29", 65], ["30–41", 60], ["42–53", 45], ["54–71", 35], ["72–91", 15], ["≥ 92", 0]]), sel("sites", "Non-brain metastatic sites", [["1", 0], ["> 1", 35]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), p = (BRAIN_MET_BANDS.find(([m]) => s <= m) ?? BRAIN_MET_BANDS[8])[1];
      return { value: `${s} points`, detail: `Probability of brain metastasis ${p}. Bands are read from the nomogram (approximate). Use for prognosis discussion; consider brain MRI surveillance in high-risk patients.`, tone: s >= 213 ? "danger" : s >= 125 ? "warn" : "info" };
    },
    reference: "Graesslin O et al. J Clin Oncol 2010;28(12):2032-2037"
  },
  {
    id: "nsurg-periop-anticoagulation", number: 39, name: "Perioperative Anticoagulation Management Algorithm", purpose: "Bleeding risk and perioperative anticoagulation plan", kind: "score",
    keywords: ["perioperative anticoagulation", "bridging", "doac", "warfarin", "pause", "neurosurgery", "interruption"],
    fields: [sel("drug", "Anticoagulant", [["Warfarin", 0], ...DOACS.map((d, i) => [d, i + 1] as [string, number])]), sel("bleed", "Procedure bleeding risk", [["Minimal", 0], ["Low-moderate", 1], ["High (all intracranial/spinal surgery, neuraxial, major surgery)", 2]]), num("crcl", "CrCl (dabigatran)", "mL/min"), sel("thromb", "Thrombotic risk (warfarin)", [["Low", 0], ["Moderate", 1], ["High (mechanical mitral/older aortic valve, stroke/TIA or VTE < 3 months, CHA₂DS₂-VASc ≥ 7, severe thrombophilia)", 2]])],
    compute: (v) => {
      const d = v.s("drug"), b = v.s("bleed");
      if (!Number.isFinite(d) || !Number.isFinite(b)) return null;
      const neuro = " Intracranial or spinal surgery: restart timing is a surgeon decision (often later than 72 h). Coronary stents on antiplatelets: discuss with cardiology.";
      if (b === 0) return { value: "Continue anticoagulant", detail: `Minimal bleeding risk: continue (consider skipping the morning DOAC dose).${neuro}`, tone: "ok" };
      if (d === 0) {
        const t = v.s("thromb");
        if (!Number.isFinite(t)) return null;
        return { value: `Stop warfarin 5 days before${t === 2 ? "; bridge with LMWH" : "; no bridging"}`, detail: `Check INR the day before (target < 1.5; oral vitamin K 1–2.5 mg if high). ${t === 2 ? `LMWH: last therapeutic dose 24 h pre-op (half dose); resume ${b === 2 ? "48–72 h" : "24 h"} after surgery. ` : ""}Resume warfarin the evening of or day after surgery.${neuro}`, tone: t === 2 ? "danger" : "warn" };
      }
      let days = b === 2 ? 2 : 1;
      if (d === 4) { const c = v.n("crcl"); if (!ok(c)) return null; if (c < 50) days = b === 2 ? 4 : 2; }
      return { value: `Stop ${DOACS[d - 1].toLowerCase()} ${days} day${days > 1 ? "s" : ""} before`, detail: `No bridging. Resume ${b === 2 ? "48–72 h" : "24 h"} after the procedure.${neuro}`, tone: "warn" };
    },
    reference: "Douketis JD et al. Chest 2022;162(5):e207-e243. Douketis JD et al. JAMA Intern Med 2019;179(11):1469-1478"
  },
  {
    id: "pons", number: 40, name: "Perioperative Nutrition Screen (PONS)", purpose: "Screens for nutrition risk before surgery", kind: "score",
    keywords: ["pons", "perioperative nutrition screen", "malnutrition", "preoperative", "albumin", "weight loss"],
    fields: [chk("old", "Age > 65", 0), num("wt", "Weight", "kg"), num("ht", "Height", "cm"), chk("wl", "Unplanned weight loss > 10% in 6 months", 0), chk("intake", "Intake < 50% of normal in the past week", 0), num("alb", "Albumin", "g/dL")],
    compute: (v) => {
      const w = v.n("wt"), h = v.n("ht"), a = v.n("alb");
      if (!ok(w, h, a)) return null;
      const bmi = w / (h / 100) ** 2, hits = [bmi < (v.c("old") ? 20 : 18.5) && "low BMI", v.c("wl") && "weight loss", v.c("intake") && "low intake", a < 3 && "albumin < 3.0 g/dL"].filter(Boolean);
      return hits.length
        ? { value: "PONS positive", detail: `BMI ${r(bmi, 1)}; positive for ${hits.join(", ")}. High nutrition risk: refer to a dietitian; avoid long fasting, early post-op feeding, high-protein supplements, enteral then parenteral nutrition if needs not met.${hits.length === 1 && a < 3 ? " Albumin alone falls with inflammation: interpret with care." : ""}`, tone: "danger" }
        : { value: "PONS negative", detail: `BMI ${r(bmi, 1)}. Low nutrition risk. Screening tool, not a diagnosis.`, tone: "ok" };
    },
    reference: "Wischmeyer PE et al. Anesth Analg 2018;126(6):1883-1895. Williams DG et al. JPEN 2022;46(6):1307-1315"
  },
  {
    id: "gbm-radiation", number: 41, name: "Radiation Therapy for Glioblastoma", purpose: "Radiotherapy plan after biopsy or resection of glioblastoma", kind: "score",
    keywords: ["glioblastoma", "gbm", "radiotherapy", "temozolomide", "mgmt", "astro", "stupp"],
    fields: [sel("set", "Setting", [["Newly diagnosed", 0], ["Recurrent", 1]]), num("age", "Age", "years"), num("kps", "Karnofsky performance score (0–100)"), sel("mgmt", "MGMT promoter", [["Methylated", 0], ["Unmethylated", 1], ["Unknown", 2]])],
    compute: (v) => {
      const set = v.s("set"), age = v.n("age"), k = v.n("kps");
      if (!Number.isFinite(set)) return null;
      const notes = " Start RT 3–6 weeks after surgery; partial-brain fields; no routine bevacizumab.";
      if (set === 1) return { value: "Consider focal re-irradiation", detail: "Younger patients with good PS: SRS, hypofractionated stereotactic RT or brachytherapy may help; weigh size and location. No prospective evidence supports re-irradiation in any subgroup.", tone: "info" };
      if (!ok(age) || !Number.isFinite(k) || !Number.isFinite(v.s("mgmt"))) return null;
      const m = v.s("mgmt");
      if (age < 70 && k >= 60) return { value: "60 Gy / 30 fractions + temozolomide", detail: `Standard of care: 60 Gy in 2 Gy fractions over 6 weeks with concurrent and adjuvant temozolomide.${notes}`, tone: "ok" };
      if (age >= 70 && k >= 50) return { value: "Hypofractionated RT (e.g. 40 Gy / 15)", detail: `EBRT improves survival vs supportive care; 60 Gy/30 is not more effective in the elderly. Good PS: consider concurrent + adjuvant temozolomide. ${m === 0 ? "MGMT methylated: temozolomide alone is an alternative." : m === 1 ? "MGMT unmethylated: do not use temozolomide alone first line." : ""}${notes}`, tone: "info" };
      return { value: "Poor performance status", detail: "Options: hypofractionated RT alone, temozolomide alone, or best supportive care.", tone: "warn" };
    },
    reference: "Cabrera AR et al. Pract Radiat Oncol 2016;6(4):217-225. Sher DJ et al. J Clin Oncol 2016"
  }
] as Omit<Tool, "specialty">[]).sort((a, b) => a.number - b.number);

const DIFF4 = steps(["Without any difficulty", "With some difficulty", "With much difficulty", "Unable to do"]);
const HAQ_CATS: [string, string[]][] = [["Dressing & grooming", ["Dress yourself, including shoelaces and buttons", "Shampoo your hair"]], ["Arising", ["Stand up from a straight chair", "Get in and out of bed"]], ["Eating", ["Cut your meat", "Lift a full cup or glass to your mouth", "Open a new milk carton"]], ["Walking", ["Walk outdoors on flat ground", "Climb up five steps"]], ["Hygiene", ["Wash and dry your body", "Take a tub bath", "Get on and off the toilet"]], ["Reach", ["Reach and get down a 5-lb object from above your head", "Bend down to pick up clothing from the floor"]], ["Grip", ["Open car doors", "Open jars which have been previously opened", "Turn faucets on and off"]], ["Activities", ["Run errands and shop", "Get in and out of a car", "Do chores such as vacuuming or yardwork"]]];
const HAQ2 = ["Stand up from a straight chair", "Walk outdoors on flat ground", "Get on and off the toilet", "Reach and get down a 5-lb object from just above your head", "Open car doors", "Do outside work (such as yard work)", "Wait in a line for 15 minutes", "Lift heavy objects", "Move heavy objects", "Go up 2 or more flights of stairs"];
const VAS10 = (k: string, l: string) => num(k, `${l} (0–10)`);
const in10 = (...x: number[]) => x.every((n) => Number.isFinite(n) && n >= 0 && n <= 10);
const raBand = (x: number, cuts: [number, number, number]): ToolResult => ({ value: `${r(x, 1)}`, detail: x <= cuts[0] ? "Remission." : x <= cuts[1] ? "Low disease activity." : x <= cuts[2] ? "Moderate disease activity." : "High disease activity.", tone: x <= cuts[0] ? "ok" : x <= cuts[1] ? "info" : x <= cuts[2] ? "warn" : "danger" });
const dasBand = (x: number): ToolResult => ({ value: `${r(x, 2)}`, detail: x < 2.6 ? "< 2.6: remission." : x < 3.2 ? "2.6 to < 3.2: low disease activity." : x <= 5.1 ? "3.2–5.1: moderate disease activity." : "> 5.1: high disease activity.", tone: x < 2.6 ? "ok" : x < 3.2 ? "info" : x <= 5.1 ? "warn" : "danger" });
const asdasBand = (x: number): ToolResult => ({ value: `${r(x, 1)}`, detail: `${x < 1.3 ? "< 1.3: inactive disease." : x < 2.1 ? "1.3 to < 2.1: low disease activity." : x <= 3.5 ? "2.1–3.5: high disease activity." : "> 3.5: very high disease activity."} Change ≥ 1.1 = clinically important improvement; ≥ 2.0 = major improvement.`, tone: x < 1.3 ? "ok" : x < 2.1 ? "info" : x <= 3.5 ? "warn" : "danger" });
const pasBand = (x: number): ToolResult => ({ value: `${r(x, 2)}`, detail: x <= 0.25 ? "Remission." : x <= 3.7 ? "Low / minimal activity." : x < 8 ? "Moderate activity." : "High / severe activity.", tone: x <= 0.25 ? "ok" : x <= 3.7 ? "info" : x < 8 ? "warn" : "danger" });
const ASDAS_FIELDS = [VAS10("back", "Back pain"), VAS10("stiff", "Duration of morning stiffness"), VAS10("glob", "Patient global"), VAS10("periph", "Peripheral pain/swelling")];
const CAROC: Record<number, [number, number][]> = { 0: [[-2.5, -3.8], [-2.5, -3.8], [-2.3, -3.7], [-1.9, -3.5], [-1.7, -3.2], [-1.2, -2.9], [-0.5, -2.6], [0.1, -2.2]], 1: [[-2.5, -3.9], [-2.5, -3.9], [-2.5, -3.7], [-2.4, -3.7], [-2.3, -3.7], [-2.3, -3.8], [-2.1, -3.8], [-2.0, -3.8]] };
const trunc = (x: number) => Math.trunc(x);

/** Orthopedics tools; shared tools are reused under an ortho- prefix. */
const orthopedics: Omit<Tool, "specialty">[] = ([
  reuse(anesthesiology, "rcri", "ortho-rcri", 1),
  {
    id: "wells-dvt", number: 2, name: "Wells' Criteria for DVT", purpose: "Pretest probability of deep vein thrombosis", kind: "score",
    keywords: ["wells", "dvt", "deep vein thrombosis", "d-dimer", "compression ultrasound", "vte"],
    fields: [chk("ca", "Active cancer (treatment or palliation within 6 months)"), chk("bed", "Bedridden > 3 days or major surgery within 12 weeks"), chk("calf", "Calf swelling > 3 cm vs other leg"), chk("coll", "Collateral (non-varicose) superficial veins"), chk("leg", "Entire leg swollen"), chk("tend", "Localised tenderness along the deep venous system"), chk("pit", "Pitting oedema confined to symptomatic leg"), chk("par", "Paralysis, paresis or recent cast of the lower extremity"), chk("prev", "Previously documented DVT"), chk("alt", "Alternative diagnosis at least as likely", -2)],
    compute: (v) => {
      const s = v.total();
      return { value: `${s} point${Math.abs(s) === 1 ? "" : "s"}`, detail: `${s <= 0 ? "Low probability (about 5%)." : s <= 2 ? "Moderate probability (about 17%)." : "High probability (about 17–53%)."} Two-tier: ${s <= 1 ? "DVT unlikely — D-dimer; if negative, DVT excluded." : "DVT likely — compression ultrasound."}`, tone: s <= 0 ? "ok" : s <= 2 ? "warn" : "danger" };
    },
    reference: "Wells PS et al. Lancet 1997;350:1795-1798. Wells PS et al. N Engl J Med 2003;349:1227-1235"
  },
  {
    id: "lrinec", number: 3, name: "LRINEC Score for Necrotizing Soft Tissue Infection", purpose: "Separates necrotizing fasciitis from other soft tissue infection", kind: "score",
    keywords: ["lrinec", "necrotizing fasciitis", "necrotising fasciitis", "soft tissue infection", "nsti"],
    fields: [sel("crp", "CRP", [["< 150 mg/L", 0], ["≥ 150 mg/L", 4]]), sel("wbc", "WBC (×10³/µL)", [["< 15", 0], ["15–25", 1], ["> 25", 2]]), sel("hb", "Haemoglobin (g/dL)", [["> 13.5", 0], ["11–13.5", 1], ["< 11", 2]]), sel("na", "Sodium (mmol/L)", [["≥ 135", 0], ["< 135", 2]]), sel("cr", "Creatinine", [["≤ 1.6 mg/dL (141 µmol/L)", 0], ["> 1.6 mg/dL", 2]]), sel("glu", "Glucose", [["≤ 180 mg/dL (10 mmol/L)", 0], ["> 180 mg/dL", 1]])],
    compute: points([[5, "≤ 5: low risk (< 50%). A low score does NOT rule out necrotizing fasciitis; if suspicion is high, get urgent surgical exploration.", "warn"], [7, "6–7: intermediate risk (50–75%).", "danger"], [13, "≥ 8: high risk (> 75%); urgent surgical exploration.", "danger"]]),
    reference: "Wong CH et al. Crit Care Med 2004;32(7):1535-1541"
  },
  reuse(rehab, "ottawa-ankle", "ortho-ottawa-ankle", 4),
  reuse(obgyn, "geneva-revised", "ortho-geneva-revised", 5),
  {
    id: "das28-crp", number: 6, name: "Disease Activity Score-28 for Rheumatoid Arthritis with CRP (DAS28-CRP)", purpose: "RA disease activity using CRP", kind: "calculator",
    keywords: ["das28", "das28-crp", "rheumatoid arthritis", "ra", "disease activity", "crp"],
    fields: [num("tjc", "Tender joint count (0–28)"), num("sjc", "Swollen joint count (0–28)"), num("crp", "CRP", "mg/L"), num("gh", "Patient global health (0–100 mm)")],
    compute: (v) => {
      const t = v.n("tjc"), s = v.n("sjc"), c = v.n("crp"), g = v.n("gh");
      if (![t, s, c, g].every((x) => Number.isFinite(x) && x >= 0) || t > 28 || s > 28 || g > 100) return null;
      const b = dasBand(0.56 * Math.sqrt(t) + 0.28 * Math.sqrt(s) + 0.36 * Math.log(c + 1) + 0.014 * g + 0.96);
      return { ...b, detail: `${b.detail} Runs a little lower than DAS28-ESR; do not compare the two directly.` };
    },
    reference: "Prevoo ML et al. Arthritis Rheum 1995;38:44-48"
  },
  {
    id: "das28-esr", number: 7, name: "Disease Activity Score-28 for Rheumatoid Arthritis with ESR (DAS28-ESR)", purpose: "RA disease activity using ESR", kind: "calculator",
    keywords: ["das28", "das28-esr", "rheumatoid arthritis", "ra", "disease activity", "esr"],
    fields: [num("tjc", "Tender joint count (0–28)"), num("sjc", "Swollen joint count (0–28)"), num("esr", "ESR", "mm/h"), num("gh", "Patient global health (0–100 mm)")],
    compute: (v) => {
      const t = v.n("tjc"), s = v.n("sjc"), e = v.n("esr"), g = v.n("gh");
      if (![t, s, g].every((x) => Number.isFinite(x) && x >= 0) || !ok(e) || t > 28 || s > 28 || g > 100) return null;
      const b = dasBand(0.56 * Math.sqrt(t) + 0.28 * Math.sqrt(s) + 0.7 * Math.log(e) + 0.014 * g);
      return { ...b, detail: `${b.detail} EULAR response: improvement > 1.2 = good/moderate response depending on the final score.` };
    },
    reference: "Prevoo ML et al. Arthritis Rheum 1995;38:44-48"
  },
  {
    id: "fracture-index", number: 8, name: "FRACTURE Index", purpose: "5-year hip fracture risk in postmenopausal women", kind: "score",
    keywords: ["fracture index", "hip fracture", "osteoporosis", "postmenopausal", "bmd", "black"],
    fields: [sel("age", "Age", [["< 65", 0], ["65–69", 1], ["70–74", 2], ["75–79", 3], ["80–84", 4], ["≥ 85", 5]]), chk("fx", "Any fracture after age 50"), chk("mom", "Mother had hip fracture after age 50"), chk("wt", "Weight ≤ 125 lb (56.7 kg)"), chk("smk", "Current smoker"), chk("arms", "Needs arms to stand from a chair", 2), sel("t", "Total hip T-score (optional)", [["Not measured", -1], ["≥ −1", 0], ["−1 to −2", 2], ["−2 to −2.5", 3], ["< −2.5", 4]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.s("t"), bmd = t >= 0, s = v.total() + (bmd ? 0 : 1);
      const risk = bmd ? (s === 0 ? "< 0.4" : s <= 2 ? "0.4" : s <= 4 ? "0.9" : s === 5 ? "1.9" : s <= 7 ? "3.9" : "8.7") : (["< 0.6", "0.6", "1.4", "2.1", "3.2"][s] ?? "8.2");
      const high = s >= (bmd ? 6 : 4);
      return { value: `${s} points`, detail: `5-year hip fracture risk ${risk}% (${bmd ? "with" : "without"} BMD).${high ? " Further evaluation or treatment suggested." : ""}`, tone: high ? "danger" : "ok" };
    },
    reference: "Black DM et al. Osteoporos Int 2001;12(7):519-528"
  },
  reuse(rehab, "berg-balance", "ortho-berg-balance", 9),
  {
    id: "acr-eular-ra", number: 10, name: "ACR/EULAR Classification Criteria for Rheumatoid Arthritis (RA)", purpose: "Classifies rheumatoid arthritis", kind: "score",
    keywords: ["acr eular", "rheumatoid arthritis", "ra classification", "2010 criteria", "acpa", "rf"],
    fields: [sel("joints", "Joint involvement", [["1 large joint", 0], ["2–10 large joints", 1], ["1–3 small joints (± large)", 2], ["4–10 small joints (± large)", 3], ["> 10 joints (≥ 1 small)", 5]]), sel("ser", "Serology", [["RF and ACPA negative", 0], ["Low-positive RF or ACPA (≤ 3× ULN)", 2], ["High-positive RF or ACPA (> 3× ULN)", 3]]), sel("apr", "Acute-phase reactants", [["CRP and ESR normal", 0], ["CRP or ESR abnormal", 1]]), sel("dur", "Symptom duration", [["< 6 weeks", 0], ["≥ 6 weeks", 1]])],
    compute: points([[5, "< 6: not classifiable as RA now; reassess (may meet criteria later).", "ok"], [10, "≥ 6: classified as definite RA.", "danger"]]),
    reference: "Aletaha D et al. Arthritis Rheum 2010;62(9):2569-2581"
  },
  {
    id: "cdai-ra", number: 11, name: "Clinical Disease Activity Index (CDAI) for Rheumatoid Arthritis", purpose: "RA disease activity without labs", kind: "calculator",
    keywords: ["cdai", "clinical disease activity index", "rheumatoid arthritis", "ra", "disease activity"],
    fields: [num("tjc", "Tender joint count (0–28)"), num("sjc", "Swollen joint count (0–28)"), VAS10("pg", "Patient global"), VAS10("prg", "Provider global")],
    compute: (v) => {
      const t = v.n("tjc"), s = v.n("sjc"), a = v.n("pg"), b = v.n("prg");
      if (!in10(a, b) || ![t, s].every((x) => Number.isFinite(x) && x >= 0 && x <= 28)) return null;
      return raBand(t + s + a + b, [2.8, 10, 22]);
    },
    reference: "Aletaha D et al. Arthritis Res Ther 2005;7(4):R796-R806"
  },
  reuse(rehab, "sins", "ortho-sins", 12),
  {
    id: "age-adjusted-esr-crp", number: 13, name: "Age-Adjusted ESR/CRP for Rheumatoid Arthritis", purpose: "Age- and sex-adjusted upper limit of normal for ESR and CRP", kind: "calculator",
    keywords: ["age-adjusted esr", "age-adjusted crp", "esr", "crp", "upper limit of normal", "inflammation"],
    fields: [sex, num("age", "Age", "years"), num("esr", "Measured ESR (optional)", "mm/h"), num("crp", "Measured CRP (optional)", "mg/dL")],
    compute: (v) => {
      const a = v.n("age");
      if (!v.allSelected() || !ok(a)) return null;
      const m = v.s("sex") === 1, esr = Math.round(m ? a / 2 : (a + 10) / 2), crp = r(a / 50 + (m ? 0 : 0.6), 1), e = v.n("esr"), c = v.n("crp");
      const flags = [ok(e) && e > esr && "ESR raised", Number.isFinite(c) && c > crp && "CRP raised"].filter(Boolean);
      return { value: `ESR ≤ ${esr} mm/h · CRP ≤ ${crp} mg/dL`, detail: `Upper limits of normal for age and sex (CRP ${r(crp * 10, 0)} mg/L).${flags.length ? ` ${flags.join(", ")} for age/sex.` : ""} Raised values are non-specific (infection, cancer, autoimmune disease).`, tone: flags.length ? "warn" : "info" };
    },
    reference: "Miller A et al. BMJ 1983;286:266. Wener MH et al. J Rheumatol 2000;27(10):2351-2359"
  },
  {
    id: "asdas-crp", number: 14, name: "Ankylosing Spondylitis Disease Activity Score with CRP (ASDAS-CRP)", purpose: "Axial spondyloarthritis disease activity using CRP", kind: "calculator",
    keywords: ["asdas", "asdas-crp", "ankylosing spondylitis", "axial spondyloarthritis", "axspa", "disease activity"],
    fields: [...ASDAS_FIELDS, num("crp", "CRP", "mg/L")],
    compute: (v) => {
      const [b, s, g, p, c] = ["back", "stiff", "glob", "periph", "crp"].map((k) => v.n(k));
      if (!in10(b, s, g, p) || !Number.isFinite(c) || c < 0) return null;
      return asdasBand(0.12 * b + 0.06 * s + 0.11 * g + 0.07 * p + 0.58 * Math.log(Math.max(c, 2) + 1));
    },
    reference: "Lukas C et al. Ann Rheum Dis 2009;68(1):18-24. Machado PM et al. Ann Rheum Dis 2018;77:1539"
  },
  {
    id: "ottawa-knee", number: 15, name: "Ottawa Knee Rule", purpose: "Need for knee X-ray after acute knee injury", kind: "score",
    keywords: ["ottawa knee", "knee injury", "knee x-ray", "knee fracture", "patella"],
    fields: [chk("age", "Age ≥ 55"), chk("pat", "Isolated patellar tenderness"), chk("fib", "Fibular head tenderness"), chk("flex", "Unable to flex to 90°"), chk("wb", "Unable to bear weight (4 steps) immediately and in the ED")],
    compute: anyOf("Knee X-ray indicated", "A criterion is present.", "X-ray not needed", "All absent: fracture very unlikely (sensitivity about 98–100%). Not for injuries > 7 days old, altered consciousness, paraplegia or multiple injuries."),
    reference: "Stiell IG et al. Ann Emerg Med 1995;26(4):405-413"
  },
  reuse(tools, "kocher", "ortho-kocher", 16),
  {
    id: "pecarn-cspine", number: 17, name: "PECARN Cervical Spine Injury Prediction Rule", purpose: "Imaging need in paediatric C-spine trauma", kind: "score",
    keywords: ["pecarn", "cervical spine", "c-spine", "paediatric", "pediatric", "neck injury", "imaging"],
    fields: [sel("gcs", "GCS", [["15", 0], ["9–14", 1], ["3–8", 2]]), sel("avpu", "AVPU", [["Alert", 0], ["Verbal", 1], ["Pain", 1], ["Unresponsive", 2]]), chk("abc", "Abnormal airway, breathing or circulation", 0), chk("neuro", "Focal neurological deficit", 0), chk("ams", "Other signs of altered mental status", 0), chk("neck", "Neck pain or posterior midline tenderness", 0), chk("inj", "Substantial head or torso injury", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      if (v.s("gcs") === 2 || v.s("avpu") === 2 || v.c("abc") || v.c("neuro")) return { value: "Consider CT", detail: "High risk: C-spine injury risk 12.1%.", tone: "danger" };
      if (v.s("gcs") === 1 || v.s("avpu") === 1 || v.c("ams") || v.c("neck") || v.c("inj")) return { value: "Consider plain X-ray", detail: "Risk factor present: C-spine injury risk 2.8%.", tone: "warn" };
      return { value: "Consider clinical clearance", detail: "No risk factors: risk 0.2% (NPV 99.9%). Not validated in suspected abuse; consider predisposing conditions (e.g. trisomy 21).", tone: "ok" };
    },
    reference: "Leonard JC et al. Lancet Child Adolesc Health 2024;8(7):482-490"
  },
  {
    id: "trip-cast", number: 18, name: "Thrombosis Risk Prediction Following Cast Immobilization (TRiP(cast)) Score", purpose: "3-month VTE risk after lower-limb immobilisation", kind: "score",
    keywords: ["trip(cast)", "trip cast", "vte", "thromboprophylaxis", "cast", "immobilisation", "lmwh"],
    fields: [sel("tr", "Trauma", [["Low risk (single malleolar, (meta)tarsal, sprain grade 1–2, muscle injury)", 1], ["Intermediate (bi/trimalleolar, patellar fracture, ankle dislocation, Lisfranc, severe sprain)", 2], ["High risk (tibia/fibula shaft, tibial plateau, Achilles rupture)", 3]]), sel("im", "Immobilisation", [["Other cast/brace with plantar support", 0], ["Foot cast or semi-rigid without plantar support", 1], ["Lower-leg cast", 2], ["Upper-leg cast", 3]]), sel("age", "Age", [["< 35", 0], ["35–54", 1], ["55–74", 2], ["≥ 75", 3]]), chk("m", "Male sex"), sel("bmi", "BMI", [["< 25", 0], ["25–34.9", 1], ["≥ 35", 2]]),
      chk("fh", "Family history of VTE", 2), chk("vte", "Personal history of VTE or major thrombophilia", 4), chk("ocp", "Oral contraceptive or oestrogen therapy", 4), chk("ca", "Cancer within 5 years", 3), chk("preg", "Pregnancy or puerperium", 3), chk("imm", "Other immobilisation in past 3 months", 2), chk("surg", "Surgery in past 3 months", 2), chk("com", "Comorbidity (HF, RA, CKD, COPD, IBD)"), chk("cvi", "Chronic venous insufficiency")],
    compute: points([[6, "< 7: low risk (3-month VTE about 0.6%); thromboprophylaxis generally not needed.", "ok"], [37, "≥ 7: high risk (about 2.3%+); consider thromboprophylaxis (e.g. LMWH) during immobilisation.", "danger"]]),
    reference: "Nemeth B et al. EClinicalMedicine 2020;20:100270"
  },
  {
    id: "acr-eular-gout", number: 19, name: "ACR/EULAR Classification Criteria for Gout", purpose: "Classifies gout", kind: "score",
    keywords: ["gout", "acr eular", "classification criteria", "urate", "tophus", "msu crystals"],
    fields: [chk("entry", "Entry: ≥ 1 episode of peripheral joint or bursa swelling, pain or tenderness", 0), chk("msu", "Sufficient: MSU crystals in a symptomatic joint, bursa or tophus", 0),
      sel("pat", "Joint pattern", [["Other joint or polyarticular", 0], ["Ankle or midfoot (no 1st MTP)", 1], ["1st MTP", 2]]), sel("char", "Characteristics (erythema, can't bear touch, difficulty walking)", steps(["None", "One", "Two", "Three"])), sel("time", "Time course (typical episodes)", [["None", 0], ["One typical episode", 1], ["Recurrent typical episodes", 2]]), chk("toph", "Tophus present", 4),
      sel("urate", "Serum urate", [["< 4 mg/dL", -4], ["4 to < 6", 0], ["6 to < 8", 2], ["8 to < 10", 3], ["≥ 10", 4]]), sel("sf", "Synovial fluid", [["Not done", 0], ["Negative for MSU", -2]]), chk("dc", "Imaging urate deposition (US double contour or DECT)", 4), chk("ero", "Gout erosion on X-ray", 4)],
    compute: (v) => {
      if (!v.c("entry")) return { value: "Criteria do not apply", detail: "Entry criterion not met.", tone: "info" };
      if (v.c("msu")) return { value: "Classified as gout", detail: "MSU crystals are sufficient.", tone: "danger" };
      if (!v.allSelected()) return null;
      return band(v.total(), [[7, "< 8: not classified as gout.", "ok"], [23, "≥ 8: classified as gout.", "danger"]]);
    },
    reference: "Neogi T et al. Arthritis Rheumatol 2015;67(10):2557-2568"
  },
  {
    id: "mirels", number: 20, name: "Mirels' Criteria for Prophylactic Fixation", purpose: "Pathologic fracture risk in long-bone metastasis", kind: "score",
    keywords: ["mirels", "pathologic fracture", "prophylactic fixation", "bone metastasis", "long bone"],
    fields: [sel("site", "Site", [["Upper limb", 1], ["Lower limb", 2], ["Peritrochanteric", 3]]), sel("size", "Size (fraction of bone diameter)", [["< 1/3", 1], ["1/3–2/3", 2], ["> 2/3", 3]]), sel("nat", "Nature", [["Blastic", 1], ["Mixed", 2], ["Lytic", 3]]), sel("pain", "Pain", [["Mild", 1], ["Moderate", 2], ["Functional", 3]])],
    compute: points([[7, "≤ 7: 0–4% fracture risk at 6 months; radiotherapy and observation.", "ok"], [8, "8: about 15% risk; consider prophylactic fixation.", "warn"], [12, "≥ 9: > 33% risk; prophylactic fixation before radiotherapy.", "danger"]]),
    reference: "Mirels H. Clin Orthop Relat Res 1989;(249):256-264"
  },
  {
    id: "mess", number: 21, name: "Mangled Extremity Severity Score (MESS)", purpose: "Amputation vs limb salvage in severe lower-limb trauma", kind: "score",
    keywords: ["mess", "mangled extremity", "amputation", "limb salvage", "trauma"],
    fields: [sel("inj", "Skeletal/soft-tissue injury", [["Low energy", 1], ["Medium energy", 2], ["High energy", 3], ["Very high energy (gross contamination)", 4]]), sel("isch", "Limb ischaemia", [["Reduced/absent pulse, normal perfusion", 1], ["Pulseless, paraesthesia, slow cap refill", 2], ["Cool, paralysed, insensate", 3]]), chk("six", "Ischaemia > 6 h (doubles ischaemia points)", 0), sel("shock", "Shock", [["SBP always > 90", 0], ["Transient hypotension", 1], ["Persistent hypotension", 2]]), sel("age", "Age", [["< 30", 0], ["30–50", 1], ["> 50", 2]])],
    compute: (v) => (v.allSelected() ? band(v.total() + (v.c("six") ? v.s("isch") : 0), [[6, "< 7: limb salvage more likely.", "ok"], [14, "≥ 7: high likelihood of amputation. Use as an aid only (low sensitivity in later studies).", "danger"]]) : null),
    reference: "Johansen K et al. J Trauma 1990;30(5):568-572"
  },
  {
    id: "caroc", number: 22, name: "Canadian Association of Radiologists and Osteoporosis Canada (CAROC) System", purpose: "10-year osteoporotic fracture risk category", kind: "score",
    keywords: ["caroc", "osteoporosis", "fracture risk", "t-score", "osteoporosis canada"],
    fields: [sel("sex", "Sex", [["Woman", 0], ["Man", 1]]), num("age", "Age (≥ 50)", "years"), num("t", "Femoral neck T-score"), chk("fx", "Fragility fracture after age 40", 0), chk("gc", "Systemic glucocorticoids > 3 months", 0)],
    compute: (v) => {
      const a = v.n("age"), t = v.n("t");
      if (!v.allSelected() || !ok(a) || a < 50 || !Number.isFinite(t)) return null;
      const [lo, hi] = CAROC[v.s("sex")][Math.min(7, Math.floor((a - 50) / 5))];
      const n = (v.c("fx") ? 1 : 0) + (v.c("gc") ? 1 : 0), base = t > lo ? 0 : t < hi ? 2 : 1, cat = n === 2 ? 2 : Math.min(2, base + n);
      return [{ value: "Low risk", detail: "< 10% 10-year major osteoporotic fracture risk.", tone: "ok" as Tone }, { value: "Moderate risk", detail: "10–20% 10-year risk.", tone: "warn" as Tone }, { value: "High risk", detail: "> 20% 10-year risk; pharmacotherapy generally recommended.", tone: "danger" as Tone }][cat];
    },
    reference: "Siminoski K et al. J Clin Densitom 2007;10(2):120-123. Papaioannou A et al. CMAJ 2010;182:1864"
  },
  {
    id: "acute-gout-rule", number: 23, name: "Acute Gout Diagnosis Rule", purpose: "Likelihood of gout in acute monoarthritis without joint fluid", kind: "score",
    keywords: ["acute gout", "gout diagnosis", "janssens", "monoarthritis", "uric acid"],
    fields: [chk("m", "Male sex", 2), chk("prev", "Previous patient-reported arthritis attack", 2), chk("onset", "Onset within 1 day", 0.5), chk("red", "Joint redness", 1), chk("mtp", "1st MTP involvement", 2.5), chk("cv", "Hypertension or cardiovascular disease", 1.5), chk("ua", "Serum uric acid > 5.88 mg/dL (0.35 mmol/L)", 3.5)],
    compute: tally([[4, "≤ 4: gout unlikely (2.2%); consider septic arthritis, pseudogout, reactive arthritis.", "ok"], [7.5, "> 4 to < 8: indeterminate (31.2%); aspirate the joint for MSU crystals.", "warn"], [13, "≥ 8: gout very likely (80.4%); empiric treatment reasonable. Septic arthritis can coexist.", "danger"]]),
    reference: "Janssens HJ et al. Arch Intern Med 2010;170(13):1120-1126"
  },
  {
    id: "sdai-ra", number: 24, name: "Simple Disease Activity Index (SDAI) for Rheumatoid Arthritis", purpose: "RA disease activity including CRP", kind: "calculator",
    keywords: ["sdai", "simple disease activity index", "rheumatoid arthritis", "ra", "disease activity"],
    fields: [num("tjc", "Tender joint count (0–28)"), num("sjc", "Swollen joint count (0–28)"), num("crp", "CRP", "mg/dL"), VAS10("pg", "Patient global"), VAS10("prg", "Provider global")],
    compute: (v) => {
      const t = v.n("tjc"), s = v.n("sjc"), c = v.n("crp"), a = v.n("pg"), b = v.n("prg");
      if (!in10(a, b) || ![t, s].every((x) => Number.isFinite(x) && x >= 0 && x <= 28) || !Number.isFinite(c) || c < 0) return null;
      return raBand(t + s + c + a + b, [3.3, 11, 26]);
    },
    reference: "Smolen JS et al. Rheumatology 2003;42(2):244-257"
  },
  reuse(neurology, "cts-6", "ortho-cts-6", 25),
  reuse(palliative, "pmr-acr-eular", "ortho-pmr-acr-eular", 26),
  {
    id: "asdas-esr", number: 27, name: "Ankylosing Spondylitis Disease Activity Score with ESR (ASDAS-ESR)", purpose: "Axial spondyloarthritis disease activity using ESR", kind: "calculator",
    keywords: ["asdas", "asdas-esr", "ankylosing spondylitis", "axial spondyloarthritis", "axspa", "esr"],
    fields: [...ASDAS_FIELDS, num("esr", "ESR", "mm/h")],
    compute: (v) => {
      const [b, s, g, p, e] = ["back", "stiff", "glob", "periph", "esr"].map((k) => v.n(k));
      if (!in10(b, s, g, p) || !Number.isFinite(e) || e < 0) return null;
      const res = asdasBand(0.08 * b + 0.07 * s + 0.11 * g + 0.09 * p + 0.29 * Math.sqrt(e));
      return { ...res, detail: `${res.detail} ASDAS-CRP is preferred when CRP is available.` };
    },
    reference: "Lukas C et al. Ann Rheum Dis 2009;68(1):18-24"
  },
  {
    id: "caspar", number: 28, name: "CASPAR Criteria for Psoriatic Arthritis", purpose: "Classifies psoriatic arthritis", kind: "score",
    keywords: ["caspar", "psoriatic arthritis", "psa", "psoriasis", "dactylitis", "classification"],
    fields: [chk("entry", "Entry: inflammatory articular disease (joint, spine or entheseal)", 0), sel("pso", "Psoriasis", [["None", 0], ["Personal or family history", 1], ["Current psoriasis", 2]]), chk("nail", "Psoriatic nail dystrophy"), chk("rf", "RF negative"), chk("dact", "Dactylitis (current or history)"), chk("bone", "Juxta-articular new bone formation on X-ray")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total();
      return v.c("entry") && s >= 3 ? { value: `${s} points`, detail: "Classified as psoriatic arthritis (specificity 98.7%, sensitivity 91.4%).", tone: "danger" } : { value: `${s} point${s === 1 ? "" : "s"}`, detail: v.c("entry") ? "Criteria not met (needs ≥ 3)." : "Entry criterion not met.", tone: "ok" };
    },
    reference: "Taylor W et al. Arthritis Rheum 2006;54(8):2665-2673"
  },
  reuse(rehab, "katz-adl", "ortho-katz-adl", 29),
  {
    id: "leiden-ua", number: 30, name: "Leiden Clinical Prediction Rule for Undifferentiated Arthritis", purpose: "Risk that undifferentiated arthritis progresses to RA", kind: "score",
    keywords: ["leiden", "undifferentiated arthritis", "rheumatoid arthritis", "progression", "early arthritis"],
    fields: [num("age", "Age", "years"), chk("f", "Female"), sel("dist", "Joint distribution", [["Other", 0], ["Small joints of hands/feet", 0.5], ["Upper extremities only", 1], ["Upper and lower extremities", 1.5]]), chk("sym", "Symmetric distribution", 0.5), sel("ms", "Morning stiffness", [["< 30 min", 0], ["30–59 min", 0.5], ["≥ 60 min", 1]]), sel("tj", "Tender joints (of 68)", [["< 4", 0], ["4–10", 0.5], ["≥ 11", 1]]), sel("sj", "Swollen joints (of 66)", [["< 4", 0], ["4–10", 0.5], ["≥ 11", 1]]), sel("crp", "CRP (mg/L)", [["< 5", 0], ["5–50", 0.5], ["≥ 51", 1.5]]), chk("rf", "RF positive"), chk("ccp", "Anti-CCP positive", 2)],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("age"))) return null;
      const s = r(0.02 * v.n("age") + v.total(), 1);
      return { value: `${s}`, detail: s <= 6 ? "≤ 6.0: low risk of progression to RA (NPV about 83%)." : s < 8 ? "> 6.0 to < 8.0: indeterminate." : "≥ 8.0: high risk (PPV about 97%); consider early DMARD.", tone: s <= 6 ? "ok" : s < 8 ? "warn" : "danger" };
    },
    reference: "van der Helm-van Mil AH et al. Arthritis Rheum 2007;56(2):433-440"
  },
  reuse(radiology, "denver-bcvi", "ortho-denver-bcvi", 31),
  reuse(sports, "ndi", "ortho-ndi", 32),
  reuse(anesthesiology, "nhfs", "ortho-nhfs", 33),
  {
    id: "osiris", number: 34, name: "Osteoporosis Index of Risk (OSIRIS)", purpose: "Selects postmenopausal women for bone densitometry", kind: "score",
    keywords: ["osiris", "osteoporosis", "bone densitometry", "dxa", "postmenopausal"],
    fields: [num("age", "Age", "years"), num("wt", "Weight", "kg"), chk("hrt", "Current HRT", 0), chk("fx", "Prior low-impact fracture", 0)],
    compute: (v) => {
      if (!ok(v.n("age"), v.n("wt"))) return null;
      const s = trunc(-0.2 * v.n("age")) + trunc(0.2 * v.n("wt")) + (v.c("hrt") ? 2 : 0) - (v.c("fx") ? 2 : 0);
      return { value: `${s}`, detail: s > 1 ? "> +1: low risk; densitometry can be deferred." : s >= -3 ? "−3 to +1: intermediate risk; consider densitometry." : "< −3: high risk; densitometry recommended.", tone: s > 1 ? "ok" : s >= -3 ? "warn" : "danger" };
    },
    reference: "Sedrine WB et al. Gynecol Endocrinol 2002;16(3):245-250"
  },
  {
    id: "orai", number: 35, name: "Osteoporosis Risk Assessment Instrument (ORAI)", purpose: "Selects women for bone densitometry", kind: "score",
    keywords: ["orai", "osteoporosis", "bone densitometry", "dxa", "women"],
    fields: [sel("age", "Age", [["45–54", 0], ["55–64", 5], ["65–74", 9], ["≥ 75", 15]]), sel("wt", "Weight", [["> 69 kg", 0], ["60–69 kg", 3], ["< 60 kg", 9]]), sel("est", "Current oestrogen use", [["Yes", 0], ["No", 2]])],
    compute: points([[8, "< 9: densitometry may not be needed.", "ok"], [26, "≥ 9: bone densitometry recommended.", "warn"]]),
    reference: "Cadarette SM et al. CMAJ 2000;162(9):1289-1294"
  },
  {
    id: "ost", number: 36, name: "Osteoporosis Self Assessment Tool (OST)", purpose: "Osteoporosis risk from age and weight", kind: "score",
    keywords: ["ost", "osteoporosis self assessment", "osteoporosis", "dxa", "age", "weight"],
    fields: [sel("sex", "Sex", [["Female", 0], ["Male", 1]]), num("age", "Age", "years"), num("wt", "Weight", "kg")],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("age"), v.n("wt"))) return null;
      const s = trunc(0.2 * (v.n("wt") - v.n("age"))), [lo, hi] = v.s("sex") === 1 ? [3, -1] : [1, -3];
      return { value: `${s}`, detail: s > lo ? "Low risk." : s >= hi ? "Intermediate risk: consider DXA." : "High risk: consider DXA.", tone: s > lo ? "ok" : s >= hi ? "warn" : "danger" };
    },
    reference: "Koh LK et al. Osteoporos Int 2001;12(8):699-705. Adler RA et al. Mayo Clin Proc 2003;78:723-727"
  },
  {
    id: "pas-ra", number: 37, name: "Patient Activity Scale (PAS) for RA", purpose: "Patient-reported RA disease activity", kind: "calculator",
    keywords: ["pas", "patient activity scale", "haq-di", "rheumatoid arthritis", "ra", "patient-reported"],
    fields: [...HAQ_CATS.flatMap(([cat, its], c) => [...its.map((l, i) => sel(`h${c}_${i}`, `${cat}: ${l}`, DIFF4)), chk(`aid${c}`, `${cat}: uses aid/device or help from another person`, 0)]), VAS10("pain", "Pain"), VAS10("glob", "Patient global")],
    compute: (v) => {
      const cats = HAQ_CATS.map(([, its], c) => {
        const vals = its.map((_, i) => v.s(`h${c}_${i}`)).filter(Number.isFinite);
        if (!vals.length) return NaN;
        const m = Math.max(...vals);
        return v.c(`aid${c}`) && m < 2 ? 2 : m;
      }).filter(Number.isFinite);
      const p = v.n("pain"), g = v.n("glob");
      if (cats.length < 6 || !in10(p, g)) return null;
      const haq = cats.reduce((a, b) => a + b, 0) / cats.length, res = pasBand((haq * 3.33 + p + g) / 3);
      return { ...res, detail: `HAQ-DI ${r(haq, 2)}. ${res.detail}` };
    },
    reference: "Wolfe F, Michaud K, Pincus T. J Rheumatol 2005;32(12):2410-2415"
  },
  {
    id: "pas2-ra", number: 38, name: "Patient Activity Scale II (PAS II) for RA", purpose: "Shorter patient-reported RA disease activity", kind: "calculator",
    keywords: ["pas ii", "pas-ii", "haq-ii", "patient activity scale", "rheumatoid arthritis", "ra"],
    fields: [...HAQ2.map((l, i) => sel(`q${i + 1}`, l, DIFF4)), VAS10("pain", "Pain"), VAS10("glob", "Patient global")],
    compute: (v) => {
      const q = HAQ2.map((_, i) => v.s(`q${i + 1}`)), p = v.n("pain"), g = v.n("glob");
      if (q.some((x) => !Number.isFinite(x)) || !in10(p, g)) return null;
      const haq = q.reduce((a, b) => a + b, 0) / 10, res = pasBand((haq * 3.33 + p + g) / 3);
      return { ...res, detail: `HAQ-II ${r(haq, 2)}. ${res.detail}` };
    },
    reference: "Wolfe F, Michaud K, Pincus T. J Rheumatol 2005;32(12):2410-2415"
  },
  reuse(urology, "periop-anticoagulation", "ortho-periop-anticoagulation", 39),
  reuse(neurosurgery, "pons", "ortho-pons", 40),
  {
    id: "pittsburgh-knee", number: 41, name: "Pittsburgh Knee Rules", purpose: "Need for X-ray after knee injury", kind: "score",
    keywords: ["pittsburgh knee", "knee injury", "knee x-ray", "knee fracture"],
    fields: [chk("mech", "Blunt trauma or fall", 0), chk("y", "Age < 12", 0), chk("o", "Age > 50", 0), chk("wb", "Unable to bear weight in the ED (4 steps)", 0)],
    compute: (v) => (v.c("mech") && (v.c("y") || v.c("o") || v.c("wb"))
      ? { value: "Knee X-ray recommended", detail: "Blunt trauma or fall with age < 12, age > 50 or inability to bear weight.", tone: "warn" }
      : { value: "X-ray not needed", detail: "Sensitivity about 99%, specificity about 60%. Not for injuries > 6 days old, prior knee surgery or re-evaluation.", tone: "ok" }),
    reference: "Seaberg DC, Jackson R. Am J Emerg Med 1994;12(5):541-543"
  },
  reuse(sports, "rapid-hip", "ortho-rapid-hip", 42),
  reuse(sports, "rip-patella", "ortho-rip-patella", 43),
  {
    id: "rhmp-30", number: 44, name: "Rotterdam Hip Fracture Mortality Prediction-30 Days (RHMP-30)", purpose: "30-day mortality after hip fracture surgery", kind: "calculator",
    keywords: ["rhmp-30", "rotterdam", "hip fracture", "mortality", "30-day"],
    fields: [num("age", "Age", "years"), sel("sex", "Sex", [["Male", 0], ["Female", 1]]), num("alb", "Albumin", "g/L"), chk("dem", "Dementia", 0), num("katz", "Katz ADL (0–6)"), chk("asa", "ASA class 4", 0), chk("nh", "Nursing home resident", 0)],
    compute: (v) => {
      const a = v.n("age"), al = v.n("alb"), k = v.n("katz");
      if (!v.allSelected() || !ok(a, al) || !Number.isFinite(k) || k < 0 || k > 6) return null;
      const x = -2.69102004 - 0.04421566 * al + 0.03059813 * a - 1.01157133 * v.s("sex") + (v.c("dem") ? 0.36026082 : 0) - 0.08530769 * k + (v.c("asa") ? 0.85617275 : 0) + (v.c("nh") ? 0.72578208 : 0);
      const p = r(logistic(x) * 100, 1);
      return { value: `${p}%`, detail: `30-day mortality: ${p < 5 ? "low" : p <= 20 ? "moderate" : "high"} risk. Supports shared decisions on operative vs non-operative care.`, tone: p < 5 ? "ok" : p <= 20 ? "warn" : "danger" };
    },
    reference: "de Jong L et al. J Bone Joint Surg Am 2025;107(5):459-468"
  },
  reuse(neurology, "slics", "ortho-slics", 45),
  reuse(neurology, "tlics", "ortho-tlics", 46),
  guide("axspa-treatment", 47, "Treatment of Ankylosing Spondylitis and Nonradiographic Axial Spondyloarthritis", "Treatment pathway for axial spondyloarthritis (ACR/SAA/SPARTAN)", ["ankylosing spondylitis", "axial spondyloarthritis", "nr-axspa", "tnf inhibitor", "il-17", "nsaid", "acr"], [
    "Active disease, step 1: NSAIDs (strong), continuous rather than on-demand; no preferred NSAID.",
    "Active despite NSAIDs: TNF inhibitor (strong); monoclonal antibody if IBD or recurrent iritis. If TNFi contraindicated: IL-17 inhibitor (2019).",
    "Primary TNFi failure: switch to IL-17i. Secondary failure: a different TNFi.",
    "No conventional DMARDs for axial disease (sulfasalazine only for prominent peripheral arthritis). No systemic glucocorticoids; local injection for sacroiliitis, enthesitis or peripheral arthritis (avoid Achilles, patellar, quadriceps tendons).",
    "Stable disease: on-demand NSAIDs; continue TNFi alone; do not taper or stop biologics routinely.",
    "All: physical therapy (active, land-based); no spinal manipulation with fusion or advanced osteoporosis; monitor ASDAS/BASDAI and CRP/ESR; DXA screening; ophthalmology for uveitis."
  ], "Ward MM et al. Arthritis Rheumatol 2016;68(2):282-298. Ward MM et al. Arthritis Rheumatol 2019;71(10):1599-1613"),
  guide("psa-treatment", 48, "Treatment of Psoriatic Arthritis", "Treatment pathway for psoriatic arthritis (ACR/NPF)", ["psoriatic arthritis", "psa", "tnf inhibitor", "il-17", "methotrexate", "apremilast", "acr"], [
    "Treatment-naive, active: TNFi biologic first. OSM (methotrexate preferred) instead if no severe PsA/psoriasis, oral preference, or TNFi contraindicated (CHF, recurrent infections, demyelination).",
    "Non-TNF biologic: IL-17i over IL-12/23i; IL-17i or IL-12/23i if severe psoriasis.",
    "Active despite OSM: switch to TNFi > IL-17i > IL-12/23i; biologic monotherapy preferred over adding MTX. Abatacept or tofacitinib if these are unsuitable; add apremilast rather than switch to it.",
    "Active despite TNFi: a different TNFi, or IL-17i / IL-12/23i if primary failure or serious adverse effect. Despite IL-17i or IL-12/23i: switch to TNFi or the other class.",
    "Predominant enthesitis: TNFi over OSM; axial disease: TNFi or IL-17i. IBD: monoclonal TNFi, avoid IL-17i.",
    "No long-term systemic glucocorticoids. Low activity/remission: do not stop all therapy. All: treat to target, PT/OT, exercise, weight loss, smoking cessation."
  ], "Singh JA et al. Arthritis Rheumatol 2019;71(1):5-32"),
  guide("ra-treatment", 49, "Treatment of Rheumatoid Arthritis", "Treatment pathway for rheumatoid arthritis (ACR)", ["rheumatoid arthritis", "ra treatment", "methotrexate", "dmard", "biologic", "jak inhibitor", "acr"], [
    "All patients: treat to target (remission or low disease activity) (strong).",
    "DMARD-naive, low activity: csDMARD, methotrexate preferred (HCQ or SSZ acceptable, 2021). Moderate/high: methotrexate monotherapy (strong, 2021).",
    "Moderate/high despite csDMARD: add a biologic (TNFi or non-TNF) or JAK inhibitor, or triple therapy (MTX + SSZ + HCQ); 2021 prefers adding a bDMARD or tsDMARD. TNFi preferred over tofacitinib (2015).",
    "Despite TNFi: switch to a non-TNF biologic (abatacept, rituximab, tocilizumab/sarilumab); after multiple failures, another non-TNF biologic then a JAK inhibitor.",
    "Glucocorticoids: short-term, lowest dose for flares or bridging; avoid long-term prednisone (2021).",
    "Remission or sustained low activity: continue therapy; may taper cautiously; do not stop all DMARDs."
  ], "Singh JA et al. Arthritis Care Res 2016;68(1):1-25. Fraenkel L et al. Arthritis Care Res 2021;73(7):924-939"),
  reuse(radiology, "wisconsin-facial-ct", "ortho-wisconsin-facial-ct", 50)
] as Omit<Tool, "specialty">[]);

const MICA_PROC: [string, number][] = [["Hernia (ventral, inguinal, femoral)", 0], ["Anorectal", -0.16], ["Aortic", 1.6], ["Bariatric", -0.25], ["Brain", 1.4], ["Breast", -1.61], ["Cardiac", 1.01], ["ENT (except thyroid/parathyroid)", 0.71], ["Foregut or hepatopancreatobiliary", 1.39], ["Gallbladder, appendix, adrenals or spleen", 0.59], ["Intestinal", 1.14], ["Neck (thyroid/parathyroid)", 0.18], ["Obstetric/gynaecologic", 0.76], ["Orthopaedic", 0.8], ["Other abdominal", 1.13], ["Peripheral vascular", 0.86], ["Skin", 0.54], ["Spine", 0.21], ["Non-oesophageal thoracic", 0.4], ["Urology", -0.26], ["Vein", -1.09]];
const pctBand = (p: number, cuts: [number, number], extra = ""): ToolResult => ({ value: `${r(p, p < 1 ? 2 : 1)}%`, detail: `${p < cuts[0] ? "Low" : p < cuts[1] ? "Intermediate" : "High"} risk.${extra ? ` ${extra}` : ""}`, tone: p < cuts[0] ? "ok" : p < cuts[1] ? "warn" : "danger" });

/** Cardiothoracic surgery tools; shared tools are reused under a cts- prefix. */
const cardiothoracic: Omit<Tool, "specialty">[] = ([
  {
    id: "caprini", number: 1, name: "Caprini Score for Venous Thromboembolism", purpose: "Risk of postoperative venous thromboembolism (VTE) in surgical patients", kind: "score",
    keywords: ["caprini", "vte", "dvt", "thromboprophylaxis", "venous thromboembolism", "surgery"],
    fields: [sel("age", "Age", [["≤ 40", 0], ["41–60", 1], ["61–74", 2], ["≥ 75", 3]]), sel("surg", "Type of surgery (highest)", [["None", 0], ["Minor", 1], ["Major open > 45 min", 2], ["Laparoscopic > 45 min", 2], ["Arthroscopic", 2], ["Elective major lower-limb arthroplasty", 5]]), sel("mob", "Mobility", [["Normal / ambulatory", 0], ["Medical patient at bed rest", 1], ["Confined to bed > 72 h", 2]]),
      chk("majs", "Recent (< 1 month): major surgery"), chk("chf", "Recent: congestive heart failure"), chk("sep", "Recent: sepsis"), chk("pna", "Recent: pneumonia"), chk("cast", "Recent: immobilising plaster cast", 2), chk("fx", "Recent: hip, pelvis or leg fracture", 5), chk("cva", "Recent: stroke", 5), chk("mt", "Recent: multiple trauma", 5), chk("sci", "Recent: acute spinal cord injury with paralysis", 5),
      chk("vv", "Varicose veins"), chk("swell", "Current swollen legs"), chk("cvc", "Current central venous access", 2), chk("vte", "History of DVT/PE", 3), chk("fh", "Family history of thrombosis", 3), chk("fvl", "Factor V Leiden", 3), chk("pt", "Prothrombin 20210A", 3), chk("la", "Lupus anticoagulant", 3), chk("acl", "Anticardiolipin antibody", 3), chk("hcy", "Elevated serum homocysteine", 3), chk("hit", "Heparin-induced thrombocytopenia", 3), chk("oth", "Other thrombophilia", 3),
      chk("ibd", "History of inflammatory bowel disease"), chk("bmi", "BMI > 25"), chk("ami", "Acute MI"), chk("copd", "COPD"), chk("ca", "Present or previous malignancy", 2), chk("orf", "Other risk factors"),
      chk("preg", "Women: pregnant or postpartum"), chk("ob", "Women: unexplained stillborn, recurrent abortion (≥ 3), premature birth with toxaemia or growth-restricted infant"), chk("hrt", "Women: oral contraceptive or HRT")],
    compute: points([[0, "Very low (< 0.5%): early ambulation.", "ok"], [2, "Low (about 1.5%): mechanical prophylaxis (IPC).", "info"], [4, "Moderate (about 3%): LMWH or low-dose UFH, or IPC if high bleeding risk.", "warn"], [80, "High (about 6%): LMWH or low-dose UFH plus mechanical prophylaxis; consider extended prophylaxis after cancer surgery.", "danger"]]),
    reference: "Caprini JA. Dis Mon 2005;51(2-3):70-78. Gould MK et al. Chest 2012;141(2 Suppl):e227S-e277S"
  },
  reuse(anesthesiology, "ariscat", "cts-ariscat", 2),
  {
    id: "gupta-mica", number: 3, name: "Gupta Perioperative Risk for Myocardial Infarction or Cardiac Arrest (MICA)", purpose: "Risk of intraoperative or 30-day postoperative MI or cardiac arrest (NSQIP)", kind: "calculator",
    keywords: ["gupta", "mica", "nsqip", "myocardial infarction", "cardiac arrest", "perioperative", "cardiac risk"],
    fields: [num("age", "Age", "years"), sel("fs", "Functional status", [["Independent", 0], ["Partially dependent", 0.65], ["Totally dependent", 1.03]]), sel("asa", "ASA class", [["1", -5.17], ["2", -3.29], ["3", -1.92], ["4", -0.95], ["5", 0]]), chk("cr", "Creatinine > 1.5 mg/dL (133 µmol/L)", 0), sel("proc", "Procedure type", MICA_PROC)],
    compute: (v) => {
      const a = v.n("age");
      if (!v.allSelected() || !ok(a)) return null;
      const p = logistic(-5.25 + 0.02 * a + v.s("fs") + v.s("asa") + (v.c("cr") ? 0.61 : 0) + v.s("proc")) * 100;
      return { value: `${r(p, 2)}%`, detail: p < 1 ? "< 1%: low risk; usually proceed without further cardiac testing." : "≥ 1%: elevated risk; assess functional capacity (≥ 4 METs proceed); stress test only if it would change management.", tone: p < 1 ? "ok" : "warn" };
    },
    reference: "Gupta PK et al. Circulation 2011;124(4):381-387"
  },
  {
    id: "fick-cardiac-output", number: 4, name: "Cardiac Output (Fick's Formula)", purpose: "Cardiac output and cardiac index from oxygen consumption and the arteriovenous O2 difference", kind: "calculator",
    keywords: ["fick", "cardiac output", "cardiac index", "vo2", "svo2", "haemodynamics", "pa catheter"],
    fields: [num("hb", "Haemoglobin", "g/dL"), num("sao2", "SaO₂", "%"), num("svo2", "SvO₂ (mixed venous)", "%"), num("ht", "Height", "cm"), num("wt", "Weight", "kg"), num("vo2", "VO₂ (optional; default 125 mL/min/m² × BSA)", "mL/min")],
    compute: (v) => {
      const hb = v.n("hb"), sa = v.n("sao2"), sv = v.n("svo2"), ht = v.n("ht"), wt = v.n("wt");
      if (!ok(hb, sa, sv, ht, wt) || sa <= sv || sa > 100) return null;
      const bsa = Math.sqrt((ht * wt) / 3600), vo2 = ok(v.n("vo2")) ? v.n("vo2") : 125 * bsa;
      const co = vo2 / (13.4 * hb * (sa - sv) / 100), ci = co / bsa;
      return { value: `CO ${r(co, 2)} L/min · CI ${r(ci, 2)} L/min/m²`, detail: `BSA ${r(bsa, 2)} m², VO₂ ${fmt(vo2)} mL/min${ok(v.n("vo2")) ? "" : " (estimated; error up to ±25%)"}. Normal CO 4–8, CI 2.5–4.0.${ci < 2.2 ? " CI < 2.2: with hypoperfusion and PCWP > 15, suggests cardiogenic shock." : ""}`, tone: ci < 2.2 ? "danger" : ci <= 4 && ci >= 2.5 ? "ok" : "warn" };
    },
    reference: "Fick A. 1870. LaFarge CG, Miettinen OS. Cardiovasc Res 1970;4(1):23-30"
  },
  reuse(anesthesiology, "opiate-conversion", "cts-opiate-conversion", 5),
  reuse(anesthesiology, "gupta-resp-failure", "cts-gupta-resp-failure", 6),
  {
    id: "h2fpef", number: 7, name: "H2FPEF Score for Heart Failure with Preserved Ejection Fraction", purpose: "Probability of HFpEF in patients with unexplained dyspnea and normal LVEF", kind: "score",
    keywords: ["h2fpef", "hfpef", "heart failure", "preserved ejection fraction", "dyspnea", "echo"],
    fields: [num("bmi", "BMI", "kg/m²"), num("meds", "Number of antihypertensive medicines"), chk("af", "Atrial fibrillation (paroxysmal or persistent)", 0), num("pasp", "PASP (echo)", "mm Hg"), num("age", "Age", "years"), num("ee", "E/e′ ratio")],
    compute: (v) => {
      const bmi = v.n("bmi"), m = v.n("meds"), pasp = v.n("pasp"), a = v.n("age"), ee = v.n("ee"), af = v.c("af");
      if (!ok(bmi, pasp, a, ee) || !Number.isFinite(m) || m < 0) return null;
      const s = (bmi > 30 ? 2 : 0) + (m >= 2 ? 1 : 0) + (af ? 3 : 0) + (pasp > 35 ? 1 : 0) + (a > 60 ? 1 : 0) + (ee > 9 ? 1 : 0);
      const p = logistic(-10.1688 + 0.051398 * a + 0.059664 * bmi + 0.128926 * ee + 0.051509 * pasp + 1.59791 * (af ? 1 : 0)) * 100;
      return { value: `${s} points · ${r(p, 1)}%`, detail: `${s <= 1 ? "0–1: low probability; look for other causes of dyspnoea." : s <= 5 ? "2–5: intermediate; further testing (exercise echo or invasive haemodynamics)." : "6–9: high probability (> 90%); HFpEF likely."} Probability from the continuous model.`, tone: s <= 1 ? "ok" : s <= 5 ? "warn" : "danger" };
    },
    reference: "Reddy YNV et al. Circulation 2018;138(9):861-870"
  },
  {
    id: "isth-dic", number: 8, name: "ISTH Criteria for Disseminated Intravascular Coagulation (DIC)", purpose: "Diagnoses overt DIC", kind: "score",
    keywords: ["isth", "dic", "disseminated intravascular coagulation", "coagulopathy", "d-dimer", "fibrinogen"],
    fields: [chk("pre", "Underlying disorder known to cause DIC (sepsis, trauma, malignancy, obstetric)", 0), sel("plt", "Platelets (×10⁹/L)", [["≥ 100", 0], ["50 to < 100", 1], ["< 50", 2]]), sel("fib", "D-dimer / fibrin marker", [["No increase", 0], ["Moderate increase", 2], ["Strong increase", 3]]), sel("pt", "PT prolongation above ULN", [["< 3 s", 0], ["3 to < 6 s", 1], ["≥ 6 s", 2]]), sel("fg", "Fibrinogen (g/L)", [["≥ 1.0", 0], ["< 1.0", 1]])],
    compute: (v) => {
      if (!v.c("pre")) return { value: "Criteria do not apply", detail: "Use only with an underlying disorder known to cause DIC.", tone: "info" };
      return points([[4, "< 5: not suggestive of overt DIC; repeat in 1–2 days if suspicion remains.", "ok"], [8, "≥ 5: compatible with overt DIC; repeat daily.", "danger"]])(v);
    },
    reference: "Taylor FB Jr et al. Thromb Haemost 2001;86(5):1327-1330"
  },
  reuse(anesthesiology, "asa-ps", "cts-asa-ps", 9),
  reuse(neurosurgery, "aub-has2", "cts-aub-has2", 10),
  reuse(anesthesiology, "gupta-pneumonia", "cts-gupta-pneumonia", 11),
  {
    id: "euroscore-ii", number: 12, name: "European System for Cardiac Operative Risk Evaluation (EuroSCORE) II", purpose: "In-hospital mortality after major cardiac surgery", kind: "calculator",
    keywords: ["euroscore", "euroscore ii", "cardiac surgery", "mortality", "cabg", "valve", "tavi"],
    fields: [num("age", "Age", "years"), chk("f", "Female", 0), chk("iddm", "Insulin-dependent diabetes", 0), chk("cpd", "Chronic pulmonary dysfunction", 0), chk("neuro", "Neurological/musculoskeletal dysfunction severely affecting mobility", 0),
      sel("crcl", "Renal function (CrCl)", [["> 85 mL/min", 0], ["51–85", 0.303553], ["≤ 50", 0.8592256], ["On dialysis", 0.6421508]]), chk("crit", "Critical preoperative state", 0), sel("nyha", "NYHA class", [["I", 0], ["II", 0.1070545], ["III", 0.2958358], ["IV", 0.5597929]]), chk("ccs4", "CCS class 4 angina", 0), chk("art", "Extracardiac arteriopathy", 0), chk("redo", "Previous cardiac surgery", 0), chk("endo", "Active endocarditis", 0),
      sel("lv", "LV function", [["Good (LVEF ≥ 51%)", 0], ["Moderate (31–50%)", 0.3150652], ["Poor (21–30%)", 0.8084096], ["Very poor (≤ 20%)", 0.9346919]]), chk("mi", "Recent MI (≤ 90 days)", 0), sel("pa", "PA systolic pressure", [["< 31 mm Hg", 0], ["31–55", 0.1788899], ["≥ 55", 0.3491475]]), sel("urg", "Urgency", [["Elective", 0], ["Urgent", 0.3174673], ["Emergency", 0.7039121], ["Salvage", 1.362947]]), sel("wt", "Weight of intervention", [["Isolated CABG", 0], ["Single non-CABG", 0.0062118], ["Two procedures", 0.5521478], ["Three or more", 0.9724533]]), chk("ao", "Surgery on thoracic aorta", 0)],
    compute: (v) => {
      const a = v.n("age");
      if (!v.allSelected() || !ok(a)) return null;
      const c: [string, number][] = [["f", 0.2196434], ["iddm", 0.3542749], ["cpd", 0.1886564], ["neuro", 0.2407181], ["crit", 1.086517], ["ccs4", 0.2226147], ["art", 0.5360268], ["redo", 1.118599], ["endo", 0.6194522], ["mi", 0.1528943], ["ao", 0.6527205]];
      const y = -5.324537 + 0.0285181 * (a <= 60 ? 1 : a - 59) + c.reduce((s, [k, b]) => s + (v.c(k) ? b : 0), 0) + ["crcl", "nyha", "lv", "pa", "urg", "wt"].reduce((s, k) => s + v.s(k), 0);
      return pctBand(logistic(y) * 100, [2, 5], "Predicted in-hospital mortality.");
    },
    reference: "Nashef SAM et al. Eur J Cardiothorac Surg 2012;41(4):734-744"
  },
  reuse(anesthesiology, "sf-ratio", "cts-sf-ratio", 13),
  {
    id: "add-rs", number: 14, name: "Aortic Dissection Detection Risk Score (ADD-RS)", purpose: "Pretest risk of acute aortic dissection", kind: "score",
    keywords: ["add-rs", "aortic dissection", "advised", "d-dimer", "chest pain", "marfan"],
    fields: [chk("c1", "High-risk condition: Marfan/connective tissue disease, family history of aortic disease, known aortic valve disease, recent aortic manipulation or known thoracic aortic aneurysm", 0), chk("c2", "High-risk pain: abrupt onset, severe, or ripping/tearing chest, back or abdominal pain", 0), chk("c3", "High-risk exam: pulse deficit, SBP differential > 20 mm Hg, focal neuro deficit + pain, new AR murmur + pain, or hypotension/shock", 0)],
    compute: (v) => {
      const s = ["c1", "c2", "c3"].filter((k) => v.c(k)).length;
      return { value: `${s} point${s === 1 ? "" : "s"}`, detail: s <= 1 ? `${s === 0 ? "Low" : "Intermediate"} risk. ADvISED: ADD-RS ≤ 1 with D-dimer < 500 ng/mL can rule out dissection (failure about 0.3%); otherwise CT angiography or TEE.` : "High risk: proceed to CT angiography or TEE.", tone: s === 0 ? "ok" : s === 1 ? "warn" : "danger" };
    },
    reference: "Rogers AM et al. Circulation 2011;123(20):2213-2218. Nazerian P et al. Circulation 2018;137(3):250-258"
  },
  reuse(anesthesiology, "apfel", "cts-apfel", 15),
  {
    id: "stumbl", number: 16, name: "STUMBL/Battle Score", purpose: "Risk of complications in blunt chest wall trauma with rib fractures", kind: "score",
    keywords: ["stumbl", "battle", "rib fractures", "blunt chest trauma", "chest wall"],
    fields: [num("age", "Age", "years"), num("ribs", "Number of rib fractures"), chk("lung", "Chronic lung disease", 5), chk("ac", "Pre-injury anticoagulant", 4), sel("spo2", "SpO₂ on arrival", [["95–100%", 0], ["90–94%", 2], ["85–89%", 4], ["80–84%", 6], ["75–79%", 8], ["70–74%", 10]])],
    compute: (v) => {
      const a = v.n("age"), n = v.n("ribs");
      if (!v.allSelected() || !ok(a) || !Number.isFinite(n) || n < 0) return null;
      const s = Math.floor(a / 10) + 3 * n + v.total();
      return band(s, [[10, "0–10: 13% complication risk.", "ok"], [15, "11–15: 29%; many pathways admit at ≥ 11.", "warn"], [20, "16–20: 52%; consider critical care and regional analgesia.", "danger"], [25, "21–25: 70%.", "danger"], [30, "26–30: 80%.", "danger"], [999, "≥ 31: 88%.", "danger"]]);
    },
    reference: "Battle C et al. Crit Care 2014;18(3):R98"
  },
  reuse(anesthesiology, "possum", "cts-possum", 17),
  {
    id: "duke-iscvid", number: 18, name: "Duke-International Society for Cardiovascular Infectious Diseases (ISCVID) Criteria", purpose: "Diagnosis of infective endocarditis (IE)", kind: "score",
    keywords: ["duke", "iscvid", "infective endocarditis", "endocarditis", "blood cultures", "vegetation"],
    fields: [chk("path", "Pathologic: organism in vegetation/cardiac tissue/device/embolus, or active endocarditis on histology", 0), chk("rej", "Rejected: firm alternative diagnosis, or resolution / no IE at surgery with ≤ 4 days of antibiotics", 0),
      chk("mmic", "Major: microbiologic (typical organism ≥ 2 sets, non-typical ≥ 3 sets, Coxiella/Bartonella/T. whipplei tests)", 0), chk("mimg", "Major: imaging (vegetation, perforation, abscess, fistula, new regurgitation or dehiscence, FDG PET/CT)", 0), chk("msurg", "Major: surgical inspection evidence of IE", 0),
      chk("n1", "Minor: predisposition (prior IE, prosthetic valve, CHD, CIED, HOCM, injection drug use…)", 0), chk("n2", "Minor: fever > 38.0 °C", 0), chk("n3", "Minor: vascular phenomena", 0), chk("n4", "Minor: immunologic phenomena", 0), chk("n5", "Minor: microbiologic evidence short of major", 0), chk("n6", "Minor: FDG PET/CT activity within 3 months of prosthetic implant", 0), chk("n7", "Minor: new regurgitation on auscultation (no echo)", 0)],
    compute: (v) => {
      const M = ["mmic", "mimg", "msurg"].filter((k) => v.c(k)).length, m = ["n1", "n2", "n3", "n4", "n5", "n6", "n7"].filter((k) => v.c(k)).length;
      const sum = `${M} major, ${m} minor.`;
      if (v.c("path") || M >= 2 || (M === 1 && m >= 3) || m >= 5) return { value: "Definite IE", detail: v.c("path") ? "Pathologic criterion met." : sum, tone: "danger" };
      if (v.c("rej")) return { value: "Rejected IE", detail: "Rejection criterion met.", tone: "ok" };
      if ((M === 1 && m >= 1) || m >= 3) return { value: "Possible IE", detail: sum, tone: "warn" };
      return { value: "Rejected IE", detail: `${sum} Does not meet possible criteria.`, tone: "ok" };
    },
    reference: "Fowler VG Jr et al. Clin Infect Dis 2023;77(4):518-526"
  },
  {
    id: "hestia", number: 19, name: "Hestia Criteria for Outpatient Pulmonary Embolism Treatment", purpose: "Identifies PE patients suitable for outpatient treatment", kind: "score",
    keywords: ["hestia", "pulmonary embolism", "pe", "outpatient treatment", "discharge"],
    fields: [chk("h1", "Haemodynamically unstable"), chk("h2", "Thrombolysis or embolectomy needed"), chk("h3", "Active bleeding or high bleeding risk"), chk("h4", "> 24 h of O₂ needed to keep SaO₂ > 90%"), chk("h5", "PE diagnosed on anticoagulation"), chk("h6", "Severe pain needing IV analgesia > 24 h"), chk("h7", "Medical or social reason for admission > 24 h"), chk("h8", "CrCl < 30 mL/min"), chk("h9", "Severe liver impairment"), chk("h10", "Pregnant"), chk("h11", "History of heparin-induced thrombocytopenia")],
    compute: anyOf("Not eligible: admit", "At least one Hestia criterion is present.", "Eligible for outpatient treatment", "No criteria: 3-month VTE recurrence about 2%, major bleeding about 0.7%, mortality about 1%."),
    reference: "Zondag W et al. J Thromb Haemost 2011;9(8):1500-1507"
  },
  {
    id: "tisdale-qt", number: 20, name: "Tisdale Risk Score for QT Prolongation", purpose: "Risk of QTc prolongation in hospitalized (cardiac care unit) patients", kind: "score",
    keywords: ["tisdale", "qt prolongation", "qtc", "torsades", "cardiac care unit", "drug-induced"],
    fields: [chk("age", "Age ≥ 68"), chk("f", "Female"), chk("loop", "Loop diuretic"), chk("k", "Serum K⁺ ≤ 3.5 mEq/L", 2), chk("qtc", "Admission QTc ≥ 450 ms", 2), chk("mi", "Acute MI", 2), sel("drugs", "QTc-prolonging drugs", [["None", 0], ["1 drug", 3], ["≥ 2 drugs", 6]]), chk("sep", "Sepsis", 3), chk("hf", "Heart failure", 3)],
    compute: points([[6, "≤ 6: low risk (about 15%).", "ok"], [10, "7–10: moderate risk (about 37%).", "warn"], [21, "≥ 11: high risk (about 73%); avoid additional QT-prolonging drugs; monitor ECG and electrolytes.", "danger"]]),
    reference: "Tisdale JE et al. Circ Cardiovasc Qual Outcomes 2013;6(4):479-487"
  },
  {
    id: "papi", number: 21, name: "Pulmonary Artery Pulsatility Index (PAPi)", purpose: "Right ventricular function from right-heart catheter pressures", kind: "calculator",
    keywords: ["papi", "pulmonary artery pulsatility index", "right ventricle", "rv failure", "lvad", "cardiogenic shock"],
    fields: [num("pasp", "PA systolic pressure", "mm Hg"), num("padp", "PA diastolic pressure", "mm Hg"), num("rap", "Right atrial pressure (CVP)", "mm Hg")],
    compute: (v) => {
      const s = v.n("pasp"), d = v.n("padp"), ra = v.n("rap");
      if (!ok(s, ra) || !Number.isFinite(d) || d < 0 || d > s) return null;
      const p = (s - d) / ra;
      return { value: `${r(p, 2)}`, detail: p < 0.9 ? "< 0.9: in inferior MI, predicts death or need for RV support." : p < 1 ? "< 1.0: significant RV dysfunction in shock / advanced HF." : p < 1.85 ? "< 1.85: associated with RV failure after LVAD." : "> 1.85: normal range in most reports.", tone: p < 1 ? "danger" : p < 1.85 ? "warn" : "ok" };
    },
    reference: "Korabathina R et al. Catheter Cardiovasc Interv 2012;80(4):593-600. Kang G et al. J Heart Lung Transplant 2016;35(1):67-73"
  },
  {
    id: "bova", number: 22, name: "Bova Score for Pulmonary Embolism Complications", purpose: "30-day risk of PE-related complications in normotensive PE", kind: "score",
    keywords: ["bova", "pulmonary embolism", "pe", "troponin", "rv dysfunction", "complications"],
    fields: [chk("sbp", "SBP 90–100 mm Hg", 2), chk("trop", "Elevated cardiac troponin", 2), chk("rv", "RV dysfunction (echo or CT)", 2), chk("hr", "Heart rate ≥ 110", 1)],
    compute: tally([[2, "Stage I (low): complications about 4.2%, PE-related death about 3.1%.", "ok"], [4, "Stage II (intermediate): complications about 10.8%, death about 6.8%.", "warn"], [7, "Stage III (high): complications about 29.2%, death about 19.1%.", "danger"]]),
    reference: "Bova C et al. Eur Respir J 2014;44(3):694-703. Fernandez C et al. Chest 2015;148(1):211-218"
  },
  {
    id: "ribscore", number: 24, name: "RibScore", purpose: "Radiographic score for adverse pulmonary outcomes after rib fractures", kind: "score",
    keywords: ["ribscore", "rib fractures", "flail chest", "ssrf", "chest trauma", "pneumonia"],
    fields: [chk("six", "≥ 6 rib fractures"), chk("bil", "Bilateral rib fractures"), chk("flail", "Flail chest"), chk("disp", "≥ 3 severely (bicortically) displaced fractures"), chk("first", "First rib fracture"), chk("areas", "≥ 1 fracture in each of anterior, lateral and posterior areas")],
    compute: tally([[1, "≤ 1: may suit ward care or early discharge.", "ok"], [3, "2–3: inpatient care with multimodal analgesia and pulmonary hygiene.", "warn"], [6, "≥ 4: strongly associated with pulmonary complications; intensive monitoring, consider SSRF.", "danger"]]),
    reference: "Chapman BC et al. J Trauma Acute Care Surg 2016;80(1):95-101"
  },
  {
    id: "resp-ecmo", number: 25, name: "RESP (Respiratory ECMO Survival Prediction) Score", purpose: "Hospital survival on ECMO for severe acute respiratory failure", kind: "score",
    keywords: ["resp", "ecmo", "vv-ecmo", "respiratory failure", "ards", "survival"],
    fields: [sel("age", "Age", [["18–49", 0], ["50–59", -2], ["≥ 60", -3]]), chk("imm", "Immunocompromised", -2), sel("mv", "Mechanical ventilation before ECMO", [["< 48 h", 3], ["48 h – 7 days", 1], ["> 7 days", 0]]), sel("dx", "Acute respiratory diagnosis", [["Viral pneumonia", 3], ["Bacterial pneumonia", 3], ["Asthma", 11], ["Trauma and burn", 3], ["Aspiration pneumonitis", 5], ["Other acute respiratory diagnosis", 1], ["Non-respiratory or chronic respiratory", 0]]),
      chk("cns", "CNS dysfunction", -7), chk("inf", "Acute associated (non-pulmonary) infection", -3), chk("nmb", "Neuromuscular blockade before ECMO", 1), chk("no", "Nitric oxide before ECMO", -1), chk("bic", "Bicarbonate infusion before ECMO", -2), chk("ca", "Cardiac arrest before ECMO", -2), chk("co2", "PaCO₂ ≥ 75 mm Hg", -1), chk("pip", "Peak inspiratory pressure ≥ 42 cm H₂O", -1)],
    compute: points([[-6, "Class V: 18% in-hospital survival.", "danger"], [-2, "Class IV: 33% survival.", "danger"], [2, "Class III: 57% survival.", "warn"], [5, "Class II: 76% survival.", "info"], [99, "Class I: 92% survival.", "ok"]]),
    reference: "Schmidt M et al. Am J Respir Crit Care Med 2014;189(11):1374-1382"
  },
  {
    id: "thakar-arf", number: 27, name: "Acute Renal Failure after Cardiac Surgery (Thakar Score)", purpose: "Risk of acute kidney injury needing dialysis after cardiac surgery", kind: "score",
    keywords: ["thakar", "acute renal failure", "aki", "dialysis", "cardiac surgery", "cleveland clinic"],
    fields: [chk("f", "Female"), chk("chf", "Congestive heart failure"), chk("ef", "LVEF < 35%"), chk("iabp", "Preoperative IABP", 2), chk("copd", "COPD"), chk("dm", "Insulin-requiring diabetes"), chk("redo", "Previous cardiac surgery"), chk("em", "Emergency surgery", 2), sel("type", "Surgery type", [["CABG only", 0], ["Valve only", 1], ["CABG + valve", 2], ["Other cardiac surgery", 2]]), sel("cr", "Preoperative creatinine", [["< 1.2 mg/dL", 0], ["1.2 to < 2.1", 2], ["≥ 2.1", 5]])],
    compute: points([[2, "0–2: 0.4% risk of dialysis.", "ok"], [5, "3–5: 1.8%.", "info"], [8, "6–8: 7.8%.", "warn"], [17, "9–13: 21.5%.", "danger"]]),
    reference: "Thakar CV et al. J Am Soc Nephrol 2005;16(1):162-168"
  },
  {
    id: "euromacs-rhf", number: 31, name: "EUROMACS-RHF Score", purpose: "Risk of early right heart failure after LVAD implantation", kind: "score",
    keywords: ["euromacs", "rhf", "right heart failure", "lvad", "ventricular assist device"],
    fields: [chk("ra", "RA (CVP) / PCWP ratio > 0.54", 2), chk("hb", "Haemoglobin ≤ 10 g/dL"), chk("ino", "≥ 2 IV inotropes", 2.5), chk("im", "INTERMACS profile 1–3", 2), chk("rv", "Severe RV dysfunction on echo", 2)],
    compute: tally([[2, "0–2: low risk (about 11% early RHF).", "ok"], [4, "2.5–4: intermediate (about 28%).", "warn"], [9.5, "> 4: high risk (about 43%).", "danger"]]),
    reference: "Soliman OII et al. Circulation 2018;137(9):891-906"
  },
  {
    id: "itas2010", number: 32, name: "Indian Takayasu Clinical Activity Score (ITAS)", purpose: "Disease activity in Takayasu arteritis", kind: "score",
    keywords: ["itas2010", "itas", "takayasu", "arteritis", "vasculitis", "disease activity"],
    fields: [chk("mal", "Malaise or weight loss > 2 kg"), chk("my", "Myalgia/arthralgia/arthritis"), chk("ha", "Headache"), chk("abd", "Severe abdominal pain (bowel ischaemia)"), chk("ab", "Recent spontaneous abortion"), chk("sbp", "SBP > 140 mm Hg"), chk("dbp", "DBP > 90 mm Hg", 2), chk("str", "Stroke", 2), chk("sz", "Seizures (non-hypertensive)"), chk("syn", "Syncope"), chk("ver", "Vertigo/dizziness"), chk("bru", "Bruits", 2), chk("pi", "Pulse inequality", 2), chk("pl", "New loss of pulses", 2), chk("cl", "Claudication", 2), chk("car", "Carotidodynia", 2), chk("ai", "Aortic incompetence"), chk("mi", "MI/angina"), chk("cm", "Cardiomyopathy/cardiac failure")],
    compute: tally([[1, "< 2: inactive disease. Score only features new or worse in 3 months due to active vasculitis.", "ok"], [26, "≥ 2: active disease; consider intensifying immunosuppression, check adherence and mimics.", "danger"]]),
    reference: "Misra R et al. Rheumatology (Oxford) 2013;52(10):1795-1801"
  },
  reuse(radiology, "lent", "cts-lent", 34),
  {
    id: "murray-lung", number: 35, name: "Murray Score for Acute Lung Injury", purpose: "Severity of acute lung injury; used for ECMO referral", kind: "score",
    keywords: ["murray", "lung injury score", "ards", "ecmo referral", "cesar"],
    fields: [sel("cxr", "CXR quadrants with consolidation", steps(["0", "1", "2", "3", "4"])), sel("pf", "PaO₂/FiO₂ (mm Hg)", [["≥ 300", 0], ["225–299", 1], ["175–224", 2], ["100–174", 3], ["< 100", 4]]), sel("peep", "PEEP (cm H₂O)", [["Not ventilated", -1], ["≤ 5", 0], ["6–8", 1], ["9–11", 2], ["12–14", 3], ["≥ 15", 4]]), sel("comp", "Static compliance (mL/cm H₂O)", [["Not measured", -1], ["≥ 80", 0], ["60–79", 1], ["40–59", 2], ["20–39", 3], ["≤ 19", 4]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const parts = ["cxr", "pf", "peep", "comp"].map((k) => v.s(k)).filter((x) => x >= 0), s = r(parts.reduce((a, b) => a + b, 0) / parts.length, 2);
      return { value: `${s}`, detail: `${s === 0 ? "No lung injury." : s <= 2.5 ? "Mild to moderate lung injury." : "Severe lung injury (ARDS)."}${s >= 3 ? " ≥ 3.0: ECMO referral criterion (CESAR)." : ""} Average of ${parts.length} components.`, tone: s === 0 ? "ok" : s <= 2.5 ? "warn" : "danger" };
    },
    reference: "Murray JF et al. Am Rev Respir Dis 1988;138(3):720-723. Peek GJ et al. Lancet 2009;374:1351-1363"
  },
  reuse(neurosurgery, "nsurg-periop-anticoagulation", "cts-periop-anticoagulation", 36),
  reuse(neurosurgery, "pons", "cts-pons", 37),
  {
    id: "rapid-pleural", number: 39, name: "RAPID Score for Pleural Infection", purpose: "3-month mortality in pleural infection", kind: "score",
    keywords: ["rapid", "pleural infection", "empyema", "parapneumonic effusion", "mortality"],
    fields: [sel("urea", "Serum urea", [["< 5 mmol/L (BUN < 14 mg/dL)", 0], ["5–8 (BUN 14–23)", 1], ["> 8 (BUN > 23)", 2]]), sel("age", "Age", [["< 50", 0], ["50–70", 1], ["> 70", 2]]), sel("pur", "Pleural fluid", [["Purulent", 0], ["Non-purulent", 1]]), sel("inf", "Infection source", [["Community-acquired", 0], ["Hospital-acquired", 1]]), sel("alb", "Serum albumin", [["≥ 27 g/L", 0], ["< 27 g/L", 1]])],
    compute: points([[2, "0–2: low risk (about 1–3% 3-month mortality).", "ok"], [4, "3–4: medium risk (about 9–13%).", "warn"], [7, "5–7: high risk (about 31–48%); consider early surgical referral.", "danger"]]),
    reference: "Rahman NM et al. Chest 2014;145(4):848-855"
  },
  {
    id: "readmits", number: 40, name: "READMITS Score for Readmissions in Acute MI", purpose: "30-day readmission risk after acute myocardial infarction", kind: "score",
    keywords: ["readmits", "readmission", "acute mi", "myocardial infarction", "30-day"],
    fields: [chk("cr", "Creatinine > 2 mg/dL", 6), chk("bnp", "BNP ≥ 50 pg/mL or NT-proBNP ≥ 125 pg/mL", 8), num("age", "Age", "years"), chk("dm", "Diabetes mellitus", 4), chk("f", "Female", 2), chk("pci", "No timely PCI within 24 h"), chk("sbp", "Admission SBP < 100 mm Hg", 3)],
    compute: (v) => {
      const a = v.n("age");
      if (!ok(a)) return null;
      return band(v.total() + Math.floor(a / 10), [[13, "≤ 13: extremely low (about 2–3%).", "ok"], [15, "14–15: low (about 7–8%).", "ok"], [17, "16–17: moderate (about 9–11%).", "warn"], [19, "18–19: high (about 16–17%).", "danger"], [99, "≥ 20: extremely high (about 34–35%).", "danger"]]);
    },
    reference: "Nguyen OK et al. J Am Heart Assoc 2018;7(8):e008882"
  },
  {
    id: "save-ecmo", number: 44, name: "SAVE (Survival after Veno-Arterial ECMO) Score", purpose: "Survival to discharge after VA-ECMO for refractory cardiogenic shock", kind: "score",
    keywords: ["save", "va-ecmo", "ecmo", "cardiogenic shock", "survival"],
    fields: [sel("dx", "Diagnosis group", [["Other", 0], ["Myocarditis", 3], ["Refractory VT/VF", 2], ["Post heart or lung transplant", 3], ["Congenital heart disease", -3]]), sel("age", "Age", [["18–38", 7], ["39–52", 4], ["53–62", 3], ["≥ 63", 0]]), sel("wt", "Weight (kg)", [["≤ 65", 1], ["65–89", 2], ["≥ 90", 0]]), chk("liv", "Pre-ECMO liver failure", -3), chk("cns", "Pre-ECMO CNS dysfunction", -3), chk("ren", "Pre-ECMO renal failure", -3), chk("ckd", "Chronic renal failure", -6),
      sel("int", "Intubation before ECMO", [["≤ 10 h", 0], ["11–29 h", -2], ["≥ 30 h", -4]]), chk("pip", "Peak inspiratory pressure ≤ 20 cm H₂O", 3), chk("arr", "Pre-ECMO cardiac arrest", -2), chk("dbp", "Diastolic BP ≥ 40 mm Hg", 3), chk("pp", "Pulse pressure ≤ 20 mm Hg", -2), chk("hco3", "HCO₃ ≤ 15 mmol/L", -3)],
    compute: (v) => (v.allSelected() ? band(v.total() - 6, [[-10, "Class V: 18% survival to discharge.", "danger"], [-5, "Class IV: 30%.", "danger"], [0, "Class III: 42%.", "warn"], [5, "Class II: 58%.", "info"], [99, "Class I: 75%.", "ok"]]) : null),
    reference: "Schmidt M et al. Eur Heart J 2015;36(33):2246-2256"
  },
  {
    id: "scarf", number: 46, name: "Sequential Clinical Assessment of Respiratory Function (SCARF) Score", purpose: "Daily bedside risk of respiratory complications in rib fractures", kind: "score",
    keywords: ["scarf", "rib fractures", "incentive spirometry", "respiratory complications", "chest trauma"],
    fields: [chk("is", "Incentive spirometry < 50% predicted"), chk("rr", "Respiratory rate > 20"), chk("pain", "Pain score ≥ 5 / 10"), chk("cough", "Inadequate cough")],
    compute: tally([[0, "Low risk.", "ok"], [2, "Intermediate risk; reassess daily (a rising score signals rising risk).", "warn"], [4, "High risk: escalate care (ICU, regional analgesia, consider SSRF).", "danger"]]),
    reference: "Hardin KS et al. J Trauma Acute Care Surg 2019"
  },
  reuse(tools, "flacc", "cts-flacc", 49)
] as Omit<Tool, "specialty">[]);

/** HFA-ICOS factor weights: medium points 1–2, HIGH = 100, VERY HIGH = 1000 (summed, then decoded). */
const VH = 1000, HI = 100;
const ICOS_TEXT = ["Low risk: standard cardiac surveillance.", "Medium risk: closer monitoring, manage CV risk factors, consider cardio-oncology referral.", "High risk: discuss risk–benefit, closer cardiac monitoring, cardio-oncology referral before treatment.", "Very high risk: discuss risk–benefit, closer cardiac monitoring, cardio-oncology referral before treatment."];
const icosLvef = (lo: number) => sel("lvef", "Baseline LVEF", [[`≥ ${lo}%`, 0], ["50–54%", 2], ["< 50%", HI]]);
const icosQtc = sel("qtc", "QTc", [["< 450 ms (men) / < 460 ms (women)", 0], ["450/460 to < 480 ms", 2], ["≥ 480 ms", HI]]);
const icos = (id: string, number: number, drug: string, purpose: string, kw: string[], fields: Field[]): Omit<Tool, "specialty"> => ({
  id, number, name: `HFA-ICOS Baseline Cardio-Oncology Risk Assessment for ${drug}`, purpose, kind: "score",
  keywords: ["hfa-icos", "cardio-oncology", "cardiotoxicity", "baseline risk", ...kw], fields,
  compute: (v) => {
    const t = v.total(), vh = t >= VH, hi = t % VH >= HI, med = t % HI;
    const lvl = vh ? 3 : hi || med >= 5 ? 2 : med >= 2 ? 1 : 0;
    return { value: ["Low", "Medium", "High", "Very high"][lvl] + " risk", detail: `${ICOS_TEXT[lvl]} Medium-factor points: ${med}.`, tone: (["ok", "warn", "danger", "danger"] as Tone[])[lvl] };
  },
  reference: "Lyon AR et al. Eur J Heart Fail 2020;22(11):1945-1960. Lyon AR et al. Eur Heart J 2022;43:4229-4361"
});
const ICOS_RISK = (age: [string, number][], htn = 1) => [sel("age", "Age", age), chk("htn", "Hypertension", htn), chk("dm", "Diabetes mellitus"), chk("ckd", "CKD (eGFR < 60)")];
const ICOS_LIFE = [chk("smk", "Current smoker or significant smoking history"), chk("obese", "Obesity (BMI > 30)")];
const crpAlb = [num("crp", "CRP", "mg/L"), num("alb", "Albumin", "g/dL")];

/** Radiation oncology tools; shared tools are reused under a ro- prefix. */
const radiationOncology: Omit<Tool, "specialty">[] = ([
  reuse(rehab, "cockcroft-gault", "ro-cockcroft-gault", 1),
  reuse(tools, "bmi-bsa", "ro-bmi-bsa", 2),
  reuse(radiology, "radiation-bed", "ro-radiation-bed", 4),
  reuse(palliative, "ecog-ps", "ro-ecog-ps", 5),
  reuse(palliative, "karnofsky", "ro-karnofsky", 6),
  reuse(urology, "renal-nephrometry", "ro-renal-nephrometry", 7),
  {
    id: "khorana", number: 8, name: "Khorana Risk Score for Venous Thromboembolism in Cancer Patients", purpose: "VTE risk in ambulatory patients starting chemotherapy", kind: "score",
    keywords: ["khorana", "vte", "cancer", "chemotherapy", "thromboprophylaxis", "cancer-associated thrombosis"],
    fields: [sel("site", "Cancer site", [["Other / low risk (breast, colorectal, head and neck…)", 0], ["High risk (lung, lymphoma, gynaecologic, bladder, testicular)", 1], ["Very high risk (stomach, pancreas)", 2]]), chk("plt", "Pre-chemotherapy platelets ≥ 350 × 10⁹/L"), chk("hb", "Hb < 10 g/dL or using an ESA"), chk("wbc", "Pre-chemotherapy WBC > 11 × 10⁹/L"), chk("bmi", "BMI ≥ 35")],
    compute: points([[0, "Low risk: 0.3–0.8% symptomatic VTE over about 2.5 months.", "ok"], [1, "Intermediate risk: 1.8–2.0%.", "warn"], [2, "Intermediate risk: 1.8–2.0%. ASCO/ASH: score ≥ 2 supports offering thromboprophylaxis (apixaban, rivaroxaban or LMWH) if no contraindication.", "warn"], [6, "High risk: 6.7–7.1%. Offer thromboprophylaxis if no contraindication.", "danger"]]),
    reference: "Khorana AA et al. Blood 2008;111(10):4902-4907. Key NS et al. J Clin Oncol 2020;38(5):496-520"
  },
  reuse(rehab, "sins", "ro-sins", 9),
  {
    id: "g8-geriatric", number: 10, name: "G8 Geriatric Screening Tool", purpose: "Screens older cancer patients for who needs a full geriatric assessment", kind: "score",
    keywords: ["g8", "geriatric screening", "geriatric oncology", "comprehensive geriatric assessment", "cga", "older adults"],
    fields: [sel("food", "Food intake decline (past 3 months)", [["Severe decrease", 0], ["Moderate decrease", 1], ["No decrease", 2]]), sel("wl", "Weight loss (past 3 months)", [["> 3 kg", 0], ["Does not know", 1], ["1–3 kg", 2], ["No weight loss", 3]]), sel("mob", "Mobility", [["Bed or chair bound", 0], ["Out of bed/chair but does not go out", 1], ["Goes out", 2]]), sel("neuro", "Neuropsychological problems", [["Severe dementia or depression", 0], ["Mild dementia or depression", 1], ["None", 2]]), sel("bmi", "BMI", [["< 19", 0], ["19 to < 21", 1], ["21 to < 23", 2], ["≥ 23", 3]]), sel("rx", "Takes > 3 prescription drugs per day", [["Yes", 0], ["No", 1]]), sel("self", "Self-rated health vs peers", [["Not as good", 0], ["Does not know", 0.5], ["As good", 1], ["Better", 2]]), sel("age", "Age", [["> 85", 0], ["80–85", 1], ["< 80", 2]])],
    compute: points([[14, "≤ 14: abnormal; likely to benefit from a comprehensive geriatric assessment.", "warn"], [17, "> 14: normal screen.", "ok"]]),
    reference: "Bellera CA et al. Ann Oncol 2012;23(8):2166-2172. Soubeyran P et al. PLoS One 2014;9(12):e115060"
  },
  reuse(obgyn, "rmi-ovarian", "ro-rmi-ovarian", 11),
  reuse(toxicology, "carg-tt", "ro-carg-tt", 12),
  icos("hfa-icos-her2", 13, "HER2-Targeted Therapies", "Baseline cardiotoxicity risk before HER2-targeted therapy", ["her2", "trastuzumab"], [
    chk("hf", "Heart failure or cardiomyopathy", VH), chk("mi", "MI or CABG", HI), chk("ang", "Stable angina", HI), chk("vhd", "Severe valvular heart disease", HI), icosLvef(55), chk("arr", "Arrhythmia (AF, flutter, VT or VF)", 2),
    chk("trop", "Elevated baseline troponin", 2), chk("bnp", "Elevated baseline BNP / NT-proBNP", 2), ...ICOS_RISK([["< 65", 0], ["65–79", 2], ["≥ 80", HI]]),
    sel("anth", "Current anthracycline", [["None", 0], ["Given before HER2 therapy", 1], ["Concurrent with trastuzumab", HI]]), chk("tox", "Prior trastuzumab cardiotoxicity", VH), chk("pa", "Prior (remote) anthracycline exposure", 2), chk("rt", "Prior RT to left chest or mediastinum", 2), ...ICOS_LIFE]),
  reuse(orthopedics, "mirels", "ro-mirels", 14),
  reuse(palliative, "esas-r", "ro-esas-r", 15),
  icos("hfa-icos-anthracycline", 16, "Anthracycline Chemotherapy", "Baseline cardiotoxicity risk before anthracycline chemotherapy", ["anthracycline", "doxorubicin"], [
    chk("hf", "Heart failure or cardiomyopathy", VH), chk("vhd", "Severe valvular heart disease", HI), chk("mi", "MI or coronary revascularisation (PCI/CABG)", HI), chk("ang", "Stable angina", HI), icosLvef(55),
    chk("trop", "Elevated baseline troponin"), chk("bnp", "Elevated baseline BNP / NT-proBNP"), ...ICOS_RISK([["< 65", 0], ["65–79", 2], ["≥ 80", HI]]),
    chk("pa", "Previous anthracycline exposure", HI), chk("rt", "Prior RT to left chest or mediastinum", HI), chk("chemo", "Previous non-anthracycline chemotherapy"), ...ICOS_LIFE]),
  reuse(toxicology, "crash", "ro-crash", 17),
  {
    id: "mm-diagnostic", number: 18, name: "Multiple Myeloma Diagnostic Criteria", purpose: "IMWG diagnosis of multiple myeloma", kind: "score",
    keywords: ["multiple myeloma", "imwg", "crab", "slim", "plasma cell", "diagnostic criteria"],
    fields: [chk("a", "Clonal bone marrow plasma cells ≥ 10%", 0), chk("b", "Biopsy-proven bony or extramedullary plasmacytoma", 0), chk("ca", "C: hypercalcaemia (> 1 mg/dL above ULN or > 11 mg/dL)", 0), chk("r", "R: CrCl < 40 mL/min or creatinine > 2 mg/dL", 0), chk("an", "A: Hb > 2 g/dL below LLN or < 10 g/dL", 0), chk("bone", "B: ≥ 1 osteolytic lesion on X-ray, CT or PET-CT", 0), chk("s60", "Clonal marrow plasma cells ≥ 60%", 0), chk("flc", "Involved:uninvolved FLC ratio ≥ 100", 0), chk("mri", "> 1 focal lesion (≥ 5 mm) on MRI", 0)],
    compute: (v) => {
      const clone = v.c("a") || v.c("b"), mde = ["ca", "r", "an", "bone", "s60", "flc", "mri"].some((k) => v.c(k));
      return clone && mde ? { value: "Meets IMWG criteria", detail: "Clonal plasma cell criterion plus a myeloma-defining event.", tone: "danger" } : { value: "Does not meet criteria", detail: clone ? "Clonal criterion without a myeloma-defining event: consider smoldering myeloma or MGUS." : "No clonal plasma cell criterion.", tone: clone ? "warn" : "ok" };
    },
    reference: "Rajkumar SV et al. Lancet Oncol 2014;15(12):e538-e548"
  },
  {
    id: "crs-grading", number: 19, name: "Cytokine Release Syndrome (CRS) Grading", purpose: "Grades CRS after CAR-T or other immunotherapy (Lee)", kind: "score",
    keywords: ["crs", "cytokine release syndrome", "car-t", "tocilizumab", "immunotherapy", "lee"],
    fields: [sel("g", "Toxicity", [["Grade 1: not life-threatening, symptomatic treatment only", 1], ["Grade 2: O₂ < 40%, fluid- or low-dose pressor-responsive hypotension, or grade 2 organ toxicity", 2], ["Grade 3: O₂ ≥ 40%, high-dose or multiple pressors, grade 3 organ toxicity or grade 4 transaminitis", 3], ["Grade 4: ventilator, or grade 4 organ toxicity", 4], ["Grade 5: death", 5]]), chk("com", "Extensive comorbidity or older age (grade 2)", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const g = v.s("g"), toci = g >= 3 && g <= 4 || (g === 2 && v.c("com"));
      return { value: `Grade ${g}`, detail: g === 5 ? "Not applicable." : `${toci ? "Vigilant supportive care + tocilizumab ± corticosteroids." : g === 1 ? "Vigilant supportive care; assess for infection; treat fever / neutropenia; fluids; antipyretics." : "Vigilant supportive care; monitor cardiac and organ function."} Always look for infection and TLS; ASTCT 2019 grading is now more widely used.`, tone: g === 1 ? "warn" : "danger" };
    },
    reference: "Lee DW et al. Blood 2014;124(2):188-195"
  },
  reuse(urology, "prostate-cancer-roach", "ro-prostate-cancer-roach", 20),
  {
    id: "mm-response", number: 21, name: "Multiple Myeloma Response Criteria", purpose: "IMWG uniform response category in myeloma", kind: "score",
    keywords: ["multiple myeloma", "imwg", "response criteria", "complete response", "vgpr", "progressive disease"],
    fields: [chk("pd", "Progressive disease: ≥ 25% rise in M-protein / FLC / marrow, new or growing lesions, or hypercalcaemia", 0), chk("cr", "CR: negative serum and urine immunofixation, no plasmacytomas, < 5% marrow plasma cells", 0), chk("scr", "Plus normal FLC ratio and no clonal marrow cells (sCR)", 0), chk("vgpr", "VGPR: M-protein by immunofixation only, or ≥ 90% serum reduction with urine < 100 mg/24 h", 0), chk("pr", "PR: ≥ 50% serum M reduction and urine ≥ 90% or < 200 mg/24 h", 0)],
    compute: (v) => {
      const [val, d, t]: [string, string, Tone] = v.c("pd") ? ["Progressive disease (PD)", "", "danger"] : v.c("cr") && v.c("scr") ? ["Stringent complete response (sCR)", "", "ok"] : v.c("cr") ? ["Complete response (CR)", "", "ok"] : v.c("vgpr") ? ["Very good partial response (VGPR)", "", "ok"] : v.c("pr") ? ["Partial response (PR)", "", "info"] : ["Stable disease (SD)", "", "warn"];
      return { value: val, detail: `${d}Confirm on 2 consecutive assessments before changing therapy. 2016 MRD categories are not included.`, tone: t };
    },
    reference: "Durie BGM et al. Leukemia 2006;20(9):1467-1473"
  },
  reuse(tools, "lansky", "ro-lansky", 22),
  reuse(palliative, "malt-ipi", "ro-malt-ipi", 23),
  icos("hfa-icos-vegf", 25, "VEGF Inhibitors", "Baseline cardiotoxicity risk before VEGF inhibitor therapy", ["vegf", "vegf inhibitor", "tki"], [
    chk("hf", "Heart failure or cardiomyopathy", VH), chk("avd", "Arterial vascular disease (IHD, PCI, CABG, angina, TIA, stroke, PVD)", VH), chk("vte", "Venous thrombosis (DVT or PE)", HI), icosLvef(55), icosQtc, chk("arr", "Arrhythmia (AF, flutter, VT or VF)", 2),
    chk("trop", "Elevated baseline troponin"), chk("bnp", "Elevated baseline BNP / NT-proBNP"), ...ICOS_RISK([["< 65", 0], ["65–74", 1], ["≥ 75", HI]], HI), chk("lip", "Hyperlipidaemia (non-HDL > 3.8 mmol/L)"), chk("prot", "Proteinuria"),
    chk("pa", "Prior anthracycline exposure", HI), chk("rt", "Prior RT to left chest or mediastinum"), ...ICOS_LIFE]),
  {
    id: "mgps", number: 26, name: "Modified Glasgow Prognostic Score (mGPS) for Cancer Outcomes", purpose: "Inflammation-based cancer prognosis from CRP and albumin", kind: "calculator",
    keywords: ["mgps", "modified glasgow prognostic score", "crp", "albumin", "cancer prognosis", "inflammation"], fields: crpAlb,
    compute: (v) => {
      const c = v.n("crp"), a = v.n("alb");
      if (!Number.isFinite(c) || c < 0 || !ok(a)) return null;
      const s = c <= 10 ? 0 : a >= 3.5 ? 1 : 2;
      return { value: `mGPS ${s}`, detail: `${["Best", "Intermediate", "Worst"][s]} prognosis. Examples: gastric cancer 5-year OS 74.6 / 61.4 / 34.6% for 0 / 1 / 2; renal cancer 1-year RFS 90.9 / 61.1 / 10.1%.`, tone: (["ok", "warn", "danger"] as Tone[])[s] };
    },
    reference: "Proctor MJ et al. Br J Cancer 2011;104(4):726-734"
  },
  guide("nsclc-adjuvant", 27, "Adjuvant Systemic Therapy and Adjuvant Radiation Therapy for Stages I-IIIA Completely Resected Non-small Cell Lung Cancers", "Adjuvant chemo and RT by stage after complete NSCLC resection", ["nsclc", "adjuvant chemotherapy", "port", "lung cancer", "resected", "asco"], [
    "Stage IA: adjuvant chemotherapy not recommended (strong).",
    "Stage IB: cisplatin-based chemotherapy not routine; refer to medical oncology to weigh tumour ≥ 4 cm, visceral pleural invasion, vascular invasion, wedge resection, Nx, high grade.",
    "Stages IIA, IIB, IIIA: adjuvant cisplatin-based chemotherapy recommended (strong, high quality).",
    "PORT: not recommended for IA–IIB (strong). IIIA-N2: not routine; refer to radiation oncology for individual risk–benefit.",
    "Predates adjuvant osimertinib (EGFR+), atezolizumab / pembrolizumab and peri-operative immunotherapy; newer agents may apply."
  ], "Kris MG et al. J Clin Oncol 2017;35(25):2960-2974"),
  guide("brain-mets-aed-steroids", 29, "Anticonvulsant Prophylaxis and Steroid Use in Adults With Metastatic Brain Tumors", "CNS guideline (ASCO/SNO endorsed)", ["brain metastases", "anticonvulsant", "antiseizure", "dexamethasone", "steroids", "asco", "sno"], [
    "Seizure-free, no resection: prophylactic antiseizure drugs not recommended.",
    "Seizure-free after craniotomy: routine post-craniotomy antiseizure drugs not recommended; if started peri-operatively, stop within about 1 week.",
    "Has had a seizure: treat as epilepsy (antiseizure medication indicated).",
    "Asymptomatic, no mass effect: insufficient evidence to recommend steroids.",
    "Mild symptoms from mass effect: dexamethasone 4–8 mg/day for temporary relief. Moderate–severe symptoms or raised ICP: consider ≥ 16 mg/day in divided doses.",
    "Use the minimum effective dose (often ≤ 4 mg/day); avoid night-time doses; taper as quickly as tolerated."
  ], "Ryken TC et al. J Neurooncol 2019;143(3):455-465. Vogelbaum MA et al. J Clin Oncol 2022;40(5):492-516"),
  reuse(radiology, "brain-met-velocity", "ro-brain-met-velocity", 30),
  guide("la-nsclc-rt", 31, "Definitive and Adjuvant Radiotherapy in Locally Advanced Non-Small Cell Lung Cancer (LA NSCLC)", "RT role, timing and dose in stage III NSCLC", ["la nsclc", "stage iii nsclc", "chemoradiotherapy", "port", "lung cancer", "astro"], [
    "Unresectable, fit: concurrent chemoradiotherapy (strong, high); 60 Gy in 2 Gy daily fractions over 6 weeks, no benefit above 60 Gy; cisplatin/etoposide or carboplatin/paclitaxel.",
    "Not fit for concurrent but fit for chemotherapy: sequential chemotherapy then radical RT. Not fit for combined therapy: radical RT alone.",
    "Induction chemotherapy not routine; consolidation chemotherapy often given if full systemic doses were not delivered. Durvalumab consolidation (PACIFIC) postdates this guideline.",
    "Resected R0: PORT not recommended for N0–1; for N2, PORT may improve local control without OS benefit — individualise.",
    "Trimodality: no level I evidence; if chosen, plan lobectomy rather than pneumonectomy."
  ], "Bezjak A et al. J Clin Oncol 2015;33(18):2100-2105. Rodrigues G et al. Pract Radiat Oncol 2015;5(3):141-148"),
  {
    id: "colon-oxaliplatin-duration", number: 32, name: "Duration of Oxaliplatin-Containing Adjuvant Therapy for Stage III Colon Cancer", purpose: "3 vs 6 months of adjuvant oxaliplatin chemotherapy", kind: "score",
    keywords: ["colon cancer", "stage iii", "oxaliplatin", "capox", "folfox", "idea", "adjuvant"],
    fields: [sel("t", "T stage", [["T1", 1], ["T2", 2], ["T3", 3], ["T4", 4]]), sel("n", "N stage", [["N1", 1], ["N2", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const high = v.s("t") === 4 || v.s("n") === 2;
      return high ? { value: "High risk: 6 months", detail: "T4 or N2: offer 6 months of oxaliplatin-containing adjuvant chemotherapy. Shared decision-making always.", tone: "danger" } : { value: "Low risk: 3 or 6 months", detail: "T1–3 N1: 3 or 6 months after discussing benefits and harms (IDEA: 3 months CAPOX non-inferior, much less neuropathy).", tone: "ok" };
    },
    reference: "Lieu C et al. J Clin Oncol 2019;37(16):1436-1447"
  },
  {
    id: "duval-cibmtr", number: 33, name: "Duval/CIBMTR Score for Acute Myelogenous Leukemia (AML) Survival", purpose: "Survival after allogeneic HSCT for AML with active disease", kind: "score",
    keywords: ["duval", "cibmtr", "aml", "hsct", "allogeneic transplant", "relapse", "induction failure"],
    fields: [sel("dg", "Disease group", [["Primary induction failure or first CR > 6 months", 0], ["First CR < 6 months", 1]]), sel("cyto", "Cytogenetics before HSCT", [["Good or intermediate", 0], ["Poor", 1]]), sel("hla", "HLA match", [["HLA-identical sibling or well/partially matched unrelated", 0], ["Mismatched unrelated", 1], ["Related donor other than HLA-identical sibling", 2]]), sel("bl", "Circulating blasts at transplant", [["Absent", 0], ["Present", 1]]), sel("kps", "Karnofsky / Lansky", [["90–100", 0], ["< 90", 1]])],
    compute: points([[0, "3-year OS 42%.", "ok"], [1, "3-year OS 28%.", "warn"], [2, "3-year OS 15%.", "danger"], [6, "≥ 3: 3-year OS 6%.", "danger"]]),
    reference: "Duval M et al. J Clin Oncol 2010;28(23):3730-3738"
  },
  reuse(radiology, "figo-ovarian", "ro-figo-ovarian", 34),
  reuse(urology, "fuhrman-grade", "ro-fuhrman-grade", 35),
  {
    id: "gps", number: 36, name: "Glasgow Prognostic Score (GPS) for Cancer Outcomes", purpose: "Inflammation-based cancer prognosis (original GPS)", kind: "calculator",
    keywords: ["gps", "glasgow prognostic score", "crp", "albumin", "cancer prognosis"], fields: crpAlb,
    compute: (v) => {
      const c = v.n("crp"), a = v.n("alb");
      if (!Number.isFinite(c) || c < 0 || !ok(a)) return null;
      const s = (c > 10 ? 1 : 0) + (a < 3.5 ? 1 : 0);
      return { value: `GPS ${s}`, detail: `0 best, 2 worst prognosis; survival depends on cancer type and stage. Unlike mGPS, low albumin alone scores 1.`, tone: (["ok", "warn", "danger"] as Tone[])[s] };
    },
    reference: "Forrest LM et al. Br J Cancer 2003;89(6):1028-1030"
  },
  icos("hfa-icos-raf-mek", 37, "Combination Rapidly Accelerated Fibrosarcoma (RAF) and Mitogen-Activated Extracellular Signal-Regulated Kinase (MEK) Inhibitors", "Baseline cardiotoxicity risk before RAF + MEK inhibitors", ["raf", "mek", "braf", "melanoma"], [
    chk("hf", "Heart failure or cardiomyopathy (incl. LVEF < 50%)", VH), chk("mi", "MI or CABG", HI), chk("ang", "Stable angina", HI), chk("vhd", "Severe valvular heart disease", HI), chk("lvef", "Borderline LVEF 50–54%", 2), chk("arr", "Arrhythmia (AF, flutter, VT or VF)"),
    chk("trop", "Elevated baseline troponin", 2), chk("bnp", "Elevated baseline BNP / NT-proBNP", 2), chk("age", "Age ≥ 65"), chk("htn", "Hypertension", 2), chk("dm", "Diabetes mellitus"), chk("ckd", "CKD (eGFR < 60)"),
    chk("pa", "Prior anthracycline exposure", HI), chk("rt", "Prior RT to left chest or mediastinum", 2), ...ICOS_LIFE]),
  icos("hfa-icos-cml", 38, "Multi-Targeted Kinase Inhibitors for Chronic Myeloid Leukemia (CML)", "Baseline CV risk before BCR-ABL TKIs (e.g. nilotinib, ponatinib, dasatinib)", ["cml", "bcr-abl", "nilotinib", "ponatinib", "dasatinib"], [
    chk("avd", "Arterial vascular disease (IHD, PCI, CABG, angina, TIA, stroke, PVD)", VH), chk("ath", "Arterial thrombosis with a TKI", VH), chk("hf", "Heart failure or LV systolic dysfunction", HI), chk("lvsd", "BCR-ABL TKI-mediated LVSD", HI), chk("abi", "Abnormal ankle-brachial index (≤ 0.9)", HI), chk("pah", "Pulmonary arterial hypertension (PASP ≥ 35 mm Hg)", HI), chk("lvef", "Baseline LVEF < 50%", HI), chk("vte", "Venous thromboembolism", 2), chk("arr", "Arrhythmia (AF, flutter, VT or VF)", 2), icosQtc,
    sel("age", "Age", [["< 60", 0], ["60–64", 1], ["65–74", 2], ["≥ 75", HI]]), chk("cvd", "10-year CVD risk > 20%", HI), chk("htn", "Hypertension", 2), chk("dm", "Diabetes mellitus"), chk("lip", "Hyperlipidaemia (non-HDL > 3.8 mmol/L)"), chk("ckd", "CKD (eGFR < 60)"), chk("fh", "Family history of thrombophilia"),
    chk("smk", "Current smoker or significant smoking history", HI), chk("obese", "Obesity (BMI > 30)")]),
  icos("hfa-icos-myeloma", 39, "Multiple Myeloma Therapies", "Baseline CV risk before proteasome inhibitors / immunomodulatory drugs", ["multiple myeloma", "proteasome inhibitor", "carfilzomib", "imid", "lenalidomide"], [
    chk("hf", "Heart failure or cardiomyopathy", VH), chk("pi", "Prior proteasome inhibitor cardiotoxicity", VH), chk("vte", "Venous thrombosis (DVT or PE)", VH), chk("amy", "Cardiac amyloidosis", VH), chk("avd", "Arterial vascular disease (IHD, PCI, CABG, angina, TIA, stroke, PVD)", VH), chk("imid", "Prior IMiD CV toxicity", HI), icosLvef(55), chk("arr", "Arrhythmia (AF, flutter, VT or VF)", 2), chk("lvh", "LV hypertrophy (wall > 1.2 cm)"),
    chk("trop", "Elevated baseline troponin", 2), chk("bnp", "Elevated baseline BNP / NT-proBNP", HI), ...ICOS_RISK([["< 65", 0], ["65–74", 1], ["≥ 75", HI]]), chk("lip", "Hyperlipidaemia (non-HDL > 3.8 mmol/L)"), chk("fh", "Family history of thrombophilia"),
    chk("pa", "Prior anthracycline exposure", HI), chk("rt", "Prior thoracic spine radiotherapy"), chk("dex", "High-dose dexamethasone > 160 mg/month"), ...ICOS_LIFE]),
  guide("acute-leukemia-workup", 40, "Initial Diagnostic Work-Up of Acute Leukemia", "CAP/ASH acute leukemia work-up", ["acute leukemia", "aml", "all", "apl", "work-up", "cap", "ash"], [
    "All: CBC with differential, smear review, bone marrow aspirate ± trephine biopsy, flow cytometry, conventional karyotype; integrated morphology–immunophenotype–genetics report.",
    "Suspected APL (or DIC / bleeding): urgent PT, aPTT, fibrinogen, D-dimer and rapid PML::RARA (FISH/PCR); start ATRA without waiting.",
    "AML: FLT3 (ITD/TKD), NPM1, CEBPA, IDH1/2, KIT (core-binding-factor AML), RUNX1::RUNX1T1, CBFB::MYH11, KMT2A; consider a myeloid NGS panel.",
    "B-ALL: BCR::ABL1, KMT2A, ETV6::RUNX1, hyper/hypodiploidy, iAMP21; consider Ph-like testing; baseline MRD. T-ALL: ETP phenotype by flow; baseline MRD.",
    "ALL with CNS risk: CSF cytospin at diagnosis. MPAL: lineage markers (MPO, CD19/CD79a/CD22, cCD3) per WHO.",
    "Transplant candidate: early HLA typing."
  ], "Arber DA et al. Arch Pathol Lab Med 2017;141:1342-1393"),
  reuse(urology, "small-renal-masses", "ro-small-renal-masses", 41),
  guide("neck-oral-oropharynx", 42, "Management of the Neck in Squamous Cell Carcinoma of the Oral Cavity and Oropharynx", "Neck dissection, adjuvant RT and chemoRT for oral cavity / oropharynx SCC", ["neck dissection", "oral cavity", "oropharynx", "head and neck cancer", "scc", "asco"], [
    "Oral cavity cN0, cT2–T4: ipsilateral elective neck dissection (levels Ia, Ib, II, III; ≥ 18 nodes). cT1: elective dissection, or close ultrasound surveillance in selected patients.",
    "Oral cavity cN+: selective neck dissection levels Ia–IV (+ V if multistation). Contralateral neck for oral tongue / FOM T3/4 or near midline: dissect or irradiate.",
    "Adjuvant neck RT: not for pN0 or single node without ENE after high-quality dissection (unless PNI, LVSI or T3/4); give for pN2–3 or a single node without high-quality dissection. ENE: chemoRT with cisplatin 100 mg/m² q3w.",
    "Oropharynx surgery: lateralised — ipsilateral levels II–IV; midline tongue base / palate / posterior wall — bilateral unless bilateral RT planned. Unequivocal soft-tissue ENE, carotid or cranial nerve involvement: non-surgical treatment.",
    "After RT/chemoRT, PET-CT at ≥ 12 weeks: intense nodal uptake → neck dissection; no uptake and no enlarged nodes → none; equivocal → serial imaging.",
    "Non-dissected cN0 neck when surgery not feasible: elective RT 50–56 Gy in 25–30 fractions."
  ], "Koyfman SA et al. J Clin Oncol 2019;37(20):1753-1774"),
  reuse(urology, "aua-localized-prostate", "ro-aua-localized-prostate", 43),
  reuse(urology, "aua-mibc", "ro-aua-mibc", 44),
  reuse(urology, "eau-mibc-metastatic", "ro-eau-mibc-metastatic", 45),
  reuse(obgyn, "sgo-neoadjuvant-ovarian", "ro-sgo-neoadjuvant-ovarian", 46),
  reuse(neurosurgery, "breast-ca-brain-mets", "ro-breast-ca-brain-mets", 47),
  reuse(obgyn, "astro-endometrial", "ro-astro-endometrial", 48),
  guide("pancreatic-curable", 49, "Potentially Curable Pancreatic Adenocarcinoma", "Work-up, surgery, neoadjuvant and adjuvant therapy for localised pancreatic cancer", ["pancreatic cancer", "pancreatic adenocarcinoma", "neoadjuvant", "mfolfirinox", "whipple", "asco"], [
    "Work-up: pancreatic-protocol multiphase CT (or MRI) ± EUS / laparoscopy, chest imaging, CA 19-9, PS and comorbidity, goals of care, MDT, trial information.",
    "Upfront resection if all: no metastasis, fit for major surgery, no tumour–vessel interface, CA 19-9 consistent with curable disease (preoperative therapy is an alternative).",
    "Preoperative therapy if any: equivocal extrapancreatic disease, reversible unfitness, tumour–vessel interface not meeting resection criteria, CA 19-9 suggesting dissemination. Restage afterwards.",
    "Adjuvant (no preoperative therapy): 6 months, mFOLFIRINOX preferred; alternatives gemcitabine + capecitabine, gemcitabine, or 5-FU/folinic acid. Chemoradiation may be offered for R1 and/or node-positive disease after 4–6 months of chemotherapy.",
    "After preoperative therapy: total 6 months of therapy. Early supportive and palliative care; follow-up every 3–6 months."
  ], "Khorana AA et al. J Clin Oncol 2016;34(21):2541-2556; 2019;37(23):2082-2088"),
  {
    id: "prognostic-index-crp-wbc", number: 50, name: "Prognostic Index for Cancer Outcomes", purpose: "Inflammation-based cancer prognosis from CRP and WBC", kind: "calculator",
    keywords: ["prognostic index", "crp", "wbc", "cancer prognosis", "inflammation"],
    fields: [num("crp", "CRP", "mg/L"), num("wbc", "WBC", "×10⁹/L")],
    compute: (v) => {
      const c = v.n("crp"), w = v.n("wbc");
      if (!Number.isFinite(c) || c < 0 || !ok(w)) return null;
      const s = (c > 10 ? 1 : 0) + (w > 11 ? 1 : 0);
      return { value: `PI ${s}`, detail: "0 best, 2 worst prognosis; absolute survival varies by cancer type and stage.", tone: (["ok", "warn", "danger"] as Tone[])[s] };
    },
    reference: "Kasymjanova G et al. Curr Oncol 2010;17(4):52-58. Proctor MJ et al. Eur J Cancer 2011;47(17):2633-2641"
  },
  reuse(neurosurgery, "gbm-radiation", "ro-gbm-radiation", 51),
  guide("myeloma-bone-agents", 53, "Role of Bone-modifying Agents in Multiple Myeloma", "Bisphosphonate / denosumab use, dosing and monitoring in myeloma", ["multiple myeloma", "bisphosphonate", "zoledronic acid", "pamidronate", "denosumab", "asco"], [
    "Active myeloma with lytic disease or compression fracture: pamidronate 90 mg IV over ≥ 2 h or zoledronic acid 4 mg IV over ≥ 15 min every 3–4 weeks; denosumab is an alternative. Osteopenia without lytic lesions: IV bisphosphonate supported.",
    "Smoldering myeloma or solitary plasmacytoma: do not start. MGUS: only if osteoporosis.",
    "Renal dosing of zoledronic acid: CrCl 60–50 → 3.5 mg, 49–40 → 3.3 mg, 39–30 → 3.0 mg; not recommended < 30. Severe impairment: pamidronate 90 mg over 4–6 h; denosumab may be preferred.",
    "Duration up to 2 years; consider every-3-month dosing in responsive/stable disease; restart at relapse. Do not stop denosumab abruptly.",
    "Monitor creatinine before each dose, calcium and vitamin D, urine albumin every 3–6 months (> 500 mg/24 h → stop). Dental exam before starting; avoid invasive dental work (osteonecrosis of the jaw)."
  ], "Anderson K et al. J Clin Oncol 2018;36(8):812-818"),
  guide("sbrt-early-nsclc", 55, "Stereotactic Body Radiotherapy (SBRT) for Early-Stage Non-small Cell Lung Cancer (NSCLC)", "When and how to use SBRT for stage I NSCLC", ["sbrt", "sabr", "stereotactic", "early-stage nsclc", "stage i lung cancer", "astro"], [
    "All stage I: thoracic surgery evaluation (MDT). Standard operative risk: SBRT not recommended outside trials. High operative risk: discuss SBRT vs sublobar resection.",
    "Medically inoperable central tumour: avoid 3-fraction regimens; use 4–5 fractions; PET-CT + invasive mediastinal staging. Ultracentral: consider 6–15 fractions or conventional RT.",
    "Tumour > 5 cm: SBRT in selected cases with invasive nodal staging. No biopsy: biopsy whenever possible; SBRT acceptable after MDT consensus.",
    "Multiple primaries: SBRT may be offered (synchronous conditional, metachronous strong). Post-pneumonectomy: minimise single-lung dose. Near heart, pericardium or oesophagus: 4–5 fractions within constraints.",
    "Abutting chest wall (T1–2): appropriate; warn of chest wall pain / rib fracture; do not trim PTV. cT3 chest wall invasion: no recommendation.",
    "Salvage SBRT after prior RT / SBRT / sublobar resection: selected patients after MDT review; warn of fatal toxicity (central, in-field, large volume, lung V20 ≥ 30%, FEV1 ≤ 65%, poor PS)."
  ], "Videtic GMM et al. Pract Radiat Oncol 2017;7(5):295-301. Schneider BJ et al. J Clin Oncol 2018;36(7):710-719"),
  guide("myeloma-treatment", 57, "Treatment of Multiple Myeloma", "ASCO-CCO pathway for transplant-eligible, ineligible and relapsed myeloma", ["multiple myeloma", "asct", "lenalidomide", "bortezomib", "daratumumab", "asco"], [
    "Transplant eligible (age and renal function alone do not decide): ≥ 3–4 cycles IMiD + PI + steroid before collection; avoid melphalan and > 4 IMiD cycles before collection; collect for > 1 transplant.",
    "Up-front ASCT with high-dose melphalan; tandem ASCT not routine; allogeneic only in trials or selected high risk.",
    "Maintenance: lenalidomide 10–15 mg daily from day 90–110 until progression (≥ 2 years) for standard risk; bortezomib every 2 weeks if lenalidomide-intolerant; high risk: PI ± lenalidomide.",
    "Transplant ineligible: at least a novel agent (IMiD or PI) + steroid; consider VRd or Dara-VMP; continuous therapy preferred; dose by age, renal function, frailty.",
    "Relapse: treat symptomatic relapse now; triplet with 2 novel agents (incl. a monoclonal antibody) chosen by prior therapy; ASCT if not done before, repeat if first PFS ≥ 18 months.",
    "Monitor response by IMWG criteria each cycle then at least every 3 months; low-dose whole-body CT for bone surveillance."
  ], "Mikhael J et al. J Clin Oncol 2019;37(14):1228-1263"),
  guide("sclc-treatment", 58, "Treatment of Small-cell Lung Cancer (SCLC)", "Staging, chemo, RT and PCI for SCLC", ["sclc", "small cell lung cancer", "pci", "etoposide", "thoracic radiotherapy", "accp"], [
    "Staging: CBC, chemistry, CT chest/abdomen (liver, adrenals), brain MRI or CT, bone scan or PET (PET suggested in limited stage); VA and TNM staging.",
    "Clinical stage I: invasive mediastinal staging; surgery suggested, then platinum adjuvant chemotherapy.",
    "Limited stage: early concurrent chemoradiotherapy, accelerated hyperfractionated RT (e.g. 45 Gy in 30 fractions BID) with platinum–etoposide; 4 cycles preferred.",
    "Chemotherapy: 4–6 cycles of cisplatin or carboplatin + etoposide (or irinotecan).",
    "PCI 25 Gy in 10 fractions for complete or partial response (extensive-stage benefit uncertain; MRI surveillance is an alternative). Extensive stage with CR outside chest and CR/PR in chest: consolidative thoracic RT.",
    "Relapse: topotecan; re-use first-line regimen if relapse > 6 months. Predates first-line chemo-immunotherapy (atezolizumab / durvalumab) for extensive stage."
  ], "Jett JR et al. Chest 2013;143(5 Suppl):e400S-e419S"),
  guide("larynx-preservation", 59, "Use of Larynx-Preservation Strategies in the Treatment of Laryngeal Cancer", "Larynx preservation options by T stage, and neck management", ["larynx preservation", "laryngeal cancer", "chemoradiotherapy", "laryngectomy", "head and neck", "asco"], [
    "T1–T2: treat with intent to preserve the larynx — RT or larynx-preserving surgery (similar survival); single modality preferred; surgery planned to need PORT is not acceptable.",
    "ChemoRT for selected T2: unfavourable / deeply invasive, T2 N+, total laryngectomy the only surgical option, poor expected function after partial surgery.",
    "T3–T4: organ-preservation surgery, concurrent chemoRT (cisplatin preferred) or RT alone, with salvage surgery reserved; none improves survival over total laryngectomy.",
    "Extensive T3 / large T4a, non-functional larynx, or cartilage penetration into soft tissue: total laryngectomy (+ adjuvant therapy) preferred. No benefit from induction chemo before chemoRT.",
    "Neck: T1–T2 glottic N0 — no elective treatment; advanced glottic and all supraglottic — elective neck treatment. N+ with complete response at ≥ 12 weeks — no dissection; equivocal FDG uptake — dissection.",
    "Always: MDT review, baseline voice and swallowing assessment, smoking cessation."
  ], "Forastiere AA et al. J Clin Oncol 2018;36(11):1143-1169")
] as Omit<Tool, "specialty">[]);

/** Podiatry tools; shared tools are reused under a pod- prefix. */
const podiatry: Omit<Tool, "specialty">[] = [
  reuse(orthopedics, "lrinec", "pod-lrinec", 1),
  {
    id: "pedis", number: 2, name: "PEDIS Score for Diabetic Foot Ulcers", purpose: "Grades a diabetic foot ulcer and predicts adverse outcome (non-healing, amputation or death)", kind: "score",
    keywords: ["pedis", "diabetic foot", "diabetic foot ulcer", "amputation", "perfusion", "neuropathy"],
    fields: [sel("p", "Perfusion", [["No PAD", 0], ["PAD, no critical limb ischaemia", 1], ["Critical limb ischaemia", 2]]), sel("e", "Extent (area after debridement)", [["Skin intact", 0], ["< 1 cm²", 1], ["1–3 cm²", 2], ["> 3 cm²", 3]]), sel("d", "Depth", [["Skin intact", 0], ["Superficial", 1], ["Fascia, muscle or tendon", 2], ["Bone or joint", 3]]), sel("i", "Infection", [["None", 0], ["Surface (skin / subcutaneous)", 1], ["Abscess, fasciitis and/or septic arthritis", 2], ["SIRS", 3]]), sel("s", "Sensation", [["Intact", 0], ["Loss of protective sensation", 1]])],
    compute: points([[6, "< 7: low risk of adverse outcome.", "ok"], [12, "≥ 7: high risk of non-healing, amputation or death (AUROC 0.95). Multidisciplinary foot care.", "danger"]]),
    reference: "Chuan F et al. PLoS ONE 2015;10(4):e0124739"
  }
];

/** Otolaryngology tools; shared tools are reused under an ent- prefix. */
const otolaryngology: Omit<Tool, "specialty">[] = [
  reuse(tools, "centor-mcisaac", "ent-centor-mcisaac", 1),
  reuse(tools, "feverpain", "ent-feverpain", 2),
  reuse(ophthalmology, "sjogren-acr-eular", "ent-sjogren-acr-eular", 3),
  reuse(tools, "paradise", "ent-paradise", 4),
  reuse(radiationOncology, "neck-oral-oropharynx", "ent-neck-oral-oropharynx", 7),
  guide("opscc-rt", 8, "Radiation Therapy for Oropharyngeal Squamous Cell Carcinoma (OPSCC)", "Systemic therapy with definitive or postoperative RT in OPSCC (ASTRO)", ["opscc", "oropharyngeal cancer", "oropharynx", "radiotherapy", "cisplatin", "port", "astro"], [
    "Definitive RT, stage IVA–IVB: concurrent high-dose cisplatin (strong). Cisplatin-unfit: cetuximab or carboplatin-5FU, or weekly cisplatin (conditional). Never cetuximab plus chemotherapy; never intra-arterial chemotherapy.",
    "Definitive RT, T3 N0–1: concurrent systemic therapy (strong). T1–2 N1: only if particularly high locoregional risk (conditional). Stage I–II: no concurrent systemic therapy (strong).",
    "Postoperative, positive margin and/or extracapsular extension: high-dose cisplatin with PORT (strong); weekly cisplatin if high-dose unsuitable; RT alone if no cisplatin possible.",
    "Do not use weekly carboplatin, cetuximab, weekly docetaxel, mitomycin-C, chemotherapy alone or sequential chemotherapy postoperatively. Intermediate-risk factors only: no routine concurrent therapy.",
    "PORT indicated for pT3–T4 or pN2–N3 (strong); may be given for pN1 without ENE, or LVI / PNI as the only risk factor. No pathologic risk factors: PORT only if clinical or surgical findings imply high risk."
  ], "Sher DJ et al. Pract Radiat Oncol 2017;7(4):246-253. Quon H et al. J Clin Oncol 2017;35(36):4078-4090"),
  reuse(tools, "tonsillectomy-guideline", "ent-tonsillectomy-guideline", 9),
  reuse(radiationOncology, "larynx-preservation", "ent-larynx-preservation", 10)
];

/** Plastic Surgery tools; shared tools are reused under a ps- prefix. */
const ninesRegions: [string, string, number[]][] = [["h", "Head and face", [0, 4.5, 9]], ["t", "Torso (anterior trunk)", [0, 9, 18]], ["b", "Back (posterior trunk)", [0, 9, 18]], ["ra", "Right arm", [0, 4.5, 9]], ["la", "Left arm", [0, 4.5, 9]], ["g", "Genital area (perineum)", [0, 1]], ["rl", "Right leg", [0, 9, 18]], ["ll", "Left leg", [0, 9, 18]]];
const plasticSurgery: Omit<Tool, "specialty">[] = [
  reuse(cardiothoracic, "gupta-mica", "ps-gupta-mica", 1),
  reuse(anesthesiology, "opiate-conversion", "ps-opiate-conversion", 2),
  reuse(anesthesiology, "gupta-resp-failure", "ps-gupta-resp-failure", 3),
  reuse(anesthesiology, "asa-ps", "ps-asa-ps", 4),
  reuse(anesthesiology, "gupta-pneumonia", "ps-gupta-pneumonia", 5),
  reuse(anesthesiology, "apfel", "ps-apfel", 6),
  {
    id: "braden", number: 7, name: "Braden Score for Pressure Ulcers", purpose: "Predicts risk of pressure ulcer (pressure injury) in hospitalised and long-term care patients", kind: "score",
    keywords: ["braden", "pressure ulcer", "pressure injury", "bed sore", "decubitus", "nursing"],
    fields: [sel("se", "Sensory perception", [["Completely limited", 1], ["Very limited", 2], ["Slightly limited", 3], ["No impairment", 4]]), sel("mo", "Moisture", [["Constantly moist", 1], ["Very moist", 2], ["Occasionally moist", 3], ["Rarely moist", 4]]), sel("ac", "Activity", [["Bedfast", 1], ["Chairfast", 2], ["Walks occasionally", 3], ["Walks frequently", 4]]), sel("mb", "Mobility", [["Completely immobile", 1], ["Very limited", 2], ["Slightly limited", 3], ["No limitation", 4]]), sel("nu", "Nutrition", [["Very poor", 1], ["Probably inadequate", 2], ["Adequate", 3], ["Excellent", 4]]), sel("fs", "Friction and shear", [["Problem", 1], ["Potential problem", 2], ["No apparent problem", 3]])],
    compute: points([[9, "Very high (severe) risk: full prevention bundle.", "danger"], [12, "High risk: repositioning, pressure-redistributing surface, moisture and nutrition care.", "danger"], [14, "Moderate risk: start prevention.", "warn"], [18, "Mild risk (at risk): start prevention; ≤ 16 was the original cut-off.", "warn"], [23, "No risk: reassess regularly and when condition changes.", "ok"]]),
    reference: "Bergstrom N et al. Nurs Res 1987;36(4):205-210"
  },
  {
    id: "rule-of-nines", number: 8, name: "Rule of Nines", purpose: "Estimates the percentage of total body surface area (TBSA) burned in adults", kind: "calculator",
    keywords: ["rule of nines", "burn", "burns", "tbsa", "body surface area", "wallace"],
    fields: ninesRegions.map(([k, l, o]) => sel(k, `${l} (% TBSA)`, o.map((x) => [`${x}%`, x] as [string, number]))),
    compute: (v) => {
      const t = ninesRegions.reduce((a, [k]) => a + (Number(v.s(k)) || 0), 0);
      return { value: `${t}% TBSA`, detail: "Count only partial- and full-thickness burns, not superficial (1st degree). Use for Parkland fluids (4 mL × kg × %TBSA over 24 h, half in the first 8 h) and burn-centre referral. Adults only: use Lund and Browder in children; patient's palm ≈ 1% TBSA.", tone: t >= 20 ? "danger" : t >= 10 ? "warn" : "info" };
    },
    reference: "Wallace AB. Lancet 1951;257(6653):501-504"
  },
  reuse(tools, "flacc", "ps-flacc", 10),
  reuse(neurosurgery, "pons", "ps-pons", 12),
  reuse(radiationOncology, "neck-oral-oropharynx", "ps-neck-oral-oropharynx", 13),
  reuse(otolaryngology, "opscc-rt", "ps-opscc-rt", 14)
];

/** Neonatal Critical Care tools; all reuse shared tools under a nicu- prefix. */
const neonatalCritical: Omit<Tool, "specialty">[] = [
  reuse(pedsCritical, "map", "nicu-map", 1),
  reuse(pedsCritical, "phoenix-sepsis", "nicu-phoenix-sepsis", 3),
  reuse(tools, "apgar", "nicu-apgar", 4),
  reuse(tools, "pecarn-febrile-infant", "nicu-pecarn-febrile-infant", 8),
  reuse(tools, "step-by-step", "nicu-step-by-step", 9),
  reuse(tools, "ett-size", "nicu-ett-size", 10),
  reuse(tools, "ins-outs", "nicu-ins-outs", 11),
  reuse(tools, "rebound-bilirubin", "nicu-rebound-bilirubin", 12),
  reuse(tools, "eat-sleep-console", "nicu-eat-sleep-console", 13),
  reuse(tools, "rochester", "nicu-rochester", 14),
  reuse(tools, "heaven", "nicu-heaven", 15),
  reuse(transfusion, "iut-volume", "nicu-iut-volume", 16)
];

/** Oral and Maxillofacial Surgery tools; all reuse shared tools under an omfs- prefix. */
const omfs: Omit<Tool, "specialty">[] = [
  reuse(tools, "centor-mcisaac", "omfs-centor-mcisaac", 1),
  reuse(cardiothoracic, "gupta-mica", "omfs-gupta-mica", 2),
  reuse(tools, "feverpain", "omfs-feverpain", 3),
  reuse(anesthesiology, "opiate-conversion", "omfs-opiate-conversion", 4),
  reuse(anesthesiology, "gupta-resp-failure", "omfs-gupta-resp-failure", 5),
  reuse(anesthesiology, "asa-ps", "omfs-asa-ps", 6),
  reuse(anesthesiology, "gupta-pneumonia", "omfs-gupta-pneumonia", 7),
  reuse(anesthesiology, "apfel", "omfs-apfel", 8),
  reuse(tools, "paradise", "omfs-paradise", 11),
  reuse(urology, "periop-anticoagulation", "omfs-periop-anticoagulation", 12),
  reuse(neurosurgery, "pons", "omfs-pons", 13),
  reuse(radiology, "wisconsin-facial-ct", "omfs-wisconsin-facial-ct", 14),
  reuse(radiationOncology, "neck-oral-oropharynx", "omfs-neck-oral-oropharynx", 15),
  reuse(otolaryngology, "opscc-rt", "omfs-opscc-rt", 16),
  reuse(tools, "tonsillectomy-guideline", "omfs-tonsillectomy-guideline", 17)
];

/** Dermatology tools; shared tools are reused under a derm- prefix. */
const T4 = "Transfusion, replacement therapy or desmopressin";
const batDomains: [string, string, string[]][] = [
  ["ep", "Epistaxis", ["No/trivial", "> 5/year or > 10 min", "Consultation only", "Packing, cauterization or antifibrinolytics", T4]],
  ["cu", "Cutaneous bleeding", ["No/trivial", "≥ 5 bruises (> 1 cm) in exposed areas", "Consultation only", "Extensive", "Spontaneous hematoma needing transfusion"]],
  ["mw", "Minor wounds", ["No/trivial", "> 5/year or > 10 min", "Consultation only", "Surgical hemostasis", T4]],
  ["oc", "Oral cavity", ["No/trivial", "Present", "Consultation only", "Surgical hemostasis or antifibrinolytic", T4]],
  ["gi", "GI bleeding (no ulcer, portal HTN, hemorrhoids, angiodysplasia)", ["No/trivial", "Present", "Consultation only", "Surgical hemostasis or antifibrinolytic", T4]],
  ["hu", "Hematuria (macroscopic)", ["No/trivial", "Present", "Consultation only", "Surgical hemostasis or iron therapy", T4]],
  ["te", "Tooth extraction", ["No/trivial or none done", "≤ 25% of procedures, no intervention", "> 25% of procedures, no intervention", "Resuturing or packing", T4]],
  ["su", "Surgery", ["No/trivial or none done", "≤ 25% of procedures, no intervention", "> 25% of procedures, no intervention", "Surgical hemostasis or antifibrinolytic", T4]],
  ["me", "Menorrhagia", ["No/trivial or not applicable", "Consultation, pad change < 2-hourly, clots/flooding or PBAC > 100", "Time off work/school > 2/yr, or antifibrinolytic, hormonal or iron therapy", "Combined antifibrinolytic + hormonal, or since menarche and > 12 months", "Admission/emergency care, transfusion/desmopressin, D&C, ablation or hysterectomy"]],
  ["pp", "Postpartum hemorrhage", ["No/trivial or no deliveries", "Consultation, oxytocin or lochia > 6 weeks", "Iron therapy or antifibrinolytics", "Transfusion/desmopressin, or EUA and/or uterine balloon/packing", "Critical care or surgical intervention"]],
  ["mh", "Muscle hematomas", ["Never", "Post trauma, no therapy", "Spontaneous, no therapy", "Needing desmopressin or replacement therapy", "Needing surgery or blood transfusion"]],
  ["ha", "Hemarthrosis", ["Never", "Post trauma, no therapy", "Spontaneous, no therapy", "Needing desmopressin or replacement therapy", "Needing surgery or blood transfusion"]],
  ["ot", "Other (umbilical stump, cephalohematoma, conjunctival, after circumcision/venipuncture)", ["No/trivial", "Present", "Consultation only", "Surgical hemostasis or antifibrinolytics", T4]]
];
const dermatology: Omit<Tool, "specialty">[] = [
  reuse(tools, "steroid-conversion", "derm-steroid-conversion", 1),
  reuse(allergy, "pen-fast", "derm-pen-fast", 2),
  reuse(allergy, "pasi", "derm-pasi", 3),
  reuse(allergy, "easi", "derm-easi", 4),
  {
    id: "isth-bat", number: 5, name: "ISTH-SSC Bleeding Assessment Tool", purpose: "Bleeding symptoms in inherited bleeding disorders", kind: "score",
    keywords: ["isth-bat", "bleeding assessment tool", "bleeding score", "von willebrand", "bleeding disorder", "bruising", "menorrhagia"],
    fields: [sel("grp", "Patient group", [["Child (< 18 y)", 3], ["Adult male", 4], ["Adult female", 6]]),
      ...batDomains.map(([k, l, o]) => sel(k, l, o.map((x, i) => [x, i] as [string, number]))),
      sel("cns", "CNS bleeding", [["Never", 0], ["Subdural, any intervention", 3], ["Intracerebral, any intervention", 4]])],
    compute: (v) => {
      const cut = v.s("grp");
      if (!Number.isFinite(cut)) return null;
      const t = [...batDomains.map(([k]) => k), "cns"].reduce((a, k) => a + (Number.isFinite(v.s(k)) ? v.s(k) : 0), 0);
      return t >= cut
        ? { value: `${t} points`, detail: `Abnormal bleeding score (≥ ${cut} for this group). Consider haemostasis work-up.`, tone: "warn" }
        : { value: `${t} points`, detail: `Within normal range (abnormal is ≥ ${cut} for this group).`, tone: "ok" };
    },
    reference: "Rodeghiero F et al. J Thromb Haemost 2010; Elbatarny M et al. Haemophilia 2014"
  },
  reuse(allergy, "regiscar", "derm-regiscar", 6),
  reuse(plasticSurgery, "braden", "derm-braden", 7),
  reuse(plasticSurgery, "rule-of-nines", "derm-rule-of-nines", 8),
  reuse(allergy, "uas", "derm-uas", 9),
  reuse(palliative, "scorten", "derm-scorten", 10),
  reuse(allergy, "rema", "derm-rema", 11),
  reuse(orthopedics, "caspar", "derm-caspar", 12),
  reuse(allergy, "maps", "derm-maps", 13),
  reuse(ophthalmology, "sjogren-acr-eular", "derm-sjogren-acr-eular", 14),
  {
    id: "alt-70", number: 15, name: "ALT-70 Score for Cellulitis", purpose: "Likelihood of true lower-limb cellulitis versus mimics (pseudocellulitis)", kind: "score",
    keywords: ["alt-70", "alt70", "cellulitis", "pseudocellulitis", "red leg", "stasis dermatitis"],
    fields: [chk("asym", "Asymmetric (unilateral) leg involvement", 3), chk("age", "Age ≥ 70 years", 2), chk("wbc", "WBC in ED ≥ 10,000/µL", 1), chk("hr", "Heart rate in ED ≥ 90 bpm", 1)],
    compute: tally([[2, "Cellulitis unlikely (pseudocellulitis > 83%). Reconsider the differential: stasis or contact dermatitis.", "ok"], [4, "Indeterminate. Consider dermatology consultation (ID if unavailable).", "warn"], [7, "Cellulitis likely (> 82%). Treat with appropriate antibiotics.", "danger"]]),
    reference: "Raff AB et al. J Am Acad Dermatol 2017;76(4):618-625"
  },
  reuse(allergy, "sulf-fast", "derm-sulf-fast", 16),
  reuse(podiatry, "pedis", "derm-pedis", 17),
  reuse(allergy, "sm-who", "derm-sm-who", 18),
  reuse(radiationOncology, "hfa-icos-raf-mek", "derm-hfa-icos-raf-mek", 19),
  {
    id: "ipsm", number: 20, name: "International Prognostic Scoring System for Mastocytosis (IPSM)", purpose: "Survival in systemic mastocytosis", kind: "calculator",
    keywords: ["ipsm", "mastocytosis", "systemic mastocytosis", "advanced sm", "survival", "sperr"],
    fields: [sel("type", "Disease type", [["Non-advanced SM (ISM/SSM)", 0], ["Advanced SM (ASM, SM-AHN, MCL)", 1]]), num("age", "Age", "years"), num("alp", "Serum ALP (non-advanced)", "U/L"), num("tryp", "Serum tryptase (advanced)", "ng/mL"), num("wbc", "WBC (advanced)", "×10⁹/L"), num("hb", "Hemoglobin (advanced)", "g/dL"), num("plt", "Platelets (advanced)", "×10⁹/L"), chk("skin", "Skin involvement (advanced; protective)")],
    compute: (v) => {
      const t = v.s("type"), age = v.n("age");
      if (!Number.isFinite(t) || !ok(age)) return null;
      if (t === 0) {
        if (!ok(v.n("alp"))) return null;
        const s = (age >= 60 ? 1 : 0) + (v.n("alp") >= 100 ? 1 : 0);
        const g: [string, string, Tone][] = [["Low risk", "10-year OS 98.1%.", "ok"], ["Intermediate-1", "10-year OS 87.1%.", "warn"], ["Intermediate-2", "10-year OS 52.1%.", "danger"]];
        return { value: `${s} points · ${g[s][0]}`, detail: `${g[s][1]} Prognosis only.`, tone: g[s][2] };
      }
      if (!ok(v.n("tryp"), v.n("wbc"), v.n("hb"), v.n("plt"))) return null;
      const s = (age >= 60 ? 1 : 0) + (v.n("tryp") >= 125 ? 1 : 0) + (v.n("wbc") >= 16 ? 1 : 0) + (v.n("hb") <= 11 ? 1 : 0) + (v.n("plt") <= 100 ? 1 : 0) - (v.c("skin") ? 1 : 0);
      const [lab, tone]: [string, Tone] = s <= 0 ? ["AdvSM-1", "warn"] : s === 1 ? ["AdvSM-2", "warn"] : s <= 3 ? ["AdvSM-3", "danger"] : ["AdvSM-4", "danger"];
      return { value: `${s} ${Math.abs(s) === 1 ? "point" : "points"} · ${lab}`, detail: "10-year OS in advanced SM overall 22%; AdvSM-1 and -2 resemble non-advanced intermediate-1 and -2. Prognosis only.", tone };
    },
    reference: "Sperr WR et al. Lancet Haematol 2019;6(12):e638-e649"
  },
  reuse(allergy, "sm-icc", "derm-sm-icc", 21),
  reuse(tools, "scorma", "derm-scorma", 22),
  guide("slnb-melanoma", 23, "Sentinel Lymph Node Biopsy for Melanoma", "When to offer SLNB in melanoma, and next steps after a positive node (ASCO/SSO)", ["slnb", "sentinel lymph node", "melanoma", "breslow", "clnd", "asco"], [
    "T category (AJCC 8th): T1a < 0.8 mm without ulceration; T1b 0.8–1.0 mm, or < 0.8 mm with ulceration; T2 > 1.0–2.0 mm; T3 > 2.0–4.0 mm; T4 > 4.0 mm.",
    "T1a: routine SLNB not recommended. T1b: SLNB may be considered after discussing benefits and harms (moderate).",
    "T2–T3 (> 1.0–4.0 mm): SLNB recommended (moderate). T4 (> 4.0 mm): SLNB may be recommended after discussion (moderate).",
    "Positive node, low-risk micrometastatic disease: completion lymph node dissection or careful nodal ultrasound observation may be offered. Higher-risk disease: observation only after thorough discussion of omitting CLND (strong).",
    "Educational decision support; follow the full guideline and the multidisciplinary team."
  ], "Wong SL et al. J Clin Oncol 2018;36(4):399-413"),
  reuse(orthopedics, "psa-treatment", "derm-psa-treatment", 24)
];

/** Pathology tools; shared tools are reused under a path- prefix. */
const cnt = (v: Values, keys: string[]) => keys.filter((k) => v.c(k)).length;
const pathology: Omit<Tool, "specialty">[] = [
  reuse(allergy, "regiscar", "path-regiscar", 1),
  reuse(transfusion, "blood-volume", "path-blood-volume", 2),
  {
    id: "dipss", number: 3, name: "DIPSS/DIPSS Plus (Dynamic International Prognostic Scoring System) for Myelofibrosis", purpose: "Survival in primary myelofibrosis", kind: "score",
    keywords: ["dipss", "dipss plus", "myelofibrosis", "primary myelofibrosis", "pmf", "mpn"],
    fields: [chk("age", "Age > 65 years"), chk("wbc", "WBC > 25 × 10⁹/L"), chk("hb", "Hemoglobin < 10 g/dL", 2), chk("bl", "Peripheral blasts ≥ 1%"), chk("sx", "Constitutional symptoms (weight loss > 10%/yr, fever, night sweats)"),
      sel("k", "Karyotype available?", [["No (DIPSS)", 0], ["Yes (DIPSS Plus)", 1]]),
      chk("uk", "DIPSS Plus: unfavorable karyotype"), chk("plt", "DIPSS Plus: platelets < 100 × 10⁹/L"), chk("tx", "DIPSS Plus: RBC transfusion dependent")],
    compute: (v) => {
      const k = v.s("k");
      if (!Number.isFinite(k)) return null;
      const d = cnt(v, ["age", "wbc", "bl", "sx"]) + (v.c("hb") ? 2 : 0);
      if (k === 0) {
        const [lab, os, tone]: [string, string, Tone] = d === 0 ? ["Low", "not reached", "ok"] : d <= 2 ? ["Intermediate-1", "14.2 years", "warn"] : d <= 4 ? ["Intermediate-2", "4 years", "danger"] : ["High", "1.5 years", "danger"];
        return { value: `DIPSS ${d} · ${lab}`, detail: `Median OS ${os}.${d >= 3 ? " Consider allogeneic SCT evaluation." : ""}`, tone };
      }
      const p = (d === 0 ? 0 : d <= 2 ? 1 : d <= 4 ? 2 : 3) + cnt(v, ["uk", "plt", "tx"]);
      const [lab, os, tone]: [string, string, Tone] = p === 0 ? ["Low", "185 months", "ok"] : p === 1 ? ["Intermediate-1", "78 months", "warn"] : p <= 3 ? ["Intermediate-2", "35 months", "danger"] : ["High", "16 months", "danger"];
      return { value: `DIPSS Plus ${p} · ${lab}`, detail: `Median OS ${os}.${p >= 2 ? " Consider allogeneic SCT evaluation." : ""}`, tone };
    },
    reference: "Passamonti F et al. Blood 2010;115(9):1703-1708; Gangat N et al. J Clin Oncol 2011;29(4):392-397"
  },
  {
    id: "cns-ipi", number: 4, name: "Central Nervous System International Prognostic Index (CNS-IPI)", purpose: "Risk of CNS relapse in DLBCL treated with R-CHOP", kind: "score",
    keywords: ["cns-ipi", "dlbcl", "lymphoma", "cns relapse", "r-chop", "prophylaxis"],
    fields: [chk("age", "Age > 60 years"), chk("ldh", "LDH > upper limit of normal"), chk("ecog", "ECOG performance status > 1"), chk("st", "Ann Arbor stage III or IV"), chk("en", "> 1 extranodal site"), chk("kid", "Kidney and/or adrenal involvement")],
    compute: tally([[1, "Low risk: 2-year CNS relapse 0.6%.", "ok"], [3, "Intermediate risk: 2-year CNS relapse 3.4%.", "warn"], [6, "High risk: 2-year CNS relapse 10.2%. Consider CNS staging (MRI, CSF) and CNS-directed prophylaxis.", "danger"]]),
    reference: "Schmitz N et al. J Clin Oncol 2016;34(26):3150-3156"
  },
  {
    id: "mipss70", number: 5, name: "Mutation-Enhanced International Prognostic Score System (MIPSS70/MIPSS70+)", purpose: "Survival in primary myelofibrosis using mutations (± karyotype)", kind: "score",
    keywords: ["mipss70", "mipss70+", "myelofibrosis", "pmf", "hmr", "calr", "asxl1"],
    fields: [sel("ver", "Karyotype available?", [["No (MIPSS70)", 0], ["Yes (MIPSS70+ v2.0)", 1]]),
      sel("hmr", "High-molecular-risk genes mutated (ASXL1, EZH2, SRSF2, IDH1/2; v2.0 adds U2AF1 Q157)", [["None", 0], ["One gene", 1], ["Two or more genes", 2]]),
      chk("calr", "Absence of CALR type 1 / type 1-like mutation"), chk("bl", "Circulating blasts ≥ 2%"), chk("sx", "Constitutional symptoms"),
      chk("hb", "MIPSS70: hemoglobin < 10 g/dL"), chk("plt", "MIPSS70: platelets < 100 × 10⁹/L"), chk("wbc", "MIPSS70: leukocytes > 25 × 10⁹/L"), chk("fib", "MIPSS70: marrow fibrosis grade ≥ 2"),
      sel("an", "MIPSS70+: anemia", [["None (men ≥ 11, women ≥ 10 g/dL)", 0], ["Moderate (men 9–10.9, women 8–9.9 g/dL)", 1], ["Severe (men < 9, women < 8 g/dL)", 2]]),
      sel("ky", "MIPSS70+: karyotype", [["Normal or favorable", 0], ["Unfavorable", 3], ["Very high risk", 4]])],
    compute: (v) => {
      const ver = v.s("ver"), hmr = v.s("hmr");
      if (!Number.isFinite(ver) || !Number.isFinite(hmr)) return null;
      if (ver === 0) {
        const s = (v.c("hb") ? 1 : 0) + (v.c("plt") ? 2 : 0) + (v.c("wbc") ? 2 : 0) + cnt(v, ["bl", "fib", "sx", "calr"]) + hmr;
        const [lab, os, tone]: [string, string, Tone] = s <= 1 ? ["Low", "27.7 years", "ok"] : s <= 4 ? ["Intermediate", "7.1 years", "warn"] : ["High", "2.3 years", "danger"];
        return { value: `MIPSS70 ${s} · ${lab}`, detail: `Median OS ${os}. Developed in transplant-age patients (≤ 70 y).`, tone };
      }
      const an = v.s("an"), ky = v.s("ky");
      if (!Number.isFinite(an) || !Number.isFinite(ky)) return null;
      const s = an + (v.c("bl") ? 1 : 0) + (v.c("sx") ? 2 : 0) + (v.c("calr") ? 2 : 0) + (hmr ? hmr + 1 : 0) + ky;
      const [lab, os, tone]: [string, string, Tone] = s === 0 ? ["Very low", "not reached", "ok"] : s <= 2 ? ["Low", "10.3 years", "ok"] : s <= 4 ? ["Intermediate", "7.0 years", "warn"] : s <= 8 ? ["High", "3.5 years", "danger"] : ["Very high", "1.8 years", "danger"];
      return { value: `MIPSS70+ ${s} · ${lab}`, detail: `Median OS ${os}. Developed in transplant-age patients (≤ 70 y).`, tone };
    },
    reference: "Guglielmelli P et al. J Clin Oncol 2018;36(4):310-318; Tefferi A et al. J Clin Oncol 2018;36(17):1769-1770"
  },
  reuse(transfusion, "cci-platelets", "path-cci-platelets", 6),
  reuse(obgyn, "reid-colposcopic", "path-reid-colposcopic", 7),
  {
    id: "nafld-activity", number: 8, name: "NAFLD (Non-Alcoholic Fatty Liver Disease) Activity Score", purpose: "Grades disease activity on liver biopsy in NAFLD / MASLD", kind: "score",
    keywords: ["nas", "nafld activity score", "masld", "mash", "nash", "steatohepatitis", "liver biopsy", "kleiner"],
    fields: [sel("st", "Steatosis", [["< 5%", 0], ["5–33%", 1], ["34–66%", 2], ["> 66%", 3]]), sel("li", "Lobular inflammation (foci per 200× field)", [["No foci", 0], ["1 focus", 1], ["2–4 foci", 2], ["> 4 foci", 3]]), sel("ba", "Hepatocyte ballooning", [["None", 0], ["Few balloon cells", 1], ["Many cells / prominent", 2]])],
    compute: points([[0, "No activity.", "ok"], [2, "Mild activity (≤ 2 correlated with no steatohepatitis).", "ok"], [5, "Moderate activity (≥ 5 correlated with steatohepatitis).", "warn"], [8, "Marked activity.", "danger"]]),
    reference: "Kleiner DE et al. Hepatology 2005;41(6):1313-1321"
  },
  reuse(transfusion, "rbc-units-screen", "path-rbc-units-screen", 9),
  reuse(transfusion, "sickle-rbc-exchange", "path-sickle-rbc-exchange", 10),
  reuse(transfusion, "plasmapheresis", "path-plasmapheresis", 11),
  {
    id: "mysec-pm", number: 12, name: "Myelofibrosis Secondary to Polycythemia Vera (PV) and Essential Thrombocythemia (ET) Prognostic Model", purpose: "Survival in post-PV and post-ET myelofibrosis (MYSEC-PM)", kind: "calculator",
    keywords: ["mysec-pm", "mysec", "post-pv myelofibrosis", "post-et myelofibrosis", "secondary myelofibrosis", "polycythemia vera", "essential thrombocythemia"],
    fields: [num("age", "Age at diagnosis of secondary MF", "years"), chk("hb", "Hemoglobin < 11 g/dL", 2), chk("plt", "Platelets < 150 × 10⁹/L", 1), chk("bl", "Circulating blasts ≥ 3%", 2), chk("calr", "CALR-unmutated genotype", 2), chk("sx", "Constitutional symptoms", 1)],
    compute: (v) => {
      if (!ok(v.n("age"))) return null;
      const s = Math.round((0.15 * v.n("age") + (v.c("hb") ? 2 : 0) + (v.c("plt") ? 1 : 0) + (v.c("bl") ? 2 : 0) + (v.c("calr") ? 2 : 0) + (v.c("sx") ? 1 : 0)) * 10) / 10;
      const [lab, os, tone]: [string, string, Tone] = s < 11 ? ["Low", "not reached", "ok"] : s < 14 ? ["Intermediate-1", "9.3 years", "warn"] : s < 16 ? ["Intermediate-2", "4.5 years", "danger"] : ["High", "2.0 years", "danger"];
      return { value: `${s} points · ${lab}`, detail: `Median OS ${os}.`, tone };
    },
    reference: "Passamonti F et al. Leukemia 2017;31(12):2726-2731"
  },
  {
    id: "nccn-ipi", number: 13, name: "National Comprehensive Cancer Network International Prognostic Index (NCCN-IPI)", purpose: "Survival in DLBCL treated with rituximab-based therapy", kind: "score",
    keywords: ["nccn-ipi", "ipi", "dlbcl", "lymphoma", "r-chop", "rituximab"],
    fields: [sel("age", "Age", [["≤ 40 years", 0], ["41–60 years", 1], ["61–75 years", 2], ["> 75 years", 3]]), sel("ldh", "LDH / upper limit of normal", [["≤ 1", 0], ["> 1 to 3", 1], ["> 3", 2]]), chk("ecog", "ECOG performance status ≥ 2"), chk("st", "Ann Arbor stage III or IV"), chk("en", "Extranodal disease in bone marrow, CNS, liver/GI tract or lung")],
    compute: points([[1, "Low: 5-year PFS 91%, OS 96%.", "ok"], [3, "Low-intermediate: 5-year PFS 74%, OS 82%.", "warn"], [5, "High-intermediate: 5-year PFS 51%, OS 64%.", "danger"], [8, "High: 5-year PFS 30%, OS 33%.", "danger"]]),
    reference: "Zhou Z et al. Blood 2014;123(6):837-842"
  },
  reuse(palliative, "malt-ipi", "path-malt-ipi", 14),
  reuse(transfusion, "plasma-dose", "path-plasma-dose", 15),
  reuse(transfusion, "pbsc-collection", "path-pbsc-collection", 16),
  reuse(urology, "gleason-isup", "path-gleason-isup", 17),
  reuse(transfusion, "cryo-fibrinogen", "path-cryo-fibrinogen", 18),
  reuse(obgyn, "swede", "path-swede", 19),
  {
    id: "who-pv", number: 20, name: "World Health Organization (WHO) Diagnostic Criteria for Polycythemia Vera", purpose: "Whether WHO criteria for polycythemia vera are met", kind: "score",
    keywords: ["polycythemia vera", "pv", "who criteria", "jak2", "erythrocytosis", "mpn"],
    fields: [chk("M1", "M1: Hb > 16.5 g/dL (men) / > 16.0 (women), or Hct > 49% (men) / > 48% (women)"), chk("M2", "M2: marrow hypercellularity with panmyelosis and pleomorphic mature megakaryocytes"), chk("M3", "M3: JAK2 V617F or JAK2 exon 12 mutation"), chk("m1", "Minor: subnormal serum erythropoietin"), chk("ex", "Sustained erythrocytosis: Hb > 18.5 g/dL / Hct > 55.5% (men), Hb > 16.5 g/dL / Hct > 49.5% (women)")],
    compute: (v) => {
      const [M1, M2, M3, m1] = ["M1", "M2", "M3", "m1"].map((k) => v.c(k));
      if (M1 && M2 && (M3 || m1)) return { value: "Meets WHO criteria for PV", detail: M3 ? "All 3 major criteria present." : "M1 + M2 + minor criterion present.", tone: "danger" };
      if (M1 && M3 && m1 && v.c("ex")) return { value: "Meets WHO criteria for PV", detail: "Marrow criterion waived for sustained absolute erythrocytosis. Only a biopsy shows early fibrosis (up to 20%), which predicts faster progression to post-PV myelofibrosis.", tone: "danger" };
      return { value: "Does not meet WHO criteria for PV", detail: "Needs M1 + M2 + M3, or M1 + M2 + subnormal EPO.", tone: "ok" };
    },
    reference: "Khoury JD et al. Leukemia 2022;36(7):1703-1719 (WHO 5th edition)"
  },
  {
    id: "gipss", number: 21, name: "Genetically Inspired Prognostic Scoring System (GIPSS) for Primary Myelofibrosis (PMF)", purpose: "Survival in primary myelofibrosis from karyotype and mutations only", kind: "score",
    keywords: ["gipss", "myelofibrosis", "pmf", "karyotype", "calr", "asxl1", "srsf2", "u2af1"],
    fields: [sel("ky", "Karyotype", [["Favorable (normal, sole 13q-, +9, 20q-, chr 1 translocation/duplication, sex chromosome incl. -Y)", 0], ["Unfavorable (all others not VHR)", 1], ["Very high risk (-7, i(17q), inv(3)/3q21, 12p-, 11q-/11q23, +21, other trisomies not +8/+9)", 2]]), chk("calr", "Absence of type 1 / type 1-like CALR mutation"), chk("asxl1", "ASXL1 mutation"), chk("srsf2", "SRSF2 mutation"), chk("u2af1", "U2AF1 Q157 mutation")],
    compute: points([[0, "Low: 5-year OS 94%; median 26.4 years.", "ok"], [1, "Intermediate-1: 5-year OS 73%; median 8.0 years.", "warn"], [2, "Intermediate-2: 5-year OS 40%; median 4.2 years.", "danger"], [6, "High: 5-year OS 14%; median 2.0 years.", "danger"]]),
    reference: "Tefferi A et al. Leukemia 2018;32(7):1631-1642"
  },
  reuse(transfusion, "rhig-dose", "path-rhig-dose", 22),
  reuse(transfusion, "iut-volume", "path-iut-volume", 23),
  reuse(transfusion, "neonatal-partial-exchange", "path-neonatal-partial-exchange", 24),
  reuse(transfusion, "dli-volume", "path-dli-volume", 25),
  reuse(neurology, "gi-gpa", "path-gi-gpa", 26),
  reuse(radiationOncology, "acute-leukemia-workup", "path-acute-leukemia-workup", 27),
  {
    id: "icc-pmf", number: 28, name: "International Consensus Classification (ICC) Diagnostic Criteria for Primary Myelofibrosis (PMF)", purpose: "Whether ICC criteria for prefibrotic or overt PMF are met", kind: "score",
    keywords: ["icc", "primary myelofibrosis", "pmf", "prefibrotic", "overt", "myelofibrosis criteria"],
    fields: [sel("fib", "Marrow fibrosis grade", [["< 2 (prefibrotic)", 0], ["2–3 (overt)", 1]]), chk("M1", "M1: megakaryocytic proliferation and atypia (with the marrow features for that fibrosis grade)"), chk("M2", "M2: JAK2, CALR or MPL mutation, other clonal marker, or no reactive fibrosis"), chk("M3", "M3: criteria for CML, PV, ET, MDS or other myeloid neoplasm not met"),
      chk("m1", "Minor: anemia not due to a comorbid condition"), chk("m2", "Minor: leukocytosis ≥ 11 × 10⁹/L"), chk("m3", "Minor: palpable splenomegaly"), chk("m4", "Minor: LDH above reference range"), chk("m5", "Minor: leukoerythroblastosis (overt only)")],
    compute: (v) => {
      const fib = v.s("fib");
      if (!Number.isFinite(fib)) return null;
      const minor = cnt(v, fib ? ["m1", "m2", "m3", "m4", "m5"] : ["m1", "m2", "m3", "m4"]);
      const name = fib ? "overt fibrotic PMF" : "prefibrotic/early PMF";
      const missing = [...["M1", "M2", "M3"].filter((k) => !v.c(k)), ...(minor ? [] : ["≥ 1 minor criterion"])];
      return missing.length ? { value: "Criteria not met", detail: `Missing for ${name}: ${missing.join(", ")}. Minor criteria must be confirmed on two consecutive determinations.`, tone: "ok" }
        : { value: `Meets ICC criteria for ${name}`, detail: `All 3 major + ${minor} minor criteria.`, tone: "danger" };
    },
    reference: "Arber DA et al. Blood 2022;140(11):1200-1228"
  },
  reuse(urology, "small-renal-masses", "path-small-renal-masses", 29),
  reuse(allergy, "mars", "path-mars", 30),
  reuse(dermatology, "slnb-melanoma", "path-slnb-melanoma", 31),
  guide("mesothelioma-treatment", 32, "Treatment of Malignant Pleural Mesothelioma", "ASCO guideline for diagnosis, staging and treatment of pleural mesothelioma", ["mesothelioma", "pleural mesothelioma", "pemetrexed", "pleurectomy", "asco", "asbestos"], [
    "Diagnosis: thoracentesis cytology for symptomatic effusion (screening only). If treatment planned, thoracoscopic biopsy (≤ 2 incisions in future resection lines); open or core biopsy if not possible. IHC: calretinin, CK5/6, nuclear WT1 positive; CEA, EPCAM, claudin 4, TTF-1 negative. Report epithelioid, sarcomatoid or biphasic. No routine serum biomarkers or genomic sequencing.",
    "Staging: contrast CT chest/upper abdomen; FDG PET/CT if surgery considered; MRI for diaphragm/chest wall invasion; mediastinoscopy/EBUS for enlarged or PET-avid nodes before surgery; laparoscopy if abdominal disease suspected; modified RECIST.",
    "PS 0–1: pemetrexed + cisplatin (carboplatin if unsuitable) for 4–6 cycles; add bevacizumab if no contraindication. No pemetrexed maintenance; offer trials. Asymptomatic low-burden epithelioid non-surgical disease may be observed first. PS 2: single agent or palliative care; PS ≥ 3: palliative care.",
    "Second line: clinical trial; pemetrexed re-challenge if prior control > 6 months; vinorelbine if no trial.",
    "Surgery (maximal cytoreduction) only for selected early-stage fit patients without extrathoracic disease, within multimodality therapy; lung-sparing P/D or extended P/D preferred, EPP only at expert centres. Not for sarcomatoid histology or N3 disease.",
    "Effusion, not a cytoreduction candidate: tunnelled pleural catheter or pleurodesis. No routine prophylactic tract irradiation; palliative RT 8 Gy × 1, 4 Gy × 5 or 3 Gy × 10.",
    "Update (not in the 2018 guideline): first-line nivolumab + ipilimumab (CheckMate 743) is now standard in NCCN."
  ], "Kindler HL et al. J Clin Oncol 2018;36(13):1343-1373")
];

/** Pharmacy tools; shared tools are reused under a pharm- prefix. */
const kdigo = (g: number): [string, Tone] => (g >= 90 ? ["G1 normal or high", "ok"] : g >= 60 ? ["G2 mildly decreased", "ok"] : g >= 45 ? ["G3a mildly to moderately decreased", "warn"] : g >= 30 ? ["G3b moderately to severely decreased", "warn"] : g >= 15 ? ["G4 severely decreased", "danger"] : ["G5 kidney failure", "danger"]);
/** Pooled Cohort Equations: 10-year hard ASCVD risk as a fraction. */
const pce = (age: number, male: boolean, black: boolean, tc: number, hdl: number, sbp: number, treated: boolean, smoker: boolean, dm: boolean) => {
  const [la, lt, lh, ls, s, d] = [Math.log(age), Math.log(tc), Math.log(hdl), Math.log(sbp), smoker ? 1 : 0, dm ? 1 : 0];
  let sum: number, s10: number, mean: number;
  if (!male && !black) { sum = -29.799 * la + 4.884 * la * la + 13.54 * lt - 3.114 * la * lt - 13.578 * lh + 3.149 * la * lh + (treated ? 2.019 : 1.957) * ls + 7.574 * s - 1.665 * la * s + 0.661 * d; s10 = 0.9665; mean = -29.18; }
  else if (!male) { sum = 17.114 * la + 0.94 * lt - 18.92 * lh + 4.475 * la * lh + (treated ? 29.291 * ls - 6.432 * la * ls : 27.82 * ls - 6.087 * la * ls) + 0.691 * s + 0.874 * d; s10 = 0.9533; mean = 86.61; }
  else if (!black) { sum = 12.344 * la + 11.853 * lt - 2.664 * la * lt - 7.99 * lh + 1.769 * la * lh + (treated ? 1.797 : 1.764) * ls + 7.837 * s - 1.795 * la * s + 0.658 * d; s10 = 0.9144; mean = 61.18; }
  else { sum = 2.469 * la + 0.302 * lt - 0.307 * lh + (treated ? 1.916 : 1.809) * ls + 0.549 * s + 0.645 * d; s10 = 0.8954; mean = 19.54; }
  return 1 - Math.pow(s10, Math.exp(sum - mean));
};
const LEVO_TABS = [25, 50, 75, 88, 100, 112, 125, 137, 150, 175, 200, 300];
const pharmacy: Omit<Tool, "specialty">[] = [
  reuse(rehab, "cockcroft-gault", "pharm-cockcroft-gault", 1),
  {
    id: "ckd-epi", number: 2, name: "CKD-EPI Equations for Glomerular Filtration Rate (GFR)", purpose: "eGFR from creatinine and/or cystatin C (race-free equations)", kind: "calculator",
    keywords: ["ckd-epi", "egfr", "gfr", "creatinine", "cystatin c", "kidney function", "ckd", "renal dosing", "kdigo"],
    fields: [sex, num("age", "Age (≥ 18)", "years"),
      sel("eq", "Equation", [["Creatinine only", 0], ["Cystatin C only", 1], ["Creatinine + cystatin C", 2]]),
      num("scr", "Serum creatinine (IDMS)", "mg/dL"), num("cys", "Serum cystatin C", "mg/L")],
    compute: (v) => {
      const eq = v.s("eq"), age = v.n("age");
      if (Number.isNaN(v.s("sex")) || !Number.isFinite(eq) || !ok(age)) return null;
      const female = v.s("sex") === 0, scr = v.n("scr"), cys = v.n("cys");
      let g: number, label: string;
      if (eq === 0) {
        if (!ok(scr)) return null;
        const k = female ? 0.7 : 0.9, a = female ? -0.241 : -0.302;
        g = 142 * Math.pow(Math.min(scr / k, 1), a) * Math.pow(Math.max(scr / k, 1), -1.2) * Math.pow(0.9938, age) * (female ? 1.012 : 1);
        label = "CKD-EPI creatinine";
      } else if (eq === 1) {
        if (!ok(cys)) return null;
        g = 133 * Math.pow(Math.min(cys / 0.8, 1), -0.499) * Math.pow(Math.max(cys / 0.8, 1), -1.328) * Math.pow(0.996, age) * (female ? 0.932 : 1);
        label = "CKD-EPI cystatin C";
      } else {
        if (!ok(scr, cys)) return null;
        const k = female ? 0.7 : 0.9, a = female ? -0.219 : -0.144;
        g = 135 * Math.pow(Math.min(scr / k, 1), a) * Math.pow(Math.max(scr / k, 1), -0.544) * Math.pow(Math.min(cys / 0.8, 1), -0.323) * Math.pow(Math.max(cys / 0.8, 1), -0.778) * Math.pow(0.9961, age) * (female ? 0.963 : 1);
        label = "CKD-EPI creatinine-cystatin C";
      }
      const e = Math.round(g);
      const [cat, tone] = kdigo(e);
      return { value: `eGFR ${e} mL/min/1.73 m²`, detail: `${cat} (${label}). CKD needs GFR < 60 for > 3 months or markers of kidney damage.`, tone };
    },
    reference: "Inker LA et al. N Engl J Med 2021;385:1737-1749; Inker LA et al. N Engl J Med 2012;367:20-29"
  },
  reuse(tools, "bmi-bsa", "pharm-bmi-bsa", 3),
  reuse(radiology, "mdrd-gfr", "pharm-mdrd-gfr", 4),
  {
    id: "ascvd-pce", number: 5, name: "ASCVD (Atherosclerotic Cardiovascular Disease) Risk Calculator from AHA/ACC", purpose: "10-year risk of hard ASCVD (Pooled Cohort Equations)", kind: "calculator",
    keywords: ["ascvd", "pooled cohort equations", "pce", "cardiovascular risk", "statin", "10-year risk", "aha", "acc", "cholesterol"],
    fields: [sex, num("age", "Age (40–79)", "years"), sel("race", "Race", [["White or other", 0], ["African American", 1]]),
      num("tc", "Total cholesterol", "mg/dL"), num("hdl", "HDL cholesterol", "mg/dL"), num("sbp", "Systolic BP", "mmHg"),
      chk("trt", "On blood pressure treatment"), chk("dm", "Diabetes"), chk("smk", "Current smoker")],
    compute: (v) => {
      const age = v.n("age");
      if (Number.isNaN(v.s("sex")) || Number.isNaN(v.s("race")) || !ok(age, v.n("tc"), v.n("hdl"), v.n("sbp"))) return null;
      if (age < 40 || age > 79) return { value: "Age out of range", detail: "The Pooled Cohort Equations are valid only for age 40–79.", tone: "info" };
      const p = r(pce(age, v.s("sex") === 1, v.s("race") === 1, v.n("tc"), v.n("hdl"), v.n("sbp"), v.c("trt"), v.c("smk"), v.c("dm")) * 100, 1);
      const [lab, tone, note]: [string, Tone, string] = p < 5 ? ["Low", "ok", "Lifestyle; no statin routinely."] : p < 7.5 ? ["Borderline", "warn", "Moderate-intensity statin reasonable if risk enhancers are present."] : p < 20 ? ["Intermediate", "warn", "Moderate-intensity statin reasonable; risk enhancers or CAC score can refine."] : ["High", "danger", "High-intensity statin (aim LDL-C reduction ≥ 50%)."];
      return { value: `${p}% · ${lab}`, detail: `10-year hard ASCVD risk. ${note} Not for known ASCVD or LDL ≥ 190 mg/dL.`, tone };
    },
    reference: "Goff DC Jr et al. Circulation 2014;129(25 Suppl 2):S49-73"
  },
  reuse(tools, "ideal-body-weight", "pharm-ideal-body-weight", 6),
  reuse(toxicology, "mme", "pharm-mme", 7),
  reuse(tools, "steroid-conversion", "pharm-steroid-conversion", 8),
  {
    id: "ascvd-statin", number: 9, name: "ASCVD (Atherosclerotic Cardiovascular Disease) Risk Algorithm including Known ASCVD from AHA/ACC", purpose: "Statin recommendation for all adults, with or without known ASCVD", kind: "score",
    keywords: ["ascvd", "statin", "statin intensity", "secondary prevention", "ldl", "cholesterol", "aha", "acc", "algorithm"],
    fields: [chk("known", "Known clinical ASCVD (ACS, MI, angina, revascularization, stroke, TIA, PAD)"), num("age", "Age", "years"), num("ldl", "LDL-C", "mg/dL"), chk("dm", "Diabetes"),
      num("risk", "10-year ASCVD risk from the Pooled Cohort Equations (if needed)", "%")],
    compute: (v) => {
      const age = v.n("age"), ldl = v.n("ldl"), risk = v.n("risk");
      if (!ok(age, ldl)) return null;
      if (v.c("known")) return age <= 75
        ? { value: "High-intensity statin", detail: "Known clinical ASCVD, age ≤ 75. High intensity = atorvastatin 40–80 mg or rosuvastatin 20–40 mg.", tone: "danger" }
        : { value: "Moderate- or high-intensity statin", detail: "Known clinical ASCVD, age > 75: weigh safety, interactions and preference.", tone: "danger" };
      if (ldl >= 190 && age >= 21 && age <= 75) return { value: "High-intensity statin", detail: "LDL-C ≥ 190 mg/dL: no risk calculation needed.", tone: "danger" };
      if (age >= 40 && age <= 75 && ldl >= 70 && ldl < 190) {
        if (v.c("dm")) return { value: "Moderate-intensity statin", detail: "Diabetes, age 40–75. High-intensity if 10-year risk ≥ 7.5% or multiple risk factors.", tone: "warn" };
        if (!Number.isFinite(risk) || risk < 0) return { value: "Enter 10-year risk", detail: "Age 40–75, LDL-C 70–189 without diabetes: calculate risk with the Pooled Cohort Equations.", tone: "info" };
        if (risk >= 7.5) return { value: "Moderate- to high-intensity statin", detail: `10-year risk ${risk}% (≥ 7.5%).`, tone: "danger" };
        if (risk >= 5) return { value: "Moderate-intensity statin reasonable", detail: `10-year risk ${risk}% (5–7.4%): consider risk enhancers.`, tone: "warn" };
        return { value: "Lifestyle, no routine statin", detail: `10-year risk ${risk}% (< 5%).`, tone: "ok" };
      }
      return { value: "No routine statin", detail: "Outside the statin benefit groups (age < 40 or > 75 without ASCVD, or LDL-C < 70): individualize.", tone: "ok" };
    },
    reference: "Stone NJ et al. Circulation 2014;129(25 Suppl 2):S1-45; Grundy SM et al. Circulation 2019;139:e1082-e1143"
  },
  reuse(tools, "sodium-correction-rate", "pharm-sodium-correction-rate", 10),
  reuse(anesthesiology, "opiate-conversion", "pharm-opiate-conversion", 11),
  {
    id: "levothyroxine-dose", number: 13, name: "Weight-based Levothyroxine Dose Calculator for Hypothyroidism in Adults", purpose: "Full replacement levothyroxine dose from body weight", kind: "calculator",
    keywords: ["levothyroxine", "thyroxine", "t4", "synthroid", "hypothyroidism", "thyroid", "replacement dose"],
    fields: [num("w", "Weight", "kg")],
    compute: (v) => {
      const w = v.n("w");
      if (!ok(w)) return null;
      const d = 1.6 * w;
      const tab = LEVO_TABS.reduce((b, t) => (Math.abs(t - d) < Math.abs(b - d) ? t : b));
      return { value: `${tab} mcg/day`, detail: `1.6 × ${w} kg = ${r(d, 1)} mcg, rounded to the closest tablet. Older adults or coronary disease: start 12.5–50 mcg/day. Recheck TSH in 6–8 weeks.`, tone: "info" };
    },
    reference: "Jonklaas J et al. Thyroid 2014;24(12):1670-1751"
  },
  reuse(anesthesiology, "local-anesthetic-dose", "pharm-local-anesthetic-dose", 14),
  {
    id: "gir", number: 15, name: "Glucose Infusion Rate (GIR)", purpose: "IV glucose delivery rate in mg/kg/min", kind: "calculator",
    keywords: ["gir", "glucose infusion rate", "dextrose", "d10", "hypoglycemia", "neonate", "hyperinsulinism", "tpn"],
    fields: [num("dex", "Dextrose concentration", "%"), num("rate", "Infusion rate", "mL/h"), num("w", "Weight", "kg")],
    compute: (v) => {
      if (!ok(v.n("dex"), v.n("rate"), v.n("w"))) return null;
      const g = r((v.n("dex") * v.n("rate")) / (6 * v.n("w")), 1);
      const [note, tone]: [string, Tone] = g > 10 ? ["Above 8–10 mg/kg/min: work up hyperinsulinism or other persistent hypoglycemia.", "danger"] : g > 8 ? ["Above 8 mg/kg/min: consider hyperinsulinism work-up.", "warn"] : ["Targets: term 4–6, preterm 6–8 mg/kg/min.", "ok"];
      return { value: `${g} mg/kg/min`, detail: `${note} Peripheral IV dextrose is generally limited to ≤ 12.5%.`, tone };
    },
    reference: "Adamkin DH. Pediatrics 2011;127(3):575-579"
  },
  reuse(tools, "bedside-schwartz", "pharm-bedside-schwartz", 16),
  reuse(ophthalmology, "hydroxychloroquine-dose", "pharm-hydroxychloroquine-dose", 17),
  reuse(tools, "basal-energy", "pharm-basal-energy", 18),
  reuse(toxicology, "ciwa-b", "pharm-ciwa-b", 19),
  reuse(tools, "acetaminophen-nac", "pharm-acetaminophen-nac", 20),
  reuse(toxicology, "phenytoin-correction", "pharm-phenytoin-correction", 21),
  reuse(radiationOncology, "hfa-icos-her2", "pharm-hfa-icos-her2", 22),
  reuse(anesthesiology, "intraop-fluids", "pharm-intraop-fluids", 24),
  reuse(tools, "insulin-sensitivity", "pharm-insulin-sensitivity", 25),
  reuse(toxicology, "antivenom-crofab", "pharm-antivenom-crofab", 26),
  reuse(toxicology, "atropine-dosing", "pharm-atropine-dosing", 27),
  reuse(urology, "body-fluid-balance", "pharm-body-fluid-balance", 28),
  reuse(transfusion, "cryo-fibrinogen", "pharm-cryo-fibrinogen", 30),
  reuse(toxicology, "digifab", "pharm-digifab", 31),
  reuse(transfusion, "dli-volume", "pharm-dli-volume", 32),
  reuse(toxicology, "ethanol-estimate", "pharm-ethanol-estimate", 33),
  reuse(toxicology, "fomepizole", "pharm-fomepizole", 35),
  reuse(radiationOncology, "hfa-icos-anthracycline", "pharm-hfa-icos-anthracycline", 36),
  reuse(radiationOncology, "hfa-icos-raf-mek", "pharm-hfa-icos-raf-mek", 37),
  reuse(radiationOncology, "hfa-icos-cml", "pharm-hfa-icos-cml", 38),
  reuse(radiationOncology, "hfa-icos-myeloma", "pharm-hfa-icos-myeloma", 39),
  reuse(radiationOncology, "hfa-icos-vegf", "pharm-hfa-icos-vegf", 40),
  reuse(toxicology, "hiet", "pharm-hiet", 41),
  reuse(tools, "paxlovid", "pharm-paxlovid", 42),
  reuse(transfusion, "iut-volume", "pharm-iut-volume", 43),
  guide("cholesterol-management", 44, "Management of Blood Cholesterol", "AHA/ACC multisociety cholesterol guideline, as a decision algorithm", ["cholesterol", "statin", "ldl", "ezetimibe", "pcsk9", "risk enhancers", "cac", "lipids", "aha", "acc"], [
    "Clinical ASCVD, age ≤ 75: high-intensity statin (goal LDL-C reduction ≥ 50%). Very high risk with LDL-C ≥ 70 on maximal statin: add ezetimibe, then a PCSK9 inhibitor. Age > 75: moderate- or high-intensity statin after risk discussion.",
    "LDL-C ≥ 190 mg/dL: high-intensity statin without risk calculation; add ezetimibe if LDL-C ≥ 100 on statin.",
    "Diabetes, age 40–75: moderate-intensity statin; high-intensity if multiple risk factors or age 50–75.",
    "Age 40–75, LDL-C 70–189, no diabetes, by 10-year risk: < 5% lifestyle; 5–7.4% moderate statin if risk enhancers; 7.5–19.9% moderate statin (CAC 0 may defer, CAC ≥ 100 favours statin); ≥ 20% high-intensity statin.",
    "Risk enhancers: family history of premature ASCVD, LDL-C ≥ 160, CKD, metabolic syndrome, preeclampsia or premature menopause, inflammatory disease, high-risk ethnicity, TG ≥ 175, Lp(a) ≥ 50 mg/dL, apoB ≥ 130, ABI < 0.9.",
    "Age 20–39: lifestyle; consider statin if family history of premature ASCVD and LDL-C ≥ 160.",
    "Follow-up: repeat lipids 4–12 weeks after starting, then every 3–12 months.",
  ], "Grundy SM et al. Circulation 2019;139:e1082-e1143"),
  reuse(transfusion, "rhig-dose", "pharm-rhig-dose", 45),
  reuse(toxicology, "naloxone-drip", "pharm-naloxone-drip", 46),
  reuse(transfusion, "neonatal-partial-exchange", "pharm-neonatal-partial-exchange", 47),
  reuse(urology, "periop-anticoagulation", "pharm-periop-anticoagulation", 48),
  reuse(transfusion, "pbsc-collection", "pharm-pbsc-collection", 49),
  reuse(transfusion, "plasma-dose", "pharm-plasma-dose", 50),
  guide("cvd-primary-prevention", 51, "Primary Prevention of Cardiovascular Disease (CVD)", "ACC/AHA primary prevention guideline, as a decision algorithm", ["primary prevention", "cardiovascular disease", "cvd", "blood pressure", "aspirin", "statin", "lifestyle", "aha", "acc"], [
    "Risk assessment: age 40–75, 10-year ASCVD risk with the Pooled Cohort Equations; age 20–39, estimate lifetime risk every 4–6 years.",
    "Lipids: follow Management of Blood Cholesterol for age 40–75 without ASCVD.",
    "Blood pressure: stage 1 (130–139/80–89) with 10-year risk ≥ 10%, or any stage 2 (≥ 140/90): start medicine, goal < 130/80. Stage 1 with risk < 10%: lifestyle, recheck in 3–6 months.",
    "Type 2 diabetes: lifestyle; metformin first line; SGLT2 inhibitor or GLP-1 RA if more risk factors.",
    "Aspirin: low dose may be considered at age 40–70 with higher ASCVD risk and low bleeding risk; not routinely at age > 70 or with high bleeding risk.",
    "Lifestyle: ≥ 150 min/week moderate (or 75 min vigorous) activity; diet of vegetables, fruit, legumes, nuts, whole grains and fish; weight loss if BMI ≥ 25; tobacco cessation at every visit.",
  ], "Arnett DK et al. Circulation 2019;140:e596-e646"),
  reuse(radiationOncology, "myeloma-bone-agents", "pharm-myeloma-bone-agents", 52),
  reuse(neurology, "tnk-dosing", "pharm-tnk-dosing", 53),
  reuse(neurology, "tpa-dosing", "pharm-tpa-dosing", 54),
  reuse(radiationOncology, "myeloma-treatment", "pharm-myeloma-treatment", 55),
];

/** Psychiatry tools; shared tools are reused under a psych- prefix. */
const lik = (opts: string[]) => (key: string, label: string) => sel(key, label, opts.map((o, i) => [o, i] as [string, number]));
const FREQ4 = lik(["Not at all (0)", "Several days (1)", "More than half the days (2)", "Nearly every day (3)"]);
const SEV5 = lik(["Not present (0)", "Mild (1)", "Moderate (2)", "Severe (3)", "Very severe (4)"]);
const QIDS4 = lik(["0", "1", "2", "3"]);
const MDI6 = lik(["At no time (0)", "Some of the time (1)", "Slightly less than half the time (2)", "Slightly more than half the time (3)", "Most of the time (4)", "All the time (5)"]);
const ASRS5 = lik(["Never", "Rarely", "Sometimes", "Often", "Very often"]);
const madrs = (key: string, label: string, a0: string, a2: string, a4: string, a6: string) => sel(key, label, [[`0 – ${a0}`, 0], ["1", 1], [`2 – ${a2}`, 2], ["3", 3], [`4 – ${a4}`, 4], ["5", 5], [`6 – ${a6}`, 6]]);
const dds = (key: string, label: string) => sel(key, label, [["Not a problem (1)", 1], ["Slight problem (2)", 2], ["Moderate problem (3)", 3], ["Somewhat serious (4)", 4], ["Serious problem (5)", 5], ["Very serious problem (6)", 6]]);
const SAFETY = "Self-harm item positive: assess suicide risk now, whatever the total.";
const psychiatry: Omit<Tool, "specialty">[] = [
  {
    id: "phq-9", number: 1, name: "PHQ-9 (Patient Health Questionnaire-9)", purpose: "Grades depression severity", kind: "score",
    keywords: ["phq-9", "phq9", "patient health questionnaire", "depression", "depression screening", "mood"],
    fields: [FREQ4("p1", "1. Little interest or pleasure in doing things"), FREQ4("p2", "2. Feeling down, depressed or hopeless"), FREQ4("p3", "3. Trouble falling or staying asleep, or sleeping too much"), FREQ4("p4", "4. Feeling tired or having little energy"), FREQ4("p5", "5. Poor appetite or overeating"), FREQ4("p6", "6. Feeling bad about yourself, or that you are a failure"), FREQ4("p7", "7. Trouble concentrating"), FREQ4("p8", "8. Moving or speaking slowly, or being fidgety or restless"), FREQ4("p9", "9. Thoughts that you would be better off dead, or of hurting yourself")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const b = band(v.total(), [[4, "0–4: minimal or none; monitor.", "ok"], [9, "5–9: mild; clinical judgement.", "info"], [14, "10–14: moderate; consider treatment.", "warn"], [19, "15–19: moderately severe; active treatment.", "danger"], [27, "20–27: severe; active treatment.", "danger"]]);
      return v.s("p9") > 0 ? { ...b, detail: `${b.detail} ${SAFETY}`, tone: "danger" } : b;
    },
    reference: "Kroenke K, Spitzer RL, Williams JB. J Gen Intern Med 2001;16(9):606-613"
  },
  {
    id: "gad-7", number: 2, name: "GAD-7 (General Anxiety Disorder-7)", purpose: "Grades anxiety severity", kind: "score",
    keywords: ["gad-7", "gad7", "generalized anxiety disorder", "anxiety", "anxiety screening", "worry"],
    fields: [FREQ4("g1", "1. Feeling nervous, anxious or on edge"), FREQ4("g2", "2. Not being able to stop or control worrying"), FREQ4("g3", "3. Worrying too much about different things"), FREQ4("g4", "4. Trouble relaxing"), FREQ4("g5", "5. Being so restless that it is hard to sit still"), FREQ4("g6", "6. Becoming easily annoyed or irritable"), FREQ4("g7", "7. Feeling afraid as if something awful might happen")],
    compute: points([[4, "0–4: minimal anxiety.", "ok"], [9, "5–9: mild; monitor.", "info"], [14, "10–14: moderate; further assessment or referral.", "warn"], [21, "15–21: severe; active treatment probably warranted.", "danger"]]),
    reference: "Spitzer RL, Kroenke K, Williams JB, Lowe B. Arch Intern Med 2006;166(10):1092-1097"
  },
  reuse(anesthesiology, "ciwa-ar", "psych-ciwa-ar", 3),
  reuse(palliative, "cows", "psych-cows", 4),
  reuse(neurology, "bfcrs", "psych-bfcrs", 6),
  {
    id: "audit-c", number: 7, name: "AUDIT-C for Alcohol Use", purpose: "Screens for unhealthy alcohol use", kind: "score",
    keywords: ["audit-c", "audit", "alcohol", "alcohol use disorder", "drinking", "alcohol screening"],
    fields: [sex,
      sel("q1", "How often a drink containing alcohol (past year)", [["Never (0)", 0], ["Monthly or less (1)", 1], ["2–4 times a month (2)", 2], ["2–3 times a week (3)", 3], ["≥ 4 times a week (4)", 4]]),
      sel("q2", "Drinks on a typical drinking day", [["1–2 (0)", 0], ["3–4 (1)", 1], ["5–6 (2)", 2], ["7–9 (3)", 3], ["≥ 10 (4)", 4]]),
      sel("q3", "How often ≥ 6 drinks on one occasion", [["Never (0)", 0], ["Less than monthly (1)", 1], ["Monthly (2)", 2], ["Weekly (3)", 3], ["Daily or almost daily (4)", 4]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.s("q1") + v.s("q2") + v.s("q3"), cut = v.s("sex") === 1 ? 4 : 3;
      const onlyQ1 = v.s("q2") === 0 && v.s("q3") === 0 && t > 0;
      if (t < cut) return { value: `${t} points · Negative`, detail: `Below the cut-off (≥ ${cut}).`, tone: "ok" };
      return { value: `${t} points · Positive`, detail: `${t >= 7 ? "≥ 7 suggests possible alcohol use disorder. " : ""}Further evaluation (full AUDIT, interview).${onlyQ1 ? " Points from Q1 only: likely drinking below limits; review recent intake." : ""}`, tone: t >= 7 ? "danger" : "warn" };
    },
    reference: "Bush K et al. Arch Intern Med 1998;158(16):1789-1795; Bradley KA et al. Alcohol Clin Exp Res 2007;31(7):1208-1217"
  },
  {
    id: "asrs", number: 8, name: "Adult Self-Report Scale (ASRS v1.1) for ADHD", purpose: "Screens for adult ADHD", kind: "score",
    keywords: ["asrs", "adhd", "attention deficit", "hyperactivity", "adult adhd", "screening"],
    fields: [ASRS5("a1", "1. Trouble wrapping up the final details of a project"), ASRS5("a2", "2. Difficulty getting things in order"), ASRS5("a3", "3. Problems remembering appointments or obligations"), ASRS5("a4", "4. Avoids or delays starting tasks that need a lot of thought"), ASRS5("a5", "5. Fidgets or squirms when sitting for a long time"), ASRS5("a6", "6. Feels overly active, as if driven by a motor")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const n = ["a1", "a2", "a3"].filter((k) => v.s(k) >= 2).length + ["a4", "a5", "a6"].filter((k) => v.s(k) >= 3).length;
      return n >= 4
        ? { value: `${n} of 6 · Positive`, detail: "Symptoms highly consistent with adult ADHD: further clinical assessment.", tone: "warn" }
        : { value: `${n} of 6 · Negative`, detail: "Negative screen (< 4 items in the shaded range).", tone: "ok" };
    },
    reference: "Kessler RC et al. Psychol Med 2005;35(2):245-256"
  },
  {
    id: "c-ssrs", number: 9, name: "Columbia Suicide Severity Rating Scale (C-SSRS)", purpose: "Screens for suicidal ideation and behaviour", kind: "score",
    keywords: ["c-ssrs", "columbia", "suicide", "suicidal ideation", "suicide risk", "self-harm"],
    fields: [chk("q1", "1. Wished you were dead or could go to sleep and not wake up (past month)"), chk("q2", "2. Actual thoughts of killing yourself (past month)"), chk("q3", "3. Thought about how you might do this (if Q2 yes)"), chk("q4", "4. Had some intention of acting on these thoughts (if Q2 yes)"), chk("q5", "5. Worked out details of a plan and intend to carry it out (if Q2 yes)"), chk("q6", "6. Ever done, started or prepared anything to end your life"), chk("q6b", "6b. Was this within the past 3 months?")],
    compute: (v) => {
      const recent = v.c("q6") && v.c("q6b");
      if (v.c("q4") || v.c("q5") || recent) return { value: "High risk", detail: "Immediately notify the physician and/or behavioural health; safety precautions (1:1 observation, remove means).", tone: "danger" };
      if (v.c("q3") || v.c("q6")) return { value: "Moderate risk", detail: "Behavioural health referral; consider safety precautions.", tone: "warn" };
      if (v.c("q1") || v.c("q2")) return { value: "Low risk", detail: "Behavioural health referral at discharge.", tone: "info" };
      return { value: "No risk identified", detail: "No risk identified on screen.", tone: "ok" };
    },
    reference: "Posner K et al. Am J Psychiatry 2011;168(12):1266-1277"
  },
  {
    id: "amt-10", number: 10, name: "Abbreviated Mental Test (AMT-10)", purpose: "Assesses cognitive impairment in the elderly", kind: "score",
    keywords: ["amt", "amt-10", "amts", "abbreviated mental test", "cognition", "dementia", "delirium", "elderly"],
    fields: [chk("age", "1. Age"), chk("time", "2. Time (nearest hour)"), chk("year", "3. Current year"), chk("addr", "4. Home address or name of place"), chk("people", "5. Recognises two people"), chk("dob", "6. Date of birth"), chk("ww1", "7. Year World War I started"), chk("head", "8. Current head of state"), chk("count", "9. Counts backwards 20 to 1"), chk("recall", "10. Recalls the address (42 West Street)")],
    compute: tally([[3, "0–3: severe cognitive impairment.", "danger"], [6, "4–6: moderate cognitive impairment.", "warn"], [10, "7–10: normal (many sources use < 8 as abnormal).", "ok"]]),
    reference: "Hodkinson HM. Age Ageing 1972;1(4):233-238"
  },
  reuse(tools, "dsm5-mdd", "psych-dsm5-mdd", 11),
  reuse(neurology, "moca", "psych-moca", 12),
  {
    id: "mdq", number: 13, name: "Mood Disorder Questionnaire (MDQ)", purpose: "Screens for bipolar spectrum disorder", kind: "score",
    keywords: ["mdq", "mood disorder questionnaire", "bipolar", "mania", "hypomania", "bipolar screening"],
    fields: [chk("a", "a. Felt so good or hyper that others thought you were not your normal self"), chk("b", "b. So irritable you shouted or started fights"), chk("c", "c. Much more self-confident than usual"), chk("d", "d. Much less sleep and did not miss it"), chk("e", "e. Much more talkative or spoke faster"), chk("f", "f. Racing thoughts"), chk("g", "g. Easily distracted"), chk("h", "h. Much more energy"), chk("i", "i. Much more active"), chk("j", "j. Much more social or outgoing"), chk("k", "k. Much more interested in sex"), chk("l", "l. Unusual, excessive, foolish or risky behaviour"), chk("m", "m. Spending money got you or your family into trouble"),
      sel("same", "Several of these happened during the same period", [["No", 0], ["Yes", 1]]),
      sel("prob", "How much of a problem did these cause", [["No problem", 0], ["Minor problem", 1], ["Moderate problem", 2], ["Serious problem", 3]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const n = cnt(v, ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m"]);
      return n >= 7 && v.s("same") === 1 && v.s("prob") >= 2
        ? { value: `${n} of 13 · Positive`, detail: "Positive screen for bipolar spectrum disorder: formal clinical assessment needed.", tone: "warn" }
        : { value: `${n} of 13 · Negative`, detail: "Needs ≥ 7 items, same period and a moderate or serious problem. A negative screen does not rule out bipolar II.", tone: "ok" };
    },
    reference: "Hirschfeld RM et al. Am J Psychiatry 2000;157(11):1873-1875"
  },
  {
    id: "madrs", number: 14, name: "Montgomery-Asberg Depression Rating Scale (MADRS)", purpose: "Grades depressive episode severity in adults", kind: "score",
    keywords: ["madrs", "montgomery asberg", "depression", "depression severity", "remission", "response"],
    fields: [madrs("m1", "1. Apparent sadness", "no sadness", "dispirited but brightens", "sad most of the time", "miserable all the time"), madrs("m2", "2. Reported sadness", "occasional", "sad but brightens", "pervasive", "continuous despondency"), madrs("m3", "3. Inner tension", "placid", "occasional edginess", "continuous tension", "unrelenting dread"), madrs("m4", "4. Reduced sleep", "as usual", "slight difficulty", "reduced by ≥ 2 h", "< 2–3 h"), madrs("m5", "5. Reduced appetite", "normal", "slightly reduced", "no appetite", "needs persuasion to eat"), madrs("m6", "6. Concentration difficulties", "none", "occasional", "reduces reading or conversation", "unable without great difficulty"), madrs("m7", "7. Lassitude", "hardly any", "difficulty starting", "difficulty with simple routine", "complete lassitude"), madrs("m8", "8. Inability to feel", "normal interest", "reduced enjoyment", "loss of interest", "emotionally paralysed"), madrs("m9", "9. Pessimistic thoughts", "none", "fluctuating self-reproach", "persistent self-accusation", "delusions of ruin"), madrs("m10", "10. Suicidal thoughts", "enjoys life", "weary of life", "better off dead, no plan", "explicit plans")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const b = band(v.total(), [[6, "0–6: normal / symptom absent.", "ok"], [19, "7–19: mild depression.", "info"], [34, "20–34: moderate depression.", "warn"], [60, "35–60: severe depression.", "danger"]]);
      return v.s("m10") >= 4 ? { ...b, detail: `${b.detail} Suicidal thoughts ≥ 4: assess suicide risk now.`, tone: "danger" } : b;
    },
    reference: "Montgomery SA, Asberg M. Br J Psychiatry 1979;134:382-389; Snaith RP et al. Br J Psychiatry 1986;148:599-601"
  },
  reuse(rehab, "pawss", "psych-pawss", 15),
  reuse(obgyn, "epds", "psych-epds", 17),
  reuse(neurology, "rass", "psych-rass", 18),
  {
    id: "dsm5-bipolar", number: 19, name: "DSM-5 Criteria for Bipolar Disorder", purpose: "Diagnostic criteria for bipolar disorder", kind: "score",
    keywords: ["dsm-5", "bipolar", "bipolar i", "bipolar ii", "mania", "hypomania", "manic episode"],
    fields: [chk("A", "A. Elevated, expansive or irritable mood AND increased activity or energy"), chk("irr", "Mood is irritable only"),
      sel("dur", "Duration", [["≥ 7 days (or any duration if hospitalised)", 2], ["4–6 consecutive days", 1], ["< 4 days", 0]]),
      chk("b1", "B1. Inflated self-esteem or grandiosity"), chk("b2", "B2. Decreased need for sleep"), chk("b3", "B3. More talkative or pressured speech"), chk("b4", "B4. Flight of ideas or racing thoughts"), chk("b5", "B5. Distractibility"), chk("b6", "B6. Increased goal-directed activity or agitation"), chk("b7", "B7. Excessive risky activities"),
      chk("sev", "Marked impairment, hospitalisation or psychotic features"), chk("obs", "Change in functioning observable by others"), chk("ns", "Not attributable to a substance or medical condition"), chk("mde", "History of a major depressive episode"), chk("nx", "Not better explained by a schizophrenia spectrum disorder")],
    compute: (v) => {
      const dur = v.s("dur");
      if (!Number.isFinite(dur)) return null;
      const b = cnt(v, ["b1", "b2", "b3", "b4", "b5", "b6", "b7"]), bok = b >= (v.c("irr") ? 4 : 3);
      const base = v.c("A") && bok && v.c("ns");
      if (base && dur === 2 && v.c("sev") && v.c("nx")) return { value: "Meets criteria for Bipolar I disorder", detail: `Manic episode (${b} B symptoms). Depression is not required.`, tone: "danger" };
      if (base && dur >= 1 && v.c("obs") && !v.c("sev") && v.c("mde") && v.c("nx")) return { value: "Meets criteria for Bipolar II disorder", detail: `Hypomanic episode (${b} B symptoms) plus a major depressive episode, never manic.`, tone: "warn" };
      return { value: "Criteria not met", detail: `${b} B symptoms (need ${v.c("irr") ? 4 : 3}). Consider cyclothymic or other specified bipolar disorder.`, tone: "ok" };
    },
    reference: "American Psychiatric Association. DSM-5, 2013"
  },
  {
    id: "ace-score", number: 20, name: "Adverse Childhood Experiences (ACE) Score", purpose: "Screens for adverse childhood experiences", kind: "score",
    keywords: ["ace", "adverse childhood experiences", "trauma", "childhood abuse", "neglect", "household dysfunction"],
    fields: [chk("e1", "1. Emotional abuse"), chk("e2", "2. Physical abuse"), chk("e3", "3. Sexual abuse"), chk("e4", "4. Emotional neglect"), chk("e5", "5. Physical neglect"), chk("e6", "6. Parental separation or divorce"), chk("e7", "7. Mother or stepmother treated violently"), chk("e8", "8. Household substance abuse"), chk("e9", "9. Household mental illness or suicide attempt"), chk("e10", "10. Household member incarcerated")],
    compute: tally([[0, "No adverse childhood experiences reported.", "ok"], [3, "1–3: graded rise in health risk; offer trauma-informed support.", "info"], [10, "≥ 4: high risk (≈ 4–12× for alcoholism, drug use, depression, suicide attempt).", "danger"]]),
    reference: "Felitti VJ et al. Am J Prev Med 1998;14(4):245-258"
  },
  reuse(neurology, "cam-icu", "psych-cam-icu", 21),
  reuse(neurology, "aims", "psych-aims", 22),
  {
    id: "gds-15", number: 23, name: "Geriatric Depression Scale (GDS-15)", purpose: "Screens for depression in older adults", kind: "score",
    keywords: ["gds", "gds-15", "geriatric depression scale", "depression", "elderly", "older adults"],
    fields: [chk("d1", "1. Not basically satisfied with life"), chk("d2", "2. Dropped many activities and interests"), chk("d3", "3. Feels life is empty"), chk("d4", "4. Often gets bored"), chk("d5", "5. Not in good spirits most of the time"), chk("d6", "6. Afraid something bad is going to happen"), chk("d7", "7. Does not feel happy most of the time"), chk("d8", "8. Often feels helpless"), chk("d9", "9. Prefers to stay at home"), chk("d10", "10. More problems with memory than most"), chk("d11", "11. Does not think it is wonderful to be alive"), chk("d12", "12. Feels pretty worthless"), chk("d13", "13. Does not feel full of energy"), chk("d14", "14. Feels the situation is hopeless"), chk("d15", "15. Thinks most people are better off")],
    compute: tally([[4, "0–4: no clinically significant depressive symptoms.", "ok"], [7, "5–7: suggests mild depression; follow up.", "info"], [9, "8–9: suggests moderate depression.", "warn"], [15, "10–15: suggests severe depression.", "danger"]]),
    reference: "Sheikh JI, Yesavage JA. Clin Gerontol 1986;5(1-2):165-173"
  },
  {
    id: "ham-a", number: 24, name: "Hamilton Anxiety Scale (HAM-A)", purpose: "Rates anxiety level", kind: "score",
    keywords: ["ham-a", "hama", "hamilton anxiety", "anxiety", "anxiety severity"],
    fields: [SEV5("h1", "1. Anxious mood"), SEV5("h2", "2. Tension"), SEV5("h3", "3. Fears"), SEV5("h4", "4. Insomnia"), SEV5("h5", "5. Intellectual (concentration, memory)"), SEV5("h6", "6. Depressed mood"), SEV5("h7", "7. Somatic (muscular)"), SEV5("h8", "8. Somatic (sensory)"), SEV5("h9", "9. Cardiovascular"), SEV5("h10", "10. Respiratory"), SEV5("h11", "11. Gastrointestinal"), SEV5("h12", "12. Genitourinary"), SEV5("h13", "13. Autonomic"), SEV5("h14", "14. Behaviour at interview")],
    compute: points([[17, "≤ 17: mild anxiety.", "ok"], [24, "18–24: mild to moderate anxiety.", "info"], [30, "25–30: moderate to severe anxiety.", "warn"], [56, "> 30: severe anxiety.", "danger"]]),
    reference: "Hamilton M. Br J Med Psychol 1959;32(1):50-55"
  },
  reuse(toxicology, "ciwa-b", "psych-ciwa-b", 25),
  reuse(palliative, "abbey-pain", "psych-abbey-pain", 26),
  {
    id: "amt-4", number: 27, name: "Abbreviated Mental Test 4 (AMT-4)", purpose: "Brief cognitive screen in the elderly", kind: "score",
    keywords: ["amt-4", "amt4", "abbreviated mental test", "cognition", "delirium", "dementia", "elderly"],
    fields: [chk("age", "1. Age"), chk("dob", "2. Date of birth"), chk("place", "3. Place (name of hospital or building)"), chk("year", "4. Current year")],
    compute: tally([[3, "< 4: abnormal cognition; fuller assessment (AMT-10, 4AT, MoCA); consider delirium or dementia.", "warn"], [4, "4: normal cognition.", "ok"]]),
    reference: "Swain DG, Nightingale PG. Clin Rehabil 1997;11(3):243-248; Schofield I et al. Age Ageing 2010;39(3):324-326"
  },
  reuse(neurology, "awol", "psych-awol", 28),
  {
    id: "bars", number: 29, name: "Behavioral Activity Rating Scale (BARS)", purpose: "Grades agitation in ED and psychiatric settings", kind: "score",
    keywords: ["bars", "behavioral activity rating scale", "agitation", "sedation", "emergency psychiatry", "restraint"],
    fields: [sel("b", "Observed behaviour", [["1 – Difficult or unable to rouse", 1], ["2 – Asleep, responds normally to contact", 2], ["3 – Drowsy, appears sedated", 3], ["4 – Quiet and awake (normal activity)", 4], ["5 – Overt activity, calms with instructions", 5], ["6 – Extremely or continuously active, no restraint needed", 6], ["7 – Violent, requires restraint", 7]])],
    compute: (v) => {
      const b = v.s("b");
      if (!Number.isFinite(b)) return null;
      const [d, tone]: [string, Tone] = b <= 3 ? ["1–3: sedated; additional medical work-up may be needed.", "warn"] : b === 4 ? ["4: normal activity; no intervention needed.", "ok"] : b <= 6 ? ["5–6: agitation; verbal de-escalation or behavioural interventions.", "warn"] : ["7: likely needs physical restraint and/or medication.", "danger"];
      return { value: `BARS ${b}`, detail: d, tone };
    },
    reference: "Swift RH et al. J Clin Psychiatry 2002;63(11):1018-1023"
  },
  reuse(rehab, "bam", "psych-bam", 30),
  reuse(anesthesiology, "baws", "psych-baws", 31),
  reuse(sleep, "cage", "psych-cage", 32),
  reuse(tools, "capd", "psych-capd", 33),
  reuse(neurology, "acep-psych", "psych-acep-psych", 34),
  {
    id: "dds-17", number: 35, name: "Diabetes Distress Scale (DDS17)", purpose: "Measures diabetes-related emotional distress", kind: "score",
    keywords: ["dds", "dds17", "diabetes distress", "diabetes", "emotional burden", "regimen distress"],
    fields: [dds("eb1", "EB. Diabetes takes too much mental and physical energy"), dds("eb2", "EB. Angry, scared or depressed about living with diabetes"), dds("eb3", "EB. Diabetes controls my life"), dds("eb4", "EB. Will end up with complications whatever I do"), dds("eb5", "EB. Overwhelmed by the demands of diabetes"),
      dds("pd1", "PD. Doctor does not know enough about diabetes"), dds("pd2", "PD. Doctor does not give clear directions"), dds("pd3", "PD. Doctor does not take concerns seriously"), dds("pd4", "PD. No doctor to see regularly"),
      dds("rd1", "RD. Not testing blood sugar often enough"), dds("rd2", "RD. Often failing with my regimen"), dds("rd3", "RD. Not confident in day-to-day management"), dds("rd4", "RD. Not sticking to my meal plan"), dds("rd5", "RD. Not motivated to keep up self-management"),
      dds("id1", "ID. Friends or family not supportive of self-care"), dds("id2", "ID. Friends or family do not appreciate how hard it is"), dds("id3", "ID. Friends or family do not give emotional support")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const m = (p: string, n: number) => r(Array.from({ length: n }, (_, i) => v.s(`${p}${i + 1}`)).reduce((a, b) => a + b, 0) / n, 1);
      const total = r(v.total() / 17, 1);
      const lvl = (x: number) => (x < 2 ? "little or none" : x < 3 ? "moderate" : "high");
      const tone: Tone = total < 2 ? "ok" : total < 3 ? "warn" : "danger";
      return { value: `${total} · ${lvl(total)[0].toUpperCase()}${lvl(total).slice(1)} distress`, detail: `Emotional burden ${m("eb", 5)} · Physician ${m("pd", 4)} · Regimen ${m("rd", 5)} · Interpersonal ${m("id", 3)}. ≥ 2.0 is worth clinical attention.`, tone };
    },
    reference: "Polonsky WH et al. Diabetes Care 2005;28(3):626-631; Fisher L et al. Diabetes Care 2012;35(2):259-264"
  },
  reuse(toxicology, "dire", "psych-dire", 36),
  reuse(rehab, "dast-10", "psych-dast-10", 37),
  {
    id: "dsm5-bed", number: 38, name: "DSM-5 Criteria for Binge Eating Disorder", purpose: "Diagnostic criteria for binge eating disorder", kind: "score",
    keywords: ["dsm-5", "binge eating disorder", "bed", "eating disorder", "binge"],
    fields: [chk("a1", "A1. Eats a definitely larger amount in a discrete period"), chk("a2", "A2. Lack of control over eating during the episode"),
      chk("b1", "B1. Eating much more rapidly than normal"), chk("b2", "B2. Eating until uncomfortably full"), chk("b3", "B3. Eating large amounts when not hungry"), chk("b4", "B4. Eating alone from embarrassment"), chk("b5", "B5. Disgusted, depressed or guilty afterwards"),
      chk("C", "C. Marked distress about binge eating"), chk("D", "D. On average ≥ 1 per week for 3 months"), chk("E", "E. No recurrent compensatory behaviour; not only during bulimia or anorexia"), num("n", "Binge episodes per week", "/week")],
    compute: (v) => {
      const b = cnt(v, ["b1", "b2", "b3", "b4", "b5"]);
      const miss = [!(v.c("a1") && v.c("a2")) && "A", b < 3 && "B (≥ 3)", !v.c("C") && "C", !v.c("D") && "D", !v.c("E") && "E"].filter(Boolean);
      if (miss.length) return { value: "Criteria not met", detail: `Missing: ${miss.join(", ")}.`, tone: "ok" };
      const n = v.n("n");
      const sev = !Number.isFinite(n) ? "" : n >= 14 ? " · Extreme" : n >= 8 ? " · Severe" : n >= 4 ? " · Moderate" : " · Mild";
      return { value: `Meets DSM-5 criteria for binge eating disorder${sev}`, detail: "Severity: 1–3 episodes/week mild, 4–7 moderate, 8–13 severe, ≥ 14 extreme.", tone: "warn" };
    },
    reference: "American Psychiatric Association. DSM-5, 2013"
  },
  {
    id: "dsm5-ptsd", number: 39, name: "DSM-5 Criteria for Posttraumatic Stress Disorder", purpose: "Diagnostic criteria for PTSD", kind: "score",
    keywords: ["dsm-5", "ptsd", "posttraumatic stress disorder", "trauma", "intrusion", "avoidance"],
    fields: [chk("a1", "A. Directly experienced the event"), chk("a2", "A. Witnessed it in person"), chk("a3", "A. Learned it happened to a close family member or friend"), chk("a4", "A. Repeated or extreme exposure to aversive details"),
      chk("b1", "B. Intrusive memories"), chk("b2", "B. Distressing dreams"), chk("b3", "B. Flashbacks or dissociative reactions"), chk("b4", "B. Intense distress at cues"), chk("b5", "B. Marked physiological reactions to cues"),
      chk("c1", "C. Avoids memories, thoughts or feelings"), chk("c2", "C. Avoids external reminders"),
      chk("d1", "D. Cannot remember an important aspect"), chk("d2", "D. Persistent negative beliefs"), chk("d3", "D. Distorted blame of self or others"), chk("d4", "D. Persistent negative emotional state"), chk("d5", "D. Diminished interest in activities"), chk("d6", "D. Detachment from others"), chk("d7", "D. Inability to feel positive emotions"),
      chk("e1", "E. Irritability or angry outbursts"), chk("e2", "E. Reckless or self-destructive behaviour"), chk("e3", "E. Hypervigilance"), chk("e4", "E. Exaggerated startle"), chk("e5", "E. Poor concentration"), chk("e6", "E. Sleep disturbance"),
      chk("F", "F. Duration > 1 month"), chk("G", "G. Clinically significant distress or impairment"), chk("H", "H. Not attributable to a substance or medical condition")],
    compute: (v) => {
      const k = (p: string, n: number) => cnt(v, Array.from({ length: n }, (_, i) => `${p}${i + 1}`));
      const miss = [k("a", 4) < 1 && "A", k("b", 5) < 1 && "B", k("c", 2) < 1 && "C", k("d", 7) < 2 && "D (≥ 2)", k("e", 6) < 2 && "E (≥ 2)", !v.c("F") && "F", !v.c("G") && "G", !v.c("H") && "H"].filter(Boolean);
      return miss.length
        ? { value: "Criteria not met", detail: `Falls short on: ${miss.join(", ")}.`, tone: "ok" }
        : { value: "Meets DSM-5 criteria for PTSD", detail: "Add specifiers: with dissociative symptoms; with delayed expression (≥ 6 months). For adults and children > 6 years.", tone: "warn" };
    },
    reference: "American Psychiatric Association. DSM-5, 2013"
  },
  reuse(tools, "eat-sleep-console", "psych-eat-sleep-console", 40),
  {
    id: "pss-3", number: 41, name: "ED-SAFE Patient Safety Screener 3 (PSS-3)", purpose: "Screens ED patients for suicidality", kind: "score",
    keywords: ["pss-3", "ed-safe", "patient safety screener", "suicide", "suicidality", "emergency department"],
    fields: [chk("q1", "1. Felt down, depressed or hopeless (past 2 weeks)"), chk("q2", "2. Thoughts of killing yourself (past 2 weeks)"), chk("q3", "3. Ever attempted to kill yourself"),
      sel("q3b", "If yes: when was the last attempt?", [["Not applicable", 0], ["Today", 3], ["Within 30 days", 2], ["1–6 months ago", 1], ["More than 6 months ago", 0]])],
    compute: (v) => {
      const recent = v.c("q3") && v.s("q3b") > 0;
      if (v.c("q2") || v.c("q3")) return { value: "Positive screen", detail: `Further suicide risk assessment (e.g. C-SSRS) and consider mental health consult.${recent ? " Attempt within 6 months: higher risk." : ""}`, tone: "danger" };
      return { value: "Negative screen", detail: v.c("q1") ? "No further suicide screening this visit; depressed mood: consider depression evaluation." : "No further suicide screening required this visit.", tone: v.c("q1") ? "info" : "ok" };
    },
    reference: "Boudreaux ED et al. Am J Prev Med 2015;49(4):e61-e71"
  },
  reuse(toxicology, "gmaws", "psych-gmaws", 43),
  reuse(tools, "heads-ed", "psych-heads-ed", 44),
  reuse(palliative, "iwg2-alzheimer", "psych-iwg2-alzheimer", 45),
  reuse(rehab, "katz-adl", "psych-katz-adl", 46),
  {
    id: "mdi", number: 47, name: "Major Depression Index (MDI)", purpose: "Screens for depression", kind: "score",
    keywords: ["mdi", "major depression index", "depression", "who", "dsm-iv", "icd-10"],
    fields: [MDI6("m1", "1. Low in spirits or sad"), MDI6("m2", "2. Lost interest in daily activities"), MDI6("m3", "3. Lacking energy and strength"), MDI6("m4", "4. Less self-confident"), MDI6("m5", "5. Bad conscience or guilt"), MDI6("m6", "6. Life not worth living"), MDI6("m7", "7. Difficulty concentrating"), MDI6("m8a", "8a. Very restless"), MDI6("m8b", "8b. Subdued or slowed down"), MDI6("m9", "9. Trouble sleeping"), MDI6("m10a", "10a. Reduced appetite"), MDI6("m10b", "10b. Increased appetite")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = (k: string) => v.s(k), i8 = Math.max(s("m8a"), s("m8b")), i10 = Math.max(s("m10a"), s("m10b"));
      const total = s("m1") + s("m2") + s("m3") + s("m4") + s("m5") + s("m6") + s("m7") + i8 + s("m9") + i10;
      const core = [s("m1") >= 4, s("m2") >= 4];
      const present = core.filter(Boolean).length + (s("m3") >= 4 ? 1 : 0) + [Math.max(s("m4"), s("m5")), s("m6"), s("m7"), i8, s("m9"), i10].filter((x) => x >= 3).length;
      const md = present >= 5 && (core[0] || core[1]);
      const [lab, tone]: [string, Tone] = total < 20 ? ["No depression", "ok"] : total < 25 ? ["Mild", "info"] : total < 30 ? ["Moderate", "warn"] : ["Severe", "danger"];
      return { value: `${total} points · ${lab}`, detail: `DSM-IV algorithm for major depression: ${md ? "met" : "not met"} (${present} of 9 symptoms).${s("m6") > 0 ? ` ${SAFETY}` : ""}`, tone: s("m6") > 0 ? "danger" : tone };
    },
    reference: "Bech P et al. J Affect Disord 2001;66(2-3):159-164"
  },
  guide("dyspepsia-management", 48, "Management of Dyspepsia", "ACG/CAG dyspepsia guideline", ["dyspepsia", "h. pylori", "helicobacter", "ppi", "endoscopy", "functional dyspepsia", "acg"], [
    "Age ≥ 60: upper endoscopy to exclude upper GI neoplasia.",
    "Age < 60: routine endoscopy not recommended, even with alarm features alone; consider case by case (e.g. significant weight loss or several alarm features).",
    "Age < 60: non-invasive H. pylori test; if positive, eradicate and confirm eradication.",
    "H. pylori negative, or symptoms persist after eradication: empirical PPI for 4–8 weeks.",
    "No response to PPI: tricyclic antidepressant (e.g. low-dose amitriptyline); then prokinetic therapy.",
    "Persisting functional dyspepsia: psychological therapies.",
    "Routine motility studies not recommended; gastric emptying test only if gastroparesis is strongly suspected.",
  ], "Moayyedi PM et al. Am J Gastroenterol 2017;112(7):988-1013"),
  reuse(palliative, "nincds-adrda", "psych-nincds-adrda", 49),
  reuse(toxicology, "ort", "psych-ort", 50),
  {
    id: "pc-ptsd-5", number: 51, name: "Primary Care PTSD Screen for DSM-5 (PC-PTSD-5)", purpose: "Screens for PTSD in primary care", kind: "score",
    keywords: ["pc-ptsd-5", "ptsd", "posttraumatic stress", "trauma", "primary care", "screening"],
    fields: [chk("tr", "Ever experienced a traumatic event", 0), chk("p1", "1. Nightmares or unwanted thoughts about the event"), chk("p2", "2. Tried hard not to think about it or avoided reminders"), chk("p3", "3. Constantly on guard, watchful or easily startled"), chk("p4", "4. Felt numb or detached"), chk("p5", "5. Felt guilty or unable to stop blaming yourself or others")],
    compute: (v) => {
      if (!v.c("tr")) return { value: "0 points", detail: "No trauma exposure: screen ends.", tone: "ok" };
      return band(v.total(), [[3, "< 4: negative screen (some settings use ≥ 3).", "ok"], [5, "≥ 4: positive; structured assessment (e.g. CAPS-5, PCL-5).", "warn"]]);
    },
    reference: "Prins A et al. J Gen Intern Med 2016;31(10):1206-1211"
  },
  {
    id: "qids-sr16", number: 52, name: "Quick Inventory of Depressive Symptomatology (QIDS)", purpose: "Self-rated depression symptom scale", kind: "score",
    keywords: ["qids", "qids-sr16", "quick inventory of depressive symptomatology", "depression", "self-rated"],
    fields: [QIDS4("q1", "1. Falling asleep"), QIDS4("q2", "2. Sleep during the night"), QIDS4("q3", "3. Waking up too early"), QIDS4("q4", "4. Sleeping too much"), QIDS4("q5", "5. Feeling sad"), QIDS4("q6", "6. Decreased appetite"), QIDS4("q7", "7. Increased appetite"), QIDS4("q8", "8. Decreased weight"), QIDS4("q9", "9. Increased weight"), QIDS4("q10", "10. Concentration and decision making"), QIDS4("q11", "11. View of myself"), QIDS4("q12", "12. Thoughts of death or suicide"), QIDS4("q13", "13. General interest"), QIDS4("q14", "14. Energy level"), QIDS4("q15", "15. Feeling slowed down"), QIDS4("q16", "16. Feeling restless")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = (k: string) => v.s(k), mx = (...k: string[]) => Math.max(...k.map(s));
      const t = mx("q1", "q2", "q3", "q4") + s("q5") + mx("q6", "q7", "q8", "q9") + s("q10") + s("q11") + s("q12") + s("q13") + s("q14") + mx("q15", "q16");
      const b = band(t, [[5, "0–5: no depression.", "ok"], [10, "6–10: mild.", "info"], [15, "11–15: moderate.", "warn"], [20, "16–20: severe.", "danger"], [27, "21–27: very severe.", "danger"]]);
      return s("q12") >= 1 ? { ...b, detail: `${b.detail} ${SAFETY}`, tone: "danger" } : b;
    },
    reference: "Rush AJ et al. Biol Psychiatry 2003;54(5):573-583"
  },
  reuse(toxicology, "ort-oud", "psych-ort-oud", 53),
  {
    id: "rome-iv-ibs", number: 54, name: "Rome IV Diagnostic Criteria for Irritable Bowel Syndrome (IBS)", purpose: "Rome IV criteria for IBS", kind: "score",
    keywords: ["rome iv", "ibs", "irritable bowel syndrome", "bristol stool", "functional bowel", "abdominal pain"],
    fields: [chk("pain", "Recurrent abdominal pain ≥ 1 day/week in the last 3 months"), chk("r1", "Related to defecation"), chk("r2", "Change in stool frequency"), chk("r3", "Change in stool form"), chk("on", "Symptom onset ≥ 6 months before diagnosis"),
      num("hard", "Bowel movements Bristol 1–2 (hard)", "%"), num("loose", "Bowel movements Bristol 6–7 (loose)", "%")],
    compute: (v) => {
      const n = cnt(v, ["r1", "r2", "r3"]);
      if (!(v.c("pain") && n >= 2 && v.c("on"))) return { value: "Criteria not met", detail: "Needs recurrent pain, ≥ 2 associated features and onset ≥ 6 months.", tone: "ok" };
      const h = v.n("hard"), l = v.n("loose");
      const sub = !Number.isFinite(h) || !Number.isFinite(l) ? "" : h > 25 && l > 25 ? " (IBS-M)" : h > 25 && l < 25 ? " (IBS-C)" : l > 25 && h < 25 ? " (IBS-D)" : " (IBS-U)";
      return { value: `Meets Rome IV criteria for IBS${sub}`, detail: "Check alarm features (age > 50 unscreened, bleeding, weight loss, nocturnal symptoms, anaemia, family history) before labelling IBS.", tone: "warn" };
    },
    reference: "Lacy BE et al. Gastroenterology 2016;150(6):1393-1407"
  },
  {
    id: "smast", number: 55, name: "Short Michigan Alcoholism Screening Test (SMAST)", purpose: "Screens for alcohol abuse", kind: "score",
    keywords: ["smast", "michigan alcoholism screening test", "mast", "alcohol", "alcohol abuse"],
    fields: [chk("s1", "1. Does not feel a normal drinker"), chk("s2", "2. Spouse or relative worried or complained"), chk("s3", "3. Ever felt guilty about drinking"), chk("s4", "4. Friends or relatives do not think a normal drinker"), chk("s5", "5. Not able to stop drinking when wanted"), chk("s6", "6. Ever attended Alcoholics Anonymous"), chk("s7", "7. Drinking created problems with spouse or relative"), chk("s8", "8. Trouble at work because of drinking"), chk("s9", "9. Neglected obligations ≥ 2 days in a row"), chk("s10", "10. Ever sought help for drinking"), chk("s11", "11. Ever in hospital because of drinking"), chk("s12", "12. Ever arrested for drunk driving"), chk("s13", "13. Ever arrested for other drunken behaviour")],
    compute: tally([[2, "0–2: low risk; repeat screening as needed.", "ok"], [3, "3: borderline; possible early alcohol problem.", "warn"], [13, "≥ 4: high risk, likely alcohol abuse; full assessment.", "danger"]]),
    reference: "Selzer ML, Vinokur A, van Rooijen L. J Stud Alcohol 1975;36(1):117-126"
  },
  {
    id: "smast-g", number: 56, name: "Short Michigan Alcoholism Screening Test-Geriatric Version (SMAST-G)", purpose: "Screens for alcohol abuse in the elderly", kind: "score",
    keywords: ["smast-g", "geriatric", "elderly", "alcohol", "alcohol abuse", "michigan"],
    fields: [chk("g1", "1. Underestimates how much they drink"), chk("g2", "2. Skipped a meal after a few drinks"), chk("g3", "3. Drinks decrease shakiness or tremors"), chk("g4", "4. Alcohol makes it hard to remember parts of the day"), chk("g5", "5. Drinks to relax or calm nerves"), chk("g6", "6. Drinks to take mind off problems"), chk("g7", "7. Increased drinking after a loss"), chk("g8", "8. Doctor or nurse worried about drinking"), chk("g9", "9. Made rules to manage drinking"), chk("g10", "10. When lonely, a drink helps")],
    compute: tally([[1, "0–1: negative screen.", "ok"], [10, "≥ 2: suggests an alcohol problem; further assessment.", "warn"]]),
    reference: "Blow FC et al. Alcohol Clin Exp Res 1998;22(Suppl):131A"
  },
  reuse(sleep, "stanford-sleepiness", "psych-stanford-sleepiness", 57),
  reuse(tools, "crafft", "psych-crafft", 58),
  {
    id: "scoff", number: 59, name: "The Sick, Control, One, Fat, Food (SCOFF) Questionnaire", purpose: "Screens for eating disorders", kind: "score",
    keywords: ["scoff", "eating disorder", "anorexia nervosa", "bulimia nervosa", "screening"],
    fields: [chk("s", "Makes self Sick because uncomfortably full"), chk("c", "Worries about lost Control over eating"), chk("o", "Lost more than One stone (6.35 kg) in 3 months"), chk("f1", "Believes self Fat when others say too thin"), chk("f2", "Food dominates life")],
    compute: tally([[1, "0–1: negative screen.", "ok"], [5, "≥ 2: positive screen for anorexia or bulimia nervosa; further evaluation.", "warn"]]),
    reference: "Morgan JF, Reid F, Lacey JH. BMJ 1999;319(7223):1467-1468"
  },
];

/** Pulmonology tools; shared tools are reused under a pulm- prefix. */
/** Points from ascending cut-offs: x below edges[0] gets pts[0], at or above edges[i] gets pts[i + 1]. */
const tier = (x: number, edges: number[], pts: number[]) => { let i = 0; while (i < edges.length && x >= edges[i]) i++; return pts[i]; };
const fio2 = (x: number) => (x > 1 ? x / 100 : x);
const opt = (v: Values, k: string) => { const x = v.n(k); return Number.isFinite(x) ? x : NaN; };
const pulmonology: Omit<Tool, "specialty">[] = [
  {
    id: "wells-pe", number: 1, name: "Wells' Criteria for Pulmonary Embolism", purpose: "Pre-test probability of PE", kind: "score",
    keywords: ["wells", "pulmonary embolism", "pe", "pre-test probability", "ctpa", "d-dimer"],
    fields: [chk("dvt", "Clinical signs and symptoms of DVT", 3), chk("likely", "PE is the #1 diagnosis or equally likely", 3), chk("hr", "Heart rate > 100", 1.5), chk("imm", "Immobilisation ≥ 3 days or surgery in previous 4 weeks", 1.5), chk("prior", "Previous PE or DVT", 1.5), chk("hem", "Haemoptysis", 1), chk("ca", "Malignancy (treatment within 6 months or palliative)", 1)],
    compute: (v) => {
      const t = v.total();
      const [lab, d, tone]: [string, string, Tone] = t <= 1 ? ["Low risk", "PE ~1.3%: consider PERC; if not met, D-dimer.", "ok"] : t <= 6 ? ["Moderate risk", "PE ~16.2%: high-sensitivity D-dimer; CTPA if positive.", "warn"] : ["High risk", "PE ~40.6%: CTPA (or V/Q) directly.", "danger"];
      return { value: `${t} ${t === 1 ? "point" : "points"} · ${lab}`, detail: `${d} Two-tier: ${t <= 4 ? "PE unlikely (≤ 4)" : "PE likely (> 4)"}.`, tone };
    },
    reference: "Wells PS et al. Thromb Haemost 2000;83(3):416-420; Wells PS et al. Ann Intern Med 2001;135(2):98-107"
  },
  reuse(tools, "ideal-body-weight", "pulm-ideal-body-weight", 2),
  reuse(anesthesiology, "stop-bang", "pulm-stop-bang", 3),
  {
    id: "perc", number: 4, name: "PERC Rule for Pulmonary Embolism", purpose: "Rules out PE in low pre-test probability", kind: "score",
    keywords: ["perc", "pulmonary embolism rule-out criteria", "pe", "rule out", "d-dimer"],
    fields: [chk("age", "Age ≥ 50"), chk("hr", "Heart rate ≥ 100"), chk("sat", "SaO2 on room air < 95%"), chk("leg", "Unilateral leg swelling"), chk("hem", "Haemoptysis"), chk("surg", "Recent surgery or trauma (≤ 4 weeks, general anaesthesia)"), chk("prior", "Prior PE or DVT"), chk("horm", "Hormone use")],
    compute: (v) => {
      const n = v.total();
      return n === 0
        ? { value: "PERC negative", detail: "With low gestalt (< 15%), PE ruled out without D-dimer (risk < 2%).", tone: "ok" }
        : { value: `PERC positive (${n} of 8)`, detail: "Cannot rule out PE: proceed to D-dimer or Wells/Geneva pathway. Not validated in pregnancy.", tone: "warn" };
    },
    reference: "Kline JA et al. J Thromb Haemost 2004;2(8):1247-1255; J Thromb Haemost 2008;6(5):772-780"
  },
  reuse(anesthesiology, "ariscat", "pulm-ariscat", 5),
  reuse(tools, "steroid-conversion", "pulm-steroid-conversion", 6),
  reuse(rehab, "curb-65", "pulm-curb-65", 7),
  {
    id: "psi-port", number: 8, name: "PSI/PORT Score: Pneumonia Severity Index for CAP", purpose: "CAP mortality in adults", kind: "score",
    keywords: ["psi", "port", "pneumonia severity index", "community-acquired pneumonia", "cap", "pneumonia"],
    fields: [sex, num("age", "Age", "years"), chk("nh", "Nursing home resident", 10),
      chk("neo", "Neoplastic disease", 30), chk("liv", "Liver disease", 20), chk("chf", "Congestive heart failure", 10), chk("cvd", "Cerebrovascular disease", 10), chk("ren", "Renal disease", 10),
      chk("ams", "Altered mental status", 20), chk("rr", "Respiratory rate ≥ 30", 20), chk("sbp", "Systolic BP < 90", 20), chk("temp", "Temperature < 35 °C or ≥ 40 °C", 15), chk("hr", "Pulse ≥ 125", 10),
      chk("ph", "Arterial pH < 7.35", 30), chk("bun", "BUN ≥ 30 mg/dL", 20), chk("na", "Sodium < 130", 20), chk("glu", "Glucose ≥ 250 mg/dL", 10), chk("hct", "Haematocrit < 30%", 10), chk("o2", "PaO2 < 60 mmHg or SaO2 < 90%", 10), chk("eff", "Pleural effusion on X-ray", 10)],
    compute: (v) => {
      const age = v.n("age");
      if (Number.isNaN(v.s("sex")) || !ok(age)) return null;
      const t = age - (v.s("sex") === 0 ? 10 : 0) + v.total() - v.s("sex");
      const none = !["nh", "neo", "liv", "chf", "cvd", "ren", "ams", "rr", "sbp", "temp", "hr"].some((k) => v.c(k));
      const [cls, mort, d, tone]: [string, string, string, Tone] = age <= 50 && none ? ["I", "0.1%", "outpatient", "ok"] : t <= 70 ? ["II", "0.6%", "outpatient", "ok"] : t <= 90 ? ["III", "0.9–2.8%", "outpatient or brief observation", "info"] : t <= 130 ? ["IV", "8.2–9.3%", "inpatient", "warn"] : ["V", "27–31%", "inpatient (consider ICU)", "danger"];
      return { value: `${t} points · Class ${cls}`, detail: `30-day mortality ${mort}: ${d}.`, tone };
    },
    reference: "Fine MJ et al. N Engl J Med 1997;336(4):243-250"
  },
  {
    id: "pesi", number: 9, name: "Pulmonary Embolism Severity Index (PESI)", purpose: "30-day outcome in PE", kind: "score",
    keywords: ["pesi", "pulmonary embolism severity index", "pe", "mortality", "outpatient pe"],
    fields: [num("age", "Age", "years"), chk("male", "Male sex", 10), chk("ca", "History of cancer", 30), chk("hf", "History of heart failure", 10), chk("lung", "History of chronic lung disease", 10), chk("hr", "Heart rate ≥ 110", 20), chk("sbp", "Systolic BP < 100", 30), chk("rr", "Respiratory rate ≥ 30", 20), chk("temp", "Temperature < 36 °C", 20), chk("ams", "Altered mental status", 60), chk("sat", "SaO2 < 90%", 20)],
    compute: (v) => {
      if (!ok(v.n("age"))) return null;
      const t = v.n("age") + v.total();
      const [cls, d, tone]: [string, string, Tone] = t <= 65 ? ["I", "very low risk, 0–1.6%", "ok"] : t <= 85 ? ["II", "low risk, 1.7–3.5%", "ok"] : t <= 105 ? ["III", "intermediate, 3.2–7.1%", "warn"] : t <= 125 ? ["IV", "high risk, 4.0–11.4%", "danger"] : ["V", "very high risk, 10.0–24.5%", "danger"];
      return { value: `${t} points · Class ${cls}`, detail: `30-day mortality: ${d}.${t <= 85 ? " Consider outpatient treatment or early discharge." : ""}`, tone };
    },
    reference: "Aujesky D et al. Am J Respir Crit Care Med 2005;172(8):1041-1046"
  },
  {
    id: "lights-criteria", number: 10, name: "Light's Criteria for Exudative Effusions", purpose: "Classifies pleural fluid as exudate or transudate", kind: "calculator",
    keywords: ["light's criteria", "pleural effusion", "exudate", "transudate", "thoracentesis", "pleural fluid"],
    fields: [num("pp", "Pleural fluid protein", "g/dL"), num("sp", "Serum protein", "g/dL"), num("pl", "Pleural fluid LDH", "U/L"), num("sl", "Serum LDH", "U/L"), num("uln", "Serum LDH upper limit of normal", "U/L")],
    compute: (v) => {
      if (!ok(v.n("pp"), v.n("sp"), v.n("pl"), v.n("sl"), v.n("uln"))) return null;
      const pr = v.n("pp") / v.n("sp"), lr = v.n("pl") / v.n("sl");
      const met = [pr > 0.5, lr > 0.6, v.n("pl") > (2 / 3) * v.n("uln")];
      const n = met.filter(Boolean).length;
      return n
        ? { value: "Exudate", detail: `${n} of 3 criteria met (protein ratio ${r(pr, 2)}, LDH ratio ${r(lr, 2)}). If clinically transudative, check serum–pleural albumin gradient > 1.2 g/dL.`, tone: "warn" }
        : { value: "Transudate", detail: `No criteria met (protein ratio ${r(pr, 2)}, LDH ratio ${r(lr, 2)}).`, tone: "ok" };
    },
    reference: "Light RW et al. Ann Intern Med 1972;77(4):507-513"
  },
  {
    id: "pack-years", number: 11, name: "Pack Years Calculator", purpose: "Calculates smoking pack years", kind: "calculator",
    keywords: ["pack years", "smoking", "tobacco", "lung cancer screening", "cigarettes"],
    fields: [num("ppd", "Packs per day (or leave blank)", "packs"), num("cpd", "Or cigarettes per day", "cigarettes"), num("yr", "Years smoked", "years")],
    compute: (v) => {
      const ppd = ok(v.n("ppd")) ? v.n("ppd") : ok(v.n("cpd")) ? v.n("cpd") / 20 : NaN;
      if (!ok(ppd, v.n("yr"))) return null;
      const py = r(ppd * v.n("yr"), 1);
      return { value: `${py} pack-years`, detail: py >= 20 ? "≥ 20 pack-years: annual low-dose CT if age 50–80 and current smoker or quit within 15 years." : "Below the 20 pack-year lung cancer screening threshold.", tone: py >= 20 ? "warn" : "info" };
    },
    reference: "USPSTF. JAMA 2021;325(10):962-970"
  },
  {
    id: "pf-ratio", number: 12, name: "Horowitz Index for Lung Function (P/F Ratio)", purpose: "Assesses oxygenation, esp. intubated patients", kind: "calculator",
    keywords: ["p/f ratio", "pf ratio", "horowitz", "pao2/fio2", "oxygenation", "ards"],
    fields: [num("pao2", "PaO2", "mmHg"), num("fio2", "FiO2 (fraction or %)"), num("peep", "PEEP/CPAP (optional)", "cmH2O")],
    compute: (v) => {
      if (!ok(v.n("pao2"), v.n("fio2"))) return null;
      const pf = Math.round(v.n("pao2") / fio2(v.n("fio2")));
      const peep = v.n("peep") >= 5;
      const [d, tone]: [string, Tone] = pf > 300 ? ["Normal is about 400–500.", "ok"] : pf > 200 ? [`Impaired oxygenation${peep ? "; mild ARDS range (Berlin)" : ""}.`, "warn"] : pf > 100 ? [`Impaired oxygenation${peep ? "; moderate ARDS range (Berlin)" : ""}.`, "danger"] : [`Severe impairment${peep ? "; severe ARDS range (Berlin)" : ""}.`, "danger"];
      return { value: `P/F ${pf} mmHg`, detail: `${d}${!peep && pf <= 300 ? " ARDS staging needs PEEP/CPAP ≥ 5." : ""}`, tone };
    },
    reference: "Horovitz JH et al. Arch Surg 1974;108(3):349-355; ARDS Definition Task Force. JAMA 2012;307(23):2526-2533"
  },
  {
    id: "years-pe", number: 13, name: "YEARS Algorithm for Pulmonary Embolism (PE)", purpose: "Rules out PE incl. in pregnancy", kind: "score",
    keywords: ["years", "years algorithm", "pulmonary embolism", "pe", "d-dimer", "pregnancy"],
    fields: [chk("dvt", "Clinical signs of DVT"), chk("hem", "Haemoptysis"), chk("likely", "PE the most likely diagnosis"), num("dd", "D-dimer", "ng/mL FEU")],
    compute: (v) => {
      if (!ok(v.n("dd"))) return null;
      const n = v.total(), cut = n === 0 ? 1000 : 500;
      return v.n("dd") < cut
        ? { value: "PE excluded", detail: `${n} YEARS items, D-dimer < ${cut}: no imaging.`, tone: "ok" }
        : { value: "CTPA indicated", detail: `${n} YEARS items, D-dimer ≥ ${cut}.${v.c("dvt") ? " In pregnancy, compression ultrasound first; treat if DVT confirmed." : ""}`, tone: "warn" };
    },
    reference: "van der Hulle T et al. Lancet 2017;390(10091):289-297; van der Pol LM et al. N Engl J Med 2019;380(12):1139-1149"
  },
  {
    id: "age-adjusted-d-dimer", number: 14, name: "Age-Adjusted D-dimer for Venous Thromboembolism (VTE)", purpose: "Age-adjusted D-dimer cutoff for age 50+", kind: "calculator",
    keywords: ["d-dimer", "age-adjusted", "vte", "pulmonary embolism", "dvt", "adjust-pe"],
    fields: [num("age", "Age", "years"), sel("u", "Assay units", [["FEU (ng/mL)", 0], ["DDU (ng/mL)", 1]]), num("dd", "Measured D-dimer (optional)", "ng/mL")],
    compute: (v) => {
      const age = v.n("age"), u = v.s("u");
      if (!ok(age) || !Number.isFinite(u)) return null;
      const cut = age <= 50 ? (u ? 250 : 500) : age * (u ? 5 : 10);
      const dd = v.n("dd");
      if (!Number.isFinite(dd)) return { value: `Cut-off ${cut} ng/mL`, detail: "For low or intermediate (unlikely) pre-test probability only.", tone: "info" };
      return dd < cut ? { value: "Below cut-off", detail: `${dd} < ${cut} ng/mL: VTE excluded without imaging.`, tone: "ok" } : { value: "At or above cut-off", detail: `${dd} ≥ ${cut} ng/mL: proceed to imaging.`, tone: "warn" };
    },
    reference: "Righini M et al. JAMA 2014;311(11):1117-1124"
  },
  reuse(toxicology, "abg-analyzer", "pulm-abg-analyzer", 15),
  reuse(anesthesiology, "sofa-2", "pulm-sofa-2", 16),
  {
    id: "copd-cat", number: 17, name: "COPD Assessment Test (CAT)", purpose: "Impact of COPD symptoms on health", kind: "score",
    keywords: ["cat", "copd assessment test", "copd", "symptoms", "gold"],
    fields: [["c1", "Cough"], ["c2", "Phlegm"], ["c3", "Chest tightness"], ["c4", "Breathless on a hill or one flight of stairs"], ["c5", "Limited activities at home"], ["c6", "Not confident leaving home"], ["c7", "Does not sleep soundly"], ["c8", "No energy"]].map(([k, l], i) => sel(k, `${i + 1}. ${l}`, [0, 1, 2, 3, 4, 5].map((n) => [n === 0 ? "0 (best)" : n === 5 ? "5 (worst)" : String(n), n] as [string, number]))),
    compute: points([[9, "0–9: low impact.", "ok"], [20, "10–20: medium impact (GOLD: more symptoms).", "warn"], [30, "21–30: high impact.", "danger"], [40, "31–40: very high impact.", "danger"]]),
    reference: "Jones PW et al. Eur Respir J 2009;34(3):648-654"
  },
  {
    id: "rox-index", number: 18, name: "ROX Index for Intubation after HFNC", purpose: "Predicts HFNC failure / intubation", kind: "calculator",
    keywords: ["rox", "rox index", "hfnc", "high-flow nasal cannula", "intubation", "respiratory failure"],
    fields: [num("spo2", "SpO2", "%"), num("fio2", "FiO2 (fraction or %)"), num("rr", "Respiratory rate", "/min"), sel("h", "Hours since HFNC start", [["2 h", 2.85], ["6 h", 3.47], ["12 h", 3.85]])],
    compute: (v) => {
      if (!ok(v.n("spo2"), v.n("fio2"), v.n("rr")) || !Number.isFinite(v.s("h"))) return null;
      const x = r(v.n("spo2") / fio2(v.n("fio2")) / v.n("rr"), 2);
      return x >= 4.88 ? { value: `ROX ${x}`, detail: "≥ 4.88: lower risk of intubation (HFNC success likely).", tone: "ok" } : x < v.s("h") ? { value: `ROX ${x}`, detail: `< ${v.s("h")} at this time point: high risk of HFNC failure; consider intubation.`, tone: "danger" } : { value: `ROX ${x}`, detail: "Indeterminate: reassess within 1–2 h.", tone: "warn" };
    },
    reference: "Roca O et al. Am J Respir Crit Care Med 2019;199(11):1368-1376"
  },
  reuse(anesthesiology, "gupta-resp-failure", "pulm-gupta-resp-failure", 20),
  reuse(obgyn, "geneva-revised", "pulm-geneva-revised", 21),
  reuse(obgyn, "aa-gradient", "pulm-aa-gradient", 22),
  {
    id: "spesi", number: 23, name: "Simplified PESI (Pulmonary Embolism Severity Index)", purpose: "30-day PE outcome, fewer criteria", kind: "score",
    keywords: ["spesi", "simplified pesi", "pulmonary embolism", "pe", "mortality", "outpatient"],
    fields: [chk("age", "Age > 80"), chk("ca", "History of cancer"), chk("cp", "Chronic cardiopulmonary disease"), chk("hr", "Heart rate ≥ 110"), chk("sbp", "Systolic BP < 100"), chk("sat", "SaO2 < 90%")],
    compute: tally([[0, "0: low risk, 30-day mortality 1.1%; consider outpatient treatment.", "ok"], [6, "≥ 1: high risk, 30-day mortality 8.9%; ESC: assess RV and troponin.", "danger"]]),
    reference: "Jimenez D et al. Arch Intern Med 2010;170(15):1383-1389"
  },
  reuse(radiology, "mayo-spn", "pulm-mayo-spn", 24),
  reuse(anesthesiology, "gupta-pneumonia", "pulm-gupta-pneumonia", 25),
  {
    id: "4peps", number: 26, name: "4-Level Pulmonary Embolism Clinical Probability Score (4PEPS)", purpose: "Clinical rule-out of PE", kind: "score",
    keywords: ["4peps", "pulmonary embolism", "pe", "clinical probability", "d-dimer"],
    fields: [sel("age", "Age", [["< 50 (−2)", -2], ["50–64 (−1)", -1], ["≥ 65 (0)", 0]]), chk("resp", "Chronic respiratory disease", -1), chk("hr", "Heart rate < 80", -1), chk("cp", "Chest pain and acute dyspnoea", 1), chk("male", "Male sex", 2), chk("est", "Current oestrogen use", 2), chk("vte", "Prior VTE", 2), chk("sync", "Syncope", 2), chk("imm", "Immobility within 4 weeks", 2), chk("sat", "O2 saturation < 95%", 3), chk("calf", "Calf pain and/or unilateral oedema", 3), chk("likely", "PE is the most likely diagnosis", 5)],
    compute: points([[-1, "< 0: very low probability (< 2%); PE ruled out without testing.", "ok"], [5, "0–5: low (2–20%); PE ruled out if D-dimer < 1000 ng/mL.", "info"], [12, "6–12: moderate (20–65%); PE ruled out if D-dimer < age-adjusted cut-off.", "warn"], [23, "≥ 13: high (> 65%); imaging directly.", "danger"]]),
    reference: "Roy PM et al. JAMA Cardiol 2021;6(6):669-677"
  },
  {
    id: "4c-mortality", number: 27, name: "4C Mortality Score for COVID-19", purpose: "In-hospital COVID-19 mortality", kind: "score",
    keywords: ["4c", "4c mortality", "covid-19", "covid", "isaric", "mortality"],
    fields: [sel("age", "Age", [["< 50", 0], ["50–59", 2], ["60–69", 4], ["70–79", 6], ["≥ 80", 7]]), sel("sex", "Sex at birth", [["Female", 0], ["Male", 1]]), sel("com", "Comorbidities", [["0", 0], ["1", 1], ["≥ 2", 2]]), sel("rr", "Respiratory rate", [["< 20", 0], ["20–29", 1], ["≥ 30", 2]]), sel("sat", "SpO2 on room air", [["≥ 92%", 0], ["< 92%", 2]]), sel("gcs", "GCS", [["15", 0], ["< 15", 2]]), sel("urea", "Urea", [["< 7 mmol/L (BUN < 19.6)", 0], ["7–14 mmol/L", 1], ["> 14 mmol/L (BUN > 39.2)", 3]]), sel("crp", "CRP", [["< 50 mg/L", 0], ["50–99 mg/L", 1], ["≥ 100 mg/L", 2]])],
    compute: points([[3, "0–3: low risk, in-hospital mortality 1.2%.", "ok"], [8, "4–8: intermediate, 9.9%.", "warn"], [14, "9–14: high, 31.4%.", "danger"], [21, "≥ 15: very high, 61.5%.", "danger"]]),
    reference: "Knight SR et al. BMJ 2020;370:m3339"
  },
  reuse(neurology, "six-mwd", "pulm-six-mwd", 28),
  {
    id: "ais-inhalation", number: 29, name: "Abbreviated Injury Score (AIS) for Inhalation Injury", purpose: "Grades inhalation injury on bronchoscopy", kind: "score",
    keywords: ["ais", "abbreviated injury score", "inhalation injury", "smoke", "burn", "bronchoscopy"],
    fields: [sel("g", "Bronchoscopic findings", [["0 – No injury", 0], ["1 – Mild: patchy erythema, soot, bronchorrhoea or obstruction", 1], ["2 – Moderate: moderate erythema, soot, bronchorrhoea or obstruction", 2], ["3 – Severe: friability, copious soot, bronchorrhoea or obstruction", 3], ["4 – Massive: sloughing, necrosis, endoluminal obliteration", 4]])],
    compute: (v) => {
      const g = v.s("g");
      if (!Number.isFinite(g)) return null;
      return { value: `Grade ${g}`, detail: g >= 3 ? "Grades 3–4: worse oxygenation, longer ventilation and higher mortality." : "Combine with history, exam, carboxyhaemoglobin and burn size.", tone: g >= 3 ? "danger" : g >= 1 ? "warn" : "ok" };
    },
    reference: "Endorf FW, Gamelli RL. J Burn Care Res 2007;28(1):80-83"
  },
  {
    id: "adhere", number: 31, name: "Acute Decompensated Heart Failure National Registry (ADHERE) Algorithm", purpose: "In-hospital heart failure mortality", kind: "score",
    keywords: ["adhere", "heart failure", "adhf", "in-hospital mortality", "bun", "creatinine"],
    fields: [num("bun", "BUN", "mg/dL"), num("sbp", "Systolic BP", "mmHg"), num("cr", "Creatinine", "mg/dL")],
    compute: (v) => {
      if (!ok(v.n("bun"), v.n("sbp"))) return null;
      const bun = v.n("bun"), sbp = v.n("sbp");
      if (bun < 43) return sbp >= 115 ? { value: "Low risk", detail: "In-hospital mortality 2.1%.", tone: "ok" } : { value: "Intermediate risk 2", detail: "In-hospital mortality 5.5%.", tone: "warn" };
      if (sbp >= 115) return { value: "Intermediate risk 1", detail: "In-hospital mortality 5.7–6.4%.", tone: "warn" };
      if (!ok(v.n("cr"))) return null;
      return v.n("cr") < 2.75 ? { value: "Intermediate risk 1", detail: "In-hospital mortality 5.7–6.4%.", tone: "warn" } : { value: "High risk", detail: "In-hospital mortality 21.9%.", tone: "danger" };
    },
    reference: "Fonarow GC et al. JAMA 2005;293(5):572-580"
  },
  reuse(radiationOncology, "nsclc-adjuvant", "pulm-nsclc-adjuvant", 32),
  reuse(allergy, "airq", "pulm-airq", 34),
  reuse(tools, "api", "pulm-api", 35),
  {
    id: "bap-65", number: 36, name: "BAP-65 Score for Acute Exacerbation of COPD", purpose: "Mortality in COPD exacerbation", kind: "score",
    keywords: ["bap-65", "copd", "copd exacerbation", "aecopd", "mortality", "mechanical ventilation"],
    fields: [chk("b", "BUN ≥ 25 mg/dL"), chk("a", "Altered mental status"), chk("p", "Pulse ≥ 109"), chk("age", "Age ≥ 65", 0)],
    compute: (v) => {
      const n = cnt(v, ["b", "a", "p"]);
      const cls = n === 0 ? (v.c("age") ? 2 : 1) : n + 2;
      const [m, mv] = [["0.3%", "0.4%"], ["1.0%", "2.2%"], ["2.2%", "5.6%"], ["6.4%", "14.3%"], ["14.1%", "27.6%"]][cls - 1];
      return { value: `Class ${["I", "II", "III", "IV", "V"][cls - 1]}`, detail: `In-hospital mortality ${m}; mechanical ventilation ${mv}.`, tone: cls <= 2 ? "ok" : cls === 3 ? "warn" : "danger" };
    },
    reference: "Tabak YP et al. Arch Intern Med 2009;169(17):1595-1602; Shorr AF et al. Chest 2011;140(5):1177-1183"
  },
  {
    id: "berlin-ards", number: 37, name: "Berlin Criteria for Acute Respiratory Distress Syndrome", purpose: "Diagnostic criteria for ARDS", kind: "score",
    keywords: ["berlin", "ards", "acute respiratory distress syndrome", "p/f ratio", "peep"],
    fields: [chk("t", "Within 1 week of insult or new/worsening symptoms"), chk("img", "Bilateral opacities not explained by effusion, collapse or nodules"), chk("org", "Not fully explained by cardiac failure or fluid overload"), chk("peep", "PEEP or CPAP ≥ 5 cmH2O"), num("pao2", "PaO2", "mmHg"), num("fio2", "FiO2 (fraction or %)")],
    compute: (v) => {
      if (!ok(v.n("pao2"), v.n("fio2"))) return null;
      const pf = Math.round(v.n("pao2") / fio2(v.n("fio2")));
      if (!(v.c("t") && v.c("img") && v.c("org") && v.c("peep")) || pf > 300) return { value: "Criteria not met", detail: `P/F ${pf}. Not ARDS by the Berlin definition.`, tone: "ok" };
      const [lab, m]: [string, string] = pf > 200 ? ["Mild", "27%"] : pf > 100 ? ["Moderate", "32%"] : ["Severe", "45%"];
      return { value: `${lab} ARDS`, detail: `P/F ${pf}; mortality about ${m}.`, tone: pf > 200 ? "warn" : "danger" };
    },
    reference: "ARDS Definition Task Force. JAMA 2012;307(23):2526-2533"
  },
  {
    id: "bode", number: 38, name: "BODE Index for COPD Survival", purpose: "Survival in COPD", kind: "score",
    keywords: ["bode", "copd", "survival", "fev1", "6-minute walk", "mmrc"],
    fields: [sel("f", "FEV1 % predicted", [["≥ 65", 0], ["50–64", 1], ["36–49", 2], ["≤ 35", 3]]), sel("w", "6-minute walk distance", [["≥ 350 m", 0], ["250–349 m", 1], ["150–249 m", 2], ["≤ 149 m", 3]]), sel("m", "mMRC dyspnoea grade", [["0–1", 0], ["2", 1], ["3", 2], ["4", 3]]), sel("b", "BMI", [["> 21", 0], ["≤ 21", 1]])],
    compute: points([[2, "0–2: 4-year survival about 80%.", "ok"], [4, "3–4: about 67%.", "info"], [6, "5–6: about 57%.", "warn"], [10, "7–10: about 18%.", "danger"]]),
    reference: "Celli BR et al. N Engl J Med 2004;350(10):1005-1012"
  },
  reuse(cardiothoracic, "bova", "pulm-bova", 39),
  {
    id: "cpis", number: 41, name: "Clinical Pulmonary Infection Score (CPIS) for Ventilator-Associated Pneumonia (VAP)", purpose: "Aids VAP diagnosis", kind: "score",
    keywords: ["cpis", "vap", "ventilator-associated pneumonia", "pneumonia", "icu", "antibiotics"],
    fields: [sel("t", "Temperature", [["36.5–38.4 °C", 0], ["38.5–38.9 °C", 1], ["≥ 39 or ≤ 36 °C", 2]]), sel("w", "WBC", [["4–11 × 10⁹/L", 0], ["< 4 or > 11", 1]]), chk("band", "Band forms ≥ 50%"), sel("s", "Tracheal secretions", [["None or rare", 0], ["Non-purulent, abundant", 1], ["Purulent", 2]]), sel("o", "PaO2/FiO2", [["> 240 or ARDS", 0], ["≤ 240, no ARDS", 2]]), sel("x", "Chest X-ray", [["No infiltrate", 0], ["Diffuse or patchy", 1], ["Localised", 2]]),
      sel("p", "At 72 h: progression of infiltrate", [["Not assessed / none", 0], ["Progression (not CHF/ARDS)", 2]]), sel("c", "At 72 h: tracheal aspirate culture", [["Not assessed / none or light", 0], ["Moderate–heavy pathogenic growth", 1]]), chk("gram", "Same bacteria on Gram stain")],
    compute: points([[6, "≤ 6: VAP less likely; if still ≤ 6 at day 3, consider stopping antibiotics.", "ok"], [12, "> 6: suggests VAP.", "danger"]]),
    reference: "Pugin J et al. Am Rev Respir Dis 1991;143(5 Pt 1):1121-1129; Singh N et al. Am J Respir Crit Care Med 2000;162(2):505-511"
  },
  {
    id: "chosen", number: 43, name: "COVID Home Safely Now (CHOSEN) Risk Score for COVID-19", purpose: "Suitability for discharge in COVID-19", kind: "score",
    keywords: ["chosen", "covid-19", "covid", "discharge", "albumin"],
    fields: [sel("age", "Age", [["18–45", 5], ["46–59", 2], ["60–73", 1], ["> 73", 0]]), sel("sat", "SpO2", [["< 94%", 0], ["94–96%", 9], ["97–98%", 14], ["> 98%", 21]]), sel("alb", "Albumin", [["Not available", -1], ["< 2.8 g/dL", 0], ["2.8–3.3 g/dL", 5], ["3.4–3.7 g/dL", 15], ["> 3.7 g/dL", 29]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const base = v.s("age") + v.s("sat"), alb = v.s("alb");
      if (alb < 0) return base > 19 ? { value: `${base} points (modified)`, detail: "> 19: likely suitable for discharge with home monitoring.", tone: "ok" } : { value: `${base} points (modified)`, detail: "≤ 19: consider admission or advanced outpatient monitoring.", tone: "warn" };
      const t = base + alb;
      return t >= 30 ? { value: `${t} points`, detail: "≥ 30: consider discharge with home monitoring and return instructions.", tone: "ok" } : { value: `${t} points`, detail: "< 30: consider admission or advanced outpatient monitoring.", tone: "warn" };
    },
    reference: "Levine DM et al. J Gen Intern Med 2021;36(2):529-534"
  },
  {
    id: "corc", number: 45, name: "COVID-19 Rule Out Criteria (CORC) Score", purpose: "Probability of SARS-CoV-2 infection", kind: "score",
    keywords: ["corc", "covid-19", "covid", "sars-cov-2", "rule out", "testing"],
    fields: [chk("age", "Age > 50"), chk("fev", "Reported fever"), chk("my", "Muscle aches"), chk("tas", "Loss of taste or smell"), chk("cough", "Dry cough"), chk("hh", "Household contact with COVID-19"), chk("sat", "Triage SpO2 < 95%"), chk("temp", "Measured temperature > 37.5 °C"), chk("blk", "Black race (optional)"), chk("hisp", "Hispanic or Latino (optional)"), chk("wht", "White race (optional)", -1), chk("noexp", "No known COVID-19 exposure", -1), chk("smk", "Current smoker", -1)],
    compute: tally([[0, "≤ 0: negative; low probability, testing may be deferred depending on prevalence.", "ok"], [4, "≥ 1: cannot rule out; test.", "warn"], [10, "≥ 5: probability of infection > 75%.", "danger"]]),
    reference: "Kline JA et al. PLoS One 2021;16(3):e0248438"
  },
  guide("acep-cap", 47, "Critical Issues in the Management of Adult Patients Presenting to the Emergency Department With Community-Acquired Pneumonia", "ACEP CAP guideline", ["acep", "community-acquired pneumonia", "cap", "psi", "blood cultures", "lung ultrasound"], [
    "Discharge decisions (Level B): use a validated rule, PSI preferred over CURB-65, together with clinical judgement; SMART-COP and CURB-65 may help but are less validated for discharge (Level C).",
    "Blood cultures (Level C): do not routinely obtain in immunocompetent adults admitted to a non-ICU setting, unless risk factors for resistant organisms or severe disease.",
    "Lung ultrasound (Level C): may be used as an adjunct to chest X-ray by experienced clinicians.",
    "Corticosteroids (Level C): do not routinely use in outpatients with CAP.",
  ], "ACEP Clinical Policy. Ann Emerg Med 2021;77(1):e1-e57"),
  {
    id: "dash-vte", number: 48, name: "DASH Prediction Score for Recurrent VTE", purpose: "Recurrence risk after first VTE", kind: "score",
    keywords: ["dash", "recurrent vte", "unprovoked vte", "anticoagulation duration", "d-dimer"],
    fields: [chk("dd", "Abnormal D-dimer 1 month after stopping anticoagulation", 2), chk("age", "Age ≤ 50", 1), chk("male", "Male sex", 1), chk("horm", "VTE associated with hormonal therapy (women)", -2)],
    compute: tally([[1, "≤ 1: 3.1%/year; consider stopping anticoagulation.", "ok"], [2, "2: 6.4%/year.", "warn"], [4, "≥ 3: 12.3%/year; consider indefinite anticoagulation.", "danger"]]),
    reference: "Tosetto A et al. J Thromb Haemost 2012;10(6):1019-1025"
  },
  {
    id: "decaf", number: 49, name: "DECAF Score for Acute Exacerbation of COPD", purpose: "In-hospital mortality in COPD exacerbation", kind: "score",
    keywords: ["decaf", "copd", "copd exacerbation", "aecopd", "mortality"],
    fields: [sel("d", "Dyspnoea (eMRCD)", [["eMRCD 1–4", 0], ["5a: housebound, independent with washing/dressing", 1], ["5b: housebound and dependent", 2]]), chk("e", "Eosinophils < 0.05 × 10⁹/L"), chk("c", "Consolidation on chest X-ray"), chk("a", "pH < 7.30"), chk("f", "Atrial fibrillation")],
    compute: points([[1, "0–1: low risk, 1.4%; consider early supported discharge.", "ok"], [2, "2: intermediate, 8.4%.", "warn"], [6, "3–6: high risk, 34.6%; consider escalation or early palliative discussion.", "danger"]]),
    reference: "Steer J et al. Thorax 2012;67(11):970-976"
  },
  reuse(radiationOncology, "la-nsclc-rt", "pulm-la-nsclc-rt", 50),
  reuse(anesthesiology, "drip", "pulm-drip", 51),
  reuse(palliative, "du-bois-ipf", "pulm-du-bois-ipf", 52),
  reuse(neurology, "delta-p", "pulm-delta-p", 53),
  reuse(anesthesiology, "egri", "pulm-egri", 54),
  {
    id: "fleischner", number: 56, name: "Fleischner Society Guidelines for Incidental Pulmonary Nodules", purpose: "Management of incidental lung nodules", kind: "score",
    keywords: ["fleischner", "pulmonary nodule", "lung nodule", "incidental nodule", "ground glass", "ct follow-up"],
    fields: [sel("type", "Nodule type", [["Solid", 0], ["Part-solid", 1], ["Ground glass", 2]]), sel("n", "Number", [["Single", 0], ["Multiple", 1]]), sel("sz", "Size (mean diameter)", [["< 6 mm", 0], ["6–8 mm", 1], ["> 8 mm", 2]]), sel("risk", "Patient risk", [["Low", 0], ["High", 1]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const [t, n, sz, hi] = [v.s("type"), v.s("n"), v.s("sz"), v.s("risk") === 1];
      let rec: string;
      if (t === 0) {
        rec = n === 0
          ? [hi ? "Optional CT at 12 months." : "No routine follow-up.", hi ? "CT at 6–12 months, then at 18–24 months." : "CT at 6–12 months, then consider CT at 18–24 months.", "Consider CT at 3 months, PET/CT or tissue sampling."][sz]
          : [hi ? "Optional CT at 12 months." : "No routine follow-up.", hi ? "CT at 3–6 months, then at 18–24 months." : "CT at 3–6 months, then consider CT at 18–24 months.", "CT at 3–6 months, then consider CT at 18–24 months."][sz];
      } else if (n === 1) {
        rec = sz === 0 ? "CT at 3–6 months; if stable, consider CT at 2 and 4 years." : "CT at 3–6 months; manage by the most suspicious nodule.";
      } else if (t === 2) {
        rec = sz === 0 ? "No routine follow-up." : "CT at 6–12 months to confirm persistence, then every 2 years until 5 years.";
      } else {
        rec = sz === 0 ? "No routine follow-up." : "CT at 3–6 months; if unchanged and solid part < 6 mm, annual CT for 5 years. Solid part ≥ 6 mm: highly suspicious.";
      }
      return { value: rec, detail: "Incidental nodules in adults ≥ 35 only; not for screening, known cancer or immunosuppression.", tone: "info" };
    },
    reference: "MacMahon H et al. Radiology 2017;284(1):228-243"
  },
  reuse(obgyn, "vaco", "pulm-vaco-patients", 57),
  reuse(palliative, "gap-ipf", "pulm-gap-ipf", 58),
  {
    id: "gold-copd", number: 59, name: "Global Initiative for Obstructive Lung Disease (GOLD) Criteria for COPD", purpose: "Stages COPD and guides treatment", kind: "score",
    keywords: ["gold", "copd", "spirometry", "fev1", "abe", "inhaler", "laba", "lama"],
    fields: [num("ratio", "Post-bronchodilator FEV1/FVC (ratio)"), num("fev1", "FEV1 % predicted", "%"), num("mod", "Moderate exacerbations in past year", "/year"), chk("hosp", "Any exacerbation leading to hospital admission"), num("mmrc", "mMRC grade (0–4, optional)"), num("cat", "CAT score (0–40, optional)")],
    compute: (v) => {
      if (!ok(v.n("ratio"), v.n("fev1"))) return null;
      if (v.n("ratio") >= 0.7) return { value: "COPD not confirmed", detail: "FEV1/FVC ≥ 0.70 after bronchodilator.", tone: "ok" };
      const f = v.n("fev1"), g = f >= 80 ? 1 : f >= 50 ? 2 : f >= 30 ? 3 : 4;
      const mod = opt(v, "mod"), mm = opt(v, "mmrc"), cat = opt(v, "cat");
      let grp = "", tx = "";
      if (mod >= 2 || v.c("hosp")) { grp = "E"; tx = "LABA + LAMA; consider adding ICS if eosinophils ≥ 300/µL."; }
      else if (Number.isFinite(mm) || Number.isFinite(cat)) {
        const more = mm >= 2 || cat >= 10;
        grp = more ? "B" : "A"; tx = more ? "LABA + LAMA." : "A bronchodilator (short- or long-acting).";
      }
      return { value: `GOLD ${g}${grp ? `, group ${grp}` : ""}`, detail: grp ? `Initial treatment: ${tx}` : "Enter exacerbations and mMRC or CAT to assign a group.", tone: g >= 3 || grp === "E" ? "danger" : "warn" };
    },
    reference: "GOLD Global Strategy for COPD (goldcopd.org)"
  },
  {
    id: "gwtg-hf", number: 60, name: "GWTG-Heart Failure Risk Score", purpose: "In-hospital heart failure mortality", kind: "score",
    keywords: ["gwtg", "get with the guidelines", "heart failure", "in-hospital mortality"],
    fields: [num("sbp", "Systolic BP", "mmHg"), num("bun", "BUN", "mg/dL"), num("na", "Sodium", "mmol/L"), num("age", "Age", "years"), num("hr", "Heart rate", "bpm"), chk("copd", "COPD", 2), chk("blk", "Black race", -3)],
    compute: (v) => {
      if (!ok(v.n("sbp"), v.n("bun"), v.n("na"), v.n("age"), v.n("hr"))) return null;
      const sbp = Math.max(0, v.n("sbp"));
      const ps = sbp >= 190 ? 0 : sbp < 60 ? 28 : [26, 24, 21, 19, 17, 15, 13, 11, 9, 8, 6, 4, 2][Math.floor((sbp - 60) / 10)];
      const pb = tier(v.n("bun"), [10, 20, 30, 40, 50, 60, 70, 80, 90, 100], [0, 2, 4, 6, 8, 9, 11, 13, 15, 17, 19]);
      const pn = tier(v.n("na"), [130, 133, 136, 139], [4, 3, 2, 1, 0]);
      const pa = tier(v.n("age"), [20, 30, 40, 50, 60, 70, 80, 90, 100], [0, 3, 6, 8, 11, 14, 17, 19, 22, 25]);
      const ph = tier(v.n("hr"), [80, 85, 90, 95, 100, 105], [0, 1, 3, 4, 5, 6, 8]);
      const t = ps + pb + pn + pa + ph + v.total();
      const m = t <= 33 ? "< 1%" : t <= 50 ? "1–5%" : t <= 57 ? "5–10%" : t <= 61 ? "10–15%" : t <= 65 ? "15–20%" : t <= 70 ? "20–30%" : t <= 74 ? "30–40%" : t <= 78 ? "40–50%" : "> 50%";
      return { value: `${t} points`, detail: `In-hospital mortality ${m}.`, tone: t <= 33 ? "ok" : t <= 50 ? "warn" : "danger" };
    },
    reference: "Peterson PN et al. Circ Cardiovasc Qual Outcomes 2010;3(1):25-32"
  },
  {
    id: "hacor", number: 61, name: "HACOR Score", purpose: "Predicts NIV failure in hypoxaemia", kind: "score",
    keywords: ["hacor", "niv", "noninvasive ventilation", "niv failure", "hypoxaemia", "intubation"],
    fields: [num("hr", "Heart rate (1 h on NIV)", "bpm"), num("ph", "pH"), num("gcs", "GCS"), num("pf", "PaO2/FiO2", "mmHg"), num("rr", "Respiratory rate", "/min")],
    compute: (v) => {
      if (!ok(v.n("hr"), v.n("ph"), v.n("gcs"), v.n("pf"), v.n("rr"))) return null;
      const t = (v.n("hr") >= 121 ? 1 : 0) + tier(v.n("ph"), [7.25, 7.3, 7.35], [4, 3, 2, 0]) + tier(v.n("gcs"), [11, 13, 15], [10, 5, 2, 0]) + tier(v.n("pf"), [101, 126, 151, 176, 201], [6, 5, 4, 3, 2, 0]) + tier(v.n("rr"), [31, 36, 41, 46], [0, 1, 2, 3, 4]);
      return t <= 5 ? { value: `${t} points · Low risk`, detail: "NIV failure about 18%: continue NIV with monitoring.", tone: "ok" } : { value: `${t} points · High risk`, detail: "NIV failure > 80%: consider early intubation (within 12 h).", tone: "danger" };
    },
    reference: "Duan J et al. Intensive Care Med 2017;43(2):192-199"
  },
  reuse(tools, "heaven", "pulm-heaven", 62),
  reuse(cardiothoracic, "hestia", "pulm-hestia", 63),
  reuse(radiationOncology, "hfa-icos-raf-mek", "pulm-hfa-icos-raf-mek", 64),
  reuse(allergy, "irae-pneumonitis", "pulm-irae-pneumonitis", 65),
  {
    id: "impede-vte", number: 66, name: "IMPEDE-VTE", purpose: "VTE risk in multiple myeloma", kind: "score",
    keywords: ["impede", "impede-vte", "multiple myeloma", "vte", "thromboprophylaxis", "lenalidomide"],
    fields: [chk("i", "Immunomodulatory drug", 4), chk("m", "BMI ≥ 25", 1), chk("p", "Pelvic, hip or femur fracture", 4), chk("e", "Erythropoiesis-stimulating agent", 1), chk("d", "Doxorubicin", 3), sel("dex", "Dexamethasone", [["None", 0], ["Low dose (≤ 160 mg/month)", 2], ["High dose (> 160 mg/month)", 4]]), chk("asian", "Asian/Pacific Islander", -3), chk("v", "VTE before myeloma", 5), chk("t", "Tunnelled line or central catheter", 2), sel("pro", "Existing thromboprophylaxis", [["None", 0], ["Therapeutic LMWH or warfarin", -4], ["Prophylactic LMWH or aspirin", -3]])],
    compute: points([[3, "≤ 3: low risk; NCCN: consider aspirin 81–325 mg daily.", "ok"], [7, "4–7: intermediate risk; consider LMWH, DOAC, fondaparinux or warfarin.", "warn"], [30, "≥ 8: high risk; anticoagulant prophylaxis.", "danger"]]),
    reference: "Sanfilippo KM et al. Am J Hematol 2019;94(11):1176-1184"
  },
  {
    id: "improve-bleeding", number: 67, name: "IMPROVE Bleeding Risk Score", purpose: "Bleeding risk at admission", kind: "score",
    keywords: ["improve", "bleeding risk", "medical inpatients", "thromboprophylaxis", "anticoagulation"],
    fields: [chk("ulc", "Active gastroduodenal ulcer", 4.5), chk("bl", "Bleeding in 3 months before admission", 4), chk("plt", "Platelets < 50 × 10⁹/L", 4), sel("age", "Age", [["< 40", 0], ["40–84", 1.5], ["≥ 85", 3.5]]), chk("hep", "Hepatic failure (INR > 1.5)", 2.5), sel("gfr", "GFR", [["≥ 60", 0], ["30–59", 1], ["< 30", 2.5]]), chk("icu", "ICU or CCU admission", 2.5), chk("cvc", "Central venous catheter", 2), chk("rh", "Rheumatic disease", 2), chk("ca", "Current cancer", 2), chk("male", "Male sex", 1)],
    compute: points([[6.5, "< 7: lower risk; major bleeding about 0.4%.", "ok"], [40, "≥ 7: high risk; major bleeding about 4.1%; favour mechanical prophylaxis.", "danger"]]),
    reference: "Decousus H et al. Chest 2011;139(1):69-79"
  },
  {
    id: "improve-vte", number: 68, name: "IMPROVE Risk Score for Venous Thromboembolism (VTE)", purpose: "3-month VTE risk in inpatients", kind: "score",
    keywords: ["improve", "vte risk", "medical inpatients", "thromboprophylaxis"],
    fields: [chk("vte", "Previous VTE", 3), chk("thr", "Known thrombophilia", 2), chk("par", "Current lower-limb paralysis", 2), chk("ca", "Current cancer", 2), chk("imm", "Immobilised ≥ 7 days", 1), chk("icu", "ICU/CCU stay", 1), chk("age", "Age > 60", 1)],
    compute: tally([[1, "0–1: low risk; pharmacological prophylaxis not usually warranted.", "ok"], [3, "2–3: moderate risk; consider prophylaxis.", "warn"], [12, "≥ 4: high risk; pharmacological prophylaxis unless contraindicated.", "danger"]]),
    reference: "Spyropoulos AC et al. Chest 2011;140(3):706-714"
  },
  {
    id: "improvedd", number: 69, name: "IMPROVEDD Risk Score for Venous Thromboembolism (VTE)", purpose: "Inpatient VTE risk with D-dimer", kind: "score",
    keywords: ["improvedd", "improve", "d-dimer", "vte risk", "thromboprophylaxis"],
    fields: [chk("vte", "Previous VTE", 3), chk("thr", "Known thrombophilia", 2), chk("par", "Current lower-limb paralysis", 2), chk("ca", "Current cancer", 2), chk("imm", "Immobilised ≥ 7 days", 1), chk("icu", "ICU/CCU stay", 1), chk("age", "Age > 60", 1), chk("dd", "D-dimer ≥ 2 × ULN", 2)],
    compute: tally([[1, "< 2: low risk; pharmacological prophylaxis not warranted.", "ok"], [3, "≥ 2: increased risk; start pharmacological or mechanical prophylaxis.", "warn"], [14, "≥ 4: high risk; consider extended-duration prophylaxis.", "danger"]]),
    reference: "Gibson CM et al. TH Open 2017;1(1):e56-e65"
  },
  reuse(tools, "paxlovid", "pulm-paxlovid", 70),
  reuse(rehab, "katz-adl", "pulm-katz-adl", 71),
  reuse(radiationOncology, "khorana", "pulm-khorana", 72),
  {
    id: "lace-index", number: 73, name: "LACE Index for Readmission", purpose: "30-day readmission or death", kind: "score",
    keywords: ["lace", "readmission", "30-day readmission", "discharge", "charlson"],
    fields: [sel("l", "Length of stay", [["< 1 day", 0], ["1 day", 1], ["2 days", 2], ["3 days", 3], ["4–6 days", 4], ["7–13 days", 5], ["≥ 14 days", 7]]), chk("a", "Acute (emergent) admission", 3), sel("c", "Charlson comorbidity index", [["0", 0], ["1", 1], ["2", 2], ["3", 3], ["≥ 4", 5]]), sel("e", "ED visits in previous 6 months", [["0", 0], ["1", 1], ["2", 2], ["3", 3], ["≥ 4", 4]])],
    compute: points([[4, "0–4: low risk.", "ok"], [9, "5–9: moderate risk.", "warn"], [19, "≥ 10: high risk of 30-day death or readmission.", "danger"]]),
    reference: "van Walraven C et al. CMAJ 2010;182(6):551-557"
  },
  reuse(radiology, "lent", "pulm-lent", 74),
  {
    id: "lips", number: 75, name: "Lung Injury Prediction Score (LIPS)", purpose: "Risk of acute lung injury", kind: "score",
    keywords: ["lips", "lung injury prediction", "ards", "acute lung injury"],
    fields: [chk("shock", "Shock", 2), chk("asp", "Aspiration", 2), chk("sep", "Sepsis", 1), chk("pna", "Pneumonia", 1.5), chk("spine", "Orthopaedic spine surgery", 1), chk("abd", "Acute abdomen surgery", 2), chk("card", "Cardiac surgery", 2.5), chk("aort", "Aortic vascular surgery", 3.5), chk("emerg", "Emergency surgery", 1.5), chk("tbi", "Traumatic brain injury", 2), chk("smoke", "Smoke inhalation", 2), chk("drown", "Near drowning", 2), chk("cont", "Lung contusion", 1.5), chk("frac", "Multiple fractures", 1.5), chk("etoh", "Alcohol abuse", 1), chk("obese", "BMI > 30", 1), chk("alb", "Hypoalbuminaemia", 1), chk("chemo", "Chemotherapy", 1), chk("fio2", "FiO2 > 0.35 (> 4 L/min)", 2), chk("rr", "Respiratory rate > 30", 1.5), chk("sat", "SpO2 < 95%", 1), chk("acid", "pH < 7.35", 1.5), chk("dm", "Diabetes mellitus (with sepsis)", -1)],
    compute: (v) => {
      const t = v.total() + (v.c("dm") && !v.c("sep") ? 1 : 0);
      return t > 4 ? { value: `${t} points · High risk`, detail: "> 4: high risk of acute lung injury/ARDS (NPV 97% below this).", tone: "danger" } : { value: `${t} ${t === 1 ? "point" : "points"} · Low risk`, detail: "≤ 4: low risk of acute lung injury.", tone: "ok" };
    },
    reference: "Gajic O et al. Am J Respir Crit Care Med 2011;183(4):462-470"
  },
  {
    id: "macocha", number: 76, name: "MACOCHA Score", purpose: "Difficult intubation in ICU", kind: "score",
    keywords: ["macocha", "difficult intubation", "icu", "airway", "mallampati"],
    fields: [chk("m", "Mallampati III or IV", 5), chk("a", "Obstructive sleep apnoea", 2), chk("c", "Reduced cervical spine mobility", 1), chk("o", "Mouth opening < 3 cm", 1), chk("coma", "Coma", 1), chk("h", "Severe hypoxaemia (SpO2 < 80%)", 1), chk("op", "Non-anaesthesiologist operator", 1)],
    compute: tally([[2, "0–2: low risk of difficult intubation.", "ok"], [12, "≥ 3: high risk; difficult airway equipment, most experienced operator, video laryngoscope.", "danger"]]),
    reference: "De Jong A et al. Am J Respir Crit Care Med 2013;187(8):832-839"
  },
  reuse(palliative, "manchester-sclc", "pulm-manchester-sclc", 77),
  {
    id: "mmrc", number: 78, name: "mMRC (Modified Medical Research Council) Dyspnea Scale", purpose: "Grades dyspnoea, esp. COPD", kind: "score",
    keywords: ["mmrc", "dyspnoea", "dyspnea", "breathlessness", "copd", "gold"],
    fields: [sel("g", "Breathlessness", [["0 – Only with strenuous exercise", 0], ["1 – Hurrying on the level or walking up a slight hill", 1], ["2 – Walks slower than peers, or stops at own pace", 2], ["3 – Stops after about 100 m or a few minutes", 3], ["4 – Too breathless to leave the house, or when dressing", 4]])],
    compute: (v) => {
      const g = v.s("g");
      if (!Number.isFinite(g)) return null;
      return { value: `Grade ${g}`, detail: g >= 2 ? "≥ 2: 'more symptoms' for GOLD group assessment." : "0–1: less breathless.", tone: g >= 2 ? "warn" : "ok" };
    },
    reference: "Bestall JC et al. Thorax 1999;54(7):581-586"
  },
  reuse(tools, "mapi", "pulm-mapi", 79),
  reuse(anesthesiology, "mallampati", "pulm-mallampati", 80),
  {
    id: "mulbsta", number: 81, name: "MuLBSTA Score for Viral Pneumonia Mortality", purpose: "90-day viral pneumonia mortality", kind: "score",
    keywords: ["mulbsta", "viral pneumonia", "pneumonia", "mortality", "covid-19"],
    fields: [chk("mu", "Multilobe infiltrate", 5), chk("l", "Lymphocytes ≤ 0.8 × 10⁹/L", 4), chk("b", "Bacterial coinfection", 4), sel("s", "Smoking", [["Non-smoker", 0], ["Former smoker", 2], ["Active smoker", 3]]), chk("t", "Hypertension", 2), chk("a", "Age ≥ 60", 2)],
    compute: points([[11, "0–11: low risk, 90-day mortality about 5.07%.", "ok"], [20, "≥ 12: high risk, about 33.92%.", "danger"]]),
    reference: "Guo L et al. Front Microbiol 2019;10:2752"
  },
  reuse(cardiothoracic, "murray-lung", "pulm-murray-lung", 82),
  {
    id: "nivo-score", number: 83, name: "Noninvasive Ventilation Outcomes (NIVO) Score", purpose: "Mortality in COPD exacerbation on NIV", kind: "score",
    keywords: ["nivo", "niv", "noninvasive ventilation", "copd", "mortality"],
    fields: [chk("cons", "Consolidation on chest X-ray"), chk("gcs", "GCS ≤ 14"), chk("af", "Atrial fibrillation"), chk("ph", "pH < 7.25"), chk("late", "Acidaemia > 12 h after admission", 2), sel("mrc", "Extended MRC dyspnoea", [["1–4", 0], ["5a: housebound, independent", 2], ["5b: housebound and dependent", 3]])],
    compute: points([[2, "0–2: low risk.", "ok"], [4, "3–4: medium risk.", "warn"], [6, "5–6: high risk.", "danger"], [9, "7–9: very high risk.", "danger"]]),
    reference: "Hartley T et al. Eur Respir J 2021;58(2):2004042"
  },
  {
    id: "ottawa-copd", number: 85, name: "Ottawa COPD Risk Scale", purpose: "30-day serious adverse events in ED COPD", kind: "score",
    keywords: ["ottawa copd", "copd", "copd exacerbation", "emergency department", "admission"],
    fields: [chk("cabg", "Prior CABG", 1), chk("pvd", "Prior intervention for peripheral vascular disease", 1), chk("intub", "Prior intubation for respiratory distress", 2), chk("hr", "Heart rate ≥ 110 on arrival", 2), chk("ill", "Too ill to do walk test after treatment", 2), chk("walk", "SaO2 < 90% or HR ≥ 120 on 3-minute walk", 2), chk("ecg", "Acute ischaemic ECG changes", 2), chk("cong", "Pulmonary congestion on chest X-ray", 1), chk("hb", "Haemoglobin < 10 g/dL", 3), chk("urea", "Urea ≥ 12 mmol/L (BUN ≥ 34)", 1), chk("co2", "Serum CO2 ≥ 35 mmol/L", 1)],
    compute: tally([[0, "0: low risk.", "ok"], [2, "1–2: medium risk; consider admission.", "warn"], [4, "3–4: high risk; admit.", "danger"], [16, "≥ 5: very high risk; admit.", "danger"]]),
    reference: "Stiell IG et al. CMAJ 2018;190(48):E1406-E1413"
  },
  reuse(tools, "oxygenation-index", "pulm-oxygenation-index", 86),
  reuse(tools, "pars", "pulm-pars", 87),
  reuse(tools, "pediatric-asthma-score", "pulm-pediatric-asthma-score", 88),
  reuse(tools, "pass", "pulm-pass", 89),
  reuse(tools, "pews", "pulm-pews", 90),
  reuse(tools, "ett-size", "pulm-ett-size", 91),
  reuse(tools, "ins-outs", "pulm-ins-outs", 92),
  {
    id: "piro-cap", number: 93, name: "PIRO Score for Community-Acquired Pneumonia", purpose: "ICU mortality in CAP", kind: "score",
    keywords: ["piro", "severe cap", "community-acquired pneumonia", "icu", "mortality"],
    fields: [chk("com", "COPD or immunocompromised"), chk("age", "Age > 70"), chk("bact", "Bacteraemia"), chk("multi", "Multilobar opacities"), chk("shock", "Shock"), chk("hyp", "PaO2/FiO2 < 150"), chk("arf", "Acute renal failure"), chk("ards", "ARDS")],
    compute: tally([[2, "0–2: low risk.", "ok"], [3, "3: mild risk.", "warn"], [4, "4: high risk.", "danger"], [8, "5–8: very high risk.", "danger"]]),
    reference: "Rello J et al. Crit Care Med 2009;37(2):456-462"
  },
  {
    id: "preset", number: 94, name: "PREdiction of Survival on ECMO Therapy (PRESET) Score", purpose: "Survival after ECMO for ARDS", kind: "score",
    keywords: ["preset", "ecmo", "ards", "vv-ecmo", "mortality"],
    fields: [sel("map", "Mean arterial pressure", [["> 100", 0], ["91–100", 1], ["81–90", 2], ["71–80", 3], ["≤ 70", 4]]), sel("lac", "Lactate (mmol/L)", [["≤ 1.50", 0], ["1.51–3.00", 1], ["3.01–6.00", 2], ["6.01–10.00", 3], ["> 10.00", 4]]), sel("ph", "Arterial pH", [["> 7.300", 0], ["7.201–7.300", 1], ["7.101–7.200", 2], ["≤ 7.100", 3]]), sel("plt", "Platelets (× 10³/µL)", [["> 200", 0], ["101–200", 1], ["≤ 100", 2]]), sel("days", "Hospital days before ECMO", [["≤ 2", 0], ["3–7", 1], ["> 7", 2]])],
    compute: points([[5, "Class I (0–5): ICU mortality 26%.", "ok"], [9, "Class II (6–9): 68%.", "warn"], [15, "Class III (10–15): 93%.", "danger"]]),
    reference: "Hilder M et al. Crit Care 2017;21(1):301"
  },
  reuse(allergy, "piama", "pulm-piama", 95),
  {
    id: "priest", number: 96, name: "PRIEST COVID-19 Clinical Severity Score", purpose: "Adverse outcome in suspected COVID in ED", kind: "score",
    keywords: ["priest", "covid-19", "covid", "emergency department", "triage", "disposition"],
    fields: [sel("sex", "Sex", [["Female", 0], ["Male", 1]]), sel("age", "Age", [["16–49", 0], ["50–65", 2], ["66–80", 3], ["> 80", 4]]), sel("rr", "Respiratory rate", [["< 9", 3], ["9–11", 1], ["12–20", 0], ["21–24", 2], ["> 24", 3]]), sel("sat", "SpO2", [["> 95%", 0], ["94–95%", 1], ["92–93%", 2], ["< 92%", 3]]), sel("hr", "Heart rate", [["< 41", 3], ["41–50", 1], ["51–90", 0], ["91–110", 1], ["111–130", 2], ["> 130", 3]]), sel("sbp", "Systolic BP", [["< 91", 3], ["91–100", 2], ["101–110", 1], ["111–219", 0], ["> 219", 3]]), sel("t", "Temperature (°C)", [["< 35.1", 3], ["35.1–36.0", 1], ["36.1–38.0", 0], ["38.1–39.0", 1], ["> 39.0", 2]]), sel("alert", "Alertness", [["Alert", 0], ["Confused or not alert", 3]]), sel("o2", "Inspired oxygen", [["Air", 0], ["Supplemental O2", 2]]), sel("ps", "Performance status", [["Unrestricted", 0], ["Limited strenuous activity", 1], ["Limited activity, can self-care", 2], ["Limited self-care", 3], ["Bed or chair bound", 4]])],
    compute: points([[4, "≤ 4: low risk; may be suitable for discharge.", "ok"], [29, "> 4: higher risk of death or organ support; consider admission.", "danger"]]),
    reference: "Goodacre S et al. PLoS One 2021;16(1):e0245840"
  },
  {
    id: "qcsi", number: 98, name: "Quick COVID-19 Severity Index (qCSI)", purpose: "24-h critical respiratory illness risk in COVID", kind: "score",
    keywords: ["qcsi", "quick covid-19 severity index", "covid-19", "covid", "respiratory failure"],
    fields: [sel("rr", "Respiratory rate", [["≤ 22", 0], ["23–28", 1], ["> 28", 2]]), sel("sat", "Lowest SpO2", [["> 92%", 0], ["89–92%", 2], ["≤ 88%", 5]]), sel("o2", "O2 flow rate", [["≤ 2 L/min", 0], ["3–4 L/min", 4], ["5–6 L/min", 5]])],
    compute: points([[3, "0–3: low risk, 4%.", "ok"], [6, "4–6: low-intermediate, 30%.", "warn"], [9, "7–9: high-intermediate, 44%.", "danger"], [12, "10–12: high, 57%.", "danger"]]),
    reference: "Haimovich AD et al. Ann Emerg Med 2020;76(4):442-453"
  },
  reuse(radiology, "rads-inhalation", "pulm-rads-inhalation", 99),
  reuse(cardiothoracic, "rapid-pleural", "pulm-rapid-pleural", 100),
  {
    id: "rsbi", number: 101, name: "Rapid Shallow Breathing Index (RSBI)", purpose: "Predicts extubation success", kind: "calculator",
    keywords: ["rsbi", "rapid shallow breathing index", "weaning", "extubation", "sbt", "tobin"],
    fields: [num("rr", "Respiratory rate", "/min"), num("vt", "Tidal volume", "mL")],
    compute: (v) => {
      if (!ok(v.n("rr"), v.n("vt"))) return null;
      const x = Math.round(v.n("rr") / (v.n("vt") / 1000));
      return x < 105 ? { value: `RSBI ${x}`, detail: "< 105: weaning likely to succeed.", tone: "ok" } : { value: `RSBI ${x}`, detail: "≥ 105: weaning likely to fail.", tone: "danger" };
    },
    reference: "Yang KL, Tobin MJ. N Engl J Med 1991;324(21):1445-1450"
  },
  reuse(cardiothoracic, "resp-ecmo", "pulm-resp-ecmo", 103),
  reuse(palliative, "rdos", "pulm-rdos", 104),
  reuse(allergy, "respiratory-score-asthma", "pulm-respiratory-score-asthma", 105),
  {
    id: "reveal-2", number: 107, name: "REVEAL Registry Risk Score 2.0 for Pulmonary Arterial Hypertension (PAH)", purpose: "Survival in PAH", kind: "score",
    keywords: ["reveal", "reveal 2.0", "pah", "pulmonary arterial hypertension", "risk"],
    fields: [sel("sub", "WHO group 1 subgroup", [["Other", 0], ["Connective tissue disease", 1], ["Heritable", 2], ["Portopulmonary", 3]]), chk("m60", "Male and age > 60", 2), chk("egfr", "eGFR < 60 or renal insufficiency"), sel("fc", "NYHA/WHO functional class", [["I", -1], ["II", 0], ["III", 1], ["IV", 2]]), chk("sbp", "Systolic BP < 110"), chk("hr", "Heart rate > 96"), chk("hosp", "Hospitalised within 6 months"),
      sel("w", "6-minute walk distance", [["Not done", 0], ["≥ 440 m", -2], ["320–< 440 m", -1], ["165–< 320 m", 0], ["< 165 m", 1]]), sel("bnp", "BNP or NT-proBNP", [["Not done", 0], ["BNP < 50 / NT-proBNP < 300", -2], ["BNP 50–< 200 / NT-proBNP 300–< 1100", 0], ["BNP 200–< 800", 1], ["BNP ≥ 800 / NT-proBNP ≥ 1100", 2]]), chk("peri", "Pericardial effusion"), chk("dlco", "DLCO < 40% predicted"), chk("rap", "Mean RAP > 20 mmHg within 1 year"), chk("pvr", "PVR < 5 Wood units", -1)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = 6 + v.total();
      return t <= 6 ? { value: `${t} points · Low risk`, detail: "Low 12-month mortality risk.", tone: "ok" } : t <= 8 ? { value: `${t} points · Intermediate risk`, detail: "> 7: multidisciplinary review and escalated therapy.", tone: "warn" } : { value: `${t} points · High risk`, detail: `Escalate therapy.${t > 10 ? " > 10: consider lung transplant referral." : ""}`, tone: "danger" };
    },
    reference: "Benza RL et al. Chest 2019;156(2):323-337"
  },
  reuse(cardiothoracic, "ribscore", "pulm-ribscore", 108),
  {
    id: "riete-bleeding", number: 109, name: "RIETE Score for Risk of Hemorrhage in Pulmonary Embolism Treatment", purpose: "Major bleeding risk on anticoagulation", kind: "score",
    keywords: ["riete", "bleeding risk", "anticoagulation", "vte", "pulmonary embolism"],
    fields: [chk("bl", "Recent major bleeding (within 15 days)", 2), chk("cr", "Creatinine > 1.2 mg/dL", 1.5), chk("an", "Anaemia (Hb < 13 men, < 12 women)", 1.5), chk("ca", "Malignancy", 1), chk("pe", "Clinically overt PE", 1), chk("age", "Age > 75", 1)],
    compute: tally([[0, "0: low risk.", "ok"], [4, "1–4: intermediate risk.", "warn"], [8, "> 4: high risk of major bleeding.", "danger"]]),
    reference: "Ruiz-Gimenez N et al. Thromb Haemost 2008;100(1):26-31"
  },
  reuse(cardiothoracic, "scarf", "pulm-scarf", 111),
  {
    id: "scap", number: 112, name: "Severe Community-Acquired Pneumonia (SCAP) Score", purpose: "Adverse outcome risk in ED CAP", kind: "score",
    keywords: ["scap", "severe cap", "community-acquired pneumonia", "icu", "pneumonia"],
    fields: [chk("ph", "Arterial pH < 7.30", 13), chk("sbp", "Systolic BP < 90", 11), chk("rr", "Respiratory rate > 30", 9), chk("o2", "PaO2 < 54 mmHg or PaO2/FiO2 < 250", 6), chk("bun", "BUN > 30 mg/dL", 5), chk("ams", "Altered mental status", 5), chk("age", "Age ≥ 80", 5), chk("multi", "Multilobar or bilateral infiltrates", 5)],
    compute: tally([[9, "0–9: low risk.", "ok"], [19, "10–19: intermediate; severe CAP (≥ 10).", "warn"], [59, "≥ 20: high risk; consider ICU.", "danger"]]),
    reference: "Espana PP et al. Am J Respir Crit Care Med 2006;174(11):1249-1256"
  },
  {
    id: "smart-cop", number: 114, name: "SMART-COP Score for Pneumonia Severity", purpose: "Need for intensive respiratory/vasopressor support in CAP", kind: "score",
    keywords: ["smart-cop", "pneumonia", "cap", "intensive respiratory support", "vasopressor", "icu"],
    fields: [chk("s", "Systolic BP < 90", 2), chk("m", "Multilobar CXR involvement"), chk("a", "Albumin < 3.5 g/dL"), chk("r", "RR high for age (≤ 50: ≥ 25; > 50: ≥ 30)"), chk("t", "Heart rate ≥ 125"), chk("c", "New confusion"), chk("o", "Low oxygen for age (≤ 50: PaO2 < 70, SpO2 ≤ 93% or P/F < 333; > 50: PaO2 < 60, SpO2 ≤ 90% or P/F < 250)", 2), chk("p", "Arterial pH < 7.35", 2)],
    compute: tally([[2, "0–2: low risk.", "ok"], [4, "3–4: moderate risk (1 in 8 need IRVS).", "warn"], [6, "5–6: high risk (1 in 3).", "danger"], [11, "≥ 7: very high risk (2 in 3).", "danger"]]),
    reference: "Charles PG et al. Clin Infect Dis 2008;47(3):375-384"
  },
  reuse(anesthesiology, "sf-ratio", "pulm-sf-ratio", 115),
  {
    id: "static-compliance", number: 116, name: "Static Lung Compliance (Cstat) Calculation", purpose: "Calculates static lung compliance", kind: "calculator",
    keywords: ["static compliance", "cstat", "dynamic compliance", "driving pressure", "plateau pressure", "ventilator"],
    fields: [num("vt", "Tidal volume", "mL"), num("plat", "Plateau pressure", "cmH2O"), num("peep", "PEEP", "cmH2O"), num("peak", "Peak pressure (optional)", "cmH2O")],
    compute: (v) => {
      const vt = v.n("vt"), plat = v.n("plat"), peep = v.n("peep");
      if (!ok(vt, plat) || !Number.isFinite(peep) || plat <= peep) return null;
      const c = r(vt / (plat - peep), 1), dp = plat - peep;
      const dyn = ok(v.n("peak")) && v.n("peak") > peep ? ` · Cdyn ${r(vt / (v.n("peak") - peep), 1)} mL/cmH2O` : "";
      return { value: `Cstat ${c} mL/cmH2O`, detail: `Driving pressure ${dp} cmH2O${dp > 15 ? " (> 15: higher ARDS mortality)" : ""}${dyn}. Normal about 50–100.`, tone: c < 50 || dp > 15 ? "warn" : "ok" };
    },
    reference: "Amato MBP et al. N Engl J Med 2015;372(8):747-755"
  },
  reuse(radiationOncology, "sbrt-early-nsclc", "pulm-sbrt-early-nsclc", 117),
  reuse(cardiothoracic, "stumbl", "pulm-stumbl", 118),
  reuse(orthopedics, "trip-cast", "pulm-trip-cast", 119),
  reuse(pathology, "mesothelioma-treatment", "pulm-mesothelioma-treatment", 120),
  reuse(radiationOncology, "sclc-treatment", "pulm-sclc-treatment", 121),
  {
    id: "utah-covid", number: 122, name: "Utah COVID-19 Risk Score", purpose: "Identifies high-risk patients for COVID treatment", kind: "score",
    keywords: ["utah", "covid-19", "covid", "antivirals", "monoclonal antibodies", "high risk"],
    fields: [num("age", "Age", "years"), chk("dm", "Diabetes", 2), chk("ob", "Obesity (BMI > 30)", 2), chk("ca", "Active cancer"), chk("imm", "Immunosuppression"), chk("htn", "Hypertension"), chk("cad", "Coronary artery disease"), chk("arr", "Cardiac arrhythmia"), chk("chf", "Congestive heart failure"), chk("ckd", "Chronic kidney disease"), chk("lung", "Chronic pulmonary disease"), chk("liver", "Chronic liver disease"), chk("cvd", "Cerebrovascular disease"), chk("neuro", "Chronic neurological disease"), chk("sob", "New shortness of breath"), sel("vax", "Vaccination", [["Vaccinated", 8], ["Unvaccinated or incomplete", 6]]), chk("preg", "Pregnant", 0)],
    compute: (v) => {
      const age = v.n("age");
      if (!ok(age) || !Number.isFinite(v.s("vax"))) return null;
      const ap = age < 16 ? 0 : age <= 20 ? 1 : Math.min(5.5, 1.5 + Math.floor((age - 21) / 10) * 0.5);
      const t = ap + v.total() - v.s("vax");
      const cut = v.s("vax") === 6 && v.c("preg") ? 4 : v.s("vax");
      return t >= cut ? { value: `${t} points · Eligible`, detail: `At or above threshold ${cut}: prioritise for scarce outpatient COVID therapeutics.`, tone: "warn" } : { value: `${t} points · Below threshold`, detail: `Threshold ${cut}.`, tone: "ok" };
    },
    reference: "Utah Crisis Standards of Care Scarce Therapeutics Guidelines v22.1"
  },
  reuse(anesthesiology, "vexus", "pulm-vexus", 123),
  reuse(obgyn, "vaco", "pulm-vaco", 124),
  reuse(radiology, "villalta", "pulm-villalta", 125),
  {
    id: "vte-bleed", number: 126, name: "VTE-BLEED Score", purpose: "Bleeding risk on anticoagulation", kind: "score",
    keywords: ["vte-bleed", "bleeding risk", "anticoagulation", "extended anticoagulation", "vte"],
    fields: [chk("ca", "Active cancer", 2), chk("htn", "Male with uncontrolled hypertension (SBP ≥ 140)", 1), chk("an", "Anaemia", 1.5), chk("bl", "History of bleeding", 1.5), chk("age", "Age ≥ 60", 1.5), chk("ren", "Renal dysfunction (CrCl 30–60)", 1.5)],
    compute: tally([[1.5, "< 2: low risk of major bleeding.", "ok"], [9, "≥ 2: high risk; weigh in decisions on extended therapy.", "danger"]]),
    reference: "Klok FA et al. Eur Respir J 2016;48(5):1369-1376"
  },
  reuse(tools, "westley-croup", "pulm-westley-croup", 127),
];

/** General Surgery tools; shared tools are reused under a gs- prefix. */
/** Descending cut-offs: the first [limit, points] with x >= limit wins, else `rest`. */
const dn = (x: number, t: [number, number][], rest: number) => { for (const [l, p] of t) if (x >= l) return p; return rest; };
const lg = (x: number) => 100 / (1 + Math.exp(-x));
const meldRaw = (v: Values) => {
  const fl = (x: number) => Math.max(1, x);
  let cr = fl(v.n("cr"));
  if (v.c("dial") || cr > 4) cr = 4;
  return 0.957 * Math.log(cr) + 0.378 * Math.log(fl(v.n("bili"))) + 1.12 * Math.log(fl(v.n("inr"))) + 0.643;
};
const MELD_FIELDS = [num("cr", "Creatinine", "mg/dL"), num("bili", "Total bilirubin", "mg/dL"), num("inr", "INR"), chk("dial", "Dialysis ≥ 2 times (or 24 h CVVHD) in the past week")];
const meldOut = (m: number, label: string) => {
  const s = Math.min(40, Math.round(m));
  const [mort, tone]: [string, Tone] = s <= 9 ? ["1.9%", "ok"] : s <= 19 ? ["6.0%", "warn"] : s <= 29 ? ["19.6%", "danger"] : s <= 39 ? ["52.6%", "danger"] : ["71.3%", "danger"];
  return { value: `${label} ${s}`, detail: `Approximate 3-month mortality ${mort}.`, tone };
};
const ORGAN = [chk("cv", "Cardiovascular: dopamine ≥ 5 µg/kg/min or any noradrenaline"), chk("neuro", "Neurological: disturbed consciousness"), chk("resp", "Respiratory: PaO2/FiO2 < 300"), chk("renal", "Renal: oliguria or creatinine > 2.0 mg/dL"), chk("hep", "Hepatic: PT-INR > 1.5"), chk("haem", "Haematological: platelets < 100 × 10⁹/L")];
const ORGAN_KEYS = ["cv", "neuro", "resp", "renal", "hep", "haem"];
const generalSurgery: Omit<Tool, "specialty">[] = [
  reuse(rehab, "cockcroft-gault", "gs-cockcroft-gault", 1),
  reuse(pulmonology, "wells-pe", "gs-wells-pe", 2),
  reuse(anesthesiology, "rcri", "gs-rcri", 3),
  {
    id: "child-pugh", number: 4, name: "Child-Pugh Score for Cirrhosis Mortality", purpose: "Grades cirrhosis severity and estimates survival", kind: "score",
    keywords: ["child-pugh", "child pugh", "cirrhosis", "liver", "bilirubin", "albumin", "ascites"],
    fields: [sel("bili", "Total bilirubin", [["< 2 mg/dL (< 34.2 µmol/L)", 1], ["2–3 mg/dL", 2], ["> 3 mg/dL (> 51.3 µmol/L)", 3]]), sel("alb", "Albumin", [["> 3.5 g/dL", 1], ["2.8–3.5 g/dL", 2], ["< 2.8 g/dL", 3]]), sel("inr", "INR", [["< 1.7", 1], ["1.7–2.3", 2], ["> 2.3", 3]]), sel("asc", "Ascites", [["Absent", 1], ["Slight", 2], ["Moderate or severe", 3]]), sel("enc", "Encephalopathy", [["None", 1], ["Grade 1–2", 2], ["Grade 3–4", 3]])],
    compute: points([[6, "5–6: class A; 1-year survival ~100%, 2-year ~85%; perioperative mortality ~10%.", "ok"], [9, "7–9: class B; 1-year ~80%, 2-year ~60%; perioperative mortality ~30%.", "warn"], [15, "10–15: class C; 1-year ~45%, 2-year ~35%; perioperative mortality ~80%.", "danger"]]),
    reference: "Pugh RN et al. Br J Surg 1973;60(8):646-649"
  },
  reuse(anesthesiology, "stop-bang", "gs-stop-bang", 5),
  reuse(orthopedics, "wells-dvt", "gs-wells-dvt", 6),
  reuse(cardiothoracic, "caprini", "gs-caprini", 7),
  reuse(pulmonology, "perc", "gs-perc", 8),
  reuse(anesthesiology, "ariscat", "gs-ariscat", 9),
  reuse(palliative, "dasi", "gs-dasi", 10),
  reuse(cardiothoracic, "gupta-mica", "gs-gupta-mica", 11),
  {
    id: "meld-na-optn", number: 12, name: "MELD Na (UNOS/OPTN)", purpose: "End-stage liver disease score with sodium, as used by UNOS/OPTN (age ≥ 12)", kind: "calculator",
    keywords: ["meld-na", "meld na", "unos", "optn", "liver transplant", "cirrhosis", "sodium"],
    fields: [...MELD_FIELDS, num("na", "Sodium", "mmol/L")],
    compute: (v) => {
      if (!ok(v.n("cr"), v.n("bili"), v.n("inr"), v.n("na"))) return null;
      const mi = Math.round(meldRaw(v) * 10) / 10 * 10, na = Math.min(137, Math.max(125, v.n("na")));
      const m = mi > 11 ? mi + 1.32 * (137 - na) - 0.033 * mi * (137 - na) : mi;
      return meldOut(m, "MELD-Na (OPTN 2016 policy)");
    },
    reference: "OPTN Policy 9 (Jan 2016); Kim WR et al. N Engl J Med 2008;359:1018-1026"
  },
  reuse(tools, "pecarn-head", "gs-pecarn-head", 13),
  reuse(palliative, "charlson", "gs-charlson", 14),
  {
    id: "fena", number: 15, name: "Fractional Excretion of Sodium (FENa)", purpose: "Differentiates prerenal from intrinsic renal causes of AKI", kind: "calculator",
    keywords: ["fena", "fractional excretion of sodium", "aki", "prerenal", "atn", "acute kidney injury"],
    fields: [num("sna", "Serum sodium", "mmol/L"), num("scr", "Serum creatinine (same unit as urine)"), num("una", "Urine sodium", "mmol/L"), num("ucr", "Urine creatinine (same unit as serum)")],
    compute: (v) => {
      if (!ok(v.n("sna"), v.n("scr"), v.n("una"), v.n("ucr"))) return null;
      const x = r(100 * v.n("scr") * v.n("una") / (v.n("sna") * v.n("ucr")), 2);
      return x < 1 ? { value: `FENa ${x}%`, detail: "< 1%: prerenal cause likely.", tone: "ok" } : x <= 2 ? { value: `FENa ${x}%`, detail: "1–2%: indeterminate.", tone: "warn" } : { value: `FENa ${x}%`, detail: "> 2%: intrinsic renal cause (e.g. ATN) likely.", tone: "danger" };
    },
    reference: "Espinel CH. JAMA 1976;236(6):579-581"
  },
  reuse(tools, "alvarado", "gs-alvarado", 16),
  reuse(pulmonology, "pesi", "gs-pesi", 17),
  {
    id: "apache-ii", number: 18, name: "APACHE II Score", purpose: "Estimates ICU mortality from the worst values in the first 24 hours", kind: "score",
    keywords: ["apache", "apache ii", "icu mortality", "critical care", "severity of illness"],
    fields: [num("age", "Age", "years"), num("temp", "Temperature (rectal)", "°C"), num("map", "Mean arterial pressure", "mmHg"), num("hr", "Heart rate", "/min"), num("rr", "Respiratory rate", "/min"), num("fio2", "FiO2 (fraction or %)"), num("pao2", "PaO2 (if FiO2 < 0.5)", "mmHg"), num("aa", "A-a gradient (if FiO2 ≥ 0.5)", "mmHg"), num("ph", "Arterial pH"), num("na", "Sodium", "mmol/L"), num("k", "Potassium", "mmol/L"), num("cr", "Creatinine", "mg/dL"), chk("arf", "Acute renal failure"), num("hct", "Haematocrit", "%"), num("wbc", "WBC", "× 10⁹/L"), num("gcs", "GCS (3–15)"), chk("chronic", "Severe organ insufficiency or immunocompromised"), sel("adm", "Admission type", [["Nonoperative", 5], ["Emergency postoperative", 5], ["Elective postoperative", 2]])],
    compute: (v) => {
      const f = fio2(v.n("fio2"));
      if (!ok(v.n("age"), v.n("temp"), v.n("map"), v.n("hr"), v.n("rr"), f, v.n("ph"), v.n("na"), v.n("k"), v.n("cr"), v.n("hct"), v.n("wbc"), v.n("gcs")) || !Number.isFinite(v.s("adm"))) return null;
      const oxy = f >= 0.5 ? (Number.isFinite(v.n("aa")) ? dn(v.n("aa"), [[500, 4], [350, 3], [200, 2]], 0) : NaN) : (Number.isFinite(v.n("pao2")) ? dn(v.n("pao2"), [[71, 0], [61, 1], [55, 3]], 4) : NaN);
      if (!Number.isFinite(oxy)) return null;
      const aps = dn(v.n("temp"), [[41, 4], [39, 3], [38.5, 1], [36, 0], [34, 1], [32, 2], [30, 3]], 4) + dn(v.n("map"), [[160, 4], [130, 3], [110, 2], [70, 0], [50, 2]], 4) + dn(v.n("hr"), [[180, 4], [140, 3], [110, 2], [70, 0], [55, 2], [40, 3]], 4) + dn(v.n("rr"), [[50, 4], [35, 3], [25, 1], [12, 0], [10, 1], [6, 2]], 4) + oxy
        + dn(v.n("ph"), [[7.7, 4], [7.6, 3], [7.5, 1], [7.33, 0], [7.25, 2], [7.15, 3]], 4) + dn(v.n("na"), [[180, 4], [160, 3], [155, 2], [150, 1], [130, 0], [120, 2], [111, 3]], 4) + dn(v.n("k"), [[7, 4], [6, 3], [5.5, 1], [3.5, 0], [3, 1], [2.5, 2]], 4)
        + dn(v.n("cr"), [[3.5, 4], [2, 3], [1.5, 2], [0.6, 0]], 2) * (v.c("arf") ? 2 : 1) + dn(v.n("hct"), [[60, 4], [50, 2], [46, 1], [30, 0], [20, 2]], 4) + dn(v.n("wbc"), [[40, 4], [20, 2], [15, 1], [3, 0], [1, 2]], 4) + (15 - Math.min(15, Math.max(3, v.n("gcs"))));
      const t = aps + dn(v.n("age"), [[75, 6], [65, 5], [55, 3], [45, 2]], 0) + (v.c("chronic") ? v.s("adm") : 0);
      const post = v.raw("adm") === "2" || v.raw("adm") === "1";
      const row = [[4, 4, 1], [9, 8, 3], [14, 15, 7], [19, 25, 12], [24, 40, 30], [29, 55, 35], [34, 73, 73], [71, 85, 88]].find(([m]) => t <= m)!;
      return { value: `${t} points`, detail: `Approximate in-hospital mortality ${post ? row[2] : row[1]}% (${post ? "postoperative" : "nonoperative"}).`, tone: t < 10 ? "ok" : t < 20 ? "warn" : "danger" };
    },
    reference: "Knaus WA et al. Crit Care Med 1985;13(10):818-829"
  },
  {
    id: "meld-na", number: 19, name: "MELDNa/MELD-Na Score for Liver Cirrhosis", purpose: "MELD with sodium (Kim equation) for cirrhosis mortality", kind: "calculator",
    keywords: ["meld-na", "meldna", "meld", "cirrhosis", "sodium", "liver"],
    fields: [...MELD_FIELDS, num("na", "Sodium", "mmol/L")],
    compute: (v) => {
      if (!ok(v.n("cr"), v.n("bili"), v.n("inr"), v.n("na"))) return null;
      const m = 10 * meldRaw(v), na = Math.min(140, Math.max(125, v.n("na")));
      return meldOut(m - na - 0.025 * m * (140 - na) + 140, "MELD-Na");
    },
    reference: "Kim WR et al. N Engl J Med 2008;359(10):1018-1026"
  },
  reuse(neurology, "canadian-ct-head", "gs-canadian-ct-head", 20),
  reuse(pulmonology, "pf-ratio", "gs-pf-ratio", 21),
  reuse(anesthesiology, "opiate-conversion", "gs-opiate-conversion", 22),
  reuse(toxicology, "abg-analyzer", "gs-abg-analyzer", 23),
  reuse(orthopedics, "lrinec", "gs-lrinec", 24),
  {
    id: "meld", number: 25, name: "MELD Score (Original, Pre-2016, Model for End-Stage Liver Disease)", purpose: "Original MELD without sodium, still used outside the US", kind: "calculator",
    keywords: ["meld", "model for end-stage liver disease", "cirrhosis", "liver transplant"],
    fields: MELD_FIELDS,
    compute: (v) => (ok(v.n("cr"), v.n("bili"), v.n("inr")) ? meldOut(10 * meldRaw(v), "MELD") : null),
    reference: "Kamath PS et al. Hepatology 2001;33(2):464-470"
  },
  reuse(obgyn, "aa-gradient", "gs-aa-gradient", 26),
  {
    id: "abc-transfusion", number: 27, name: "ABC Score for Massive Transfusion", purpose: "Predicts need for massive transfusion in trauma", kind: "score",
    keywords: ["abc score", "massive transfusion", "trauma", "mtp", "fast", "haemorrhage"],
    fields: [chk("pen", "Penetrating mechanism"), chk("sbp", "ED systolic BP ≤ 90 mmHg"), chk("hr", "ED heart rate ≥ 120"), chk("fast", "Positive FAST")],
    compute: tally([[1, "0–1: massive transfusion unlikely.", "ok"], [4, "≥ 2: massive transfusion likely (sensitivity ~75%, specificity ~86%); activate MTP.", "danger"]]),
    reference: "Nunez TC et al. J Trauma 2009;66(2):346-352"
  },
  reuse(obgyn, "asco-endocrine-hr", "gs-asco-endocrine-hr", 30),
  reuse(pedsCritical, "aldrete", "gs-aldrete", 32),
  reuse(neurosurgery, "aub-has2", "gs-aub-has2", 34),
  reuse(anesthesiology, "apfel", "gs-apfel", 35),
  reuse(tools, "air-score", "gs-air-score", 36),
  reuse(anesthesiology, "asa-ps", "gs-asa-ps", 37),
  {
    id: "bclc", number: 39, name: "Barcelona-Clinic Liver Cancer (BCLC) Staging Classification and Treatment Guidelines", purpose: "Stages hepatocellular carcinoma and links each stage to treatment", kind: "score",
    keywords: ["bclc", "barcelona", "hepatocellular carcinoma", "hcc", "liver cancer", "staging", "tace"],
    fields: [sel("tb", "Tumour burden", [["Single ≤ 2 cm", 0], ["Single, or ≤ 3 nodules each ≤ 3 cm", 1], ["Multinodular", 2], ["Portal invasion and/or extrahepatic spread", 3]]), sel("lf", "Liver function", [["Preserved", 0], ["End-stage", 1]]), sel("ps", "ECOG performance status", [["0", 0], ["1–2", 1], ["3–4", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const [tb, lf, ps] = [v.s("tb"), v.s("lf"), v.s("ps")];
      const [st, tx, surv, tone]: [string, string, string, Tone] = lf === 1 || ps === 2 ? ["D (terminal)", "Best supportive care.", "~3 months", "danger"]
        : tb === 3 || ps === 1 ? ["C (advanced)", "Systemic therapy (e.g. atezolizumab-bevacizumab, sorafenib, lenvatinib).", "~2 years", "danger"]
        : tb === 2 ? ["B (intermediate)", "TACE; transplant if within extended criteria; systemic therapy if diffuse/bilobar.", "> 2.5 years", "warn"]
        : tb === 1 ? ["A (early)", "Single nodule with normal portal pressure/bilirubin: resection; otherwise transplant or ablation.", "> 5 years", "info"]
        : ["0 (very early)", "Ablation; resection if normal portal pressure and bilirubin; transplant if candidate.", "> 5 years", "ok"];
      return { value: `Stage ${st}`, detail: `${tx} Median survival ${surv}.`, tone };
    },
    reference: "Reig M et al. J Hepatol 2022;76(3):681-693"
  },
  reuse(tools, "bops", "gs-bops", 40),
  {
    id: "bisap", number: 41, name: "BISAP Score for Pancreatitis Mortality", purpose: "Early mortality risk in acute pancreatitis (first 24 hours)", kind: "score",
    keywords: ["bisap", "acute pancreatitis", "pancreatitis", "mortality", "sirs"],
    fields: [chk("bun", "BUN > 25 mg/dL (8.92 mmol/L)"), chk("ams", "Impaired mental status (GCS < 15 or disorientation)"), chk("sirs", "SIRS (≥ 2 criteria)"), chk("age", "Age > 60"), chk("eff", "Pleural effusion on imaging")],
    compute: tally([[2, "0–2: lower mortality risk (< 1% at 0).", "ok"], [5, "≥ 3: increased risk of organ failure and death (up to ~22% at 5); consider HDU/ICU.", "danger"]]),
    reference: "Wu BU et al. Gut 2008;57(12):1698-1703"
  },
  reuse(plasticSurgery, "braden", "gs-braden", 42),
  reuse(sleep, "cage", "gs-cage", 43),
  reuse(neurology, "canadian-cspine", "gs-canadian-cspine", 44),
  reuse(neurology, "cts-6", "gs-cts-6", 47),
  reuse(tools, "cheops", "gs-cheops", 48),
  reuse(palliative, "c-diva", "gs-c-diva", 50),
  guide("achalasia-acg", 52, "Diagnosis and Management of Achalasia", "ACG achalasia diagnosis and treatment pathway", ["achalasia", "dysphagia", "manometry", "poem", "heller myotomy", "pneumatic dilation"], [
    "Diagnosis: EGD first to rule out malignancy or pseudoachalasia; high-resolution manometry is the gold standard; timed barium oesophagram or EndoFLIP if manometry is inconclusive.",
    "Types I and II, fit patients: graded pneumatic dilation, laparoscopic Heller myotomy with partial fundoplication, or POEM (shared decision).",
    "Type III (spastic): POEM preferred (allows a longer myotomy).",
    "Poor surgical candidates: botulinum toxin injection to the LES.",
    "After POEM: higher reflux risk; counsel and offer surveillance or PPI.",
    "Refractory end-stage megaoesophagus: consider oesophagectomy.",
  ], "Vaezi MF et al. Am J Gastroenterol 2020;115(9):1393-1411"),
  guide("small-bowel-bleeding", 53, "Diagnosis and Management of Small Bowel Bleeding", "ACG guideline for suspected small bowel (mid-GI) bleeding", ["small bowel bleeding", "mid-gi bleeding", "capsule endoscopy", "enteroscopy", "occult gi bleeding"], [
    "Repeat EGD and/or colonoscopy (second look) if the first exams were incomplete or bleeding persists.",
    "After negative bidirectional endoscopy: video capsule endoscopy is first-line, ideally within 14 days of overt bleeding.",
    "Suspected obstruction or stricture: CT/MR enterography (or patency capsule) before capsule endoscopy.",
    "Massive overt bleeding or unstable: CT angiography, then catheter angiography with embolisation; consider urgent enteroscopy or surgery.",
    "Lesion found on capsule or CTE: device-assisted enteroscopy for treatment; intraoperative enteroscopy if needed.",
    "Recurrent bleeding with negative work-up: repeat capsule/enteroscopy, iron therapy; consider octreotide for angioectasia.",
  ], "Gerson LB et al. Am J Gastroenterol 2015;110(9):1265-1287"),
  {
    id: "diastolic-shock-index", number: 54, name: "Diastolic Shock Index (DSI)", purpose: "Early marker of vasodilatory shock risk in sepsis", kind: "calculator",
    keywords: ["diastolic shock index", "dsi", "septic shock", "sepsis", "vasopressor"],
    fields: [num("hr", "Heart rate", "/min"), num("dbp", "Diastolic BP", "mmHg")],
    compute: (v) => {
      if (!ok(v.n("hr"), v.n("dbp"))) return null;
      const x = r(v.n("hr") / v.n("dbp"), 2);
      return x >= 2.2 ? { value: `DSI ${x}`, detail: "≥ ~2.2: higher mortality and earlier need for vasopressors; consider early vasopressors.", tone: "danger" } : { value: `DSI ${x}`, detail: "Higher DSI means lower diastolic tone; interpret with the clinical picture.", tone: "info" };
    },
    reference: "Ospina-Tascon GA et al. Crit Care 2020;24(1):614"
  },
  reuse(radiationOncology, "colon-oxaliplatin-duration", "gs-colon-oxaliplatin-duration", 55),
  {
    id: "evendo", number: 57, name: "EVendo Score for Esophageal Varices", purpose: "Predicts oesophageal varices in cirrhosis to avoid unneeded screening endoscopy", kind: "calculator",
    keywords: ["evendo", "oesophageal varices", "esophageal varices", "cirrhosis", "screening endoscopy"],
    fields: [num("inr", "INR"), num("ast", "AST", "U/L"), num("plt", "Platelets", "× 10³/µL"), num("bun", "BUN", "mg/dL"), num("hb", "Haemoglobin", "g/dL"), chk("asc", "Ascites present")],
    compute: (v) => {
      if (!ok(v.n("inr"), v.n("ast"), v.n("plt"), v.n("bun"), v.n("hb"))) return null;
      const x = r((8.5 * v.n("inr") + v.n("ast") / 35) / (v.n("plt") / 150 + v.n("bun") / 20 + v.n("hb") / 15) + (v.c("asc") ? 1 : 0), 2);
      return x <= 3.9 ? { value: `EVendo ${x}`, detail: "≤ 3.90: low risk of varices; screening EGD may be deferred.", tone: "ok" } : { value: `EVendo ${x}`, detail: "> 3.90: screening EGD recommended.", tone: "warn" };
    },
    reference: "Dong TS et al. Am J Gastroenterol 2019;114(12):1902-1908"
  },
  {
    id: "fong-crs", number: 58, name: "Fong Clinical Risk Score for Colorectal Cancer Recurrence", purpose: "Recurrence and survival after resection of colorectal liver metastases", kind: "score",
    keywords: ["fong", "clinical risk score", "colorectal liver metastases", "hepatectomy", "cea"],
    fields: [chk("node", "Node-positive primary"), chk("dfi", "Disease-free interval < 12 months"), chk("multi", "More than 1 liver tumour"), chk("cea", "Preoperative CEA > 200 ng/mL"), chk("size", "Largest tumour > 5 cm")],
    compute: tally([[0, "0: 5-year survival 60%; low risk.", "ok"], [1, "1: 44%; low risk.", "ok"], [2, "2: 40%; low risk, good surgical candidate.", "ok"], [3, "3: 20%; high risk; consider neoadjuvant therapy or trials.", "danger"], [4, "4: 25%; high risk.", "danger"], [5, "5: 14%; high risk.", "danger"]]),
    reference: "Fong Y et al. Ann Surg 1999;230(3):309-318"
  },
  reuse(obgyn, "vaco", "gs-vaco-patients", 59),
  {
    id: "forrest", number: 60, name: "Forrest Classification of Upper GI Bleeding", purpose: "Endoscopic grading of peptic ulcer bleeding and rebleeding risk", kind: "score",
    keywords: ["forrest", "upper gi bleeding", "peptic ulcer", "rebleeding", "endoscopy"],
    fields: [sel("f", "Endoscopic finding", [["Ia – Active spurting", 0], ["Ib – Active oozing", 1], ["IIa – Non-bleeding visible vessel", 2], ["IIb – Adherent clot", 3], ["IIc – Flat pigmented spot", 4], ["III – Clean ulcer base", 5]])],
    compute: (v) => {
      const f = v.s("f");
      if (!Number.isFinite(f)) return null;
      const [cls, risk] = [["Ia", "~55% (up to 100%)"], ["Ib", "~55%"], ["IIa", "~43%"], ["IIb", "~22%"], ["IIc", "~10%"], ["III", "~5%"]][f];
      const tx = f <= 2 ? "Endoscopic haemostasis plus high-dose PPI." : f === 3 ? "Consider clot removal and treat the underlying stigma." : "No endoscopic therapy; oral PPI, early feeding/discharge if otherwise low risk.";
      return { value: `Forrest ${cls}`, detail: `Rebleeding without endoscopic therapy ${risk}. ${tx}`, tone: f <= 2 ? "danger" : f === 3 ? "warn" : "ok" };
    },
    reference: "Forrest JA et al. Lancet 1974;2(7877):394-397; Laine L et al. Am J Gastroenterol 2021"
  },
  reuse(radiology, "func-score", "gs-func-score", 61),
  {
    id: "geneva-vte-prophylaxis", number: 63, name: "Geneva Risk Score for Venous Thromboembolism (VTE) Prophylaxis", purpose: "Identifies medical inpatients who need VTE prophylaxis", kind: "score",
    keywords: ["geneva risk score", "vte prophylaxis", "thromboprophylaxis", "medical inpatients"],
    fields: [chk("hf", "Cardiac failure", 2), chk("rf", "Respiratory failure", 2), chk("stroke", "Recent stroke (< 3 months)", 2), chk("mi", "Recent MI (< 4 weeks)", 2), chk("inf", "Acute infectious disease (incl. sepsis)", 2), chk("rheum", "Acute rheumatic disease", 2), chk("ca", "Active malignancy", 2), chk("mps", "Myeloproliferative syndrome", 2), chk("neph", "Nephrotic syndrome", 2), chk("vte", "Prior VTE", 2), chk("hyper", "Known hypercoagulable state", 2), chk("imm", "Immobilisation ≥ 3 days"), chk("travel", "Recent travel > 6 h"), chk("age", "Age > 60"), chk("bmi", "BMI > 30"), chk("cvi", "Chronic venous insufficiency"), chk("preg", "Pregnancy"), chk("horm", "Hormonal therapy"), chk("dehyd", "Dehydration")],
    compute: tally([[2, "< 3: low risk; prophylaxis not routinely needed (90-day VTE ~0.6%).", "ok"], [30, "≥ 3: high risk; pharmacological prophylaxis unless contraindicated (90-day VTE ~3.2%).", "danger"]]),
    reference: "Chopard P et al. J Thromb Haemost 2006;4(4):915-916; Nendaz M et al. J Thromb Haemost 2014"
  },
  reuse(obgyn, "geneva-revised", "gs-geneva-revised", 64),
  {
    id: "glasgow-imrie", number: 65, name: "Glasgow-Imrie Criteria for Severity of Acute Pancreatitis", purpose: "Predicts severe acute pancreatitis within 48 hours of admission", kind: "score",
    keywords: ["glasgow-imrie", "glasgow imrie", "pancreas", "acute pancreatitis", "severity"],
    fields: [chk("p", "PaO2 < 59.3 mmHg (< 7.9 kPa)"), chk("a", "Age > 55"), chk("n", "WBC > 15 × 10⁹/L"), chk("c", "Calcium < 8 mg/dL (< 2 mmol/L)"), chk("r", "BUN > 44.8 mg/dL (urea > 16 mmol/L)"), chk("e", "LDH > 600 IU/L"), chk("al", "Albumin < 3.2 g/dL (< 32 g/L)"), chk("s", "Glucose > 180 mg/dL (> 10 mmol/L)")],
    compute: tally([[2, "0–2: severe pancreatitis unlikely.", "ok"], [8, "≥ 3: severe pancreatitis likely; consider HDU/ICU.", "danger"]]),
    reference: "Blamey SL, Imrie CW et al. Gut 1984;25(12):1340-1346"
  },
  reuse(anesthesiology, "gupta-pneumonia", "gs-gupta-pneumonia", 66),
  reuse(anesthesiology, "gupta-resp-failure", "gs-gupta-resp-failure", 67),
  {
    id: "haps", number: 68, name: "Harmless Acute Pancreatitis Score (HAPS)", purpose: "Identifies acute pancreatitis that will not need intensive care", kind: "score",
    keywords: ["haps", "harmless acute pancreatitis score", "acute pancreatitis", "pancreatitis"],
    fields: [chk("per", "Peritonitis (rebound tenderness or guarding)"), chk("cr", "Creatinine ≥ 2 mg/dL (≥ 177 µmol/L)"), chk("hct", "Raised haematocrit (≥ 43% men, ≥ 39.6% women)")],
    compute: (v) => (cnt(v, ["per", "cr", "hct"]) === 0
      ? { value: "Harmless course predicted", detail: "No ICU, dialysis or ventilation expected; very low mortality. Suitable for ward care.", tone: "ok" }
      : { value: "Cannot be classed harmless", detail: "Assess severity with other tools.", tone: "warn" }),
    reference: "Lankisch PG et al. Clin Gastroenterol Hepatol 2009;7(6):702-705"
  },
  reuse(obgyn, "esmo-hereditary-crc", "gs-esmo-hereditary-crc", 69),
  reuse(neurology, "hunt-hess", "gs-hunt-hess", 70),
  {
    id: "irae-colitis", number: 71, name: "Immune-Related Adverse Events for GI Toxicity - Colitis", purpose: "Grades immune checkpoint inhibitor colitis/diarrhoea and links grade to management (ASCO)", kind: "score",
    keywords: ["irae", "colitis", "checkpoint inhibitor", "immunotherapy", "diarrhoea", "diarrhea"],
    fields: [num("st", "Stools per day above baseline"), chk("sym", "Abdominal pain, mucus or blood in stool"), chk("sev", "Incontinence, limits self-care ADL, or needs hospitalisation"), chk("life", "Life-threatening (perforation, ischaemia, necrosis, toxic megacolon)")],
    compute: (v) => {
      const st = v.n("st");
      if (!Number.isFinite(st)) return null;
      const g = v.c("life") ? 4 : st >= 7 || v.c("sev") ? 3 : st >= 4 || v.c("sym") ? 2 : 1;
      const tx = ["May continue ICI; loperamide and hydration; monitor.", "Hold ICI; stool tests (C. difficile, culture), consider calprotectin/lactoferrin and endoscopy; prednisone 1 mg/kg/day if no improvement in 48–72 h; resume when ≤ G1 and steroids tapered.", "Hold ICI (consider permanent stop of anti-CTLA-4); admit; IV methylprednisolone 1–2 mg/kg/day; infliximab or vedolizumab if no response in 48–72 h.", "Permanently discontinue ICI; manage as grade 3."][g - 1];
      return { value: `Grade ${g}`, detail: tx, tone: g === 1 ? "ok" : g === 2 ? "warn" : "danger" };
    },
    reference: "Schneider BJ et al. J Clin Oncol 2021;39(36):4073-4126"
  },
  {
    id: "iss", number: 73, name: "Injury Severity Score (ISS)", purpose: "Standardises overall injury severity in multiple trauma", kind: "calculator",
    keywords: ["iss", "injury severity score", "trauma", "ais", "major trauma", "polytrauma"],
    fields: [["hn", "Head or neck"], ["face", "Face"], ["chest", "Chest"], ["abd", "Abdomen (incl. pelvic contents)"], ["ext", "Extremities (incl. pelvic girdle)"], ["skin", "External"]].map(([k, l]) => sel(k, `${l}: worst AIS`, [["0 – None", 0], ["1 – Minor", 1], ["2 – Moderate", 2], ["3 – Serious", 3], ["4 – Severe", 4], ["5 – Critical", 5], ["6 – Unsurvivable", 6]])),
    compute: (v) => {
      if (!v.allSelected()) return null;
      const a = ["hn", "face", "chest", "abd", "ext", "skin"].map((k) => v.s(k)).sort((x, y) => y - x);
      const t = a[0] === 6 ? 75 : a[0] ** 2 + a[1] ** 2 + a[2] ** 2;
      const [d, tone]: [string, Tone] = t <= 8 ? ["minor", "ok"] : t <= 15 ? ["moderate", "warn"] : t <= 24 ? ["serious; major trauma (≥ 16)", "danger"] : ["severe; major trauma", "danger"];
      return { value: `ISS ${t}`, detail: `${t === 0 ? "No injury" : d[0].toUpperCase() + d.slice(1)}.`, tone };
    },
    reference: "Baker SP et al. J Trauma 1974;14(3):187-196"
  },
  reuse(obgyn, "iota-simple", "gs-iota-simple", 74),
  reuse(radiology, "ich-score", "gs-ich-score", 75),
  reuse(anesthesiology, "intraop-fluids", "gs-intraop-fluids", 76),
  reuse(toxicology, "kings-college", "gs-kings-college", 77),
  reuse(anesthesiology, "local-anesthetic-dose", "gs-local-anesthetic-dose", 79),
  {
    id: "must", number: 80, name: "Malnutrition Universal Screening Tool (MUST)", purpose: "Screens adults for malnutrition risk", kind: "score",
    keywords: ["must", "malnutrition universal screening tool", "malnutrition", "nutrition", "bapen"],
    fields: [sel("bmi", "BMI", [["> 20", 0], ["18.5–20", 1], ["< 18.5", 2]]), sel("wl", "Unplanned weight loss in 3–6 months", [["< 5%", 0], ["5–10%", 1], ["> 10%", 2]]), sel("ill", "Acutely ill and no intake > 5 days", [["No", 0], ["Yes", 2]])],
    compute: points([[0, "0: low risk; routine care and rescreen.", "ok"], [1, "1: medium risk; observe and document intake for 3 days.", "warn"], [6, "≥ 2: high risk; treat and refer to dietitian/nutrition team.", "danger"]]),
    reference: "BAPEN (Elia M) 2003. Malnutrition Universal Screening Tool"
  },
  guide("acute-pancreatitis-acg", 81, "Management of Acute Pancreatitis", "ACG acute pancreatitis guideline", ["acute pancreatitis", "pancreatitis", "ercp", "lactated ringer", "necrosis"], [
    "Diagnosis: ≥ 2 of 3 (typical pain, lipase/amylase > 3× ULN, imaging); CT/MRI only if the diagnosis is unclear or no improvement after 48–72 h.",
    "Aetiology: abdominal ultrasound in all; triglycerides if no gallstones or alcohol.",
    "Fluids: goal-directed, moderately aggressive (lactated Ringer's preferred); avoid over-resuscitation.",
    "Feeding: early oral feeding (within 24–48 h) as tolerated; enteral over parenteral if oral not possible.",
    "Antibiotics: no prophylactic antibiotics; treat infection when present.",
    "ERCP within 24 h if cholangitis; not for gallstone pancreatitis without cholangitis or obstruction.",
    "Cholecystectomy during the index admission for mild biliary pancreatitis.",
    "Necrosis: delay intervention (preferably ≥ 4 weeks, walled-off); step-up approach, endoscopic preferred.",
  ], "Tenner S et al. Am J Gastroenterol 2024;119(3):419-437"),
  guide("lgib-acg", 82, "Management of Patients With Acute Lower Gastrointestinal Bleeding", "ACG lower GI bleeding guideline", ["lower gi bleeding", "lgib", "haematochezia", "colonoscopy", "oakland"], [
    "Risk-stratify: Oakland score ≤ 10 → consider discharge with outpatient work-up.",
    "Transfusion: restrictive threshold Hb 7 g/dL (8 g/dL with cardiovascular disease).",
    "Unstable or ongoing bleeding: CT angiography first, then catheter angiography/embolisation; consider an upper GI source (EGD).",
    "Colonoscopy for most admitted patients after adequate bowel prep; urgent colonoscopy (< 24 h) does not improve outcomes.",
    "Stop aspirin for primary prevention; continue it for secondary prevention; resume anticoagulation after haemostasis (usually within 7 days).",
  ], "Sengupta N et al. Am J Gastroenterol 2023;118(2):208-231"),
  reuse(urology, "small-renal-masses", "gs-small-renal-masses", 83),
  reuse(radiationOncology, "neck-oral-oropharynx", "gs-neck-oral-oropharynx", 84),
  reuse(orthopedics, "mess", "gs-mess", 85),
  reuse(anesthesiology, "allowable-blood-loss", "gs-allowable-blood-loss", 86),
  {
    id: "mayo-uc", number: 87, name: "Mayo Score/Disease Activity Index (DAI) for Ulcerative Colitis", purpose: "Grades ulcerative colitis activity", kind: "score",
    keywords: ["mayo score", "dai", "ulcerative colitis", "ibd", "disease activity"],
    fields: [sel("sf", "Stool frequency", [["Normal", 0], ["1–2/day above normal", 1], ["3–4/day above normal", 2], ["> 4/day above normal", 3]]), sel("rb", "Rectal bleeding", [["None", 0], ["Streaks of blood < half the time", 1], ["Obvious blood most of the time", 2], ["Blood alone passed", 3]]), sel("en", "Endoscopic findings", [["Normal or inactive", 0], ["Mild (erythema, decreased vascular pattern, mild friability)", 1], ["Moderate (marked erythema, absent vascular pattern, friability, erosions)", 2], ["Severe (spontaneous bleeding, ulceration)", 3]]), sel("pg", "Physician global assessment", [["Normal", 0], ["Mild", 1], ["Moderate", 2], ["Severe", 3]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = ["sf", "rb", "en", "pg"].map((k) => v.s(k)), t = s.reduce((a, b) => a + b, 0), partial = s[0] + s[1] + s[3];
      const [lab, tone]: [string, Tone] = t <= 2 && s.every((x) => x <= 1) ? ["Remission", "ok"] : t <= 5 ? ["Mild activity", "info"] : t <= 10 ? ["Moderate activity", "warn"] : ["Severe activity", "danger"];
      return { value: `${t} points · ${lab}`, detail: `Partial Mayo (no endoscopy) ${partial}. Response: drop ≥ 3 points and ≥ 30% from baseline.`, tone };
    },
    reference: "Schroeder KW et al. N Engl J Med 1987;317(26):1625-1629"
  },
  reuse(urology, "mskcc-recurrence", "gs-mskcc-recurrence", 88),
  {
    id: "milan", number: 91, name: "Milan Criteria for Liver Transplantation", purpose: "Transplant eligibility for hepatocellular carcinoma", kind: "score",
    keywords: ["milan criteria", "liver transplant", "hepatocellular carcinoma", "hcc"],
    fields: [chk("single", "Single tumour ≤ 5 cm"), chk("three", "Up to 3 tumours, each ≤ 3 cm"), chk("extra", "Extrahepatic involvement"), chk("vessel", "Major vessel involvement")],
    compute: (v) => ((v.c("single") || v.c("three")) && !v.c("extra") && !v.c("vessel")
      ? { value: "Within Milan criteria", detail: "Eligible for transplant; 4-year survival ~75%, recurrence-free ~83%.", tone: "ok" }
      : { value: "Outside Milan criteria", detail: "Consider Up-to-Seven/Metroticket, UCSF criteria or downstaging.", tone: "warn" }),
    reference: "Mazzaferro V et al. N Engl J Med 1996;334(11):693-699"
  },
  reuse(radiology, "denver-bcvi", "gs-denver-bcvi", 92),
  reuse(anesthesiology, "mallampati", "gs-mallampati", 93),
  {
    id: "mrecist", number: 94, name: "Modified Response Evaluation Criteria in Solid Tumors (mRECIST)", purpose: "Tumour response in HCC using viable (arterially enhancing) tumour", kind: "calculator",
    keywords: ["mrecist", "recist", "hepatocellular carcinoma", "hcc", "tumour response", "tace"],
    fields: [num("base", "Baseline sum of viable diameters (up to 5 targets)", "mm"), num("cur", "Current sum of viable diameters", "mm"), num("nadir", "Nadir sum (optional)", "mm"), chk("cr", "No intratumoural arterial enhancement in any target"), chk("new", "New lesion(s)")],
    compute: (v) => {
      const b = v.n("base"), c = v.n("cur");
      if (!ok(b) || !Number.isFinite(c)) return null;
      const nd = ok(v.n("nadir")) ? v.n("nadir") : b, fb = r((c - b) / b * 100, 1), fn = r((c - nd) / nd * 100, 1);
      const [lab, tone]: [string, Tone] = v.c("new") || fn >= 20 ? ["Progressive disease", "danger"] : v.c("cr") ? ["Complete response", "ok"] : fb <= -30 ? ["Partial response", "ok"] : ["Stable disease", "info"];
      return { value: lab, detail: `Change from baseline ${fb}%; from nadir ${fn}%.`, tone };
    },
    reference: "Lencioni R, Llovet JM. Semin Liver Dis 2010;30(1):52-60"
  },
  reuse(cardiothoracic, "murray-lung", "gs-murray-lung", 95),
  reuse(neurology, "new-orleans-head", "gs-new-orleans-head", 96),
  reuse(neurology, "nexus-cspine", "gs-nexus-cspine", 97),
  {
    id: "nri", number: 98, name: "Nutritional Risk Index (NRI)", purpose: "Quantifies malnutrition risk from albumin and weight loss", kind: "calculator",
    keywords: ["nri", "nutritional risk index", "malnutrition", "albumin", "weight loss"],
    fields: [num("alb", "Serum albumin", "g/L"), num("w", "Present weight", "kg"), num("uw", "Usual weight (stable over 6 months)", "kg")],
    compute: (v) => {
      if (!ok(v.n("alb"), v.n("w"), v.n("uw"))) return null;
      const x = r(1.519 * v.n("alb") + 41.7 * v.n("w") / v.n("uw"), 1);
      const [d, tone]: [string, Tone] = x > 100 ? ["Not malnourished", "ok"] : x >= 97.5 ? ["Mild malnutrition risk", "info"] : x >= 83.5 ? ["Moderate malnutrition risk", "warn"] : ["Severe malnutrition risk", "danger"];
      return { value: `NRI ${x}`, detail: `${d}.`, tone };
    },
    reference: "Buzby GP et al. Am J Clin Nutr 1988;47(2 Suppl):366-381"
  },
  reuse(radiology, "oakland", "gs-oakland", 99),
  {
    id: "os-mrs", number: 100, name: "Obesity Surgery Mortality Risk Score (OS-MRS)", purpose: "Mortality risk in gastric bypass surgery", kind: "score",
    keywords: ["os-mrs", "obesity surgery", "bariatric", "gastric bypass", "mortality"],
    fields: [chk("bmi", "BMI ≥ 50"), chk("male", "Male sex"), chk("htn", "Hypertension"), chk("pe", "PE risk (prior VTE, IVC filter, hypoventilation, venous stasis/pulmonary HTN)"), chk("age", "Age ≥ 45")],
    compute: tally([[1, "0–1: class A, low risk (90-day mortality ~0.2–0.3%).", "ok"], [3, "2–3: class B, intermediate risk (~1.1–1.5%).", "warn"], [5, "4–5: class C, high risk (~2.4–3.2%).", "danger"]]),
    reference: "DeMaria EJ et al. Surg Obes Relat Dis 2007;3(2):134-140"
  },
  {
    id: "fistula-risk", number: 101, name: "Pancreatic Fistula Risk Score", purpose: "Risk of clinically relevant pancreatic fistula after pancreatoduodenectomy", kind: "score",
    keywords: ["fistula risk score", "pancreatic fistula", "whipple", "pancreatoduodenectomy"],
    fields: [sel("gl", "Gland texture", [["Firm", 0], ["Soft", 2]]), sel("path", "Pathology", [["Pancreatic adenocarcinoma or pancreatitis", 0], ["Other (ampullary, duodenal, cystic, islet cell)", 1]]), sel("duct", "Pancreatic duct diameter", [["≥ 5 mm", 0], ["4 mm", 1], ["3 mm", 2], ["2 mm", 3], ["≤ 1 mm", 4]]), sel("ebl", "Intraoperative blood loss", [["≤ 400 mL", 0], ["401–700 mL", 1], ["701–1000 mL", 2], ["> 1000 mL", 3]])],
    compute: points([[0, "0: negligible risk (0%).", "ok"], [2, "1–2: low risk (~1–2%).", "ok"], [6, "3–6: intermediate risk (~13%).", "warn"], [10, "7–10: high risk (~30%).", "danger"]]),
    reference: "Callery MP et al. J Am Coll Surg 2013;216(1):1-14"
  },
  reuse(pedsCritical, "parkland", "gs-parkland", 102),
  reuse(tools, "pas-appendicitis", "gs-pas-appendicitis", 104),
  reuse(tools, "ett-size", "gs-ett-size", 105),
  reuse(podiatry, "pedis", "gs-pedis", 106),
  reuse(tools, "peld", "gs-peld", 107),
  reuse(urology, "periop-anticoagulation", "gs-periop-anticoagulation", 108),
  reuse(neurosurgery, "pons", "gs-pons", 109),
  reuse(orthopedics, "pittsburgh-knee", "gs-pittsburgh-knee", 110),
  reuse(anesthesiology, "possum", "gs-possum", 111),
  reuse(radiationOncology, "pancreatic-curable", "gs-pancreatic-curable", 112),
  {
    id: "prague-cm", number: 113, name: "Prague C & M Classification for Barrett's Esophagus", purpose: "Standardised endoscopic grading of Barrett's oesophagus extent", kind: "calculator",
    keywords: ["prague", "c and m", "barrett's oesophagus", "barrett", "esophagus"],
    fields: [num("c", "C: circumferential extent above GEJ", "cm"), num("m", "M: maximum extent above GEJ", "cm")],
    compute: (v) => {
      const c = v.n("c"), m = v.n("m");
      if (!Number.isFinite(c) || !Number.isFinite(m) || c < 0) return null;
      if (m < c) return { value: "Check values", detail: "M must be at least C.", tone: "warn" };
      const [d, tone]: [string, Tone] = m < 1 ? ["Not reliably recognised (< 1 cm)", "info"] : m < 3 ? ["Short segment", "warn"] : ["Long segment: higher neoplasia risk, shorter surveillance interval", "danger"];
      return { value: `C${c}M${m}`, detail: `${d}.`, tone };
    },
    reference: "Sharma P et al. Gastroenterology 2006;131(5):1392-1399"
  },
  reuse(otolaryngology, "opscc-rt", "gs-opscc-rt", 115),
  reuse(urology, "renal-nephrometry", "gs-renal-nephrometry", 116),
  {
    id: "rts", number: 117, name: "Revised Trauma Score", purpose: "Trauma severity and survival from GCS, systolic BP and respiratory rate", kind: "calculator",
    keywords: ["revised trauma score", "rts", "trauma", "triage", "gcs"],
    fields: [num("gcs", "GCS (3–15)"), num("sbp", "Systolic BP", "mmHg"), num("rr", "Respiratory rate", "/min")],
    compute: (v) => {
      const g = v.n("gcs"), s = v.n("sbp"), rr = v.n("rr");
      if (!ok(g) || !Number.isFinite(s) || !Number.isFinite(rr)) return null;
      const gc = dn(g, [[13, 4], [9, 3], [6, 2], [4, 1]], 0), sc = s > 89 ? 4 : s >= 76 ? 3 : s >= 50 ? 2 : s >= 1 ? 1 : 0, rc = rr > 29 ? 3 : rr >= 10 ? 4 : rr >= 6 ? 2 : rr >= 1 ? 1 : 0;
      const rts = r(0.9368 * gc + 0.7326 * sc + 0.2908 * rc, 4), t = gc + sc + rc;
      return { value: `RTS ${rts}`, detail: `Triage RTS ${t}${t <= 11 ? ": ≤ 11, triage to a trauma centre." : "."} Higher RTS means better survival (7.84 ≈ 98.8%).`, tone: t <= 11 ? "danger" : "ok" };
    },
    reference: "Champion HR et al. J Trauma 1989;29(5):623-629"
  },
  {
    id: "ripasa", number: 118, name: "RIPASA Score for Acute Appendicitis", purpose: "Diagnoses acute appendicitis, developed in Asian populations", kind: "score",
    keywords: ["ripasa", "appendicitis", "acute appendicitis", "right iliac fossa"],
    fields: [sel("sx", "Sex", [["Female", 0.5], ["Male", 1]]), sel("age", "Age", [["≤ 40", 1], ["> 40", 0.5]]), chk("fn", "Foreign national (NRIC negative)"), chk("rif", "Right iliac fossa pain", 0.5), chk("mig", "Pain migration to RIF", 0.5), chk("anx", "Anorexia"), chk("nv", "Nausea or vomiting"), sel("dur", "Symptom duration", [["≤ 48 h", 1], ["> 48 h", 0.5]]), chk("tend", "RIF tenderness"), chk("guard", "Guarding", 2), chk("reb", "Rebound tenderness"), chk("rov", "Rovsing sign", 2), chk("fev", "Fever 37–39 °C"), chk("wbc", "Raised WBC"), chk("ua", "Negative urinalysis")],
    compute: points([[4.5, "< 5: appendicitis unlikely.", "ok"], [7, "5–7: low probability; observe and rescore, consider US/CT.", "warn"], [11.5, "7.5–11.5: high probability; surgical review.", "danger"], [17.5, "≥ 12: definite appendicitis; proceed to appendicectomy.", "danger"]]),
    reference: "Chong CF et al. Singapore Med J 2010;51(3):220-225"
  },
  reuse(obgyn, "rmi-ovarian", "gs-rmi-ovarian", 119),
  {
    id: "rockall", number: 120, name: "Rockall Score for Upper GI Bleeding (Complete)", purpose: "Mortality and rebleeding risk after endoscopy for upper GI bleeding", kind: "score",
    keywords: ["rockall", "complete rockall", "upper gi bleeding", "ugib", "endoscopy"],
    fields: [sel("age", "Age", [["< 60", 0], ["60–79", 1], ["≥ 80", 2]]), sel("sh", "Shock", [["None (SBP ≥ 100, HR < 100)", 0], ["Tachycardia (SBP ≥ 100, HR ≥ 100)", 1], ["Hypotension (SBP < 100)", 2]]), sel("com", "Comorbidity", [["None major", 0], ["CHF, IHD or other major", 2], ["Renal failure, liver failure or disseminated malignancy", 3]]), sel("dx", "Endoscopic diagnosis", [["Mallory-Weiss or no lesion, no stigmata", 0], ["All other diagnoses", 1], ["Upper GI malignancy", 2]]), sel("srh", "Stigmata of recent haemorrhage", [["None or dark spot only", 0], ["Blood, adherent clot, visible or spurting vessel", 2]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.total(), m = ["0%", "0%", "0.2%", "2.9%", "5.3%", "10.8%", "17.3%", "27%"][t] ?? "41%";
      return { value: `${t} ${t === 1 ? "point" : "points"}`, detail: `Mortality ${m}.${t <= 2 ? " Low risk; consider early discharge." : t >= 8 ? " High risk." : ""}`, tone: t <= 2 ? "ok" : t < 8 ? "warn" : "danger" };
    },
    reference: "Rockall TA et al. Gut 1996;38(3):316-321"
  },
  {
    id: "rockall-pre", number: 121, name: "Rockall Score for Upper GI Bleeding (Pre-Endoscopy)", purpose: "Upper GI bleeding mortality risk before endoscopy", kind: "score",
    keywords: ["rockall", "pre-endoscopy rockall", "clinical rockall", "upper gi bleeding", "ugib"],
    fields: [sel("age", "Age", [["< 60", 0], ["60–79", 1], ["≥ 80", 2]]), sel("sh", "Shock", [["None (SBP ≥ 100, HR < 100)", 0], ["Tachycardia (SBP ≥ 100, HR ≥ 100)", 1], ["Hypotension (SBP < 100)", 2]]), sel("com", "Comorbidity", [["None major", 0], ["CHF, IHD or other major", 2], ["Renal failure, liver failure or disseminated malignancy", 3]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.total(), m = ["0.2%", "2.4%", "5.6%", "11%", "24.6%", "39.6%", "48.9%", "50%"][t];
      return { value: `${t} ${t === 1 ? "point" : "points"}`, detail: `Mortality ${m}.${t === 0 ? " Low risk; complete the full Rockall after endoscopy." : ""}`, tone: t === 0 ? "ok" : t <= 2 ? "warn" : "danger" };
    },
    reference: "Rockall TA et al. Gut 1996;38(3):316-321"
  },
  reuse(obgyn, "acp-breast-screening", "gs-acp-breast-screening", 122),
  reuse(dermatology, "slnb-melanoma", "gs-slnb-melanoma", 123),
  {
    id: "shock-index", number: 124, name: "Shock Index", purpose: "Detects occult shock", kind: "calculator",
    keywords: ["shock index", "occult shock", "haemorrhage", "trauma", "gi bleeding"],
    fields: [num("hr", "Heart rate", "/min"), num("sbp", "Systolic BP", "mmHg")],
    compute: (v) => {
      if (!ok(v.n("hr"), v.n("sbp"))) return null;
      const x = r(v.n("hr") / v.n("sbp"), 2);
      return x >= 1 ? { value: `SI ${x}`, detail: "≥ 1.0: shock likely; higher transfusion need and mortality.", tone: "danger" } : x > 0.9 ? { value: `SI ${x}`, detail: "> 0.9: abnormal; possible occult shock.", tone: "warn" } : { value: `SI ${x}`, detail: "Normal is about 0.5–0.7.", tone: "ok" };
    },
    reference: "Allgower M, Burri C. Dtsch Med Wochenschr 1967;92(43):1947-1950"
  },
  {
    id: "sipa", number: 125, name: "Shock Index, Pediatric Age-Adjusted (SIPA)", purpose: "Identifies severely injured children (4-16 years) after blunt trauma", kind: "calculator",
    keywords: ["sipa", "shock index", "pediatric trauma", "paediatric trauma", "blunt trauma"],
    fields: [num("age", "Age (4–16)", "years"), num("hr", "Maximum heart rate", "/min"), num("sbp", "Minimum systolic BP", "mmHg")],
    compute: (v) => {
      const age = v.n("age");
      if (!ok(age, v.n("hr"), v.n("sbp")) || age < 4 || age > 16) return null;
      const x = r(v.n("hr") / v.n("sbp"), 2), cut = age <= 6 ? 1.22 : age <= 12 ? 1 : 0.9;
      return x > cut ? { value: `SIPA ${x} · Elevated`, detail: `Above ${cut}: higher ISS, transfusion need, ICU admission and mortality; consider trauma team activation.`, tone: "danger" } : { value: `SIPA ${x} · Not elevated`, detail: `Cut-off for age ${cut}: lower risk.`, tone: "ok" };
    },
    reference: "Acker SN et al. J Pediatr Surg 2015;50(2):331-334"
  },
  {
    id: "saps-3", number: 126, name: "Simplified Acute Physiology Score (SAPS) 3", purpose: "Hospital mortality from data within 1 hour of ICU admission", kind: "score",
    keywords: ["saps 3", "saps", "icu mortality", "simplified acute physiology score"],
    fields: [sel("age", "Age", [["< 40", 0], ["40–59", 5], ["60–69", 9], ["70–74", 13], ["75–79", 15], ["≥ 80", 18]]), chk("ctx", "Cancer therapy", 3), chk("hf", "Chronic HF NYHA IV", 6), chk("hem", "Haematological cancer", 6), chk("cir", "Cirrhosis", 8), chk("aids", "AIDS", 8), chk("met", "Metastatic cancer", 11),
      sel("los", "Length of stay before ICU", [["< 14 days", 0], ["14–27 days", 6], ["≥ 28 days", 7]]), sel("loc", "Location before ICU", [["Operating or recovery room", 0], ["Emergency department", 5], ["Other ICU", 7], ["Other ward", 8]]), chk("vaso", "Vasoactive drugs before ICU", 3), chk("unpl", "Unplanned admission", 3),
      sel("rsn", "Reason for admission", [["Other", 0], ["Rhythm disturbance", -5], ["Seizures (or seizures + rhythm)", -4], ["Hypovolaemic shock", 3], ["Acute abdomen", 3], ["Coma, confusion or delirium", 4], ["Septic shock", 5], ["Anaphylactic or mixed shock", 5], ["Liver failure", 6], ["Focal neurological deficit", 7], ["Severe pancreatitis", 9], ["Intracranial mass effect", 10]]),
      sel("surg", "Surgical status", [["Scheduled surgery", 0], ["No surgery", 5], ["Emergency surgery", 6]]), sel("site", "Surgery site", [["Other or none", 0], ["Transplant", -11], ["Trauma", -8], ["CABG without valve", -6], ["Neurosurgery for stroke", 5]]), sel("inf", "Acute infection", [["None", 0], ["Nosocomial", 4], ["Respiratory", 5]]),
      sel("gcs", "GCS", [["≥ 13", 0], ["7–12", 2], ["6", 7], ["5", 10], ["3–4", 15]]), sel("bili", "Bilirubin", [["< 2 mg/dL", 0], ["2–5.9 mg/dL", 4], ["≥ 6 mg/dL", 5]]), chk("temp", "Temperature < 35 °C", 7), sel("cr", "Creatinine", [["< 1.2 mg/dL", 0], ["1.2–1.9", 2], ["2–3.4", 7], ["≥ 3.5", 8]]), sel("hr", "Heart rate", [["< 120", 0], ["120–159", 5], ["≥ 160", 7]]), chk("wbc", "Leucocytes ≥ 15 G/L", 2), chk("ph", "pH ≤ 7.25", 3), sel("plt", "Platelets", [["≥ 100", 0], ["50–99", 5], ["20–49", 8], ["< 20", 13]]), sel("sbp", "Systolic BP", [["≥ 120", 0], ["70–119", 3], ["40–69", 8], ["< 40", 11]]), sel("oxy", "Oxygenation", [["PaO2 ≥ 60, no MV", 0], ["PaO2 < 60, no MV", 5], ["P/F ≥ 100 on MV", 7], ["P/F < 100 on MV", 11]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = 16 + v.total(), p = r(lg(-32.6659 + Math.log(t + 20.5958) * 7.3068), 1);
      return { value: `${t} points`, detail: `Predicted in-hospital mortality ${p}%.`, tone: p < 10 ? "ok" : p < 30 ? "warn" : "danger" };
    },
    reference: "Moreno RP et al. Intensive Care Med 2005;31(10):1345-1355"
  },
  {
    id: "saps-ii", number: 127, name: "Simplified Acute Physiology Score (SAPS) II", purpose: "ICU mortality from worst values in the first 24 hours", kind: "score",
    keywords: ["saps ii", "saps 2", "saps", "icu mortality", "simplified acute physiology score"],
    fields: [sel("age", "Age", [["< 40", 0], ["40–59", 7], ["60–69", 12], ["70–74", 15], ["75–79", 16], ["≥ 80", 18]]), sel("hr", "Heart rate", [["< 40", 11], ["40–69", 2], ["70–119", 0], ["120–159", 4], ["≥ 160", 7]]), sel("sbp", "Systolic BP", [["< 70", 13], ["70–99", 5], ["100–199", 0], ["≥ 200", 2]]), chk("temp", "Temperature ≥ 39 °C", 3), sel("gcs", "GCS", [["14–15", 0], ["11–13", 5], ["9–10", 7], ["6–8", 13], ["< 6", 26]]), sel("pf", "PaO2/FiO2 (if ventilated or CPAP)", [["Not ventilated", 0], ["< 100", 11], ["100–199", 9], ["≥ 200", 6]]), sel("bun", "BUN", [["< 28 mg/dL", 0], ["28–83 mg/dL", 6], ["≥ 84 mg/dL", 10]]), sel("uo", "Urine output", [["≥ 1.0 L/day", 0], ["0.5–0.999 L/day", 4], ["< 0.5 L/day", 11]]), sel("na", "Sodium", [["125–144", 0], ["< 125", 5], ["≥ 145", 1]]), sel("k", "Potassium", [["3.0–4.9", 0], ["< 3.0", 3], ["≥ 5.0", 3]]), sel("hco3", "Bicarbonate", [["≥ 20", 0], ["15–19", 3], ["< 15", 6]]), sel("bili", "Bilirubin", [["< 4 mg/dL", 0], ["4–5.9 mg/dL", 4], ["≥ 6 mg/dL", 9]]), sel("wbc", "WBC (× 10³/mm³)", [["1–19.9", 0], ["< 1", 12], ["≥ 20", 3]]), sel("chr", "Chronic disease", [["None", 0], ["Metastatic cancer", 9], ["Haematological malignancy", 10], ["AIDS", 17]]), sel("adm", "Admission type", [["Scheduled surgical", 0], ["Medical", 6], ["Unscheduled surgical", 8]])],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.total(), p = r(lg(-7.7631 + 0.0737 * t + 0.9971 * Math.log(t + 1)), 1);
      return { value: `${t} points`, detail: `Predicted in-hospital mortality ${p}%.`, tone: p < 10 ? "ok" : p < 30 ? "warn" : "danger" };
    },
    reference: "Le Gall JR et al. JAMA 1993;270(24):2957-2963"
  },
  reuse(neurology, "sms-motor", "gs-sms-motor", 128),
  reuse(rehab, "sins", "gs-sins", 129),
  reuse(anesthesiology, "surgical-apgar", "gs-surgical-apgar", 130),
  {
    id: "tash", number: 131, name: "TASH Score (Trauma Associated Severe Hemorrhage)", purpose: "Probability of massive transfusion after trauma", kind: "score",
    keywords: ["tash", "trauma associated severe haemorrhage", "massive transfusion", "trauma"],
    fields: [sel("sex", "Sex", [["Female", 0], ["Male", 1]]), sel("hb", "Haemoglobin", [["≥ 12 g/dL", 0], ["11–11.9", 2], ["10–10.9", 3], ["9–9.9", 4], ["7–8.9", 6], ["< 7", 8]]), sel("be", "Base excess", [["≥ −2", 0], ["−6 to −2.1", 1], ["−10 to −6.1", 3], ["< −10", 4]]), sel("sbp", "Systolic BP", [["≥ 120", 0], ["100–119", 1], ["< 100", 4]]), sel("hr", "Heart rate", [["≤ 120", 0], ["> 120", 2]]), chk("fast", "Positive FAST (free fluid)", 3), chk("pelvis", "Clinically unstable pelvic fracture", 6), chk("femur", "Open or dislocated femur fracture", 3)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const t = v.total(), p = r(100 / (1 + Math.exp(4.9 - 0.3 * t)), 1);
      return { value: `${t} points`, detail: `Probability of massive transfusion ${p}%.${t >= 16 ? " ≥ 16: > 50%." : ""}`, tone: t >= 16 ? "danger" : t >= 9 ? "warn" : "ok" };
    },
    reference: "Yucel N et al. J Trauma 2006;60(6):1228-1236"
  },
  reuse(urology, "twist", "gs-twist", 132),
  reuse(tools, "flacc", "gs-flacc", 133),
  {
    id: "tg18-cholangitis", number: 134, name: "Tokyo Guidelines for Acute Cholangitis", purpose: "Diagnosis and severity grading of acute cholangitis (TG18)", kind: "score",
    keywords: ["tokyo guidelines", "tg18", "cholangitis", "acute cholangitis", "biliary drainage", "ercp"],
    fields: [chk("a1", "A1: fever > 38 °C and/or shaking chills"), chk("a2", "A2: WBC < 4 or > 10, or CRP ≥ 1 mg/dL"), chk("b1", "B1: bilirubin ≥ 2 mg/dL"), chk("b2", "B2: ALP, GGT, AST, ALT > 1.5× ULN"), chk("c1", "C1: biliary dilatation on imaging"), chk("c2", "C2: aetiology on imaging (stricture, stone, stent)"), ...ORGAN, chk("m1", "WBC > 12 or < 4 × 10⁹/L"), chk("m2", "Fever ≥ 39 °C"), chk("m3", "Age ≥ 75"), chk("m4", "Bilirubin ≥ 5 mg/dL"), chk("m5", "Albumin < 0.7 × lower limit of normal")],
    compute: (v) => {
      const a = cnt(v, ["a1", "a2"]) > 0, b = cnt(v, ["b1", "b2"]) > 0, c = cnt(v, ["c1", "c2"]) > 0;
      if (!(a && (b || c))) return { value: "Criteria not met", detail: "Needs A plus B or C for suspected cholangitis.", tone: "ok" };
      const dx = a && b && c ? "Definite" : "Suspected";
      const g = cnt(v, ORGAN_KEYS) ? 3 : cnt(v, ["m1", "m2", "m3", "m4", "m5"]) >= 2 ? 2 : 1;
      return { value: `${dx} cholangitis · Grade ${["I", "II", "III"][g - 1]}`, detail: ["Antibiotics; drainage if no response in 24 h.", "Antibiotics plus early biliary drainage (ERCP/PTBD).", "Organ support plus urgent biliary drainage once stabilised."][g - 1], tone: g === 1 ? "warn" : "danger" };
    },
    reference: "Kiriyama S et al. J Hepatobiliary Pancreat Sci 2018;25(1):17-30"
  },
  {
    id: "tg18-cholecystitis", number: 135, name: "Tokyo Guidelines for Acute Cholecystitis", purpose: "Diagnosis and severity grading of acute cholecystitis (TG18)", kind: "score",
    keywords: ["tokyo guidelines", "tg18", "cholecystitis", "acute cholecystitis", "cholecystectomy", "murphy"],
    fields: [chk("a1", "A1: Murphy's sign"), chk("a2", "A2: RUQ mass, pain or tenderness"), chk("b1", "B1: fever"), chk("b2", "B2: raised CRP"), chk("b3", "B3: raised WBC"), chk("c", "C: imaging characteristic of acute cholecystitis"), ...ORGAN, chk("m1", "WBC > 18 × 10⁹/L"), chk("m2", "Palpable tender RUQ mass"), chk("m3", "Complaints > 72 h"), chk("m4", "Marked local inflammation (gangrenous/emphysematous, abscess, biliary peritonitis)")],
    compute: (v) => {
      const a = cnt(v, ["a1", "a2"]) > 0, b = cnt(v, ["b1", "b2", "b3"]) > 0;
      if (!(a && b)) return { value: "Criteria not met", detail: "Needs A plus B for suspected cholecystitis.", tone: "ok" };
      const dx = v.c("c") ? "Definite" : "Suspected";
      const g = cnt(v, ORGAN_KEYS) ? 3 : cnt(v, ["m1", "m2", "m3", "m4"]) ? 2 : 1;
      return { value: `${dx} cholecystitis · Grade ${["I", "II", "III"][g - 1]}`, detail: ["Early laparoscopic cholecystectomy.", "Early lap chole in an experienced centre if fit; otherwise antibiotics ± gallbladder drainage, delayed surgery.", "Organ support; urgent drainage, or early lap chole only in an advanced centre with favourable organ failure and a fit patient."][g - 1], tone: g === 1 ? "warn" : "danger" };
    },
    reference: "Yokoe M et al. J Hepatobiliary Pancreat Sci 2018;25(1):41-54"
  },
  {
    id: "ukeld", number: 136, name: "United Kingdom Model for End-Stage Liver Disease (UKELD)", purpose: "UK liver transplant listing score", kind: "calculator",
    keywords: ["ukeld", "uk meld", "liver transplant", "cirrhosis", "listing"],
    fields: [num("inr", "INR"), num("cr", "Creatinine", "µmol/L"), num("bili", "Bilirubin", "µmol/L"), num("na", "Sodium", "mmol/L")],
    compute: (v) => {
      if (!ok(v.n("inr"), v.n("cr"), v.n("bili"), v.n("na"))) return null;
      const x = Math.round(5.395 * Math.log(v.n("inr")) + 1.485 * Math.log(v.n("cr")) + 3.13 * Math.log(v.n("bili")) - 81.565 * Math.log(v.n("na")) + 435);
      return x >= 49 ? { value: `UKELD ${x}`, detail: "≥ 49: meets the UK minimum listing criterion (1-year mortality without transplant > 9%).", tone: "danger" } : { value: `UKELD ${x}`, detail: "< 49: below the UK listing threshold.", tone: "ok" };
    },
    reference: "Barber K et al. Transplantation 2011;92(4):469-476"
  },
  reuse(tools, "urine-output", "gs-urine-output", 137),
  reuse(radiationOncology, "larynx-preservation", "gs-larynx-preservation", 138),
  reuse(anesthesiology, "vexus", "gs-vexus", 139),
  reuse(obgyn, "vaco", "gs-vaco", 140),
  reuse(pedsCritical, "wound-closure", "gs-wound-closure", 142),
];

/** Cardiology tools; shared tools are reused under a card- prefix. */
const fin = (...x: number[]) => x.every(Number.isFinite);
/** Ascending cut-offs: the first [limit, points] with x <= limit wins, else `rest`. */
const up = (x: number, t: [number, number][], rest: number) => { for (const [l, p] of t) if (x <= l) return p; return rest; };
const nc = (v: Values, keys: string[]) => keys.filter((k) => v.c(k)).length;
const pct = (x: number) => `${r(x, 1)}%`;
const REGION = sel("reg", "ESC risk region", [["Low", 0], ["Moderate", 1], ["High", 2], ["Very high", 3]]);
const S2_SCALE: Record<number, [number, number][]> = {
  1: [[-0.5699, 0.7476], [-0.1565, 0.8009], [0.3207, 0.936], [0.5836, 0.8294]],
  0: [[-0.738, 0.7019], [-0.3143, 0.7701], [0.571, 0.9369], [0.9412, 0.8329]]
};
const calib = (p: number, [a, b]: [number, number]) => (1 - Math.exp(-Math.exp(a + b * Math.log(-Math.log(1 - p))))) * 100;
const HEART_FIELDS = [
  sel("hist", "History", [["Slightly suspicious", 0], ["Moderately suspicious", 1], ["Highly suspicious", 2]]),
  sel("ecg", "ECG", [["Normal", 0], ["Non-specific repolarisation disturbance (LBBB, LVH, digoxin, unchanged known changes)", 1], ["Significant ST deviation not due to LBBB/LVH/digoxin", 2]]),
  sel("age", "Age", [["< 45", 0], ["45–64", 1], ["≥ 65", 2]]),
  sel("rf", "Risk factors (HTN, hypercholesterolaemia, DM, BMI > 30, smoking, family history)", [["None", 0], ["1–2", 1], ["≥ 3 or known atherosclerotic disease", 2]]),
  sel("trop", "Initial troponin", [["≤ normal limit", 0], ["1–3× normal limit", 1], ["> 3× normal limit", 2]])
];
const ldlBand = (x: number): ToolResult => {
  const [d, tone]: [string, Tone] = x < 100 ? ["< 100: optimal.", "ok"] : x < 130 ? ["100–129: near optimal.", "ok"] : x < 160 ? ["130–159: borderline high.", "warn"] : x < 190 ? ["160–189: high.", "danger"] : ["≥ 190: very high; treat regardless of risk.", "danger"];
  return { value: `LDL-C ${r(x, 0)} mg/dL`, detail: d, tone };
};
const classOf = (labels: [string, Tone][]) => (v: Values): ToolResult | null => {
  if (!v.allSelected()) return null;
  const k = v.s("cls"); const [d, tone] = labels[k - 1];
  return { value: `Class ${["I", "II", "III", "IV"][k - 1]}`, detail: d, tone };
};
const stage3 = (flags: number, text: string[]): ToolResult => ({ value: `Stage ${["I", "II", "III"][flags]}`, detail: text[flags], tone: (["ok", "warn", "danger"] as Tone[])[flags] });

const cardiology: Omit<Tool, "specialty">[] = ([
  {
    id: "heart-score", number: 10, name: "HEART Score for Major Cardiac Events", purpose: "6-week MACE risk in chest pain", kind: "score",
    keywords: ["heart score", "heart", "chest pain", "mace", "acs", "troponin"],
    fields: HEART_FIELDS,
    compute: points([[3, "0–3 low: 6-week MACE 0.9–1.7%; candidate for discharge.", "ok"], [6, "4–6 moderate: 12–16.6%; admit / observe.", "warn"], [10, "7–10 high: 50–65%; early invasive strategy.", "danger"]]),
    reference: "Six AJ et al. Neth Heart J 2008;16:191-6; Backus BE et al. Int J Cardiol 2013;168:2153-8"
  },
  {
    id: "friedewald", number: 12, name: "Friedewald Equation for Low-Density Lipoprotein Cholesterol (LDL-C)", purpose: "Calculated LDL-C from a standard lipid panel", kind: "calculator",
    keywords: ["friedewald", "ldl", "ldl-c", "cholesterol", "lipid", "triglycerides"],
    fields: [num("tc", "Total cholesterol", "mg/dL"), num("hdl", "HDL cholesterol", "mg/dL"), num("tg", "Triglycerides", "mg/dL")],
    compute: (v) => {
      const tc = v.n("tc"), hdl = v.n("hdl"), tg = v.n("tg");
      if (!ok(tc, hdl, tg)) return null;
      if (tg > 400 || hdl > tc) return { value: "Not reportable", detail: "TG > 400 mg/dL or HDL > TC: use direct LDL or the Martin/Sampson equation.", tone: "warn" };
      return ldlBand(tc - hdl - tg / 5);
    },
    reference: "Friedewald WT et al. Clin Chem 1972;18:499-502"
  },
  {
    id: "framingham-hard-chd", number: 18, name: "Framingham Risk Score for Hard Coronary Heart Disease", purpose: "10-year risk of MI or coronary death", kind: "calculator",
    keywords: ["framingham", "hard chd", "atp iii", "coronary", "10-year risk", "cholesterol"],
    fields: [num("age", "Age (30–79)", "years"), sex, num("tc", "Total cholesterol", "mg/dL"), num("hdl", "HDL cholesterol", "mg/dL"), num("sbp", "Systolic BP", "mmHg"), chk("trt", "On BP treatment"), chk("smk", "Current smoker")],
    compute: (v) => {
      const age = v.n("age"), tc = v.n("tc"), hdl = v.n("hdl"), sbp = v.n("sbp");
      if (!v.allSelected() || !ok(age, tc, hdl, sbp)) return null;
      const la = Math.log(age), lt = Math.log(tc), t = v.c("trt") ? 1 : 0, s = v.c("smk") ? 1 : 0;
      const p = v.s("sex") === 1
        ? 1 - Math.pow(0.9402, Math.exp(52.00961 * la + 20.014077 * lt - 0.905964 * Math.log(hdl) + 1.305784 * Math.log(sbp) + 0.241549 * t + 12.096316 * s - 4.605038 * la * lt - 2.84367 * Math.log(Math.min(age, 70)) * s - 2.93323 * la * la - 172.300168))
        : 1 - Math.pow(0.98767, Math.exp(31.764001 * la + 22.465206 * lt - 1.187731 * Math.log(hdl) + 2.552905 * Math.log(sbp) + 0.420251 * t + 13.07543 * s - 5.060998 * la * lt - 2.996945 * Math.log(Math.min(age, 78)) * s - 146.5933061));
      const x = p * 100;
      return x < 10 ? { value: pct(x), detail: "< 10% low: lifestyle.", tone: "ok" } : x <= 20 ? { value: pct(x), detail: "10–20% intermediate: consider moderate statin, CAC / risk enhancers.", tone: "warn" } : { value: pct(x), detail: "> 20% high: high-intensity statin.", tone: "danger" };
    },
    reference: "Wilson PWF et al. Circulation 1998;97:1837-47; NCEP ATP III 2001"
  },
  {
    id: "padua", number: 21, name: "Padua Prediction Score for Risk of VTE", purpose: "VTE risk in hospitalised medical patients", kind: "score",
    keywords: ["padua", "vte", "venous thromboembolism", "prophylaxis", "medical inpatient"],
    fields: [chk("ca", "Active cancer (metastases and/or chemo/radiotherapy in previous 6 months)", 3), chk("vte", "Previous VTE (excluding superficial vein thrombosis)", 3), chk("mob", "Reduced mobility (bed rest ≥ 3 days)", 3), chk("thr", "Known thrombophilic condition", 3), chk("tr", "Recent (≤ 1 month) trauma and/or surgery", 2), chk("age", "Age ≥ 70 years"), chk("hf", "Heart and/or respiratory failure"), chk("mi", "Acute MI and/or ischaemic stroke"), chk("inf", "Acute infection and/or rheumatologic disorder"), chk("ob", "Obesity (BMI ≥ 30)"), chk("hor", "Ongoing hormonal treatment")],
    compute: tally([[3, "< 4 low risk (VTE ~0.3% without prophylaxis): pharmacological prophylaxis not routinely indicated.", "ok"], [20, "≥ 4 high risk (VTE ~11%): pharmacological prophylaxis unless contraindicated (mechanical if bleeding risk high).", "danger"]]),
    reference: "Barbar S et al. J Thromb Haemost 2010;8:2450-7"
  },
  {
    id: "score2", number: 22, name: "Systematic Coronary Risk Evaluation 2 (SCORE2)", purpose: "10-year fatal and non-fatal CVD risk, age 40–69 (ESC)", kind: "calculator",
    keywords: ["score2", "esc", "cardiovascular risk", "10-year", "prevention"],
    fields: [sex, num("age", "Age (40–69)", "years"), chk("smk", "Current smoker"), num("sbp", "Systolic BP", "mmHg"), num("tc", "Total cholesterol", "mmol/L"), num("hdl", "HDL cholesterol", "mmol/L"), REGION],
    compute: (v) => {
      const age = v.n("age"), sbp = v.n("sbp"), tc = v.n("tc"), hdl = v.n("hdl");
      if (!v.allSelected() || !ok(age, sbp, tc, hdl)) return null;
      const m = v.s("sex"), sm = v.c("smk") ? 1 : 0, ca = (age - 60) / 5, cs = (sbp - 120) / 20, ct = tc - 6, ch = (hdl - 1.3) / 0.5;
      const b = m ? [0.3742, 0.6012, 0.2777, 0.1458, -0.2698, -0.0755, -0.0255, -0.0281, 0.0426] : [0.4648, 0.7744, 0.3131, 0.1002, -0.2606, -0.1088, -0.0277, -0.0226, 0.0613];
      const x = b[0] * ca + b[1] * sm + b[2] * cs + b[3] * ct + b[4] * ch + b[5] * sm * ca + b[6] * cs * ca + b[7] * ct * ca + b[8] * ch * ca;
      const risk = calib(1 - Math.pow(m ? 0.9605 : 0.9776, Math.exp(x)), S2_SCALE[m][v.s("reg")]);
      const [lo, hi] = age < 50 ? [2.5, 7.5] : [5, 10];
      return risk < lo ? { value: pct(risk), detail: `< ${lo}%: low-to-moderate risk.`, tone: "ok" } : risk < hi ? { value: pct(risk), detail: `${lo} to < ${hi}%: high risk.`, tone: "warn" } : { value: pct(risk), detail: `≥ ${hi}%: very high risk.`, tone: "danger" };
    },
    reference: "SCORE2 working group. Eur Heart J 2021;42:2439-54"
  },
  {
    id: "acc-aha-hf-stage", number: 33, name: "ACC/AHA Heart Failure Staging", purpose: "Stages A–D of heart failure with therapy goals", kind: "score",
    keywords: ["acc/aha", "heart failure", "stage", "hf staging", "pre-hf", "advanced hf"],
    fields: [chk("a", "At risk: hypertension, CVD, diabetes, obesity, cardiotoxin exposure, or cardiomyopathy gene / family history", 0), chk("b1", "Structural heart disease (reduced LV/RV function, LVH, chamber enlargement, wall-motion abnormality, valve disease)", 0), chk("b2", "Increased filling pressures (invasive or echo)", 0), chk("b3", "Raised natriuretic peptide or persistently raised troponin", 0), chk("c", "Current or previous HF symptoms/signs", 0), chk("d", "Marked symptoms with recurrent hospitalisations despite optimised GDMT", 0)],
    compute: (v) => v.c("d") ? { value: "Stage D", detail: "Advanced HF: referral for advanced therapies (transplant, LVAD), palliative care.", tone: "danger" }
      : v.c("c") ? { value: "Stage C", detail: "Symptomatic HF: GDMT by LVEF (HFrEF: ARNI/ACEi/ARB + beta-blocker + MRA + SGLT2i; diuretics for congestion).", tone: "danger" }
      : v.c("b1") || v.c("b2") || v.c("b3") ? { value: "Stage B", detail: "Pre-HF: ACEi (ARB if intolerant) and beta-blocker if LVEF ≤ 40%; statin after MI.", tone: "warn" }
      : v.c("a") ? { value: "Stage A", detail: "At risk: control HTN, SGLT2i in T2DM with CVD/high risk, lifestyle.", tone: "warn" }
      : { value: "Not staged", detail: "No risk factors present.", tone: "ok" },
    reference: "Heidenreich PA et al. Circulation 2022;145:e895-e1032"
  },
  {
    id: "action-icu", number: 35, name: "ACTION ICU Score for Intensive Care in NSTEMI", purpose: "Risk of complications needing ICU care in initially stable NSTEMI", kind: "score",
    keywords: ["action icu", "nstemi", "icu", "intensive care", "acs"],
    fields: [sel("age", "Age", [["< 70", 0], ["≥ 70", 1]]), sel("cr", "Serum creatinine", [["< 1.1 mg/dL", 0], ["≥ 1.1 mg/dL", 1]]), sel("hr", "Heart rate", [["< 85", 0], ["85–100", 1], ["> 100", 3]]), sel("sbp", "Systolic BP", [["≥ 145", 0], ["125–145", 1], ["< 125", 3]]), sel("trop", "Initial troponin / ULN", [["< 12", 0], ["≥ 12", 2]]), sel("rev", "Prior revascularisation", [["Yes", 0], ["No", 1]]), chk("hf", "Signs or symptoms of heart failure", 5), chk("std", "ST depression on ECG"), chk("cld", "Chronic lung disease", 2)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), risk = ["3.4", "3.4", "4.9", "5.5", "6.9", "9.3", "12", "14.6", "17.4", "20.8", "23.3", "27.7", "31", "31.5", "39.3"];
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `Risk of complication needing ICU care ${s > 14 ? "> 39.3" : risk[s]}%. Institutions set their own ICU threshold (e.g. ≥ 5).`, tone: s < 5 ? "ok" : s < 10 ? "warn" : "danger" };
    },
    reference: "Fanaroff AC et al. J Am Heart Assoc 2018;7:e008894"
  },
  {
    id: "adapt", number: 38, name: "ADAPT Protocol for Cardiac Event Risk", purpose: "2-hour accelerated rule-out of 30-day MACE in chest pain", kind: "score",
    keywords: ["adapt", "accelerated diagnostic protocol", "chest pain", "troponin", "timi", "mace"],
    fields: [chk("trop", "Abnormal troponin at 0 h or 2 h", 0), chk("ecg", "Ischaemic ECG changes", 0), chk("t1", "Age ≥ 65"), chk("t2", "≥ 3 CAD risk factors"), chk("t3", "Known CAD (stenosis ≥ 50%)"), chk("t4", "Aspirin in past 7 days"), chk("t5", "Severe angina (≥ 2 episodes in 24 h)")],
    compute: (v) => v.c("trop") || v.c("ecg") ? { value: "High risk", detail: "Abnormal troponin or ECG: 30-day MACE ~15.3%; standard ACS pathway.", tone: "danger" }
      : v.total() === 0 ? { value: "Low risk", detail: "Normal troponin and ECG, TIMI 0: 30-day MACE 0–0.3%; consider discharge with follow-up.", tone: "ok" }
      : v.total() === 1 ? { value: "Intermediate risk", detail: "TIMI 1: 30-day MACE ~0.8%.", tone: "warn" }
      : { value: "Not low risk", detail: "TIMI ≥ 2: usual care.", tone: "warn" },
    reference: "Than M et al. J Am Coll Cardiol 2012;59:2091-8; Cullen L et al. J Am Coll Cardiol 2013;62:1242-9"
  },
  {
    id: "brugada-vt", number: 47, name: "Brugada Criteria for Ventricular Tachycardia", purpose: "Distinguishes VT from SVT with aberrancy in regular wide-complex tachycardia", kind: "score",
    keywords: ["brugada", "vt", "ventricular tachycardia", "wide complex", "svt", "aberrancy"],
    fields: [chk("s1", "Step 1: absence of an RS complex in all precordial leads"), chk("s2", "Step 2: R-to-S interval > 100 ms in any precordial lead"), chk("s3", "Step 3: atrioventricular dissociation"), chk("s4", "Step 4: VT morphology criteria in both V1–V2 and V6")],
    compute: (v) => v.total() > 0 ? { value: "VT", detail: "Sensitivity 98.7%, specificity 96.5% in derivation. Treat per ACLS; antidromic AVRT (WPW) can mimic VT.", tone: "danger" } : { value: "SVT with aberrant conduction", detail: "No step met. If in doubt, treat as VT.", tone: "warn" },
    reference: "Brugada P et al. Circulation 1991;83:1649-59"
  },
  {
    id: "cahp", number: 49, name: "CAHP (Cardiac Arrest Hospital Prognosis) Score", purpose: "Poor neurological outcome after out-of-hospital cardiac arrest", kind: "calculator",
    keywords: ["cahp", "cardiac arrest", "ohca", "prognosis", "rosc", "neurological outcome"],
    fields: [num("age", "Age", "years"), sel("set", "Setting", [["Public place", 0], ["Home", 24]]), sel("rhy", "Initial rhythm", [["Shockable", 0], ["Non-shockable", 27]]), num("nf", "No-flow (collapse to CPR)", "min"), num("lf", "Low-flow (CPR to ROSC)", "min"), num("ph", "Admission pH"), sel("epi", "Total epinephrine", [["0 mg", 0], ["1–2 mg", 27], ["≥ 3 mg", 43]])],
    compute: (v) => {
      const age = v.n("age"), nf = v.n("nf"), lf = v.n("lf"), ph = v.n("ph");
      if (!v.allSelected() || !ok(age, ph) || !fin(nf, lf)) return null;
      const s = r(1.1 * (age - 10) + v.s("set") + v.s("rhy") + 2.8 * nf + 0.8 * lf + (585 - 77 * ph) + v.s("epi"), 0);
      return s < 150 ? { value: `CAHP ${s}`, detail: "< 150 low risk: poor outcome ~39%.", tone: "ok" } : s <= 200 ? { value: `CAHP ${s}`, detail: "150–200 moderate: poor outcome ~81%.", tone: "warn" } : { value: `CAHP ${s}`, detail: "> 200 high: poor outcome ~100%. Not alone for withdrawing care.", tone: "danger" };
    },
    reference: "Maupain C et al. Eur Heart J 2016;37:3222-8"
  },
  {
    id: "ccs-angina", number: 50, name: "Canadian Cardiovascular Society (CCS) Angina Grade", purpose: "Grades the severity of exertional angina", kind: "score",
    keywords: ["ccs", "angina", "canadian cardiovascular society", "grade", "stable angina"],
    fields: [sel("cls", "Angina grade", [["I: only with strenuous, rapid or prolonged exertion", 1], ["II: slight limitation of ordinary activity", 2], ["III: marked limitation (1–2 blocks or 1 flight at normal pace)", 3], ["IV: any activity causes discomfort; may occur at rest", 4]])],
    compute: classOf([["Angina only with strenuous exertion.", "ok"], ["Slight limitation of ordinary activity.", "warn"], ["Marked limitation of ordinary activity.", "danger"], ["Unable to do any activity without discomfort; angina may occur at rest.", "danger"]]),
    reference: "Campeau L. Circulation 1976;54:522-3"
  },
  {
    id: "canadian-tia", number: 52, name: "Canadian Transient Ischemic Attack (TIA) Score", purpose: "7-day stroke risk after TIA", kind: "score",
    keywords: ["canadian tia", "tia", "transient ischemic attack", "stroke risk"],
    fields: [chk("first", "First TIA in lifetime", 2), chk("dur", "Symptoms ≥ 10 min", 2), chk("car", "History of carotid stenosis", 2), chk("ap", "Already on antiplatelet therapy", 3), chk("gait", "History of gait disturbance"), chk("weak", "History of unilateral weakness"), chk("vert", "History of vertigo", -3), chk("dbp", "Initial triage diastolic BP ≥ 110 mmHg", 3), chk("dys", "Dysarthria or aphasia"), chk("af", "Atrial fibrillation on ECG", 2), chk("ct", "Infarction (new or old) on CT"), chk("plt", "Platelets ≥ 400 × 10⁹/L", 2), chk("glu", "Glucose ≥ 15 mmol/L (270 mg/dL)", 3)],
    compute: tally([[3, "≤ 3 low (≤ 0.2% 7-day stroke): outpatient follow-up.", "ok"], [8, "4–8 medium (0.3–2%): work-up with follow-up within 2 days.", "warn"], [23, "≥ 9 high (≥ 3.2%): same-visit consultation and investigations.", "danger"]]),
    reference: "Perry JJ et al. BMJ 2021;372:n49; Stroke 2014;45:92-100"
  },
  {
    id: "cardiac-power-output", number: 55, name: "Cardiac Power Output (CPO)", purpose: "Cardiac pumping power from MAP and cardiac output", kind: "calculator",
    keywords: ["cpo", "cardiac power output", "cardiogenic shock", "hemodynamics"],
    fields: [num("map", "Mean arterial pressure", "mmHg"), num("co", "Cardiac output", "L/min")],
    compute: (v) => {
      if (!ok(v.n("map"), v.n("co"))) return null;
      const x = r(v.n("map") * v.n("co") / 451, 2);
      return x < 0.6 ? { value: `${x} W`, detail: "< 0.6 W: severe ventricular dysfunction; strongest haemodynamic predictor of death in cardiogenic shock.", tone: "danger" } : { value: `${x} W`, detail: "Normal resting adult ~1 W.", tone: "ok" };
    },
    reference: "Fincke R et al. J Am Coll Cardiol 2004;44:340-8"
  },
  {
    id: "cart", number: 57, name: "CART (Cardiac Arrest Risk Triage) Score", purpose: "Risk of cardiac arrest within 48 h on the ward", kind: "score",
    keywords: ["cart", "cardiac arrest risk triage", "ward", "deterioration", "early warning"],
    fields: [num("rr", "Respiratory rate", "/min"), num("hr", "Heart rate", "bpm"), num("dbp", "Diastolic BP", "mmHg"), num("age", "Age", "years")],
    compute: (v) => {
      const rr = v.n("rr"), hr = v.n("hr"), d = v.n("dbp"), a = v.n("age");
      if (!ok(rr, hr, d, a)) return null;
      return band(tier(rr, [21, 24, 26, 30], [0, 8, 12, 15, 22]) + tier(hr, [110, 140], [0, 4, 13]) + tier(d, [35, 40, 50], [13, 6, 4, 0]) + tier(a, [55, 70], [0, 4, 9]), [[20, "≤ 20 low risk.", "ok"], [57, "> 20 high (specificity ~90–92%): consider escalation of care.", "danger"]]);
    },
    reference: "Churpek MM et al. Crit Care Med 2012;40:2102-8"
  },
  {
    id: "chads-65", number: 58, name: "CHADS-65 (Canadian Society of Cardiology Guideline)", purpose: "Antithrombotic choice in non-valvular AF (CCS algorithm)", kind: "score",
    keywords: ["chads-65", "chads 65", "ccs", "atrial fibrillation", "anticoagulation", "oac"],
    fields: [chk("age", "Age ≥ 65", 0), chk("ch", "Any CHADS₂ risk factor: prior stroke/TIA, hypertension, heart failure, diabetes", 0), chk("cad", "Coronary or peripheral artery disease", 0)],
    compute: (v) => v.c("age") || v.c("ch") ? { value: "OAC", detail: "Oral anticoagulation; DOAC preferred over warfarin. Assess bleeding risk separately (HAS-BLED, DOAC Score).", tone: "danger" }
      : v.c("cad") ? { value: "Antiplatelet therapy", detail: "ASA 81 mg alone, or per vascular indication.", tone: "warn" }
      : { value: "No antithrombotic", detail: "No antithrombotic therapy indicated.", tone: "ok" },
    reference: "Andrade JG et al. Can J Cardiol 2020;36:1847-1948"
  },
  {
    id: "cpes", number: 61, name: "Composite Pulmonary Embolism Shock (CPES) Score", purpose: "Normotensive shock risk in intermediate-risk PE", kind: "score",
    keywords: ["cpes", "pulmonary embolism", "pe", "shock", "flash", "intermediate risk"],
    fields: [chk("trop", "Elevated troponin"), chk("bnp", "Elevated BNP / NT-proBNP"), chk("rv", "Moderate or severe RV dysfunction"), chk("sad", "Saddle PE"), chk("dvt", "Concomitant DVT"), chk("hr", "Heart rate ≥ 100")],
    compute: tally([[5, "0–5 low: standard anticoagulation and monitoring.", "ok"], [6, "6 high: closer monitoring (step-down/ICU), PERT involvement, consider advanced therapy.", "danger"]]),
    reference: "Bangalore S et al. JACC Cardiovasc Interv 2023;16:958-72"
  },
  {
    id: "rpi", number: 63, name: "Corrected Reticulocyte Percentage/Reticulocyte Production Index (RPI)", purpose: "Marrow response to anaemia", kind: "calculator",
    keywords: ["rpi", "reticulocyte", "reticulocyte production index", "anemia", "anaemia", "marrow"],
    fields: [num("ret", "Reticulocytes", "%"), num("rbc", "RBC count", "×10⁶/µL"), num("hct", "Measured haematocrit", "%"), num("nhct", "Normal haematocrit (e.g. 45 men, 40 women)", "%")],
    compute: (v) => {
      const ret = v.n("ret"), hct = v.n("hct"), nh = v.n("nhct"), rbc = v.n("rbc");
      if (!ok(ret, hct, nh)) return null;
      const corr = ret * hct / nh, mf = hct >= 35 ? 1 : hct >= 25 ? 1.5 : hct >= 20 ? 2 : 2.5, rpi = r(corr / mf, 2);
      const abs = ok(rbc) ? ` Absolute reticulocytes ${Math.round(ret / 100 * rbc * 1e6).toLocaleString("en-US")}/µL.` : "";
      const base = `Corrected reticulocytes ${r(corr, 2)}%; maturation factor ${mf}.${abs}`;
      return rpi > 3 ? { value: `RPI ${rpi}`, detail: `> 3: appropriate marrow response. ${base}`, tone: "ok" } : rpi >= 2 ? { value: `RPI ${rpi}`, detail: `2–3: borderline. ${base}`, tone: "warn" } : { value: `RPI ${rpi}`, detail: `< 2: inadequate (hypoproliferative). ${base}`, tone: "danger" };
    },
    reference: "Hillman RS, Finch CA. Red Cell Manual; Riley RS et al. J Clin Lab Anal 2001"
  },
  {
    id: "crusade", number: 68, name: "CRUSADE Score for Post-MI Bleeding Risk", purpose: "In-hospital major bleeding risk in NSTEMI", kind: "score",
    keywords: ["crusade", "bleeding", "nstemi", "acs", "major bleeding"],
    fields: [num("hct", "Baseline haematocrit", "%"), num("crcl", "Creatinine clearance (Cockcroft-Gault)", "mL/min"), num("hr", "Heart rate", "bpm"), num("sbp", "Systolic BP", "mmHg"), sel("sex", "Sex", [["Male", 0], ["Female", 8]]), chk("chf", "Signs of CHF at presentation", 7), chk("vasc", "Prior vascular disease (PAD or stroke)", 6), chk("dm", "Diabetes mellitus", 6)],
    compute: (v) => {
      const h = v.n("hct"), c = v.n("crcl"), hr = v.n("hr"), s = v.n("sbp");
      if (!v.allSelected() || !ok(h, c, hr, s)) return null;
      return band(v.total() + tier(h, [31, 34, 37, 40], [9, 7, 3, 2, 0]) + up(c, [[15, 39], [30, 35], [60, 28], [90, 17], [120, 7]], 0) + up(hr, [[70, 0], [80, 1], [90, 3], [100, 6], [110, 8], [120, 10]], 11) + up(s, [[90, 10], [100, 8], [120, 5], [180, 1], [200, 3]], 5),
        [[20, "≤ 20 very low: major bleeding 3.1%.", "ok"], [30, "21–30 low: 5.5%.", "ok"], [40, "31–40 moderate: 8.6%.", "warn"], [50, "41–50 high: 11.9%.", "danger"], [100, "> 50 very high: 19.5%.", "danger"]]);
    },
    reference: "Subherwal S et al. Circulation 2009;119:1873-82"
  },
  {
    id: "doac-score", number: 70, name: "Direct-Acting Oral Anticoagulants (DOAC) Score", purpose: "1-year major bleeding risk on a DOAC in AF", kind: "score",
    keywords: ["doac score", "doac", "bleeding", "atrial fibrillation", "anticoagulation"],
    fields: [sel("age", "Age", [["< 65", 0], ["65–69", 2], ["70–74", 3], ["75–79", 4], ["≥ 80", 5]]), sel("gfr", "CrCl / eGFR", [["> 60 mL/min", 0], ["30–60 mL/min", 1], ["< 30 mL/min", 2]]), sel("ap", "Antiplatelet use", [["None", 0], ["Aspirin", 2], ["Dual antiplatelet", 3]]), chk("uw", "Underweight (BMI < 18.5)"), chk("st", "Stroke / TIA / embolism history"), chk("dm", "Diabetes"), chk("htn", "Hypertension"), chk("nsaid", "NSAID use"), chk("bl", "Bleeding history", 3), chk("liv", "Liver disease (AST/ALT ≥ 3× ULN, ALP ≥ 2× ULN, or cirrhosis)", 2)],
    compute: (v) => v.allSelected() ? band(Math.min(10, v.total()), [[3, "0–3 very low risk.", "ok"], [5, "4–5 low risk.", "ok"], [7, "6–7 moderate risk.", "warn"], [9, "8–9 high risk; correct modifiable factors.", "danger"], [10, "10 very high risk; not by itself a contraindication.", "danger"]]) : null,
    reference: "Aggarwal R et al. Circulation 2023;148:936-46"
  },
  {
    id: "duke-ie", number: 72, name: "Duke Criteria for Infective Endocarditis", purpose: "Modified Duke diagnosis of infective endocarditis", kind: "score",
    keywords: ["duke", "infective endocarditis", "endocarditis", "ie", "modified duke"],
    fields: [chk("p1", "Pathological: microorganisms in a vegetation, embolised vegetation or intracardiac abscess", 0), chk("p2", "Pathological: vegetation or abscess with active endocarditis on histology", 0), chk("M1", "Major: blood cultures positive for IE (or Coxiella phase I IgG > 1:800)", 0), chk("M2", "Major: endocardial involvement on echo or new valvular regurgitation", 0), chk("m1", "Minor: predisposing heart condition or injection drug use", 0), chk("m2", "Minor: fever ≥ 38 °C", 0), chk("m3", "Minor: vascular phenomena", 0), chk("m4", "Minor: immunologic phenomena", 0), chk("m5", "Minor: microbiological evidence not meeting a major criterion", 0)],
    compute: (v) => {
      const ma = nc(v, ["M1", "M2"]), mi = nc(v, ["m1", "m2", "m3", "m4", "m5"]), c = `${ma} major, ${mi} minor.`;
      if (v.c("p1") || v.c("p2") || ma === 2 || (ma === 1 && mi >= 3) || mi === 5) return { value: "Definite IE", detail: `${c} Start guideline antibiotics; assess for surgery.`, tone: "danger" };
      if ((ma === 1 && mi >= 1) || mi >= 3) return { value: "Possible IE", detail: `${c} Consider TEE, repeat cultures, reassess.`, tone: "warn" };
      return { value: "Rejected", detail: `${c} Criteria not met (also rejected with a firm alternative diagnosis or resolution with ≤ 4 days of antibiotics).`, tone: "ok" };
    },
    reference: "Durack DT et al. Am J Med 1994;96:200-9; Li JS et al. Clin Infect Dis 2000;30:633-8"
  },
  {
    id: "duke-treadmill", number: 73, name: "Duke Treadmill Score", purpose: "Prognosis from an exercise treadmill test", kind: "calculator",
    keywords: ["duke treadmill", "dts", "exercise test", "stress test", "bruce"],
    fields: [num("dur", "Exercise duration (Bruce)", "min"), num("st", "Maximum ST deviation", "mm"), sel("ang", "Angina index", [["No angina", 0], ["Non-limiting angina", 1], ["Exercise-limiting angina", 2]])],
    compute: (v) => {
      const d = v.n("dur"), st = v.n("st");
      if (!v.allSelected() || !fin(d, st)) return null;
      const s = r(d - 5 * st - 4 * v.s("ang"), 1);
      return s >= 5 ? { value: `DTS ${s}`, detail: "≥ +5 low risk: 5-year survival 99%.", tone: "ok" } : s >= -10 ? { value: `DTS ${s}`, detail: "−10 to +4 moderate risk: 5-year survival 95%.", tone: "warn" } : { value: `DTS ${s}`, detail: "< −10 high risk: 5-year survival 79%; consider angiography.", tone: "danger" };
    },
    reference: "Mark DB et al. Ann Intern Med 1987;106:793-800; N Engl J Med 1991;325:849-53"
  },
  {
    id: "edacs", number: 75, name: "Emergency Department Assessment of Chest Pain Score (EDACS)", purpose: "Identifies chest pain patients safe for early discharge", kind: "score",
    keywords: ["edacs", "chest pain", "early discharge", "acs", "troponin"],
    fields: [sel("age", "Age", [["18–45", 2], ["46–50", 4], ["51–55", 6], ["56–60", 8], ["61–65", 10], ["66–70", 12], ["71–75", 14], ["76–80", 16], ["81–85", 18], ["≥ 86", 20]]), sel("sex", "Sex", [["Female", 0], ["Male", 6]]), chk("cad", "Age 18–50 only: known CAD or ≥ 3 risk factors", 4), chk("dia", "Diaphoresis", 3), chk("rad", "Pain radiates to arm, shoulder, neck or jaw", 5), chk("insp", "Pain occurred or worsened with inspiration", -4), chk("palp", "Pain reproduced by palpation", -6), chk("isch", "New ischaemia on ECG", 0), chk("trop", "Positive 0 h or 2 h troponin", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), low = s < 16 && !v.c("isch") && !v.c("trop");
      return { value: `EDACS ${s}`, detail: low ? "Low risk: safe for early discharge with outpatient follow-up (30-day MACE < 1%)." : "Not low risk (EDACS ≥ 16, ischaemic ECG or positive troponin): usual care with serial troponin.", tone: low ? "ok" : "warn" };
    },
    reference: "Than M et al. Emerg Med Australas 2014;26:34-44"
  },
  {
    id: "ehmrg", number: 77, name: "Emergency Heart Failure Mortality Risk Grade (EHMRG)", purpose: "7-day mortality in ED heart failure", kind: "calculator",
    keywords: ["ehmrg", "heart failure", "mortality", "emergency department", "ed"],
    fields: [num("age", "Age", "years"), num("sbp", "Systolic BP", "mmHg"), num("hr", "Heart rate", "bpm"), num("sat", "Lowest initial O₂ saturation", "%"), num("cr", "Creatinine", "mg/dL"), sel("k", "Potassium", [["≤ 3.9 mmol/L", 5], ["4.0–4.5 mmol/L", 0], ["≥ 4.6 mmol/L", 30]]), chk("ems", "Transported by EMS", 0), chk("trop", "Troponin > ULN", 0), chk("ca", "Active cancer", 0), chk("met", "Home metolazone", 0)],
    compute: (v) => {
      const age = v.n("age"), sbp = v.n("sbp"), hr = v.n("hr"), sat = v.n("sat"), cr = v.n("cr");
      if (!v.allSelected() || !ok(age, sbp, hr, sat, cr)) return null;
      const s = r(2 * age + 60 * +v.c("ems") - Math.min(sbp, 160) + Math.min(Math.max(hr, 80), 120) - 2 * Math.min(sat, 92) + 20 * cr + v.s("k") + 60 * +v.c("trop") + 45 * +v.c("ca") + 60 * +v.c("met") + 12, 1);
      const [g, m, tone]: [string, string, Tone] = s <= -49.1 ? ["1", "0.5", "ok"] : s <= -15.9 ? ["2", "0.3", "ok"] : s <= 17.9 ? ["3", "0.7", "ok"] : s <= 56.5 ? ["4", "2.1", "warn"] : s <= 89.3 ? ["5a", "3.3", "danger"] : ["5b", "8.5", "danger"];
      return { value: `EHMRG ${s}`, detail: `Risk group ${g}: 7-day mortality ${m}%. Not for dialysis patients.`, tone };
    },
    reference: "Lee DS et al. Ann Intern Med 2012;156:767-75"
  },
  {
    id: "framingham-hf", number: 81, name: "Framingham Heart Failure Diagnostic Criteria", purpose: "Clinical diagnosis of heart failure", kind: "score",
    keywords: ["framingham", "heart failure", "diagnostic criteria", "chf"],
    fields: [chk("M1", "Major: acute pulmonary oedema", 0), chk("M2", "Major: cardiomegaly", 0), chk("M3", "Major: hepatojugular reflux", 0), chk("M4", "Major: neck vein distension", 0), chk("M5", "Major: PND or orthopnoea", 0), chk("M6", "Major: rales", 0), chk("M7", "Major: S3 gallop", 0), chk("M8", "Major: weight loss > 4.5 kg in 5 days with treatment", 0), chk("m1", "Minor: ankle oedema", 0), chk("m2", "Minor: dyspnoea on exertion", 0), chk("m3", "Minor: hepatomegaly", 0), chk("m4", "Minor: nocturnal cough", 0), chk("m5", "Minor: pleural effusion", 0), chk("m6", "Minor: tachycardia (HR > 120)", 0)],
    compute: (v) => {
      const ma = nc(v, ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8"]), mi = nc(v, ["m1", "m2", "m3", "m4", "m5", "m6"]);
      return ma >= 2 || (ma >= 1 && mi >= 2) ? { value: "Criteria met", detail: `${ma} major, ${mi} minor: clinical diagnosis of heart failure.`, tone: "danger" } : { value: "Criteria not met", detail: `${ma} major, ${mi} minor: HF not established by these criteria.`, tone: "ok" };
    },
    reference: "McKee PA et al. N Engl J Med 1971;285:1441-6"
  },
  {
    id: "gillmore-attr", number: 85, name: "Gillmore Staging System for Transthyretin Amyloid Cardiomyopathy (ATTR-CM)", purpose: "Prognostic stage of ATTR-CM from NT-proBNP and eGFR", kind: "score",
    keywords: ["gillmore", "attr", "amyloid", "transthyretin", "cardiomyopathy", "nt-probnp"],
    fields: [num("bnp", "NT-proBNP", "pg/mL"), num("gfr", "eGFR", "mL/min/1.73 m²")],
    compute: (v) => ok(v.n("bnp"), v.n("gfr")) ? stage3(+(v.n("bnp") > 3000) + +(v.n("gfr") < 45), ["Median survival 69.2 months.", "Median survival 46.7 months.", "Median survival 24.1 months."]) : null,
    reference: "Gillmore JD et al. Eur Heart J 2018;39:2799-806"
  },
  {
    id: "grogan-attr", number: 87, name: "Grogan Staging System for Transthyretin Amyloid Cardiomyopathy (ATTR-CM)", purpose: "Prognostic stage of wild-type ATTR-CM from NT-proBNP and troponin T", kind: "score",
    keywords: ["grogan", "attr", "amyloid", "transthyretin", "cardiomyopathy", "troponin t"],
    fields: [num("bnp", "NT-proBNP", "pg/mL"), num("tnt", "Troponin T", "ng/mL")],
    compute: (v) => ok(v.n("bnp"), v.n("tnt")) ? stage3(+(v.n("bnp") > 3000) + +(v.n("tnt") > 0.05), ["4-year overall survival 57%.", "4-year overall survival 42%.", "4-year overall survival 18%."]) : null,
    reference: "Grogan M et al. J Am Coll Cardiol 2016;68:1014-20"
  },
  {
    id: "hcm-risk-scd", number: 91, name: "HCM Risk-SCD", purpose: "5-year sudden cardiac death risk in hypertrophic cardiomyopathy", kind: "calculator",
    keywords: ["hcm", "hypertrophic cardiomyopathy", "sudden cardiac death", "scd", "icd"],
    fields: [num("age", "Age (≥ 16)", "years"), num("mwt", "Maximum wall thickness", "mm"), num("la", "Left atrial diameter", "mm"), num("lvot", "Maximum LVOT gradient (rest or Valsalva)", "mmHg"), chk("fh", "Family history of SCD", 0), chk("nsvt", "Non-sustained VT", 0), chk("syn", "Unexplained syncope", 0)],
    compute: (v) => {
      const age = v.n("age"), m = v.n("mwt"), la = v.n("la"), g = v.n("lvot");
      if (!ok(age, m, la) || !fin(g)) return null;
      const pi = 0.15939858 * m - 0.00294271 * m * m + 0.0259082 * la + 0.00446131 * g + 0.4583082 * +v.c("fh") + 0.82639195 * +v.c("nsvt") + 0.71650361 * +v.c("syn") - 0.01799934 * age;
      const x = (1 - Math.pow(0.998, Math.exp(pi))) * 100;
      return x < 4 ? { value: pct(x), detail: "< 4%: ICD generally not indicated.", tone: "ok" } : x < 6 ? { value: pct(x), detail: "4 to < 6%: ICD may be considered.", tone: "warn" } : { value: pct(x), detail: "≥ 6%: ICD should be considered.", tone: "danger" };
    },
    reference: "O'Mahony C et al. Eur Heart J 2014;35:2010-20"
  },
  {
    id: "hear", number: 92, name: "HEAR Score", purpose: "Very-low-risk chest pain without troponin", kind: "score",
    keywords: ["hear", "heart score", "chest pain", "troponin", "low risk"],
    fields: HEART_FIELDS.slice(0, 4),
    compute: points([[1, "≤ 1 (non-ischaemic ECG, no known CAD): very low risk; troponin may be avoided or single troponin, discharge with return advice.", "ok"], [8, "≥ 2: not low risk; full HEART score / HEART Pathway with troponin.", "warn"]]),
    reference: "Moumneh T et al. Intern Emerg Med 2018;13:1111-9"
  },
  {
    id: "heart-pathway", number: 93, name: "HEART Pathway for Early Discharge in Acute Chest Pain", purpose: "HEART score plus serial troponin for early discharge", kind: "score",
    keywords: ["heart pathway", "heart score", "chest pain", "early discharge", "troponin"],
    fields: [...HEART_FIELDS, chk("t3", "Repeat troponin at 3 h abnormal", 0)],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), low = s <= 3 && v.s("trop") === 0 && !v.c("t3");
      return { value: low ? "Low risk" : "High risk", detail: `HEART ${s}. ${low ? "30-day MACE 0.9–1.7%: early discharge with outpatient follow-up." : "30-day MACE 12–65%: observe or admit, serial ECG/biomarkers, cardiology input."}`, tone: low ? "ok" : "danger" };
    },
    reference: "Mahler SA et al. Circ Cardiovasc Qual Outcomes 2015;8:195-203"
  },
  {
    id: "hemorr2hages", number: 94, name: "HEMORR₂HAGES Score for Major Bleeding Risk", purpose: "Bleeding risk on warfarin in elderly AF", kind: "score",
    keywords: ["hemorr2hages", "hemorrhages", "bleeding", "warfarin", "atrial fibrillation"],
    fields: [chk("h", "Hepatic or renal disease"), chk("e", "Ethanol abuse"), chk("m", "Malignancy history"), chk("o", "Older (age > 75)"), chk("r", "Reduced platelet count or function (incl. aspirin)"), chk("r2", "Rebleeding risk (prior bleed)", 2), chk("ht", "Uncontrolled hypertension"), chk("a", "Anaemia (Hb < 13 men, < 12 women)"), chk("g", "Genetic factors (CYP2C9 variants)"), chk("fall", "Excessive fall risk"), chk("s", "Stroke history")],
    compute: tally([[0, "0: 1.9 major bleeds per 100 patient-years; low risk.", "ok"], [1, "1: 2.5 per 100 patient-years; low risk.", "ok"], [2, "2: 5.3 per 100 patient-years; intermediate risk.", "warn"], [3, "3: 8.4 per 100 patient-years; intermediate risk.", "warn"], [4, "4: 10.4 per 100 patient-years; high risk.", "danger"], [12, "≥ 5: 12.3 per 100 patient-years; high risk.", "danger"]]),
    reference: "Gage BF et al. Am Heart J 2006;151:713-9"
  },
  {
    id: "he-macs", number: 102, name: "History and Electrocardiogram-only Manchester Acute Coronary Syndromes (HE-MACS)", purpose: "Probability of ACS without troponin", kind: "calculator",
    keywords: ["he-macs", "hemacs", "manchester", "acs", "chest pain"],
    fields: [num("age", "Age", "years"), sex, chk("sw", "Sweating observed", 0), chk("ecg", "Acute ECG ischaemia", 0), chk("ra", "Pain radiating to right arm or shoulder", 0), chk("vom", "Vomiting with pain", 0), chk("sbp", "Systolic BP < 100 mmHg", 0), chk("smk", "Current smoker", 0)],
    compute: (v) => {
      if (!v.allSelected() || !ok(v.n("age"))) return null;
      const x = -(1.426 * +v.c("sw") + 1.838 * +v.c("ecg") + 0.734 * +v.c("ra") + 0.996 * +v.c("vom") + 1.353 * +v.c("sbp") + 0.675 * +v.c("smk") + 0.024 * v.n("age") + 0.462 * v.s("sex") - 4.416);
      const p = 100 / (1 + Math.exp(x));
      return p < 4 ? { value: pct(p), detail: "< 4% very low: ACS unlikely; consider discharge without biomarkers with caution.", tone: "ok" } : p < 7 ? { value: pct(p), detail: "4–6.9% low.", tone: "ok" } : p < 50 ? { value: pct(p), detail: "7–49.9% moderate.", tone: "warn" } : { value: pct(p), detail: "≥ 50% high.", tone: "danger" };
    },
    reference: "Alghamdi A et al. Eur J Emerg Med 2019;26:356-61"
  },
  {
    id: "hope-ecls", number: 103, name: "Hypothermia Outcome Prediction after ECLS (HOPE) Score", purpose: "Survival after ECLS rewarming for hypothermic cardiac arrest", kind: "calculator",
    keywords: ["hope", "hypothermia", "ecls", "ecmo", "cardiac arrest", "rewarming"],
    fields: [sex, chk("asph", "Hypothermia with asphyxia (avalanche burial > 60 min with witnessed arrest: leave unticked)", 0), num("age", "Age", "years"), num("k", "Potassium", "mmol/L"), num("cpr", "CPR duration", "min"), num("t", "Temperature", "°C")],
    compute: (v) => {
      const age = v.n("age"), k = v.n("k"), cpr = v.n("cpr"), t = v.n("t");
      if (!v.allSelected() || !ok(age, k, cpr, t)) return null;
      const x = 2.44 - 1.55 * v.s("sex") - 1.95 * +v.c("asph") - 0.0191 * age - 2.07 * Math.log2(k) - 0.573 * Math.log2(cpr) + 0.937 * t - 0.0247 * t * t;
      const p = 100 * Math.exp(x) / (1 + Math.exp(x));
      return p < 10 ? { value: pct(p), detail: "< 10%: ECLS unlikely to benefit; consider withholding.", tone: "danger" } : { value: pct(p), detail: "≥ 10%: proceed to ECLS rewarming.", tone: "ok" };
    },
    reference: "Pasquier M et al. Resuscitation 2018;126:58-64"
  },
  {
    id: "interchest", number: 109, name: "INTERCHEST Clinical Prediction Rule for Chest Pain in Primary Care", purpose: "Unstable CAD as the cause of chest pain in primary care", kind: "score",
    keywords: ["interchest", "chest pain", "primary care", "coronary artery disease"],
    fields: [chk("cad", "History of CAD"), chk("age", "Female ≥ 65 or male ≥ 55"), chk("eff", "Chest pain related to effort"), chk("palp", "Pain reproducible by palpation", -1), chk("ser", "Physician initially suspected a serious condition"), chk("pr", "Chest discomfort feels like pressure")],
    compute: tally([[1, "≤ 1 low (~2.1%; NPV ~98%): elective outpatient work-up.", "ok"], [5, "≥ 2 not low (~43%): further urgent evaluation.", "danger"]]),
    reference: "Aerts M et al. J Clin Epidemiol 2017;81:120-8"
  },
  {
    id: "killip", number: 113, name: "Killip Classification for Heart Failure", purpose: "Heart failure class and mortality in ACS", kind: "score",
    keywords: ["killip", "heart failure", "acs", "myocardial infarction", "cardiogenic shock"],
    fields: [sel("cls", "Killip class", [["I: no signs of congestion", 1], ["II: S3 and/or basal rales", 2], ["III: acute pulmonary oedema", 3], ["IV: cardiogenic shock", 4]])],
    compute: classOf([["30-day mortality 2–3% (historical in-hospital < 6%).", "ok"], ["30-day mortality 5–12% (historical < 17%).", "warn"], ["30-day mortality 10–20% (historical 38%).", "danger"], ["Historical mortality 81%.", "danger"]]),
    reference: "Killip T, Kimball JT. Am J Cardiol 1967;20:457-64; Khot UN et al. JAMA 2003;290:2174-81"
  },
  {
    id: "marburg", number: 118, name: "Marburg Heart Score (MHS)", purpose: "CAD as the cause of chest pain in primary care", kind: "score",
    keywords: ["marburg", "mhs", "chest pain", "primary care", "coronary artery disease"],
    fields: [chk("age", "Female ≥ 65 or male ≥ 55"), chk("vd", "Known CAD, cerebrovascular or peripheral vascular disease"), chk("ex", "Pain worse with exercise"), chk("np", "Pain not reproducible with palpation"), chk("pt", "Patient assumes pain is cardiac")],
    compute: tally([[2, "0–2: CAD ~3%; outpatient evaluation as needed.", "ok"], [5, "≥ 3: CAD ~23%; consider urgent evaluation.", "danger"]]),
    reference: "Bösner S et al. CMAJ 2010;182:1295-300"
  },
  {
    id: "mets-ir", number: 121, name: "Metabolic Score for Insulin Resistance (METS-IR)", purpose: "Insulin resistance index and type 2 diabetes risk", kind: "calculator",
    keywords: ["mets-ir", "insulin resistance", "metabolic", "diabetes risk", "triglycerides"],
    fields: [num("glu", "Fasting glucose", "mg/dL"), num("tg", "Triglycerides", "mg/dL"), num("bmi", "BMI", "kg/m²"), num("hdl", "HDL cholesterol", "mg/dL")],
    compute: (v) => {
      const g = v.n("glu"), tg = v.n("tg"), b = v.n("bmi"), h = v.n("hdl");
      if (!ok(g, tg, b, h) || h <= 1) return null;
      const x = r(Math.log(2 * g + tg) * b / Math.log(h), 2);
      return x <= 50.39 ? { value: `METS-IR ${x}`, detail: "≤ 50.39: low risk of incident type 2 diabetes.", tone: "ok" } : { value: `METS-IR ${x}`, detail: "> 50.39: high risk; lifestyle prevention (not a diagnostic test).", tone: "warn" };
    },
    reference: "Bello-Chavolla OY et al. Eur J Endocrinol 2018;178:533-44"
  },
  {
    id: "mews", number: 123, name: "Modified Early Warning Score (MEWS) for Clinical Deterioration", purpose: "Bedside early warning of deterioration", kind: "score",
    keywords: ["mews", "early warning", "deterioration", "vital signs", "ward"],
    fields: [sel("sbp", "Systolic BP", [["≤ 70", 3], ["71–80", 2], ["81–100", 1], ["101–199", 0], ["≥ 200", 2]]), sel("hr", "Heart rate", [["< 40", 2], ["41–50", 1], ["51–100", 0], ["101–110", 1], ["111–129", 2], ["≥ 130", 3]]), sel("rr", "Respiratory rate", [["< 9", 2], ["9–14", 0], ["15–20", 1], ["21–29", 2], ["≥ 30", 3]]), sel("t", "Temperature", [["< 35 °C", 2], ["35.0–38.4 °C", 0], ["≥ 38.5 °C", 2]]), sel("avpu", "AVPU", [["Alert", 0], ["Voice", 1], ["Pain", 2], ["Unresponsive", 3]])],
    compute: points([[4, "< 5: continue routine observations (confirm local thresholds).", "ok"], [14, "≥ 5: increased risk of death or ICU/HDU admission; urgent medical review.", "danger"]]),
    reference: "Subbe CP et al. QJM 2001;94:521-6"
  },
  {
    id: "modified-sgarbossa", number: 124, name: "Modified Sgarbossa's Criteria for MI in Left Bundle Branch Block", purpose: "Acute coronary occlusion in LBBB or paced rhythm", kind: "score",
    keywords: ["modified sgarbossa", "smith", "sgarbossa", "lbbb", "paced", "stemi", "occlusion mi"],
    fields: [chk("ce", "Concordant ST elevation ≥ 1 mm in any lead with a positive QRS"), chk("cd", "Concordant ST depression ≥ 1 mm in any of V1–V3"), chk("dis", "Excessively discordant STE: ≥ 1 mm and ST/S ratio ≤ −0.25 in any lead")],
    compute: (v) => v.total() > 0 ? { value: "Positive", detail: "Acute coronary occlusion MI likely (sensitivity ~80%, specificity ~99%): reperfusion pathway.", tone: "danger" } : { value: "Negative", detail: "Does not exclude MI: serial ECGs, troponin, echo.", tone: "warn" },
    reference: "Smith SW et al. Ann Emerg Med 2012;60:766-76; Meyers HP et al. Am Heart J 2015;170:1255-64"
  },
  {
    id: "nrpe", number: 126, name: "Natriuretic Response Prediction Equation (NRPE)", purpose: "Predicted 6-hour natriuresis after IV loop diuretic", kind: "calculator",
    keywords: ["nrpe", "natriuresis", "diuretic", "urine sodium", "heart failure", "diuretic resistance"],
    fields: [num("gfr", "eGFR", "mL/min/1.73 m²"), num("ht", "Height", "cm"), num("wt", "Weight", "kg"), num("scr", "Serum creatinine", "µmol/L"), num("ucr", "Urine creatinine", "µmol/L"), num("una", "Urine sodium", "mmol/L")],
    compute: (v) => {
      const g = v.n("gfr"), ht = v.n("ht"), wt = v.n("wt"), sc = v.n("scr"), uc = v.n("ucr"), un = v.n("una");
      if (!ok(g, ht, wt, sc, uc, un)) return null;
      const uo = g * (0.007184 * Math.pow(ht, 0.725) * Math.pow(wt, 0.425) / 1.73) * (sc / uc) * 60 * 3.25, na = r(uo * un / 1000, 0);
      const d = `Predicted urine output ${Math.round(uo)} mL.`;
      return na <= 50 ? { value: `${na} mmol Na`, detail: `≤ 50 mmol: poor response; escalate (double loop dose, add thiazide/acetazolamide). ${d}`, tone: "danger" } : na <= 100 ? { value: `${na} mmol Na`, detail: `> 50 to ≤ 100 mmol: suboptimal; optimise dose/frequency. ${d}`, tone: "warn" } : { value: `${na} mmol Na`, detail: `> 100 mmol: excellent; continue. ${d}`, tone: "ok" };
    },
    reference: "Testani JM et al. Circ Heart Fail 2016;9:e002370"
  },
  {
    id: "nyha", number: 127, name: "New York Heart Association (NYHA) Functional Classification for Heart Failure", purpose: "Symptom class of heart failure", kind: "score",
    keywords: ["nyha", "new york heart association", "heart failure", "functional class"],
    fields: [sel("cls", "NYHA class", [["I: no limitation of ordinary activity", 1], ["II: slight limitation; ordinary activity causes symptoms", 2], ["III: marked limitation; less than ordinary activity causes symptoms", 3], ["IV: symptoms at rest", 4]])],
    compute: classOf([["No limitation of physical activity.", "ok"], ["Slight limitation; comfortable at rest.", "warn"], ["Marked limitation; comfortable at rest.", "danger"], ["Symptoms at rest; any activity increases discomfort.", "danger"]]),
    reference: "Criteria Committee of the NYHA, 1964 (9th ed. 1994)"
  },
  {
    id: "orbit", number: 131, name: "ORBIT Bleeding Risk Score for Atrial Fibrillation", purpose: "Major bleeding risk on anticoagulation in AF", kind: "score",
    keywords: ["orbit", "bleeding", "atrial fibrillation", "anticoagulation"],
    fields: [chk("hb", "Low Hb/Hct (Hb < 13 or Hct < 40% men; Hb < 12 or Hct < 36% women)", 2), chk("age", "Age > 74"), chk("bl", "Bleeding history", 2), chk("gfr", "eGFR < 60 mL/min/1.73 m²"), chk("ap", "Antiplatelet treatment")],
    compute: tally([[2, "0–2 low: 2.4 major bleeds per 100 patient-years.", "ok"], [3, "3 medium: 4.7 per 100 patient-years.", "warn"], [7, "4–7 high: 8.1 per 100 patient-years.", "danger"]]),
    reference: "O'Brien EC et al. Eur Heart J 2015;36:3258-64"
  },
  {
    id: "ottawa-hf", number: 132, name: "Ottawa Heart Failure Risk Scale (OHFRS)", purpose: "Serious adverse events in ED heart failure", kind: "score",
    keywords: ["ottawa", "ohfrs", "heart failure", "emergency department", "admission"],
    fields: [chk("st", "Stroke or TIA"), chk("int", "Intubation for respiratory distress (ever)", 2), chk("hr", "Heart rate ≥ 110 on arrival", 2), chk("sat", "SaO₂ < 90% on arrival"), chk("walk", "HR ≥ 110 during 3-minute walk, or too ill to walk"), chk("ecg", "New ischaemic ECG changes", 2), chk("urea", "Urea ≥ 12 mmol/L (BUN ≥ 33 mg/dL)"), chk("co2", "Serum CO₂ ≥ 35 mmol/L", 2), chk("trop", "Troponin elevated to MI level", 2), chk("bnp", "NT-proBNP ≥ 5000 ng/L (optional)")],
    compute: (v) => {
      const s = v.total(), risk = ["2.8", "5.1", "9.2", "15.9", "26.1", "39.8", "55.3", "69.8", "81.2", "89.0"];
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `Serious adverse event risk ${risk[Math.min(s, 9)]}%${s > 9 ? " or more" : ""}. Admission threshold typically > 1 or > 2.`, tone: s === 0 ? "ok" : s <= 2 ? "warn" : "danger" };
    },
    reference: "Stiell IG et al. Acad Emerg Med 2013;20:17-26; CMAJ 2017;189:E1218"
  },
  {
    id: "pcp-hf", number: 136, name: "Pooled Cohort Equations to Prevent Heart Failure (PCP-HF) Risk Score", purpose: "10-year incident heart failure risk, age 30–79", kind: "calculator",
    keywords: ["pcp-hf", "pooled cohort", "heart failure", "10-year risk", "prevention"],
    fields: [sel("grp", "Sex and race", [["White male", 0], ["White female", 1], ["Black male", 2], ["Black female", 3]]), num("age", "Age (30–79)", "years"), chk("smk", "Current smoker", 0), num("bmi", "BMI", "kg/m²"), num("sbp", "Systolic BP", "mmHg"), chk("bpt", "On antihypertensive treatment", 0), num("glu", "Fasting glucose", "mg/dL"), chk("dmt", "On diabetes medication", 0), num("tc", "Total cholesterol", "mg/dL"), num("hdl", "HDL cholesterol", "mg/dL"), num("qrs", "QRS duration", "ms")],
    compute: (v) => {
      const age = v.n("age"), bmi = v.n("bmi"), sbp = v.n("sbp"), glu = v.n("glu"), tc = v.n("tc"), hdl = v.n("hdl"), qrs = v.n("qrs");
      if (!v.allSelected() || !ok(age, bmi, sbp, glu, tc, hdl, qrs)) return null;
      const g = v.s("grp"), c = (...x: number[]) => x[g], sm = +v.c("smk"), la = Math.log(age), lb = Math.log(bmi), ls = Math.log(sbp), lg2 = Math.log(glu), bt = v.c("bpt"), dt = v.c("dmt");
      const x = c(41.94, 20.55, 2.88, 51.75) * la + c(-0.88, 0, 0, 0) * la * la + c(0.74, 11.02, 1.66, 0.76) * sm + c(37.2, 1.33, 1.16, 21.24) * lb
        + (bt ? c(1.03, 12.95, 2.31, 29.0) : c(0.91, 11.86, 2.17, 28.18)) * ls + (dt ? c(0.9, 1.04, 0.64, 0.97) : c(0.78, 0.91, 0.58, 0.8)) * lg2
        + c(0.49, 0, 0, 0.32) * Math.log(tc) + c(-0.44, -0.07, -0.81, 0) * Math.log(hdl) + c(0.63, 1.06, 0.73, 1.27) * Math.log(qrs)
        + c(-8.83, 0, 0, -5.0) * la * lb + (bt ? c(0, -2.96, 0, -6.59) : c(0, -2.73, 0, -6.42)) * la * ls + c(0, -2.5, -0.25, 0) * la * sm;
      const p = (1 - Math.pow(c(0.98752, 0.99348, 0.98295, 0.9926), Math.exp(x - c(171.5, 99.73, 28.73, 233.9)))) * 100;
      return { value: pct(p), detail: "10-year incident heart failure risk; higher risk: optimise BP, glucose and weight, consider SGLT2i where indicated.", tone: p < 5 ? "ok" : p < 10 ? "warn" : "danger" };
    },
    reference: "Khan SS et al. J Am Coll Cardiol 2019;73:2388-97"
  },
  {
    id: "reynolds", number: 144, name: "Reynolds Risk Score for Cardiovascular Risk in Women", purpose: "10-year cardiovascular risk including hsCRP and family history", kind: "calculator",
    keywords: ["reynolds", "cardiovascular risk", "hscrp", "crp", "10-year risk", "women"],
    fields: [sex, num("age", "Age", "years"), num("sbp", "Systolic BP", "mmHg"), num("crp", "hsCRP", "mg/L"), num("tc", "Total cholesterol", "mg/dL"), num("hdl", "HDL cholesterol", "mg/dL"), num("a1c", "HbA1c (women with diabetes only; else leave blank)", "%"), chk("smk", "Current smoker", 0), chk("fh", "Parent with MI before 60", 0)],
    compute: (v) => {
      const age = v.n("age"), sbp = v.n("sbp"), crp = v.n("crp"), tc = v.n("tc"), hdl = v.n("hdl"), a1c = Number.isFinite(v.n("a1c")) ? v.n("a1c") : 0;
      if (!v.allSelected() || !ok(age, sbp, crp, tc, hdl)) return null;
      const sm = +v.c("smk"), fh = +v.c("fh");
      const p = v.s("sex") === 1
        ? 1 - Math.pow(0.899, Math.exp(4.385 * Math.log(age) + 2.607 * Math.log(sbp) + 0.102 * Math.log(crp) + 0.963 * Math.log(tc) - 0.772 * Math.log(hdl) + 0.405 * sm + 0.541 * fh - 33.097))
        : 1 - Math.pow(0.98634, Math.exp(0.0799 * age + 3.137 * Math.log(sbp) + 0.18 * Math.log(crp) + 1.382 * Math.log(tc) - 1.172 * Math.log(hdl) + 0.134 * a1c + 0.818 * sm + 0.438 * fh - 22.325));
      const x = p * 100;
      return x < 5 ? { value: pct(x), detail: "< 5% low risk.", tone: "ok" } : x < 10 ? { value: pct(x), detail: "5 to < 10% low-moderate risk.", tone: "ok" } : x < 20 ? { value: pct(x), detail: "10 to < 20% moderate-high risk.", tone: "warn" } : { value: pct(x), detail: "≥ 20% high risk.", tone: "danger" };
    },
    reference: "Ridker PM et al. JAMA 2007;297:611-9; Circulation 2008;118:2243-51"
  },
  {
    id: "sampson-ldl", number: 150, name: "Sampson Equation for Low-Density Lipoprotein Cholesterol (LDL-C)", purpose: "Calculated LDL-C valid up to TG 800 mg/dL", kind: "calculator",
    keywords: ["sampson", "nih equation", "ldl", "ldl-c", "cholesterol", "triglycerides"],
    fields: [num("tc", "Total cholesterol", "mg/dL"), num("hdl", "HDL cholesterol", "mg/dL"), num("tg", "Triglycerides", "mg/dL")],
    compute: (v) => {
      const tc = v.n("tc"), hdl = v.n("hdl"), tg = v.n("tg");
      if (!ok(tc, hdl, tg)) return null;
      if (tg > 800) return { value: "Not reportable", detail: "TG > 800 mg/dL: measure LDL directly.", tone: "warn" };
      const nh = tc - hdl, x = tc / 0.948 - hdl / 0.971 - (tg / 8.56 + tg * nh / 2140 - tg * tg / 16100) - 9.44, mod = nh - tg / 8.37 - tg * nh / 2640 + tg * tg / 17400;
      const b = ldlBand(x);
      return { ...b, detail: `${b.detail} Modified Sampson (2025): ${r(mod, 0)} mg/dL.` };
    },
    reference: "Sampson M et al. JAMA Cardiol 2020;5:540-8; Clin Chem 2025"
  },
  {
    id: "sgarbossa", number: 156, name: "Sgarbossa's Criteria for MI in Left Bundle Branch Block", purpose: "Acute MI in the presence of LBBB", kind: "score",
    keywords: ["sgarbossa", "lbbb", "left bundle branch block", "stemi", "mi"],
    fields: [chk("ce", "Concordant ST elevation ≥ 1 mm in leads with positive QRS", 5), chk("cd", "Concordant ST depression ≥ 1 mm in V1, V2 or V3", 3), chk("dis", "Excessively discordant ST elevation ≥ 5 mm in leads with negative QRS", 2)],
    compute: tally([[2, "< 3: does not rule out MI (low sensitivity); use the Modified Sgarbossa (Smith) criteria.", "warn"], [10, "≥ 3: specific for acute MI (~90–98%); reperfusion pathway.", "danger"]]),
    reference: "Sgarbossa EB et al. N Engl J Med 1996;334:481-7"
  },
  {
    id: "shanghai", number: 157, name: "Shanghai Score", purpose: "Diagnostic probability of Brugada syndrome", kind: "score",
    keywords: ["shanghai", "brugada syndrome", "brs", "type 1 pattern", "sudden death"],
    fields: [sel("ecg", "ECG (one must apply)", [["Spontaneous type 1 Brugada pattern", 3.5], ["Fever-induced type 1 pattern", 3], ["Type 2/3 pattern converting with drug challenge", 2]]), sel("hx", "Clinical history", [["None", 0], ["Unexplained cardiac arrest or documented VF/polymorphic VT", 3], ["Nocturnal agonal respirations", 2], ["Suspected arrhythmic syncope", 2], ["Syncope of unclear mechanism", 1], ["AF/flutter < 30 y without alternative cause", 0.5]]), sel("fh", "Family history", [["None", 0], ["1st/2nd-degree relative with definite BrS", 2], ["Suspicious SCD in 1st/2nd-degree relative", 1], ["Unexplained SCD < 45 y with negative autopsy", 0.5]]), sel("gen", "Genetic test", [["None", 0], ["Probable pathogenic BrS mutation", 0.5]])],
    compute: points([[1.5, "< 2: non-diagnostic.", "ok"], [3, "2–3: possible Brugada syndrome.", "warn"], [12, "≥ 3.5: probable/definite Brugada syndrome.", "danger"]]),
    reference: "Antzelevitch C et al. Heart Rhythm 2016;13:e295-e324"
  },
  {
    id: "subtle-anterior-stemi", number: 161, name: "Subtle Anterior STEMI Calculator (4-Variable)", purpose: "LAD occlusion versus benign early repolarisation", kind: "calculator",
    keywords: ["subtle anterior stemi", "lad occlusion", "early repolarization", "benign early repolarisation", "stemi"],
    fields: [num("qtc", "QTc (Bazett)", "ms"), num("qrs", "QRS amplitude in V2", "mm"), num("rv4", "R-wave amplitude in V4", "mm"), num("ste", "ST elevation 60 ms after J point in V3", "mm")],
    compute: (v) => {
      const q = v.n("qtc"), a = v.n("qrs"), b = v.n("rv4"), s = v.n("ste");
      if (!ok(q) || !fin(a, b, s)) return null;
      const x = r(0.052 * q - 0.151 * a - 0.268 * b + 1.062 * s, 2);
      return x >= 18.2 ? { value: `${x}`, detail: "≥ 18.2: likely LAD occlusion (sensitivity 83%, specificity 88%).", tone: "danger" } : { value: `${x}`, detail: "< 18.2: likely benign early repolarisation.", tone: "ok" };
    },
    reference: "Driver BE et al. J Electrocardiol 2017;50:561-9"
  },
  {
    id: "score2-diabetes", number: 162, name: "Systematic Coronary Risk Evaluation 2-Diabetes (SCORE2-Diabetes)", purpose: "10-year CVD risk in type 2 diabetes, age 40–69 (ESC)", kind: "calculator",
    keywords: ["score2-diabetes", "score2", "diabetes", "esc", "cardiovascular risk"],
    fields: [sex, num("age", "Age (40–69)", "years"), chk("smk", "Current smoker", 0), num("sbp", "Systolic BP", "mmHg"), num("dx", "Age at diabetes diagnosis", "years"), num("tc", "Total cholesterol", "mmol/L"), num("hdl", "HDL cholesterol", "mmol/L"), num("a1c", "HbA1c", "mmol/mol"), num("gfr", "eGFR", "mL/min/1.73 m²"), REGION],
    compute: (v) => {
      const age = v.n("age"), sbp = v.n("sbp"), dx = v.n("dx"), tc = v.n("tc"), hdl = v.n("hdl"), a1c = v.n("a1c"), gfr = v.n("gfr");
      if (!v.allSelected() || !ok(age, sbp, dx, tc, hdl, a1c, gfr)) return null;
      const m = v.s("sex"), sm = +v.c("smk"), ca = (age - 60) / 5, cs = (sbp - 120) / 20, ct = tc - 6, ch = (hdl - 1.3) / 0.5, cd = (dx - 50) / 5, cg = (a1c - 31) / 9.34, ce = (Math.log(gfr) - 4.5) / 0.15;
      const b = m ? [0.5368, 0.4774, 0.1322, 0.6457, 0.1102, -0.1087, -0.0672, -0.0268, -0.0983, -0.0181, 0.0095, -0.0998, 0.0955, -0.0591, 0.0058, -0.0134, 0.0115]
        : [0.6624, 0.6139, 0.1421, 0.8096, 0.1127, -0.1568, -0.1122, -0.0167, -0.1272, -0.02, 0.0186, -0.118, 0.1173, -0.064, 0.0062, -0.0196, 0.0169];
      const t = [ca, sm, cs, 1, ct, ch, sm * ca, cs * ca, ca, ct * ca, ch * ca, cd, cg, ce, ce * ce, cg * ca, ce * ca];
      const x = b.reduce((acc, bi, i) => acc + bi * t[i], 0);
      const risk = calib(1 - Math.pow(m ? 0.9605 : 0.9776, Math.exp(x)), S2_SCALE[m][v.s("reg")]);
      return risk < 5 ? { value: pct(risk), detail: "< 5% low risk.", tone: "ok" } : risk < 10 ? { value: pct(risk), detail: "5 to < 10% moderate risk.", tone: "warn" } : risk < 20 ? { value: pct(risk), detail: "10 to < 20% high risk.", tone: "danger" } : { value: pct(risk), detail: "≥ 20% very high risk.", tone: "danger" };
    },
    reference: "SCORE2-Diabetes Working Group. Eur Heart J 2023;44:2544-56"
  },
  {
    id: "score2-op", number: 163, name: "Systematic Coronary Risk Evaluation 2-Older Persons (SCORE2-OP)", purpose: "10-year CVD risk age ≥ 70 without CVD (ESC)", kind: "calculator",
    keywords: ["score2-op", "score2", "older persons", "elderly", "esc", "cardiovascular risk"],
    fields: [sex, num("age", "Age (≥ 70)", "years"), chk("dm", "Diabetes", 0), chk("smk", "Current smoker", 0), num("sbp", "Systolic BP", "mmHg"), num("tc", "Total cholesterol", "mmol/L"), num("hdl", "HDL cholesterol", "mmol/L"), REGION],
    compute: (v) => {
      const age = v.n("age"), sbp = v.n("sbp"), tc = v.n("tc"), hdl = v.n("hdl");
      if (!v.allSelected() || !ok(age, sbp, tc, hdl)) return null;
      const m = v.s("sex"), dm = +v.c("dm"), sm = +v.c("smk"), ca = age - 73, cs = sbp - 150, ct = tc - 6, ch = hdl - 1.4;
      const b = m ? [0.0634, 0.4245, 0.3524, 0.0094, 0.085, -0.3564, -0.0174, -0.0247, -0.0005, 0.0073, 0.0091] : [0.0789, 0.601, 0.4921, 0.0102, 0.0605, -0.304, -0.0107, -0.0255, -0.0004, -0.0009, 0.0154];
      const t = [ca, dm, sm, cs, ct, ch, dm * ca, sm * ca, cs * ca, ct * ca, ch * ca];
      const x = b.reduce((acc, bi, i) => acc + bi * t[i], 0);
      const sc: [number, number][] = m ? [[-0.34, 1.19], [0.01, 1.25], [0.08, 1.15], [0.05, 0.7]] : [[-0.52, 1.01], [-0.1, 1.1], [0.38, 1.09], [0.38, 0.69]];
      const risk = calib(1 - Math.pow(m ? 0.7576 : 0.8082, Math.exp(x - (m ? 0.0929 : 0.229))), sc[v.s("reg")]);
      return risk < 7.5 ? { value: pct(risk), detail: "< 7.5% low-to-moderate risk.", tone: "ok" } : risk < 15 ? { value: pct(risk), detail: "7.5 to < 15% high risk.", tone: "warn" } : { value: pct(risk), detail: "≥ 15% very high risk.", tone: "danger" };
    },
    reference: "SCORE2-OP working group. Eur Heart J 2021;42:2455-67"
  },
  {
    id: "timi-stemi", number: 167, name: "TIMI Risk Score for STEMI", purpose: "30-day mortality in STEMI", kind: "score",
    keywords: ["timi", "stemi", "mortality", "myocardial infarction", "acs"],
    fields: [sel("age", "Age", [["< 65", 0], ["65–74", 2], ["≥ 75", 3]]), chk("hx", "Diabetes, hypertension or angina"), chk("sbp", "SBP < 100 mmHg", 3), chk("hr", "Heart rate > 100", 2), chk("kil", "Killip class II–IV", 2), chk("wt", "Weight < 67 kg"), chk("ant", "Anterior STE or LBBB"), chk("time", "Time to treatment > 4 h")],
    compute: (v) => {
      if (!v.allSelected()) return null;
      const s = v.total(), m = ["0.8", "1.6", "2.2", "4.4", "7.3", "12.4", "16.1", "23.4", "26.8"];
      return { value: `${s} ${s === 1 ? "point" : "points"}`, detail: `30-day mortality ${s > 8 ? "35.9" : m[s]}%.`, tone: s <= 2 ? "ok" : s <= 4 ? "warn" : "danger" };
    },
    reference: "Morrow DA et al. Circulation 2000;102:2031-7"
  },
  {
    id: "timi-nstemi", number: 168, name: "TIMI Risk Score for UA/NSTEMI", purpose: "14-day adverse events in UA/NSTEMI", kind: "score",
    keywords: ["timi", "nstemi", "unstable angina", "ua", "acs"],
    fields: [chk("age", "Age ≥ 65"), chk("rf", "≥ 3 CAD risk factors (family history, hypertension, hypercholesterolaemia, diabetes, smoker)"), chk("cad", "Known CAD (stenosis ≥ 50%)"), chk("asa", "Aspirin use in past 7 days"), chk("ang", "Severe angina (≥ 2 episodes in 24 h)"), chk("st", "ST deviation ≥ 0.5 mm"), chk("mk", "Positive cardiac marker")],
    compute: tally([[1, "0–1: 14-day death, MI or urgent revascularisation 4.7%.", "ok"], [2, "2: 8.3%.", "ok"], [3, "3: 13.2%; favours early invasive strategy.", "warn"], [4, "4: 19.9%; favours early invasive strategy.", "danger"], [5, "5: 26.2%; favours early invasive strategy.", "danger"], [7, "6–7: 40.9%; favours early invasive strategy.", "danger"]]),
    reference: "Antman EM et al. JAMA 2000;284:835-42"
  },
  {
    id: "vancouver-chest-pain", number: 173, name: "Vancouver Chest Pain Rule", purpose: "Early discharge of low-risk chest pain", kind: "score",
    keywords: ["vancouver", "chest pain", "early discharge", "acs"],
    fields: [chk("a1", "Step 1: abnormal initial ECG (STE, ST depression > 0.5 mm, Q waves, LVH, paced, LBBB)", 0), chk("a2", "Step 1: positive troponin at 2 h", 0), chk("a3", "Step 1: prior ACS or nitrate use", 0), chk("b", "Step 2: palpation reproduces pain", 0), chk("c1", "Step 3: age ≥ 50", 0), chk("c2", "Step 3: pain radiates to neck, jaw or left arm", 0)],
    compute: (v) => {
      const notLow = nc(v, ["a1", "a2", "a3"]) > 0 || (!v.c("b") && nc(v, ["c1", "c2"]) > 0);
      return notLow ? { value: "Not low risk", detail: "Standard chest pain pathway.", tone: "warn" } : { value: "Low risk", detail: "Early discharge (30-day ACS ~0%, sensitivity ~99%).", tone: "ok" };
    },
    reference: "Scheuermeyer FX et al. CJEM 2014;16:106-19"
  },
  {
    id: "virsta", number: 177, name: "VIRSTA Score", purpose: "Risk of infective endocarditis in S. aureus bacteraemia", kind: "score",
    keywords: ["virsta", "staphylococcus aureus", "bacteremia", "bacteraemia", "endocarditis", "echocardiography"],
    fields: [chk("emb", "Cerebral or peripheral emboli", 5), chk("men", "Meningitis", 5), chk("dev", "Permanent intracardiac device or previous IE", 4), chk("vd", "Pre-existing native valve disease", 3), chk("ivdu", "Intravenous drug use", 4), chk("pers", "Persistent bacteraemia at 48 h", 3), chk("osteo", "Vertebral osteomyelitis", 2), chk("comm", "Community or non-nosocomial healthcare-associated acquisition", 2), chk("sep", "Severe sepsis or shock"), chk("crp", "CRP > 190 mg/L")],
    compute: tally([[2, "< 3: low risk of IE (NPV ~98.8%); echo may be deferred.", "ok"], [30, "≥ 3: high risk; urgent echocardiography (TTE then TEE).", "danger"]]),
    reference: "Tubiana S et al. J Infect 2016;72:544-53"
  },
  reuse(rehab, "cockcroft-gault", "card-cockcroft-gault", 1),
  reuse(pedsCritical, "map", "card-map", 2),
  reuse(neurology, "cha2ds2-vasc", "card-cha2ds2-vasc", 4),
  reuse(toxicology, "qtc", "card-qtc", 5),
  reuse(tools, "calcium-correction", "card-calcium-correction", 6),
  reuse(pulmonology, "wells-pe", "card-wells-pe", 7),
  reuse(pharmacy, "ascvd-pce", "card-ascvd-pce", 8),
  reuse(anesthesiology, "rcri", "card-rcri", 9),
  reuse(orthopedics, "wells-dvt", "card-wells-dvt", 11),
  reuse(tools, "maintenance-fluids", "card-maintenance-fluids", 13),
  reuse(pulmonology, "perc", "card-perc", 14),
  reuse(neurology, "has-bled", "card-has-bled", 15),
  reuse(palliative, "dasi", "card-dasi", 16),
  reuse(cardiothoracic, "gupta-mica", "card-gupta-mica", 17),
  reuse(palliative, "charlson", "card-charlson", 19),
  reuse(neurology, "cha2ds2-va", "card-cha2ds2-va", 20),
  reuse(pharmacy, "ascvd-statin", "card-ascvd-statin", 24),
  reuse(pulmonology, "pesi", "card-pesi", 25),
  reuse(neurology, "ischemic-stroke-collection", "card-ischemic-stroke-collection", 27),
  reuse(cardiothoracic, "duke-iscvid", "card-duke-iscvid", 28),
  reuse(pulmonology, "4peps", "card-4peps", 29),
  reuse(neurology, "six-mwd", "card-six-mwd", 30),
  reuse(tools, "aap-hypertension", "card-aap-hypertension", 31),
  reuse(neurology, "arc-hbr", "card-arc-hbr", 32),
  reuse(pulmonology, "adhere", "card-adhere", 36),
  reuse(cardiothoracic, "thakar-arf", "card-thakar-arf", 37),
  reuse(pulmonology, "age-adjusted-d-dimer", "card-age-adjusted-d-dimer", 39),
  reuse(neurosurgery, "aub-has2", "card-aub-has2", 41),
  reuse(radiology, "ascod", "card-ascod", 42),
  reuse(neurology, "astral", "card-astral", 43),
  reuse(neurology, "atria-bleeding", "card-atria-bleeding", 44),
  reuse(neurology, "atria-stroke", "card-atria-stroke", 45),
  reuse(neurology, "boston-syncope", "card-boston-syncope", 46),
  reuse(sleep, "cage", "card-cage", 48),
  reuse(neurology, "canadian-syncope", "card-canadian-syncope", 51),
  reuse(cardiothoracic, "fick-cardiac-output", "card-fick-cardiac-output", 54),
  reuse(neurology, "chads2", "card-chads2", 59),
  reuse(neurology, "cp-sss", "card-cp-sss", 60),
  reuse(neurology, "ivt-contraindications", "card-ivt-contraindications", 62),
  reuse(neurology, "acep-asymptomatic-bp", "card-acep-asymptomatic-bp", 64),
  reuse(pulmonology, "dash-vte", "card-dash-vte", 69),
  reuse(neurology, "dapt-score", "card-dapt-score", 71),
  reuse(neurology, "egsys", "card-egsys", 74),
  reuse(cardiothoracic, "euromacs-rhf", "card-euromacs-rhf", 78),
  reuse(cardiothoracic, "euroscore-ii", "card-euroscore-ii", 79),
  reuse(obgyn, "vaco", "card-vaco-patients", 80),
  reuse(neurology, "garfield-af", "card-garfield-af", 82),
  reuse(generalSurgery, "geneva-vte-prophylaxis", "card-geneva-vte-prophylaxis", 83),
  reuse(obgyn, "geneva-revised", "card-geneva-revised", 84),
  reuse(rehab, "go-far", "card-go-far", 86),
  reuse(pulmonology, "gwtg-hf", "card-gwtg-hf", 88),
  reuse(cardiothoracic, "h2fpef", "card-h2fpef", 89),
  reuse(pulmonology, "hacor", "card-hacor", 90),
  reuse(cardiothoracic, "hestia", "card-hestia", 95),
  reuse(radiationOncology, "hfa-icos-anthracycline", "card-hfa-icos-anthracycline", 96),
  reuse(radiationOncology, "hfa-icos-raf-mek", "card-hfa-icos-raf-mek", 97),
  reuse(radiationOncology, "hfa-icos-her2", "card-hfa-icos-her2", 98),
  reuse(radiationOncology, "hfa-icos-cml", "card-hfa-icos-cml", 99),
  reuse(radiationOncology, "hfa-icos-myeloma", "card-hfa-icos-myeloma", 100),
  reuse(radiationOncology, "hfa-icos-vegf", "card-hfa-icos-vegf", 101),
  reuse(pulmonology, "impede-vte", "card-impede-vte", 104),
  reuse(pulmonology, "improve-vte", "card-improve-vte", 105),
  reuse(pulmonology, "improvedd", "card-improvedd", 106),
  reuse(cardiothoracic, "itas2010", "card-itas2010", 107),
  reuse(cardiothoracic, "isth-dic", "card-isth-dic", 110),
  reuse(neurology, "jones-arf", "card-jones-arf", 111),
  reuse(tools, "kawasaki", "card-kawasaki", 112),
  reuse(pulmonology, "lace-index", "card-lace-index", 114),
  reuse(pulmonology, "lights-criteria", "card-lights-criteria", 115),
  reuse(pharmacy, "cholesterol-management", "card-cholesterol-management", 117),
  reuse(radiology, "mehran", "card-mehran", 120),
  reuse(pulmonology, "mmrc", "card-mmrc", 122),
  reuse(neurology, "msoar", "card-msoar", 125),
  reuse(radiology, "newsom", "card-newsom", 128),
  reuse(neurology, "oesil", "card-oesil", 130),
  reuse(tools, "pews", "card-pews", 133),
  reuse(neurology, "pascal", "card-pascal", 134),
  reuse(neurology, "plan-score", "card-plan-score", 135),
  reuse(pharmacy, "cvd-primary-prevention", "card-cvd-primary-prevention", 139),
  reuse(cardiothoracic, "papi", "card-papi", 140),
  reuse(cardiothoracic, "readmits", "card-readmits", 141),
  reuse(pulmonology, "reveal-2", "card-reveal-2", 143),
  reuse(cardiothoracic, "ribscore", "card-ribscore", 145),
  reuse(pulmonology, "riete-bleeding", "card-riete-bleeding", 146),
  reuse(neurology, "rope", "card-rope", 147),
  reuse(neurology, "rose-syncope", "card-rose-syncope", 149),
  reuse(neurology, "sf-syncope", "card-sf-syncope", 151),
  reuse(cardiothoracic, "save-ecmo", "card-save-ecmo", 152),
  reuse(cardiothoracic, "scarf", "card-scarf", 154),
  reuse(pulmonology, "spesi", "card-spesi", 158),
  reuse(cardiothoracic, "stumbl", "card-stumbl", 160),
  reuse(neurology, "tnk-dosing", "card-tnk-dosing", 164),
  reuse(orthopedics, "trip-cast", "card-trip-cast", 165),
  reuse(cardiothoracic, "tisdale-qt", "card-tisdale-qt", 169),
  reuse(neurology, "tpa-dosing", "card-tpa-dosing", 170),
  reuse(tools, "urine-output", "card-urine-output", 172),
  reuse(anesthesiology, "vexus", "card-vexus", 174),
  reuse(obgyn, "vaco", "card-vaco", 175),
  reuse(radiology, "villalta", "card-villalta", 176),
  reuse(pulmonology, "vte-bleed", "card-vte-bleed", 178),
  reuse(pulmonology, "years-pe", "card-years-pe", 179)
] as Omit<Tool, "specialty">[]).sort((a, b) => a.number - b.number);

export const TOOLS: Tool[] = [
  ...tools.map((t) => ({ ...t, specialty: "Pediatrics" as const })),
  ...pedsCritical.map((t) => ({ ...t, specialty: "Pediatrics" as const })),
  ...sports.map((t) => ({ ...t, specialty: "Sports Medicine" as const })),
  ...transfusion.map((t) => ({ ...t, specialty: "Transfusion Medicine" as const })),
  ...rehab.map((t) => ({ ...t, specialty: "Rehabilitation Medicine" as const })),
  ...sleep.map((t) => ({ ...t, specialty: "Sleep Medicine" as const })),
  ...ophthalmology.map((t) => ({ ...t, specialty: "Ophthalmology" as const })),
  ...urology.map((t) => ({ ...t, specialty: "Urology" as const })),
  ...radiology.map((t) => ({ ...t, specialty: "Radiology" as const })),
  ...palliative.map((t) => ({ ...t, specialty: "Palliative Care" as const })),
  ...allergy.map((t) => ({ ...t, specialty: "Allergy and Immunology" as const })),
  ...obgyn.map((t) => ({ ...t, specialty: "Obstetrics and Gynecology" as const })),
  ...toxicology.map((t) => ({ ...t, specialty: "Toxicology" as const })),
  ...neurology.map((t) => ({ ...t, specialty: "Neurology" as const })),
  ...anesthesiology.map((t) => ({ ...t, specialty: "Anesthesiology" as const })),
  ...neurosurgery.map((t) => ({ ...t, specialty: "Neurosurgery" as const })),
  ...orthopedics.map((t) => ({ ...t, specialty: "Orthopedics" as const })),
  ...cardiothoracic.map((t) => ({ ...t, specialty: "Cardiothoracic Surgery" as const })),
  ...radiationOncology.map((t) => ({ ...t, specialty: "Radiation Oncology" as const })),
  ...podiatry.map((t) => ({ ...t, specialty: "Podiatry" as const })),
  ...otolaryngology.map((t) => ({ ...t, specialty: "Otolaryngology" as const })),
  ...plasticSurgery.map((t) => ({ ...t, specialty: "Plastic Surgery" as const })),
  ...neonatalCritical.map((t) => ({ ...t, specialty: "Neonatal Critical Care" as const })),
  ...omfs.map((t) => ({ ...t, specialty: "Oral and Maxillofacial Surgery" as const })),
  ...dermatology.map((t) => ({ ...t, specialty: "Dermatology" as const })),
  ...pathology.map((t) => ({ ...t, specialty: "Pathology" as const })),
  ...pharmacy.map((t) => ({ ...t, specialty: "Pharmacy" as const })),
  ...psychiatry.map((t) => ({ ...t, specialty: "Psychiatry" as const })),
  ...pulmonology.map((t) => ({ ...t, specialty: "Pulmonology" as const })),
  ...generalSurgery.map((t) => ({ ...t, specialty: "General Surgery" as const })),
  ...cardiology.map((t) => ({ ...t, specialty: "Cardiology" as const }))
];

export const SPECIALTIES: { id: string; name: Specialty; placeholder: string }[] = [
  { id: "pediatrics", name: "Pediatrics", placeholder: "e.g. jaundice" },
  { id: "sports-medicine", name: "Sports Medicine", placeholder: "e.g. neck pain" },
  { id: "transfusion-medicine", name: "Transfusion Medicine", placeholder: "e.g. platelets" },
  { id: "rehabilitation-medicine", name: "Rehabilitation Medicine", placeholder: "e.g. balance" },
  { id: "sleep-medicine", name: "Sleep Medicine", placeholder: "e.g. sleepiness" },
  { id: "ophthalmology", name: "Ophthalmology", placeholder: "e.g. colour vision" },
  { id: "urology", name: "Urology", placeholder: "e.g. prostate" },
  { id: "radiology", name: "Radiology", placeholder: "e.g. head CT" },
  { id: "palliative-care", name: "Palliative Care", placeholder: "e.g. pain" },
  { id: "allergy-immunology", name: "Allergy and Immunology", placeholder: "e.g. penicillin" },
  { id: "obstetrics-gynecology", name: "Obstetrics and Gynecology", placeholder: "e.g. due date" },
  { id: "toxicology", name: "Toxicology", placeholder: "e.g. overdose" },
  { id: "neurology", name: "Neurology", placeholder: "e.g. stroke" },
  { id: "anesthesiology", name: "Anesthesiology", placeholder: "e.g. airway" },
  { id: "neurosurgery", name: "Neurosurgery", placeholder: "e.g. head injury" },
  { id: "orthopedics", name: "Orthopedics", placeholder: "e.g. fracture" },
  { id: "cardiothoracic", name: "Cardiothoracic Surgery", placeholder: "e.g. cardiac surgery" },
  { id: "radiation-oncology", name: "Radiation Oncology", placeholder: "e.g. radiotherapy" },
  { id: "podiatry", name: "Podiatry", placeholder: "e.g. diabetic foot" },
  { id: "otolaryngology", name: "Otolaryngology", placeholder: "e.g. sore throat" },
  { id: "plastic-surgery", name: "Plastic Surgery", placeholder: "e.g. burns" },
  { id: "neonatal-critical-care", name: "Neonatal Critical Care", placeholder: "e.g. febrile infant" },
  { id: "oral-maxillofacial-surgery", name: "Oral and Maxillofacial Surgery", placeholder: "e.g. facial trauma" },
  { id: "dermatology", name: "Dermatology", placeholder: "e.g. psoriasis" },
  { id: "pathology", name: "Pathology", placeholder: "e.g. myelofibrosis" },
  { id: "pharmacy", name: "Pharmacy", placeholder: "e.g. renal dosing" },
  { id: "psychiatry", name: "Psychiatry", placeholder: "e.g. depression" },
  { id: "pulmonology", name: "Pulmonology", placeholder: "e.g. pulmonary embolism" },
  { id: "general-surgery", name: "General Surgery", placeholder: "e.g. appendicitis" },
  { id: "cardiology", name: "Cardiology", placeholder: "e.g. chest pain" }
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
  "sleep-medicine": "sleep medicine sleepiness insomnia",
  ophthalmology: "ophthalmology ophthalmic eye eyes vision ocular optometry retina",
  urology: "urology urologic urological kidney renal prostate bladder stone urine",
  radiology: "radiology radiological imaging ct mri x-ray xray scan radiotherapy",
  "palliative-care": "palliative care hospice end of life supportive symptom pain frailty",
  "allergy-immunology": "allergy immunology allergic immune immunological drug allergy anaphylaxis asthma lupus mastocytosis",
  "obstetrics-gynecology": "obstetrics gynecology gynaecology obgyn ob-gyn ob gyn obstetric pregnancy pregnant labour labor cervix ovarian",
  toxicology: "toxicology toxic tox poisoning poison overdose antidote withdrawal alcohol opioid",
  neurology: "neurology neuro brain stroke seizure epilepsy headache dementia ms parkinson coma nerve",
  anesthesiology: "anesthesiology anaesthesiology anesthesia anaesthesia preoperative perioperative airway sedation pain surgery",
  neurosurgery: "neurosurgery neurosurgical brain spine head injury tbi haemorrhage hemorrhage aneurysm tumour tumor",
  orthopedics: "orthopedics orthopaedics ortho bone fracture joint spine arthritis rheumatology osteoporosis",
  cardiothoracic: "cardiothoracic surgery cts cardiac thoracic heart lung chest ecmo cabg valve rib",
  "radiation-oncology": "radiation oncology radiotherapy rt oncology cancer tumour tumor chemotherapy sbrt myeloma lymphoma",
  podiatry: "podiatry foot feet diabetic foot ulcer wound necrotizing fasciitis",
  otolaryngology: "otolaryngology ent ear nose throat head and neck tonsil pharyngitis strep larynx",
  "plastic-surgery": "plastic surgery reconstructive burns burn tbsa pressure ulcer pressure injury braden flap",
  "neonatal-critical-care": "neonatal critical care nicu neonate newborn febrile infant sepsis apgar bilirubin abstinence airway",
  "oral-maxillofacial-surgery": "oral and maxillofacial surgery omfs maxillofacial facial trauma jaw dental tooth extraction head and neck",
  dermatology: "dermatology skin rash psoriasis eczema urticaria mastocytosis melanoma cellulitis drug reaction",
  pathology: "pathology histology biopsy myelofibrosis lymphoma mastocytosis leukemia gleason",
  pharmacy: "pharmacy pharmacist drug dosing renal dosing medication conversion",
  psychiatry: "psychiatry psychiatric mental health depression anxiety addiction suicide",
  pulmonology: "pulmonology pulmonary pulmonologist lung chest respiratory",
  "general-surgery": "general surgery surgeon surgical abdomen abdominal appendicitis pancreatitis cholecystitis hernia trauma",
  cardiology: "cardiology cardiologist cardiac heart coronary arrhythmia atrial fibrillation heart failure"
};
/** Subsections whose name or aliases contain every typed word (prefix match). */
export function searchSpecialties(query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return SPECIALTIES.filter((s) => { const hay = `${s.name.toLowerCase()} ${ALIASES[s.id] ?? ""}`.split(/\s+/); return words.every((w) => hay.some((h) => h.startsWith(w))); });
}
