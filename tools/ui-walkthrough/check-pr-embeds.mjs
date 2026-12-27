// Checks how a PR's embedded images and MP4 links look to an anonymous GitHub visitor.
// Usage: node check-pr-embeds.mjs <pr-number> [filenamePattern=feature-tour] [owner/repo=Sandeep-622/pluto]
// Prints image load state and MP4 links, and saves a screenshot of the first matching image to <UI_OUT>/pr-embeds/.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";

const OUT = process.env.UI_OUT ?? decodeURIComponent(new URL("./.out", import.meta.url).pathname);
const [pr, pattern = "feature-tour", repo = "Sandeep-622/pluto"] = process.argv.slice(2);
if (!pr) throw new Error("usage: check-pr-embeds.mjs <pr-number> [filenamePattern] [owner/repo]");
const outDir = `${OUT}/pr-embeds`;
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  headless: true,
  args: ["--no-sandbox"],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
await page.goto(`https://github.com/${repo}/pull/${pr}`, { waitUntil: "load", timeout: 60000 });
// Images are lazy-loaded, so scroll through the page before checking them.
for (let y = 0; y < 20000; y += 800) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(150);
}
await page.waitForTimeout(1500);
const images = await page.$$eval(
  "img",
  (els, source) => {
    const re = new RegExp(source);
    return els
      .filter((e) => re.test(e.src) || re.test(e.getAttribute("data-canonical-src") ?? ""))
      .map((e) => ({ src: e.src.slice(0, 140), loaded: e.complete && e.naturalWidth > 0 }));
  },
  pattern,
);
const mp4Links = await page.$$eval(
  "a[href]",
  (els, source) => {
    const re = new RegExp(`${source}.*\\.mp4`);
    return [...new Set(els.filter((e) => re.test(e.href)).map((e) => e.href.slice(0, 160)))];
  },
  pattern,
);
const videoTags = await page.$$eval("video", (els) => els.length);
const firstImage = await page.evaluateHandle((source) => {
  const re = new RegExp(source);
  return [...document.images].find((e) => re.test(e.src) || re.test(e.getAttribute("data-canonical-src") ?? "")) ?? null;
}, pattern);
const element = firstImage.asElement();
let screenshot = null;
if (element) {
  await element.scrollIntoViewIfNeeded();
  screenshot = `${outDir}/pr-${pr}.png`;
  await page.screenshot({ path: screenshot });
}
console.log(JSON.stringify({ title: await page.title(), images, mp4Links, videoTags, screenshot }, null, 1));
await browser.close();
