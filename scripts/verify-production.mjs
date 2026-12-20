// Phase 4.9 production verification: real browser checks against the live site. Read-only.
// Usage: node scripts/verify-production.mjs https://lohithkovuri.store out/verify
import { chromium, devices } from "@playwright/test";
import fs from "node:fs";

const [BASE = "https://lohithkovuri.store", OUT = "out/verify"] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` · ${detail}` : ""}`); };
const browser = await chromium.launch({ channel: "chrome" });

async function ctx(opts) {
  const c = await browser.newContext(opts);
  const page = await c.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/_vercel\/insights|speed-insights/.test(m.text()) && errors.push(m.text()));
  return { c, page, errors };
}

// The intro at each screen: which rendition plays, KOVURI below the feet is covered by CI; here: plays, ends in the selector.
for (const [label, opts, expect] of [
  ["1920x1080", { viewport: { width: 1920, height: 1080 } }, /b-1080-/],
  ["2560x1440", { viewport: { width: 2560, height: 1440 } }, /b-1440-/],
  ["3840x2160", { viewport: { width: 3840, height: 2160 } }, /b-2160-/],
  ["phone 390x844@3x", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, /b-portrait-/],
  ["Pixel 7", { ...devices["Pixel 7"] }, /b-portrait-/],
]) {
  const { c, page, errors } = await ctx(opts);
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  const src = await page.waitForFunction(() => { const v = document.querySelector("video"); return v && v.currentSrc && v.currentTime > 0.3 ? v.currentSrc : null; }, null, { timeout: 15000 }).then((h) => h.jsonValue()).catch(() => null);
  check(`intro plays at ${label}`, src, src ? src.replace(BASE, "") : "no playing video");
  check(`adaptive rendition at ${label}`, src && expect.test(src), src ? src.split("/").pop() : "");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/intro-${label.replace(/\W+/g, "_")}.png` });
  const sel = await page.getByRole("heading", { name: /visiting today/i }).waitFor({ timeout: 12000 }).then(() => true).catch(() => false);
  check(`intro ends in the selector at ${label}`, sel);
  await page.screenshot({ path: `${OUT}/selector-${label.replace(/\W+/g, "_")}.png` });
  check(`no console errors on / at ${label}`, !errors.length, errors.slice(0, 2).join(" | "));
  await c.close();
}

// Skip and Replay.
{
  const { c, page } = await ctx({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => { const v = document.querySelector("video"); return v && v.currentTime > 0.3; }, null, { timeout: 15000 }).catch(() => {});
  const t0 = Date.now();
  await page.getByRole("button", { name: /skip intro/i }).click();
  const shown = await page.getByRole("heading", { name: /visiting today/i }).waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
  check("Skip shows the selector", shown, `${Date.now() - t0} ms`);
  await page.getByRole("link", { name: /replay intro/i }).click();
  await page.waitForURL(/intro=replay/, { timeout: 10000 }).catch(() => {});
  const replay = await page.waitForFunction(() => { const v = document.querySelector("video"); return v && v.currentTime > 0.3; }, null, { timeout: 10000 }).then(() => true).catch(() => false);
  check("Replay plays the intro again", replay);
  await c.close();
}

// Reduced motion: no film is fetched.
{
  const { c, page } = await ctx({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  let media = 0;
  page.on("request", (r) => /\/video\//.test(r.url()) && media++);
  await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
  const sel = await page.getByRole("heading", { name: /visiting today/i }).isVisible();
  check("reduced motion: selector without the film", sel && media === 0, `${media} video request(s)`);
  await c.close();
}

// The three experiences from the selector, desktop and phone.
for (const [label, opts] of [["desktop", { viewport: { width: 1440, height: 900 } }], ["phone", { ...devices["Pixel 7"] }]]) {
  for (const [card, path] of [[/recruiter/i, "/recruiter"], [/developer/i, "/developer"], [/visitor/i, "/visitor"]]) {
    const { c, page, errors } = await ctx(opts);
    await page.goto(`${BASE}/?intro=skip`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: card }).first().click();
    await page.waitForURL(`**${path}`, { timeout: 10000 }).catch(() => {});
    const ok = page.url().endsWith(path) && (await page.locator("h1").count()) === 1;
    await page.waitForTimeout(1200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(`${label}: selector → ${path}`, ok && !overflow && !errors.length, `${page.url().replace(BASE, "")}${overflow ? " · horizontal overflow" : ""}${errors.length ? ` · ${errors[0]}` : ""}`);
    await page.screenshot({ path: `${OUT}/${label}${path.replace("/", "-")}.png`, fullPage: false });
    await c.close();
  }
}

// Recruiter: resume links download a PDF; contact links are the real ones.
{
  const { c, page } = await ctx({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${BASE}/recruiter`, { waitUntil: "networkidle" });
  const hrefs = await page.$$eval("a[href]", (as) => [...new Set(as.map((a) => a.href))]);
  const pdfs = hrefs.filter((h) => /\.pdf($|\?)/.test(h));
  for (const h of pdfs) { const r = await page.request.get(h); check(`resume ${h.replace(BASE, "")}`, r.ok() && /pdf/.test(r.headers()["content-type"] ?? ""), `${r.status()} ${r.headers()["content-type"]}`); }
  check("recruiter has a resume download", pdfs.length > 0, `${pdfs.length} link(s)`);
  const li = hrefs.filter((h) => /linkedin\.com\/in\/contact-lohithkovuri/.test(h));
  check("LinkedIn link present and correct", li.length > 0, li[0] ?? "missing");
  const mail = hrefs.filter((h) => h.startsWith("mailto:"));
  check("email link present", mail.length > 0, mail[0] ? mail[0].split("?")[0] : "missing");
  const gh = hrefs.find((h) => /github\.com\/LOHITHK22\/?$/i.test(h));
  if (gh) { const r = await page.request.get(gh); check("GitHub profile link resolves", r.ok(), `${r.status()} ${gh}`); }
  check("no localhost links on /recruiter", !hrefs.some((h) => /localhost/.test(h)));
  await c.close();
}

// Career-fair QR: the redirect, and the banner.
{
  const { c, page } = await ctx({ ...devices["Pixel 7"] });
  await page.goto(`${BASE}/?careerfair=true`, { waitUntil: "networkidle" });
  check("career-fair QR lands on /recruiter?careerfair=true", /\/recruiter\?careerfair=true/.test(page.url()), page.url().replace(BASE, ""));
  await page.screenshot({ path: `${OUT}/careerfair-phone.png` });
  await c.close();
}

// Existing pages still render.
for (const p of ["/explorer", "/projects/pipelinemedic-ai", "/projects/jarvis", "/event", "/agent-hq", "/resources", "/playground/incident-commander"]) {
  const { c, page, errors } = await ctx({ viewport: { width: 1440, height: 900 } });
  const r = await page.goto(`${BASE}${p}`, { waitUntil: "networkidle" });
  check(`page ${p}`, r.ok() && (await page.locator("h1").count()) >= 1 && !errors.length, `${r.status()}${errors.length ? ` · ${errors[0]}` : ""}`);
  await c.close();
}

await browser.close();
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
