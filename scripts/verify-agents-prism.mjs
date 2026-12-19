// Phase 4.9 (temporary): the live agent dashboard in a browser, and a PRISM reference *candidate* captured
// exactly as PRISM captures (captureScreens). The current reference is read, never written.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import { captureScreens } from "./agents/browser.mjs";
import { designDrift } from "./agents/prism.mjs";

const [BASE = "https://lohithkovuri.store", OUT = "out/agents-prism"] = process.argv.slice(2);
fs.mkdirSync(`${OUT}/candidate`, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` · ${detail}` : ""}`); };

const browser = await chromium.launch({ channel: "chrome" });
for (const [label, vp] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport: vp });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const r = await page.goto(`${BASE}/agents`, { waitUntil: "networkidle" });
  check(`/agents ${label}: loads`, r.ok() && (await page.getByRole("heading", { level: 1, name: "Agent Activity Center" }).count()) === 1, String(r.status()));
  const cards = await page.locator('li[data-testid^="agent-"]').count();
  check(`/agents ${label}: 12 agent cards`, cards === 12, String(cards));
  const statuses = await page.getByTestId("agent-status").allInnerTexts();
  check(`/agents ${label}: no simulated live status`, !statuses.some((s) => /running|active|online/i.test(s)), statuses.join(" | "));
  const sched = await page.getByTestId("schedule-status").getAttribute("data-state").catch(() => null);
  check(`/agents ${label}: schedule status read from GitHub`, sched === "on", String(sched));
  const runLinks = await page.$$eval('a[href*="/actions/runs/"]', (as) => [...new Set(as.map((a) => a.href))]);
  const bad = runLinks.filter((h) => !/^https:\/\/github\.com\/LOHITHK22\/lohith-portfolio\/actions\/runs\/\d+$/.test(h));
  check(`/agents ${label}: evidence links are real run URLs`, runLinks.length > 0 && !bad.length, `${runLinks.length} links${bad.length ? `; bad: ${bad[0]}` : ""}`);
  if (label === "1440") {
    for (const h of runLinks.slice(0, 6)) { const res = await page.request.get(h); check(`evidence ${h.split("/").pop()} resolves`, res.ok(), String(res.status())); }
    const map = page.getByRole("group", { name: /Agent architecture/ });
    await map.getByRole("button", { name: /^SENTINEL/ }).click();
    check("map: selecting SENTINEL marks it pressed", (await map.getByRole("button", { name: /^SENTINEL/ }).getAttribute("aria-pressed")) === "true");
    const card = page.getByTestId("agent-mend");
    await card.getByText("How MEND works").click();
    check("MEND card expands to tools and limits", await card.getByText("Cannot", { exact: true }).isVisible());
    check("MEND shows approval required", /approval required/i.test(await card.getByTestId("agent-mode").innerText()));
    const fresh = await page.getByTestId("data-freshness").innerText();
    check("data freshness stated", /Data read \d{4}-\d\d-\d\d \d\d:\d\d UTC/.test(fresh), fresh);
    const link = await page.locator('a[href="/explorer#ai-team"]').count();
    check("link to /explorer#ai-team", link > 0);
  }
  check(`/agents ${label}: no page errors`, !errors.length, errors[0] ?? "");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(`/agents ${label}: no horizontal overflow`, !overflow);
  await page.screenshot({ path: `${OUT}/agents-${label}.png`, fullPage: true });
  await page.close();
}
await browser.close();

// PRISM candidate: same capture as PRISM; compared with the current (unchanged) reference.
const config = JSON.parse(fs.readFileSync("agents/config.json", "utf8"));
const p = config.prism ?? config.agents?.prism;
const shots = await captureScreens({ site: BASE, screens: p.screens, thresholds: p.thresholds });
for (const s of shots) fs.writeFileSync(`${OUT}/candidate/${s.id}-${s.width}x${s.height}.png`, s.png);
const home = shots.find((s) => s.id === "home-desktop");
fs.writeFileSync(`${OUT}/candidate/design-a-1440x900.png`, home.png);
const drift = designDrift(shots, p.thresholds);
fs.writeFileSync(`${OUT}/drift-vs-current-reference.json`, JSON.stringify(drift, null, 1));
console.log("drift vs current reference:", JSON.stringify(drift));
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
