import { userIdFor } from "../../../apps/api/src/server/analytics";
import type { AnswerSection, BookVisual, Source, WebImage } from "../../../packages/shared/src/contract";

export type DemoPerson = { sub: string; email: string; name: string };

const person = (sub: string, name: string): DemoPerson => ({ sub, email: `${sub}@medeula.test`, name });
// The Android and web demos sign in as demoUser, and the iPhone demo as members.rohan (scripts/demo-users.mjs).
export const demoUser: DemoPerson = { sub: "demo-user", email: "demo@medeula.test", name: "Demo Doctor" };
export const members = {
  asha: person("demo-asha", "Asha Menon"),
  rohan: person("demo-rohan", "Rohan Iyer"),
  meera: person("demo-meera", "Meera Kapoor"),
  vikram: person("demo-vikram", "Vikram Singh"),
  nadia: person("demo-nadia", "Nadia Rahman"),
  kabir: person("demo-kabir", "Kabir Das")
};
// The members who answer on their own. Rohan is left out because a person may be signed in as him.
export const simulatedMembers = new Map(Object.values(members).filter((item) => item !== members.rohan).map((item) => [userIdFor(item.sub), item]));

export const chatId = (index: number) => `d0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
export const groupId = (index: number) => `d1000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
export const demoInviteCode = "demo-invite-journal-club";

export const demoReleaseId = "d".repeat(64);
/** The answer contract only accepts public HTTPS images, so demo clients map this origin to /api/demo-images. */
export const demoImageOrigin = "https://images.medeula.test";

export const sampleNote = "**Sample answer for demonstration only. Not medical advice.**";

export type Topic = {
  key: string;
  keywords: RegExp;
  title: string;
  question: string;
  overview: string;
  points: [string, string][];
  table: { head: string[]; rows: string[][] };
  steps: string[];
  closing: string;
  figure?: { kind: BookVisual["kind"]; caption: string };
  webImage?: string;
};

export const topics: Topic[] = [
  {
    key: "anaemia", keywords: /an(a)?emi|iron|ferritin|h(a)?emoglobin/i, title: "Iron deficiency anaemia",
    question: "How do I approach suspected iron deficiency anaemia in an adult?",
    overview: "Iron deficiency is a common cause of a **microcytic, hypochromic** blood picture. The sample chapter frames the work-up in two parts: confirm that iron stores are low, then look for the reason they are low. [B1]",
    points: [["Confirm the pattern", "read the red cell indices together with the blood film rather than relying on one number. [B1]"], ["Check iron stores", "ferritin is the usual first test, but it can look normal when inflammation is present. [B2]"], ["Look for the cause", "consider blood loss, poor intake and reduced absorption in every adult. [W1]"]],
    table: { head: ["Finding", "Iron deficiency", "Chronic inflammation"], rows: [["Ferritin", "Low", "Normal or high"], ["Transferrin", "High", "Low or normal"], ["Red cell size", "Small", "Normal or small"], ["Film", "Pale cells, pencil cells", "Often unremarkable"]] },
    steps: ["Take a focused history covering diet, bleeding and medicines.", "Request a full blood count with indices and a film.", "Measure ferritin and interpret it beside an inflammatory marker.", "Decide which source of loss needs investigation."],
    closing: "The two sources agree on the order of testing, and both stress that finding low iron is the **start** of the assessment and not the end of it. [B1] [W1]",
    figure: { kind: "flowchart", caption: "Sample flowchart: from a low haemoglobin to iron studies" }, webImage: "Sample web flowchart: steps in an anaemia work-up"
  },
  {
    key: "heart-failure", keywords: /heart failure|ejection|bnp|oedema|edema|cardiac/i, title: "Heart failure assessment",
    question: "Compare heart failure with reduced and preserved ejection fraction.",
    overview: "Heart failure is a **clinical syndrome**, so symptoms and signs come first and imaging then describes the type. The sample text groups patients by left ventricular ejection fraction because the groups differ in cause and evidence. [B1]",
    points: [["Reduced ejection fraction", "the ventricle is often dilated and contracts weakly. [B1]"], ["Preserved ejection fraction", "the ventricle is stiff, and filling is the main difficulty. [B2]"], ["Shared features", "breathlessness, fluid retention and reduced exercise capacity occur in both. [W1]"]],
    table: { head: ["Feature", "Reduced", "Preserved"], rows: [["Main problem", "Contraction", "Filling"], ["Typical chamber", "Dilated", "Normal size, thick wall"], ["Common background", "Ischaemic disease", "Hypertension, older age"], ["Key test", "Echocardiogram", "Echocardiogram"]] },
    steps: ["Confirm that the history and examination fit the syndrome.", "Use natriuretic peptides to decide how likely it is.", "Arrange an echocardiogram to describe structure and function.", "Search for a reversible trigger."],
    closing: "Ejection fraction is a label for grouping patients. It does **not** replace a search for the underlying cause. [B2] [W1]",
    figure: { kind: "diagram", caption: "Sample diagram: contraction and filling compared" }
  },
  {
    key: "pneumonia", keywords: /pneumonia|curb|chest infection|consolidation/i, title: "Community-acquired pneumonia",
    question: "What does CURB-65 measure and where does it fall short?",
    overview: "CURB-65 is a bedside score for **severity** in community-acquired pneumonia. The sample chapter presents it as one input to the decision about where a patient should be cared for. [B1]",
    points: [["What it includes", "confusion, urea, respiratory rate, blood pressure and age. [B1]"], ["What it leaves out", "oxygen level, other illnesses and social circumstances. [B2]"], ["How to use it", "combine the score with clinical judgement at every step. [W1]"]],
    table: { head: ["Letter", "Item", "Easy to miss"], rows: [["C", "New confusion", "Baseline memory problems"], ["U", "Raised urea", "Kidney disease"], ["R", "Fast breathing", "Count for a full minute"], ["B", "Low blood pressure", "Usual readings"], ["65", "Older age", "Frailty matters too"]] },
    steps: ["Confirm the diagnosis with the history, examination and imaging.", "Record the five items at the time of assessment.", "Add oxygen level and other illnesses to the picture.", "Review again after early treatment."],
    closing: "A low score is reassuring but does **not** by itself make home care safe. [B2] [W1]"
  },
  {
    key: "acid-base", keywords: /acid|acidosis|anion|alkalosis|blood gas|abg/i, title: "Reading an arterial blood gas",
    question: "Give me a step-by-step method for reading an arterial blood gas.",
    overview: "A fixed order prevents most errors with blood gases. The sample text starts with the pH, moves to the **primary process**, and only then asks whether compensation is adequate. [B1]",
    points: [["pH first", "it shows the direction of the overall disturbance. [B1]"], ["Then the driver", "decide whether carbon dioxide or bicarbonate explains that direction. [B1]"], ["Anion gap", "calculate it in every metabolic acidosis. [B2]"]],
    table: { head: ["Disorder", "pH", "Main change", "Expected response"], rows: [["Metabolic acidosis", "Low", "Low bicarbonate", "Lower carbon dioxide"], ["Metabolic alkalosis", "High", "High bicarbonate", "Higher carbon dioxide"], ["Respiratory acidosis", "Low", "High carbon dioxide", "Higher bicarbonate"], ["Respiratory alkalosis", "High", "Low carbon dioxide", "Lower bicarbonate"]] },
    steps: ["Check that the sample and the patient match.", "Read the pH and name the direction.", "Find the primary process.", "Compare the response with the expected one.", "Calculate the anion gap when bicarbonate is low."],
    closing: "If the response is larger or smaller than expected, consider a **second disorder** at the same time. [B2] [W1]",
    figure: { kind: "table", caption: "Sample table: primary changes and expected responses" }
  },
  {
    key: "thyroid", keywords: /thyroid|tsh|graves|goit/i, title: "Thyroid function tests",
    question: "How should I interpret a low TSH?",
    overview: "TSH responds strongly to small changes in thyroid hormone, which makes it the usual **first test**. The sample text pairs it with free T4 before any label is given. [B1]",
    points: [["Low TSH, high free T4", "fits overt thyroid hormone excess. [B1]"], ["Low TSH, normal free T4", "may be an early or mild state, so repeat testing is useful. [B2]"], ["Low TSH, low free T4", "raises the question of a pituitary cause or severe illness. [W1]"]],
    table: { head: ["TSH", "Free T4", "Pattern to consider"], rows: [["Low", "High", "Hormone excess"], ["Low", "Normal", "Mild or early change"], ["High", "Low", "Hormone deficiency"], ["Low", "Low", "Pituitary cause or illness"]] },
    steps: ["Ask about symptoms, pregnancy and medicines.", "Pair TSH with free T4.", "Repeat an unexpected result.", "Choose antibodies or imaging only if they change the plan."],
    closing: "Illness and medicines, including biotin supplements, can **mislead** thyroid tests. [B2] [W1]"
  },
  {
    key: "stroke", keywords: /stroke|tia|hemipar|flowchart|image|figure|picture|photo|diagram/i, title: "Suspected acute stroke",
    question: "Show me a flowchart for the first hour of suspected stroke.",
    overview: "Suspected stroke is a **time-critical** emergency. The sample pathway sets out parallel tasks, so that imaging is not delayed by steps which can happen at the same time. [B1]",
    points: [["Onset time", "record when the person was last known to be well. [B1]"], ["Early imaging", "separates bleeding from ischaemia. [B2]"], ["Mimics", "low blood glucose and seizures can look similar. [W1]"]],
    table: { head: ["Task", "Why it matters", "Who can start it"], rows: [["Last known well", "Sets treatment options", "First responder"], ["Glucose", "Finds a common mimic", "Nurse or paramedic"], ["Brain imaging", "Identifies bleeding", "Stroke team"], ["Swallow check", "Reduces aspiration risk", "Trained staff"]] },
    steps: ["Activate the local stroke pathway.", "Record the time last known well.", "Check glucose and vital signs.", "Go to imaging without waiting for other results."],
    closing: "Local pathways differ, so the **local protocol** always takes priority over a general flowchart. [B1] [W1]",
    figure: { kind: "flowchart", caption: "Sample flowchart: parallel tasks in the first hour" }, webImage: "Sample web flowchart: first hour of a stroke pathway"
  }
];

const hash = (letter: string, index: number) => `${letter}${String(index)}`.repeat(32);
export const figureId = (index: number) => hash("f", index);
export const figures = topics.map((topic, index) => ({ topic, id: figureId(index) })).filter(({ topic }) => topic.figure);

export function topicFor(question: string): Topic {
  return topics.find((topic) => topic.keywords.test(question)) ?? topics[0];
}

export function answerText(topic: Topic, short = false): string {
  const list = topic.points.map(([label, text]) => `- **${label}:** ${text}`).join("\n");
  if (short) return `${sampleNote}\n\n${topic.overview}\n\n${list}`;
  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [
    sampleNote, `## ${topic.title}`, topic.overview, "### Key points", list, "### Comparison",
    [row(topic.table.head), row(topic.table.head.map(() => "---")), ...topic.table.rows.map(row)].join("\n"),
    "### Suggested order", topic.steps.map((step, index) => `${index + 1}. ${step}`).join("\n"), "### Bottom line", topic.closing
  ].join("\n\n");
}

export function sourcesFor(topic: Topic, includeWeb: boolean): Source[] {
  return [
    { kind: "books", id: "B1", title: "Sample Textbook of Medicine (demo)", excerpt: `Sample passage about ${topic.title.toLowerCase()}. This text was written for the demo and does not come from a published book.`, physicalPage: 214 },
    { kind: "books", id: "B2", title: "Sample Handbook of Clinical Reasoning (demo)", excerpt: `Second sample passage about ${topic.title.toLowerCase()}, used to show how several book citations look together.`, physicalPage: 57 },
    ...(includeWeb ? [{ kind: "web" as const, id: "W1", title: `Sample web reference: ${topic.title}`, url: `https://example.org/demo/${topic.key}` }] : [])
  ];
}

export function visualsFor(topic: Topic, includeWeb: boolean): Pick<AnswerSection, "images" | "bookVisuals"> {
  const index = topics.indexOf(topic);
  const images: WebImage[] = topic.webImage && includeWeb
    ? [{ url: `${demoImageOrigin}/${topic.key}.png`, thumbnailUrl: `${demoImageOrigin}/${topic.key}-small.png`, sourceUrl: `https://example.org/demo/${topic.key}`, caption: topic.webImage }]
    : [];
  const bookVisuals: BookVisual[] = topic.figure ? [{
    assetId: figureId(index), releaseId: demoReleaseId, sourceSha256: "e".repeat(64), sourceId: "B1", bookId: "sample-textbook",
    title: "Sample Textbook of Medicine (demo)", edition: "Demo edition", physicalPage: 214, kind: topic.figure.kind, caption: topic.figure.caption
  }] : [];
  return { ...(images.length ? { images } : {}), ...(bookVisuals.length ? { bookVisuals } : {}) };
}

export const booksOnly = (text: string) => text.replace(/ ?\[W\d+\]/g, "");

export function answerSection(topic: Topic, options: { includeWeb?: boolean; short?: boolean } = {}): AnswerSection {
  const includeWeb = options.includeWeb ?? true;
  const text = answerText(topic, options.short);
  return {
    kind: includeWeb ? "combined" : "books", text: includeWeb ? text : booksOnly(text), sources: sourcesFor(topic, includeWeb), status: "complete",
    ...(options.short ? {} : visualsFor(topic, includeWeb))
  };
}
