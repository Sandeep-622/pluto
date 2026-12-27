// Usage: node summarize.mjs <label> [<label> ...]
// Usage: node summarize-lighthouse.mjs <label> [<label> ...]
// Reads .out/lighthouse/<label>/{desktop,mobile}-N.json (or $UI_OUT/lighthouse) and prints medians + failing audits.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const labels = process.argv.slice(2);
if (!labels.length) throw new Error("usage: summarize-lighthouse.mjs <label> [<label>...]");
const LH = `${process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname)}/lighthouse`;
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const CATS = ["performance", "accessibility", "best-practices", "seo"];
const METRICS = ["first-contentful-paint", "largest-contentful-paint", "total-blocking-time", "cumulative-layout-shift", "speed-index", "interactive"];
const out = {};

for (const label of labels) {
  out[label] = {};
  for (const ff of ["desktop", "mobile"]) {
    const files = readdirSync(`${LH}/${label}`).filter((f) => f.startsWith(`${ff}-`) && f.endsWith(".json")).sort();
    const reports = files.map((f) => JSON.parse(readFileSync(`${LH}/${label}/${f}`, "utf8")));
    if (!reports.length) continue;
    const scores = {};
    for (const c of CATS) scores[c] = median(reports.map((r) => Math.round(r.categories[c].score * 100)));
    const metrics = {};
    for (const m of METRICS) metrics[m] = median(reports.map((r) => r.audits[m]?.numericValue ?? NaN));
    // failing audits in the median-ish sense: those failing in every run
    const failing = {};
    for (const c of CATS) {
      const ids = new Set();
      const count = {};
      for (const r of reports) {
        const cat = r.categories[c];
        for (const ref of cat.auditRefs) {
          if (ref.weight === 0) continue;
          const a = r.audits[ref.id];
          if (!a || a.score === null || a.score >= 1) continue;
          if (a.scoreDisplayMode === "notApplicable" || a.scoreDisplayMode === "manual" || a.scoreDisplayMode === "informative") continue;
          ids.add(ref.id);
          count[ref.id] = (count[ref.id] ?? 0) + 1;
        }
      }
      failing[c] = [...ids].map((id) => {
        const a = reports[0].audits[id];
        const runsFailed = count[id];
        return { id, title: a.title, score: a.score, displayValue: a.displayValue ?? "", runsFailed, of: reports.length };
      }).sort((x, y) => (y.runsFailed - x.runsFailed));
    }
    out[label][ff] = { runs: reports.length, scores, metrics, failing };
  }
}
writeFileSync(`${LH}/summary.json`, JSON.stringify(out, null, 2));

for (const label of labels) {
  for (const ff of ["desktop", "mobile"]) {
    const d = out[label][ff];
    if (!d) continue;
    console.log(`\n### ${label} ${ff} (median of ${d.runs})`);
    console.log(`scores: perf=${d.scores.performance} a11y=${d.scores.accessibility} bp=${d.scores["best-practices"]} seo=${d.scores.seo}`);
    console.log(`FCP=${(d.metrics["first-contentful-paint"]/1000).toFixed(2)}s LCP=${(d.metrics["largest-contentful-paint"]/1000).toFixed(2)}s TBT=${Math.round(d.metrics["total-blocking-time"])}ms CLS=${d.metrics["cumulative-layout-shift"].toFixed(3)} SI=${(d.metrics["speed-index"]/1000).toFixed(2)}s`);
    for (const c of CATS) {
      const f = d.failing[c];
      if (!f.length) continue;
      console.log(`  [${c}]`);
      for (const a of f.slice(0, 8)) console.log(`    - ${a.id} (${a.runsFailed}/${a.of} runs) ${a.displayValue}`);
    }
  }
}
