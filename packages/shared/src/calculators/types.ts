export type Specialty = "Pediatrics" | "Sports Medicine" | "Transfusion Medicine" | "Rehabilitation Medicine" | "Sleep Medicine" | "Ophthalmology" | "Urology" | "Radiology" | "Palliative Care" | "Allergy and Immunology" | "Obstetrics and Gynecology" | "Toxicology" | "Neurology" | "Anesthesiology" | "Neurosurgery" | "Orthopedics" | "Cardiothoracic Surgery" | "Radiation Oncology" | "Podiatry" | "Otolaryngology" | "Plastic Surgery" | "Neonatal Critical Care" | "Oral and Maxillofacial Surgery" | "Dermatology" | "Pathology" | "Pharmacy" | "Psychiatry" | "Pulmonology" | "General Surgery" | "Cardiology" | "Gastroenterology" | "Hematology and Oncology" | "Rheumatology" | "Vascular Surgery" | "Pain Management" | "Clinical Nutrition" | "Nephrology" | "Endocrinology" | "Hepatology" | "Trauma Surgery" | "Neurologic Critical Care" | "Geriatrics" | "Infectious Disease" | "Primary Care" | "Internal Medicine" | "Emergency Medicine";

export type ToolKind = "calculator" | "score";

export type Field =
  | { type: "number"; key: string; label: string; unit?: string; placeholder?: string }
  | { type: "date"; key: string; label: string }
  | { type: "select"; key: string; label: string; options: { label: string; value: number }[] }
  | { type: "check"; key: string; label: string; points?: number };

export type Tone = "ok" | "warn" | "danger" | "info";

export type ToolResult = { value: string; detail?: string; tone?: Tone };

export type Values = {
  /** Numeric input; NaN when empty or invalid. */
  n(key: string): number;
  /** Value of the chosen select option; NaN when nothing is chosen. */
  s(key: string): number;
  /** Whether a checkbox is ticked. */
  c(key: string): boolean;
  /** Date input as epoch ms; NaN when empty. */
  d(key: string): number;
  /** Sum of all select values and ticked checkbox points. */
  total(): number;
  /** Raw stored value (e.g. selected option index as a string). */
  raw(key: string): string;
  /** True when every select has a choice. */
  allSelected(): boolean;
};

export type Tool = {
  id: string;
  number: number;
  name: string;
  purpose: string;
  kind: ToolKind;
  specialty: Specialty;
  keywords: string[];
  fields?: Field[];
  compute?: (v: Values) => ToolResult | null;
  /** Key criteria shown for guideline/flowchart tools. */
  summary?: string[];
  reference?: string;
};
