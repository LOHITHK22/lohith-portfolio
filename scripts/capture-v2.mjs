// Review screenshots of the v2 experiences from a running production build.
// Usage: node scripts/capture-v2.mjs [baseUrl] [outDir]   (run in CI; see .github/workflows/v2-verification.yml)
import { chromium } from "@playwright/test";
import { mkdirSync } from "fs";

const BASE = process.argv[2] ?? "http://localhost:3100";
const OUT = process.argv[3] ?? "artifacts/screenshots";
mkdirSync(OUT, { recursive: true });
const SIZES = { "320": [320, 640], "390": [390, 844], "430": [430, 932], "768": [768, 1024], "1440": [1440, 900], "1920": [1920, 1080], "2560": [2560, 1440], "3840": [3840, 2160] };
const ROUTES = ["recruiter", "developer", "visitor", "explorer", "projects/pipelinemedic-ai", "projects/jarvis"];
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const failures = [];

async function shot(page, name, opts = {}) {
  await page.screenshot({ path: `${OUT}/${name}.png`, ...opts });
}
// Scroll the whole page so in-view animations have run before a full-page capture.
async function scrollThrough(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 120));
    }
    // Instant: the site uses smooth scrolling, and a capture taken mid-scroll misplaces fixed headers.
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForTimeout(400);
}
async function step(label, fn) {
  try {
    await fn();
  } catch (e) {
    failures.push(`${label}: ${String(e.message ?? e).split("\n")[0]}`);
  }
}

for (const [w, [width, height]] of Object.entries(SIZES)) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  // Never call the paid model while capturing.
  await page.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));

  await step(`${w} intro`, async () => {
    // Pause the film and seek it to fixed moments; the page text (KOVURI, roles) follows the video clock.
    await page.goto(`${BASE}/`, { waitUntil: "load" });
    await page.locator(".film[data-playing]").waitFor({ timeout: 15000 });
    for (const t of [0.5, 1.5, 3.2, 4.5, 9.5]) {
      await page.evaluate(async (sec) => {
        const v = document.querySelector(".film__video");
        v.pause();
        await new Promise((r) => { v.addEventListener("seeked", r, { once: true }); v.currentTime = sec; });
      }, t);
      await page.waitForTimeout(800); // text fades are ~600 ms
      await shot(page, `${w}-intro-${String(Math.round(t * 1000)).padStart(5, "0")}ms`);
    }
    await page.getByRole("button", { name: /skip intro/i }).click();
    await page.locator(".intro").waitFor({ state: "hidden", timeout: 5000 });
    await page.waitForTimeout(300);
    await shot(page, `${w}-selector`);
  });

  await step(`${w} home`, async () => {
    await page.goto(`${BASE}/?intro=skip`, { waitUntil: "networkidle" });
    await shot(page, `${w}-home-first-screen`); // what a returning visitor sees before scrolling
    if (width >= 1024) {
      for (const id of ["recruiter", "developer", "visitor"]) {
        await page.locator(`.portal--${id}`).hover({ position: { x: 60, y: 60 } });
        await page.waitForTimeout(800);
        await page.locator(".portals").screenshot({ path: `${OUT}/${w}-selector-hover-${id}.png` });
      }
      await page.mouse.move(5, 5);
      await page.locator(".portal--visitor").focus(); // keyboard focus gets the same treatment as hover
      await page.waitForTimeout(800);
      await page.locator(".portals").screenshot({ path: `${OUT}/${w}-selector-focus-visitor.png` });
    }
    await scrollThrough(page);
    await shot(page, `${w}-home-full`, { fullPage: true });
  });

  for (const route of ROUTES) {
    await step(`${w} ${route}`, async () => {
      await page.goto(`${BASE}/${route}`, { waitUntil: "networkidle" });
      await scrollThrough(page);
      await shot(page, `${w}-${route.replace("/", "-")}`, { fullPage: true });
    });
  }

  // Interactive states.
  await step(`${w} switch menu`, async () => {
    await page.goto(`${BASE}/recruiter`, { waitUntil: "networkidle" });
    await page.locator("summary", { hasText: "Switch" }).first().click();
    await page.waitForTimeout(300);
    await shot(page, `${w}-state-switch-menu`);
  });
  await step(`${w} ask lohith`, async () => {
    await page.getByRole("button", { name: "Ask Lohith" }).click();
    await page.getByLabel("Your question about Lohith").fill("What degree does he have?");
    await page.keyboard.press("Enter");
    await page.getByText("Local search of site content").first().waitFor();
    await shot(page, `${w}-state-ask-lohith`);
  });
  await step(`${w} command menu`, async () => {
    await page.goto(`${BASE}/visitor`, { waitUntil: "networkidle" });
    await page.keyboard.press("Control+k");
    await page.getByRole("listbox").waitFor();
    await page.keyboard.type("pipeline");
    await shot(page, `${w}-state-command-menu`);
  });
  await step(`${w} recovery path`, async () => {
    await page.goto(`${BASE}/developer`, { waitUntil: "networkidle" });
    await page.getByRole("radio", { name: /Model proposes a shell command/ }).click();
    await page.getByText("Blocked in code.").scrollIntoViewIfNeeded();
    await shot(page, `${w}-state-recovery-blocked`);
  });
  await step(`${w} time dial`, async () => {
    await page.goto(`${BASE}/visitor`, { waitUntil: "networkidle" });
    const dial = page.getByRole("slider", { name: "Timeline" });
    await dial.scrollIntoViewIfNeeded();
    await dial.focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(900); // the hand's rotation transition (--m-slow)
    await shot(page, `${w}-state-time-dial`);
  });
  await step(`${w} agent run`, async () => {
    await page.goto(`${BASE}/explorer#agent-run`, { waitUntil: "networkidle" });
    await page.getByRole("radio", { name: "Evaluator rejects" }).click();
    await page.waitForTimeout(4000);
    await page.locator("#agent-run").scrollIntoViewIfNeeded();
    await shot(page, `${w}-state-agent-run`);
  });
  await ctx.close();
}

// Reduced motion: the static composition, and the candidate PRISM reference captured exactly as PRISM does
// (scripts/agents/browser.mjs captureScreens). Not copied over agents/prism/reference until approved.
for (const [w, [width, height]] of Object.entries(SIZES)) {
  await step(`${w} reduced motion`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/`, { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(1500);
    await shot(page, `${w}-reduced-motion-home`);
    if (w === "1440") await shot(page, "prism-reference-candidate-design-a-1440x900");
    await ctx.close();
  });
}

await browser.close();
console.log("saved to", OUT);
if (failures.length) {
  console.error("capture steps that failed:\n" + failures.join("\n"));
  process.exitCode = 1;
}
