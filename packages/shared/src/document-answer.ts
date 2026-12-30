import type { SavedCaseReport } from "./cases-contract";
import type { AnswerSection, Source } from "./contract";

const excerpt = (text: string) => text.length <= 600 ? text : `${text.slice(0, 599).trimEnd()}…`;

/** Presents a saved document answer in the same shape as an ordinary chat answer. */
export function documentAnswerSection(saved: SavedCaseReport): AnswerSection | undefined {
  if (!("answer" in saved.report)) return undefined;
  const sources: Source[] = saved.evidence.flatMap((s): Source[] => {
    if (s.kind === "book") return [{ kind: "books", id: s.id, title: s.title, excerpt: excerpt(s.text), physicalPage: s.physicalPage, sourceSha256: s.sourceSha256 }];
    const links = s.webSources ?? (s.url ? [{ title: s.title, url: s.url }] : []);
    return links.map((link, index) => ({ kind: "web", id: index ? `${s.id}.${index + 1}` : s.id, title: link.title, url: link.url }));
  }).slice(0, 50);
  const known = new Set(sources.map((source) => source.id));
  const blocks = saved.report.answer.map((item) => {
    const text = item.text.replace(/\s*\[C[1-9]\d*\]/gu, "").trim();
    const refs = item.evidenceRefs.filter((id) => known.has(id) && !text.includes(`[${id}]`)).map((id) => `[${id}]`);
    return refs.length ? `${text} ${refs.join(" ")}` : text;
  });
  const limitations = saved.report.limitations.map((text) => `- ${text.replace(/\s+/gu, " ").trim()}`);
  return {
    kind: "combined",
    text: [...blocks, ...(limitations.length ? ["### Limitations", limitations.join("\n")] : [])].join("\n\n"),
    sources,
    status: "complete",
    notice: saved.sourceWarnings?.join(" ")
  };
}
