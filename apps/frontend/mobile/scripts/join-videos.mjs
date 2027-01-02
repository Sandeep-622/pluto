// Joins the recordings of a test run into one small video per phone, with the name of the test above each part, and writes
// summary.md with the results. Run: node scripts/join-videos.mjs <folder with recordings> --out <folder>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: "string" } } });
const [folder] = positionals;
if (!folder || !values.out) {
  console.error("Usage: node scripts/join-videos.mjs <folder with recordings> --out <folder>");
  process.exit(1);
}
const font = fileURLToPath(new URL("../assets/fonts/Geist-Medium.ttf", import.meta.url));
const [width, height, titleHeight] = [432, 960, 48];

const ffmpeg = (...args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] });
const secondsOf = (file) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }));
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

const results = (existsSync(folder) ? readdirSync(folder, { recursive: true }) : [])
  .filter((file) => /(^|[\\/])results\.json$/.test(file)).sort()
  .flatMap((file) => JSON.parse(readFileSync(join(folder, file), "utf8")).map((result) => ({ ...result, folder: dirname(join(folder, file)) })));
mkdirSync(values.out, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "medeula-videos-"));
const summary = [];

for (const video of [...new Set(results.map((result) => result.video))].sort()) {
  const parts = [];
  const rows = [];
  const notes = [];
  let position = 0;
  for (const { test, attempt, passed, recording, notes: lines, folder: from } of results.filter((result) => result.video === video)) {
    const outcome = !passed ? "FAILED" : attempt > 1 ? `passed on try ${attempt}` : "passed";
    let start = "no recording";
    if (recording) {
      const part = join(work, `${parts.length}-${video}.mp4`);
      const title = `${test}${attempt > 1 ? ` (try ${attempt})` : ""} - ${passed ? "passed" : "FAILED"}`;
      try {
        // The same size and frame rate for every part, so that they can be put together without encoding again.
        ffmpeg("-i", join(from, recording), "-an", "-vf", [
          "fps=10", `scale=${width}:${height}:force_original_aspect_ratio=decrease`, `pad=${width}:${height + titleHeight}:(ow-iw)/2:${titleHeight}:color=black`,
          "setsar=1", `drawtext=fontfile='${font}':text='${title}':fontcolor=${passed ? "white" : "red"}:fontsize=20:x=12:y=14`
        ].join(","), "-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-pix_fmt", "yuv420p", "-video_track_timescale", "10240", part);
        start = clock(position);
        position += secondsOf(part);
        parts.push(part);
      } catch (error) {
        console.log(`::warning::The recording of ${test} could not be used: ${error.message}`);
      }
    }
    rows.push(`| ${test} | ${outcome} | ${start} |`);
    notes.push(...lines.map((line) => `- ${test}: ${line}`));
  }
  if (parts.length) {
    const list = join(work, `${video}.txt`);
    writeFileSync(list, parts.map((part) => `file '${part}'\n`).join(""));
    ffmpeg("-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", join(values.out, `${video}.mp4`));
  }
  summary.push(`### ${video} (${clock(position)})`, "", "| Test | Result | Starts at |", "| --- | --- | --- |", ...rows, "", ...notes, ...(notes.length ? [""] : []));
}

rmSync(work, { recursive: true, force: true });
writeFileSync(join(values.out, "summary.md"), `${summary.join("\n")}\n`);
console.log(summary.join("\n") || "There are no results.");
