// Scans a recording for a flat mid-gray band over the bottom 28% of each frame. That band appeared in an
// earlier mobile recording while axe was running during capture (see NOAXE in qa-walkthrough.mjs).
// A frame counts as a band only when the bottom is mid-gray and the top is not. Frames that are gray
// all the way up are fades or scrims, so they are reported as "whole frame dim" and not flagged.
// Usage: node gray-band-scan.mjs <video> [fps=2] [width=390] [height=844]
import { spawn } from "node:child_process";
import ffmpegPath from "ffmpeg-static";

const [file, fps = "2", w = "390", h = "844"] = process.argv.slice(2);
if (!file) throw new Error("usage: gray-band-scan.mjs <video> [fps] [width] [height]");
const W = Number(w);
const H = Number(h);
const frameSize = W * H * 3;

// Mean brightness and the share of flat mid-gray pixels in rows [y0, y1), sampled every 2 px.
function regionStats(frame, y0, y1) {
  let gray = 0;
  let total = 0;
  let sum = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const o = (y * W + x) * 3;
      const r = frame[o];
      const g = frame[o + 1];
      const b = frame[o + 2];
      total += 1;
      sum += (r + g + b) / 3;
      // flat mid-gray: roughly 110 to 160 on every channel, nearly neutral
      if (Math.abs(r - g) < 6 && Math.abs(g - b) < 6 && r >= 110 && r <= 160) gray += 1;
    }
  }
  return { mean: Math.round(sum / total), grayFrac: gray / total };
}

const ff = spawn(ffmpegPath, ["-v", "error", "-i", file, "-vf", `fps=${fps}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
let buf = Buffer.alloc(0);
let idx = 0;
let flagged = 0;
ff.stderr.on("data", (d) => process.stderr.write(d));
ff.stdout.on("data", (chunk) => {
  buf = Buffer.concat([buf, chunk]);
  while (buf.length >= frameSize) {
    const frame = buf.subarray(0, frameSize);
    buf = buf.subarray(frameSize);
    const bottom = regionStats(frame, Math.floor(H * 0.72), H);
    const top = regionStats(frame, 0, Math.floor(H * 0.4));
    const isBand = bottom.grayFrac > 0.6 && top.grayFrac < 0.3;
    const isDim = bottom.grayFrac > 0.6 && !isBand;
    if (isBand) flagged += 1;
    const t = (idx / Number(fps)).toFixed(1);
    const note = isBand ? "  <- gray band" : isDim ? "  (whole frame dim: fade or scrim)" : "";
    console.log(
      `t=${String(t).padStart(6)}s bottom_mean=${String(bottom.mean).padStart(3)} bottom_gray=${bottom.grayFrac.toFixed(2)} top_gray=${top.grayFrac.toFixed(2)}${note}`,
    );
    idx += 1;
  }
});
ff.on("close", (code) => console.log(`frames=${idx} flagged=${flagged} ffmpeg_exit=${code}`));
