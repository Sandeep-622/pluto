import ReactMarkdown from "react-markdown";
import type { CaseView, CaseReport, SavedCaseReport } from "@/lib/cases-contract";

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
  if (compact && "answer" in report) return <section className="answer-section" aria-label="Answer">
    {saved.sourceWarnings?.length ? <p className="section-notice" role="alert">Partial answer: see Sources for limitations.</p> : null}
    <div className="prose">{report.answer.map((item, index) => {
      const references = item.evidenceRefs;
      return <ReactMarkdown key={index} components={{
        a: ({ href, children }) => references.some((id) => href === `#${saved.id}-${id}`)
          ? <a href={href} onClick={() => {
            let target = document.getElementById(href!.slice(1));
            while (target) { if (target instanceof HTMLDetailsElement) target.open = true; target = target.parentElement; }
          }}>{children}</a> : <span>{children}</span>,
        img: () => null
      }}>{`${!item.caseRefs.length && references.length ? "General reference information: " : ""}${item.text} ${references.map((id) => `[${id}](#${saved.id}-${id})`).join(" ")}`}</ReactMarkdown>;
    })}</div>
    <details className="document-details"><summary>Sources</summary>
      {saved.sourceWarnings?.map((warning) => <p key={warning}>{warning}</p>)}
      {report.limitations.length > 0 && <><h3>Limitations</h3><ul>{report.limitations.map((text, index) => <li key={index}>{text}</li>)}</ul></>}
      <ReportSources saved={saved} view={view} compact />
    </details>
  </section>;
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
