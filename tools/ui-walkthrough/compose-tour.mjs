// Composes a feature-tour video: title card, production tour, title card, updated-build tour.
// Usage: node compose-tour.mjs <desktop|mobile> <before-report.json> <after-report.json> <outDir>
// Writes <outDir>/feature-tour-<mode>.mp4 and <outDir>/feature-tour-storyboard-<mode>.png.
// The reports come from feature-tour.mjs. Title cards are rendered with playwright-core, encoding uses ffmpeg-static.
import { chromium } from "playwright-core";
import ffmpegPath from "ffmpeg-static";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const [mode, beforePath, afterPath, outArg] = process.argv.slice(2);
if (!["desktop", "mobile"].includes(mode) || !beforePath || !afterPath || !outArg) {
  console.error("usage: compose-tour.mjs <desktop|mobile> <before-report.json> <after-report.json> <outDir>");
  process.exit(1);
}
const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const outDir = path.resolve(outArg);
const work = path.join(OUT, "compose", mode);
const VIEW = mode === "mobile" ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const FPS = 25;
const CARD_SECONDS = 2.5;
const CHROME = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const before = JSON.parse(readFileSync(beforePath, "utf8"));
const after = JSON.parse(readFileSync(afterPath, "utf8"));
for (const [label, report] of [["before", before], ["after", after]]) {
  if (!report.videoPath || !existsSync(report.videoPath)) throw new Error(`${label} report has no video file: ${report.videoPath}`);
}

// Features the updated build runs that production skipped (the production report lists them as skipped).
const added = after.steps.filter((s) => s.ok && before.skipped.some((k) => k.name === s.name)).map((s) => s.name);
let commit = "";
try {
  commit = execFileSync("git", ["-C", process.env.APP_DIR ?? process.cwd(), "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
} catch { /* not a git checkout: the card omits the commit */ }
const shown = added.slice(0, 4);
const more = added.length - shown.length;
const cards = {
  before: {
    eyebrow: `Feature tour · ${mode} · 1 of 2`,
    title: "Current production",
    lines: ["The live site as deployed today.", "Same demo account and stubbed backend in both recordings."]
  },
  after: {
    eyebrow: `Feature tour · ${mode} · 2 of 2`,
    title: "Updated build",
    lines: [
      commit ? `This branch, commit ${commit}.` : "This branch.",
      added.length ? `New here: ${shown.join(", ")}${more > 0 ? `, and ${more} more` : ""}.` : "Same flow as production, with the updated styling."
    ]
  }
};

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cardHtml = (c) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; height: 100%; }
  body { display: flex; align-items: center; justify-content: center; background: #f6f7fb; color: #111827; font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; }
  main { box-sizing: border-box; width: ${mode === "mobile" ? "330px" : "880px"}; padding: 24px; }
  .eyebrow { margin: 0 0 16px; font: 500 ${mode === "mobile" ? 12 : 14}px ui-monospace, Menlo, monospace; letter-spacing: .12em; text-transform: uppercase; color: #3b5bdb; }
  h1 { margin: 0 0 20px; font-weight: 500; font-size: ${mode === "mobile" ? 34 : 56}px; line-height: 1.1; letter-spacing: -.02em; }
  p { margin: 0 0 10px; font-size: ${mode === "mobile" ? 16 : 20}px; line-height: 1.5; color: #374151; }
</style></head><body><main><p class="eyebrow">${esc(c.eyebrow)}</p><h1>${esc(c.title)}</h1>${c.lines.map((l) => `<p>${esc(l)}</p>`).join("")}</main></body></html>`;

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 1 });
for (const key of ["before", "after"]) {
  await page.setContent(cardHtml(cards[key]), { waitUntil: "load" });
  await page.screenshot({ path: path.join(work, `card-${key}.png`) });
}
await browser.close();

const ff = (args) => {
  const r = spawnSync(ffmpegPath, ["-y", "-hide_banner", "-loglevel", "error", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`ffmpeg failed writing ${args[args.length - 1]}: ${r.stderr}`);
};
const ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p", "-r", String(FPS), "-an", "-movflags", "+faststart"];
const parts = [
  path.join(work, "card-before.mp4"),
  path.join(work, "tour-before.mp4"),
  path.join(work, "card-after.mp4"),
  path.join(work, "tour-after.mp4")
];
ff(["-loop", "1", "-t", String(CARD_SECONDS), "-i", path.join(work, "card-before.png"), ...ENC, parts[0]]);
ff(["-i", before.videoPath, "-ss", "0.5", ...ENC, parts[1]]); // the first half second is blank page load
ff(["-loop", "1", "-t", String(CARD_SECONDS), "-i", path.join(work, "card-after.png"), ...ENC, parts[2]]);
ff(["-i", after.videoPath, "-ss", "0.5", ...ENC, parts[3]]);
const list = path.join(work, "list.txt");
writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n") + "\n");

const finalMp4 = path.join(outDir, `feature-tour-${mode}.mp4`);
ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", finalMp4]);

const probe = spawnSync(ffmpegPath, ["-hide_banner", "-i", finalMp4], { encoding: "utf8" });
const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(probe.stderr ?? "");
const seconds = m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
if (!seconds) throw new Error("could not read the duration of the composed video");

// Storyboard: 40 evenly spaced frames in one grid, for a quick visual check of the whole video.
const [cols, rows, width] = mode === "mobile" ? [10, 4, 120] : [8, 5, 256];
const storyboard = path.join(outDir, `feature-tour-storyboard-${mode}.png`);
ff(["-i", finalMp4, "-vf", `fps=${cols * rows}/${seconds.toFixed(2)},scale=${width}:-1,tile=${cols}x${rows}`, "-frames:v", "1", storyboard]);

console.log(`${mode}: ${seconds.toFixed(1)}s -> ${finalMp4}`);
console.log(`storyboard: ${storyboard}`);
console.log(`new in updated build: ${added.length ? added.join(" | ") : "(none)"}`);
writeFileSync(path.join(work, "cards.json"), JSON.stringify(cards, null, 2));
