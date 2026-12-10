// Compares two UI audit result files (arrays of runs written by ui-audit.mjs), run by run, on the main build.
// Usage: node ui-audit-compare.mjs <before-results.json> <after-results.json>
// Prints each issue count as before->after, plus the document scroll width.
import fs from 'node:fs';

const [beforeFile, afterFile] = process.argv.slice(2);
if (!beforeFile || !afterFile) throw new Error('usage: ui-audit-compare.mjs <before.json> <after.json>');
const load = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const keys = ['overflowRight', 'smallText', 'smallTargets', 'lowContrast', 'clipped', 'inputsUnder16px'];
const byRun = (arr) => new Map(arr.filter((r) => r.main).map((r) => [r.run, r]));
const before = byRun(load(beforeFile));
const after = byRun(load(afterFile));
for (const [run, a] of after) {
  const b = before.get(run);
  if (!b) {
    console.log(`${run}: (no baseline)`);
    continue;
  }
  const parts = keys.map((k) => `${k} ${b.main[k]?.length ?? '-'}->${a.main[k]?.length ?? '-'}`);
  console.log(`${run}\n   ${parts.join(' | ')} | docW ${b.main.docScrollWidth}->${a.main.docScrollWidth}`);
}
