/** Pure formulas used by the calculators. Units are noted per function. */

export const round = (value: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};

/** BMI in kg/m² from kg and cm. */
export const bmi = (weightKg: number, heightCm: number) => weightKg / (heightCm / 100) ** 2;

/** Mosteller BSA in m² from kg and cm. */
export const bsaMosteller = (weightKg: number, heightCm: number) => Math.sqrt((heightCm * weightKg) / 3600);

/** Holliday-Segar maintenance fluids. */
export function maintenanceFluids(weightKg: number) {
  const perHour = weightKg <= 10 ? weightKg * 4 : weightKg <= 20 ? 40 + (weightKg - 10) * 2 : 60 + (weightKg - 20);
  const perDay = weightKg <= 10 ? weightKg * 100 : weightKg <= 20 ? 1000 + (weightKg - 10) * 50 : 1500 + (weightKg - 20) * 20;
  return { perHour, perDay };
}

/** Albumin-corrected calcium, mg/dL and g/dL. */
export const correctedCalcium = (calcium: number, albumin: number, normalAlbumin = 4) => calcium + 0.8 * (normalAlbumin - albumin);

/** Sodium corrected for glucose (mg/dL): Katz 1.6 and Hillier 2.4 per 100 mg/dL. */
export const correctedSodium = (sodium: number, glucose: number, factor: 1.6 | 2.4 = 2.4) => (glucose <= 100 ? sodium : sodium + (factor * (glucose - 100)) / 100);

/** Devine ideal body weight (kg) from height (cm). */
export function idealBodyWeight(heightCm: number, male: boolean) {
  const inches = heightCm / 2.54;
  return (male ? 50 : 45.5) + 2.3 * (inches - 60);
}

export const adjustedBodyWeight = (ideal: number, actual: number) => ideal + 0.4 * (actual - ideal);

/** Estimated average glucose (mg/dL) from HbA1c (%). */
export const estimatedAverageGlucose = (a1c: number) => 28.7 * a1c - 46.7;

/** Bedside Schwartz (2009), mL/min/1.73m², height cm, creatinine mg/dL. */
export const bedsideSchwartz = (heightCm: number, creatinine: number) => (0.413 * heightCm) / creatinine;

/** CKiD U25 creatinine eGFR (Pierce 2021). Age years, height cm, creatinine mg/dL. */
export function ckidU25(ageYears: number, male: boolean, heightCm: number, creatinine: number) {
  let k: number;
  if (male) k = ageYears < 12 ? 39.0 * 1.008 ** (ageYears - 12) : ageYears < 18 ? 39.0 * 1.045 ** (ageYears - 12) : 50.8;
  else k = ageYears < 12 ? 36.1 * 1.008 ** (ageYears - 12) : ageYears < 18 ? 36.1 * 1.023 ** (ageYears - 12) : 41.4;
  return (k * (heightCm / 100)) / creatinine;
}

/** Harris-Benedict basal energy expenditure, kcal/day. */
export function basalEnergyExpenditure(male: boolean, weightKg: number, heightCm: number, ageYears: number) {
  return male ? 66.5 + 13.75 * weightKg + 5.003 * heightCm - 6.755 * ageYears : 655.1 + 9.563 * weightKg + 1.85 * heightCm - 4.676 * ageYears;
}

/** Adrogué-Madias: change in serum Na (mEq/L) per 1 L of infusate. */
export const sodiumChangePerLiter = (serumNa: number, infusateNa: number, weightKg: number, tbwFraction: number, infusateK = 0) =>
  (infusateNa + infusateK - serumNa) / (weightKg * tbwFraction + 1);

/** Rumack-Matthew 150 treatment line (µg/mL) at hours 4–24 after ingestion. */
export const acetaminophenTreatmentLine = (hours: number) => 150 * 2 ** (-(hours - 4) / 4);

/** 21-hour IV NAC regimen, weight capped at 100 kg. */
export function nacDoses(weightKg: number) {
  const w = Math.min(weightKg, 100);
  return { load: 150 * w, second: 50 * w, third: 100 * w };
}

/** Oxygenation index: FiO2 (%) × mean airway pressure (cmH2O) / PaO2 (mmHg). */
export const oxygenationIndex = (fio2Percent: number, map: number, pao2: number) => (fio2Percent * map) / pao2;

/** PELD (original), bilirubin mg/dL, albumin g/dL. */
export function peld(bilirubin: number, albumin: number, inr: number, underOne: boolean, growthFailure: boolean) {
  const floor = (x: number) => Math.max(x, 1);
  return 10 * (0.48 * Math.log(floor(bilirubin)) - 0.687 * Math.log(floor(albumin)) + 1.857 * Math.log(floor(inr)) + (underOne ? 0.436 : 0) + (growthFailure ? 0.667 : 0));
}

/** NEDOCS overcrowding score, capped 0–200. */
export function nedocs(input: { edPatients: number; edBeds: number; edAdmits: number; hospitalBeds: number; ventilators: number; longestAdmitHours: number; lastBedHours: number }) {
  const raw = -20 + 85.8 * (input.edPatients / input.edBeds) + 600 * (input.edAdmits / input.hospitalBeds) + 13.4 * input.ventilators + 0.93 * input.longestAdmitHours + 5.64 * input.lastBedHours;
  return Math.min(200, Math.max(0, raw));
}

/** ETT internal diameter (mm) for children ≥1 year. */
export function ettSize(ageYears: number) {
  const uncuffed = roundHalf(ageYears / 4 + 4);
  const cuffed = roundHalf(ageYears / 4 + 3.5);
  return { uncuffed, cuffed, depthUncuffed: uncuffed * 3, depthCuffed: cuffed * 3 };
}

/** Steroid equivalent doses (mg) relative to each other. */
export const steroidEquivalents = [
  { label: "Hydrocortisone", value: 20 },
  { label: "Cortisone", value: 25 },
  { label: "Prednisone", value: 5 },
  { label: "Prednisolone", value: 5 },
  { label: "Methylprednisolone", value: 4 },
  { label: "Triamcinolone", value: 4 },
  { label: "Dexamethasone", value: 0.75 },
  { label: "Betamethasone", value: 0.6 }
];

/** CKiD U25 cystatin C eGFR (Pierce 2021). Cystatin C mg/L. */
export function ckidU25Cystatin(ageYears: number, male: boolean, cystatinC: number) {
  let k: number;
  if (male) k = ageYears < 15 ? 87.2 * 1.011 ** (ageYears - 15) : ageYears < 18 ? 87.2 * 0.96 ** (ageYears - 15) : 77.1;
  else k = ageYears < 12 ? 79.9 * 1.004 ** (ageYears - 12) : ageYears < 18 ? 79.9 * 0.974 ** (ageYears - 12) : 68.3;
  return k / cystatinC;
}

/** KDIGO CKD G-stage from eGFR. */
export const ckdStage = (egfr: number) => (egfr >= 90 ? "G1" : egfr >= 60 ? "G2" : egfr >= 45 ? "G3a" : egfr >= 30 ? "G3b" : egfr >= 15 ? "G4" : "G5");

/** Round to the nearest 0.5. */
export const roundHalf = (x: number) => Math.round(x * 2) / 2;

/** Chang 2017 rebound hyperbilirubinemia score. */
export const reboundBilirubinScore = (gaUnder38: boolean, ageHoursAtStart: number, thresholdMinusTsb: number) =>
  50 + (gaUnder38 ? 15 : 0) - 7 * (ageHoursAtStart / 24) - 4 * thresholdMinusTsb;

/** Oseltamivir treatment dose (mg, twice daily × 5 days). */
export function oseltamivirDose(weightKg: number, underOneYear: boolean) {
  if (underOneYear) return 3 * weightKg;
  return weightKg <= 15 ? 30 : weightKg <= 23 ? 45 : weightKg <= 40 ? 60 : 75;
}
