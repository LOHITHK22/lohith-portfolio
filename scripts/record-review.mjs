// Full-resolution walkthrough recordings for visual review (CI only; never against production).
// Usage: node scripts/record-review.mjs <base> <outDir> [scenario ...]   (no names: every scenario)
// Recordings are what a visitor sees at that screen size; the films themselves (true 4K masters) are
// the intro-v3 render artifacts.
import { chromium } from "@playwright/test";
import fs from "node:fs";

const [BASE = "http://localhost:3100", OUT = "artifacts/review-recordings", ...only] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const failures = [];

async function scenario(name, ctxOpts, fn) {
  if (only.length && !only.includes(name)) return;
  const { width, height } = ctxOpts.viewport;
  const dpr = ctxOpts.deviceScaleFactor ?? 1;
  const ctx = await browser.newContext({ ...ctxOpts, recordVideo: { dir: OUT, size: { width: width * dpr, height: height * dpr } } });
  const page = await ctx.newPage();
  await page.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));
  try {
    await fn(page);
  } catch (e) {
    failures.push(`${name}: ${e.message.split("\n")[0]}`);
  }
  const video = page.video();
  await ctx.close();
  if (video) fs.renameSync(await video.path(), `${OUT}/${name}.webm`);
  console.log("recorded", name);
}

/** Scroll the page at reading pace, pausing on each screen. */
async function readThrough(page, pause = 900) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = page.viewportSize().height;
  for (let y = 0; y < h - vh; y += Math.round(vh * 0.6)) {
    await page.mouse.wheel(0, Math.round(vh * 0.6));
    await page.waitForTimeout(pause);
  }
  await page.waitForTimeout(600);
}

const FHD = { viewport: { width: 1920, height: 1080 } };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

await scenario("01-intro-4k-3840x2160", { viewport: { width: 3840, height: 2160 } }, async (page) => {
  await page.goto(`${BASE}/`);
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 60_000 });
  await page.waitForTimeout(2500);
});

await scenario("02-intro-mobile-390x844@3x", PHONE, async (page) => {
  await page.goto(`${BASE}/`);
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 60_000 });
  await page.waitForTimeout(2000);
  await page.locator(".portals").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
});

await scenario("03-intro-to-selector-transition-1920", FHD, async (page) => {
  // The natural ending, then a replay skipped mid-film: both hand over into the same home band.
  await page.goto(`${BASE}/`);
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 60_000 });
  await page.waitForTimeout(2000);
  await page.goto(`${BASE}/?intro=replay`);
  await page.locator(".film[data-playing]").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(2200);
  await page.getByRole("button", { name: /Skip intro/ }).click();
  await page.waitForTimeout(2500);
  for (const id of ["recruiter", "developer", "visitor"]) {
    const b = await page.locator(`.portal--${id}`).boundingBox();
    await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.4, { steps: 15 });
    await page.waitForTimeout(900);
  }
});

await scenario("04-recruiter-1920", FHD, async (page) => {
  await page.goto(`${BASE}/recruiter`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500); // the first 15 seconds: what a recruiter reads before scrolling
  await readThrough(page);
});

await scenario("05-developer-1920", FHD, async (page) => {
  await page.goto(`${BASE}/developer`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.getByRole("radio", { name: /Model proposes a shell command/ }).click();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: /^JARVIS/ }).click();
  await page.waitForTimeout(1500);
  await readThrough(page);
});

await scenario("06-visitor-1920", FHD, async (page) => {
  await page.goto(`${BASE}/visitor`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await readThrough(page, 1100);
});

await scenario("07-ai-lab-1920", FHD, async (page) => {
  await page.goto(`${BASE}/explorer`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await readThrough(page);
});

await scenario("08-phone-experiences-390x844@3x", PHONE, async (page) => {
  for (const r of ["recruiter", "developer", "visitor"]) {
    await page.goto(`${BASE}/${r}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await readThrough(page, 600);
  }
});

await scenario("09-agent-dashboard-1920", FHD, async (page) => {
  await page.goto(`${BASE}/agents`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  // The architecture map and an agent's details, where this build has them (Phase 4.8 dashboard).
  const map = page.getByRole("group", { name: /Agent architecture/ });
  if (await map.count()) {
    await map.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    for (const n of ["SENTINEL", "ATLAS", "MEND"]) {
      await map.getByRole("button", { name: new RegExp(`^${n}`) }).click();
      await page.waitForTimeout(1800);
    }
    const card = page.getByTestId("agent-mend");
    await card.scrollIntoViewIfNeeded();
    await card.getByText("How MEND works").click();
    await page.waitForTimeout(2500);
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await readThrough(page, 1200);
});

await scenario("10-selector-phone-390x844@3x", PHONE, async (page) => {
  await page.goto(`${BASE}/?intro=skip`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await readThrough(page, 900);
});

await scenario("11-intro-desktop-1440x900", { viewport: { width: 1440, height: 900 } }, async (page) => {
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(9000);
});

await browser.close();
if (failures.length) {
  console.error("recording scenarios that failed:\n" + failures.join("\n"));
  process.exitCode = 1;
}
