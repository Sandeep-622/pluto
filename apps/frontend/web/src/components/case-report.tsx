import type { CaseView, CaseReport, SavedCaseReport } from "@pluto/shared/cases-contract";
import type { AnswerSection, Source } from "@pluto/shared/contract";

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

export function CaseReportView({ saved, view, compact = false }: {
  saved: SavedCaseReport; view: CaseView; compact?: boolean;
}) {
  const revision = view.revisions.find((r) => r.id === saved.revisionId);
  const report = saved.report;
  const focused = "answer" in report;
  const claim = (item: CaseReport["observations"][number], i: number) => <li key={i}>
    {focused && !item.caseRefs.length && item.evidenceRefs.length > 0 && <small>General reference information: </small>}
    {item.text} <small>{(compact ? item.evidenceRefs : [...item.caseRefs, ...item.evidenceRefs]).map((id) => <a key={id} href={`#${saved.id}-${id}`}>[{id}] </a>)}</small>
  </li>;
  return <article className="case-report">
    <h2>{focused ? "Answer to your question" : "Clinical observations and possible differentials"}</h2>
    <p>Decision support for clinicians and students, not a confirmed diagnosis, treatment plan or emergency triage. No alert does not mean safety.</p>
    {saved.sourceWarnings?.map((warning) => <p role="alert" className="case-warning" key={warning}><strong>Partial answer:</strong> {warning}</p>)}
    {!compact && view.summary.extractedTextOnly && <p><small>This answer focuses on the OCR passages selected as relevant to your question; it is not an exhaustive clinical review. The full extracted text remains saved until expiry or deletion.</small></p>}
    {!compact && !revision?.confirmed && <p className="case-warning">The extracted text has not been human-reviewed. Handwriting, numbers, units and negations may be wrong. Check the original sheet and consult a qualified clinician before acting.</p>}
    {!compact && <p><small>{new Date(saved.createdAt).toLocaleString()} · {saved.model}
      {saved.budgetEnforced === false ? " · Monetary budget enforcement disabled; Azure charges apply."
        : saved.estimatedInr !== undefined ? ` · estimated reservation INR ${saved.estimatedInr.toFixed(2)}, not an invoice.` : " · Azure charges apply."}</small></p>}
    {!compact && saved.searches !== undefined && <p><small>Provider-reported billable web searches: {saved.searches}. Token usage includes planning, isolated web research and reporting.</small></p>}
    {!compact && saved.question && <p><strong>{view.summary.extractedTextOnly ? "Your question:" : "Follow-up:"}</strong> {saved.question}</p>}
    {"answer" in report ? <ul>{report.answer.map(claim)}</ul> : <>
    <h3>Sheet observations</h3><ul>{report.observations.map(claim)}</ul>
    <h3>Possible differentials</h3>
    {report.differential.map((d, i) => <section key={i}><h4>{d.possibility}</h4>
      <strong>Supporting evidence</strong><ul>{d.supporting.map(claim)}</ul>
      <strong>Opposing or missing findings</strong><ul>{d.opposingOrMissing.map(claim)}</ul>
    </section>)}
    <h3>Urgent considerations</h3><ul>{report.urgentConsiderations.map(claim)}</ul>
    <h3>Questions and investigations to consider</h3><ul>{report.nextAssessment.map(claim)}</ul>
    </>}
    <h3>Limitations</h3><ul>{report.limitations.map((text, i) => <li key={i}>{text}</li>)}</ul>
    <ReportSources saved={saved} view={view} compact={compact} />
  </article>;
}

function ReportSources({ saved, view, compact = false }: { saved: SavedCaseReport; view: CaseView; compact?: boolean }) {
  const revision = view.revisions.find((r) => r.id === saved.revisionId);
  return <>
    {!compact && <>
    <details><summary>{revision?.confirmed ? "Confirmed case facts cited in this report" : "Unreviewed extracted text cited in this report"}</summary><ul>{revision?.spans.map((s) => <li key={s.id} id={`${saved.id}-${s.id}`}><strong>{s.id}</strong> {s.text}</li>)}</ul></details>
    <h3>Book and trusted-web evidence</h3>
    <p>Book excerpts and cited web research, not complete sources. AI-generated search summaries are labeled separately; citations do not establish clinical correctness. An absent page, edition or update date is unknown, not evidence of currency.</p>
    </>}
    {saved.evidence.map((s) => <details key={s.id} id={`${saved.id}-${s.id}`}><summary>[{s.id}] {s.title}</summary>
      {s.contentKind === "search-summary" && <p><strong>AI-generated web-search summary, not a verbatim source excerpt.</strong> Check the linked references; the provider may use indexed or cached content rather than current live pages.</p>}
      <p>{s.text}</p>
      {s.populationScope && <p>Source population scope: {s.populationScope}</p>}
      {s.physicalPage && <p>Physical source page: {s.physicalPage}</p>}
      {s.updatedAt && <p>Provider-supplied update date: {s.updatedAt}; independently check currency.</p>}
      {s.crawledAt && <p>Provider-supplied crawl date: {s.crawledAt}; this is not a clinical review date.</p>}
      {s.webSources ? <ul>{s.webSources.map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{source.title}</a></li>)}</ul>
        : s.url && <a href={s.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open medical reference</a>}
    </details>)}
  </>;
}
