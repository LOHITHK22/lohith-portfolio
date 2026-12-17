// Screen recordings of the v2 motion, for review in CI (never run against production).
// Usage: node scripts/record-v2.mjs [base] [outDir]
// Each scenario is one WebM. Alongside, frames.json lists long animation frames (> 50 ms) per scenario,
// measured in the page with the Long Animation Frames API, as an objective jank signal.
import { chromium } from "@playwright/test";
import fs from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:3100";
const OUT = process.argv[3] ?? "artifacts/recordings";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const frames = {};
const failures = [];

const watchFrames = () => {
  window.__loaf = [];
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__loaf.push(Math.round(e.duration)))).observe({ type: "long-animation-frame", buffered: true });
  } catch {}
};

async function scenario(name, viewport, fn) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, recordVideo: { dir: OUT, size: viewport }, hasTouch: viewport.width < 600 });
  const page = await ctx.newPage();
  await page.addInitScript(watchFrames);
  await page.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));
  try {
    await fn(page);
    const loaf = await page.evaluate(() => window.__loaf ?? []);
    frames[name] = { longFrames: loaf.length, worstMs: Math.max(0, ...loaf), over100ms: loaf.filter((d) => d > 100).length };
  } catch (e) {
    failures.push(`${name}: ${e.message.split("\n")[0]}`);
  }
  const video = page.video();
  await ctx.close();
  if (video) fs.renameSync(await video.path(), `${OUT}/${name}.webm`);
}

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

// The whole walking film, the name reveal (KOVURI on the sunglasses touch at 3.0 s) and the hand-off to the
// three-option selector when the clip ends.
await scenario("01-walking-intro-name-reveal-selector-1440", desktop, async (page) => {
  await page.goto(`${BASE}/`);
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 25_000 });
  await page.waitForTimeout(1200);
});

await scenario("02-selector-hover-and-focus-1440", desktop, async (page) => {
  await page.goto(`${BASE}/?intro=skip`, { waitUntil: "networkidle" });
  for (const id of ["recruiter", "developer", "visitor"]) {
    const box = await page.locator(`.portal--${id}`).boundingBox();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3, { steps: 12 });
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, { steps: 20 }); // parallax
    await page.waitForTimeout(600);
  }
  await page.mouse.move(5, 5);
  await page.locator(".portal--recruiter").focus();
  for (let k = 0; k < 3; k++) {
    await page.waitForTimeout(700);
    await page.keyboard.press("ArrowRight");
  }
  await page.waitForTimeout(700);
});

await scenario("03-experience-transitions-1440", desktop, async (page) => {
  for (const id of ["recruiter", "developer", "visitor"]) {
    await page.goto(`${BASE}/?intro=skip`, { waitUntil: "networkidle" });
    await page.locator(`.portal--${id}`).click();
    await page.waitForURL(`**/${id}`);
    await page.waitForTimeout(1500);
  }
});

await scenario("04-visitor-dial-1440", desktop, async (page) => {
  await page.goto(`${BASE}/visitor`, { waitUntil: "networkidle" });
  const dial = page.getByRole("slider", { name: "Timeline" });
  await dial.scrollIntoViewIfNeeded();
  const b = await dial.boundingBox();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  for (let a = -120; a <= 120; a += 6) await page.mouse.move(cx + Math.sin((a * Math.PI) / 180) * b.width * 0.35, cy - Math.cos((a * Math.PI) / 180) * b.height * 0.35);
  await page.mouse.down();
  for (let a = 120; a >= -120; a -= 8) await page.mouse.move(cx + Math.sin((a * Math.PI) / 180) * b.width * 0.35, cy - Math.cos((a * Math.PI) / 180) * b.height * 0.35);
  await page.mouse.up();
  await dial.focus();
  for (let k = 0; k < 6; k++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(700);
  }
  for (let y = 0; y < 6; y++) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(250);
  }
});

await scenario("05-developer-incident-and-architecture-1440", desktop, async (page) => {
  await page.goto(`${BASE}/developer`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Play incident" }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Play incident" }).click();
  await page.waitForTimeout(15_000);
  const flow = page.getByRole("button", { name: /Play flow/ });
  await flow.scrollIntoViewIfNeeded();
  await flow.click();
  await page.waitForTimeout(8_000);
});

await scenario("06-explorer-agent-run-1440", desktop, async (page) => {
  await page.goto(`${BASE}/explorer#agent-run`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800); // the plan, before Play
  await page.getByRole("radio", { name: "Evaluator rejects" }).click();
  await page.waitForTimeout(9_000);
});

await scenario("07-phone-intro-and-selector-390", phone, async (page) => {
  await page.goto(`${BASE}/`);
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 25_000 });
  await page.locator(".portals").scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.locator(".portal--visitor").tap();
  await page.waitForURL("**/visitor");
  await page.waitForTimeout(1500);
});

await browser.close();
fs.writeFileSync(`${OUT}/frames.json`, JSON.stringify(frames, null, 2));
console.log(JSON.stringify(frames, null, 2));
if (failures.length) {
  console.error("recording scenarios that failed:\n" + failures.join("\n"));
  process.exitCode = 1;
}
