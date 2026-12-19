// Real-page measurements of the intro for one build (the approved film or a candidate ladder), per screen
// class: which file the player chose and how many films it fetched, first frame, dropped frames, long
// animation frames, browser CPU time and peak memory, LCP and CLS, plus a recording and stills.
// Usage: node scripts/assets/intro-4k-browser.mjs <site> <outDir> <label>
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { INTRO_INIT, INTRO_RESULT } from "./intro-probe.mjs";

const [site, outDir, label] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const NET = { "4g": { latency: 40, down: 9e6 }, "3g": { latency: 300, down: 1.6e6 } };
const SCENARIOS = [
  { name: "4k-display", ctx: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 } },
  { name: "1440-desktop", ctx: { viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 1 } },
  { name: "1080-laptop", ctx: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } },
  { name: "mobile", ctx: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, cpu: 4, net: "4g" },
  // Slow network on a 4K screen: the player should still fetch the lightest film.
  { name: "slow-3g", ctx: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 }, net: "3g", connection: { effectiveType: "3g", downlink: 1.6, saveData: false } },
];

// The browser's whole process tree (GPU, renderer, media decode) from /proc: CPU seconds and resident memory.
// Includes the browser's own idle work during the intro; good for comparing builds, not an absolute cost.
const tree = (root) => {
  const kids = new Map();
  for (const d of fs.readdirSync("/proc").filter((x) => /^\d+$/.test(x))) {
    try {
      const st = fs.readFileSync(`/proc/${d}/stat`, "utf8");
      const ppid = Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1]);
      kids.set(Number(d), ppid);
    } catch {}
  }
  const all = [root];
  for (let i = 0; i < all.length; i++) for (const [p, pp] of kids) if (pp === all[i]) all.push(p);
  return all.slice(1); // descendants only: the browser this script launched, never the script itself
};
const usage = (root) => {
  let cpu = 0, rss = 0;
  for (const pid of tree(root)) {
    try {
      const st = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
      const f = st.slice(st.lastIndexOf(")") + 2).split(" ");
      cpu += (Number(f[11]) + Number(f[12])) / 100; // utime + stime, in clock ticks of 1/100 s
      rss += Number(fs.readFileSync(`/proc/${pid}/statm`, "utf8").split(" ")[1]) * 4096;
    } catch {}
  }
  return { cpu, rss };
};

const VITALS = () => {
  window.__vitals = { lcp: 0, cls: 0 };
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__vitals.lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => !e.hadRecentInput && (window.__vitals.cls += e.value))).observe({ type: "layout-shift", buffered: true });
};

const results = {};
for (const s of SCENARIOS) {
  const browser = await chromium.launch({ channel: "chrome" });
  const pid = process.pid; // one browser at a time, launched by this process
  // Measured pass: no screen recording (Playwright's recorder costs CPU and drops frames on its own).
  const ctx = await browser.newContext(s.ctx);
  const page = await ctx.newPage();
  await page.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));
  if (s.connection) await page.addInitScript((c) => Object.defineProperty(navigator, "connection", { value: c, configurable: true }), s.connection);
  await page.addInitScript(INTRO_INIT);
  await page.addInitScript(VITALS);
  if (s.cpu || s.net) {
    const cdp = await ctx.newCDPSession(page);
    if (s.cpu) await cdp.send("Emulation.setCPUThrottlingRate", { rate: s.cpu });
    if (s.net) {
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: NET[s.net].latency, downloadThroughput: NET[s.net].down / 8, uploadThroughput: 750e3 / 8 });
    }
  }
  const films = [];
  page.on("request", (r) => /\/video\/.*\.(mp4|webm)(\?|$)/.test(r.url()) && !films.includes(r.url()) && films.push(new URL(r.url()).pathname));
  const before = pid ? usage(pid) : null;
  let peak = 0;
  const sampler = pid ? setInterval(() => (peak = Math.max(peak, usage(pid).rss)), 250) : null;
  await page.goto(`${site}/`);
  await page.locator(".film__frame img").first().waitFor({ timeout: 30_000 });
  await page.screenshot({ path: path.join(outDir, `${label}-${s.name}-poster.png`) });
  // The film itself, or the still fallback on a slow network: either way the intro hands over to the selector.
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 90_000 });
  await page.waitForTimeout(1000);
  if (sampler) clearInterval(sampler);
  const after = pid ? usage(pid) : null;
  const m = await page.evaluate(INTRO_RESULT);
  const vitals = await page.evaluate(() => window.__vitals);
  const chosen = await page.evaluate(() => document.querySelector(".film__video")?.getAttribute("src"));
  await page.screenshot({ path: path.join(outDir, `${label}-${s.name}-selector.png`) });
  await ctx.close();
  // Preview pass, recorded, for watching only.
  const rctx = await browser.newContext({ ...s.ctx, recordVideo: { dir: outDir, size: s.ctx.viewport.width > 1920 ? { width: 1920, height: 1080 } : s.ctx.viewport } });
  const rp = await rctx.newPage();
  await rp.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));
  if (s.connection) await rp.addInitScript((c) => Object.defineProperty(navigator, "connection", { value: c, configurable: true }), s.connection);
  await rp.goto(`${site}/`);
  await rp.locator(".intro").waitFor({ state: "hidden", timeout: 90_000 });
  await rp.waitForTimeout(1000);
  const video = rp.video();
  await rctx.close();
  await browser.close();
  if (video) fs.renameSync(await video.path(), path.join(outDir, `${label}-${s.name}.webm`));
  results[s.name] = {
    chosen, filmsFetched: films,
    browserCpuSeconds: before && after ? Math.round((after.cpu - before.cpu) * 10) / 10 : null,
    peakMemoryMB: peak ? Math.round(peak / 1048576) : null,
    lcpMs: Math.round(vitals.lcp), cls: Math.round(vitals.cls * 1000) / 1000, ...m,
  };
  console.log(label, s.name, JSON.stringify(results[s.name]));
}
fs.writeFileSync(path.join(outDir, `${label}-browser.json`), JSON.stringify(results, null, 2));
