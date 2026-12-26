// Usage: node pixdiff.mjs a.png b.png  -> bounding box and max channel delta of differing pixels
import { execFileSync } from "node:child_process";
import ffmpegPath from "ffmpeg-static";
const FF = ffmpegPath;
const [a, b] = process.argv.slice(2);
if (!a || !b) throw new Error("usage: pixdiff.mjs <a.png> <b.png>");
const size = (f) => execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", f]).toString().match(/pixel(Width|Height): (\d+)/g).map((s) => Number(s.split(": ")[1]));
const [wa, ha] = size(a);
const [wb, hb] = size(b);
if (wa !== wb || ha !== hb) { console.log("size differs", wa, ha, wb, hb); process.exit(0); }
const raw = (f) => execFileSync(FF, ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
const A = raw(a);
const B = raw(b);
let minX = Infinity, minY = Infinity, maxX = -1, maxY = -1, count = 0, maxD = 0;
for (let y = 0; y < ha; y++) for (let x = 0; x < wa; x++) {
  const o = (y * wa + x) * 3;
  const d = Math.max(Math.abs(A[o] - B[o]), Math.abs(A[o + 1] - B[o + 1]), Math.abs(A[o + 2] - B[o + 2]));
  if (d > 0) { count++; maxD = Math.max(maxD, d); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
}
console.log(JSON.stringify({ size: [wa, ha], differingPixels: count, maxChannelDelta: maxD, bbox: count ? [minX, minY, maxX, maxY] : null }));
