// Memory of the intro in a real browser (CI only, Linux /proc): before, peak while it plays, after it ends,
// after Skip, after navigating away, and after each of 20 consecutive replays. Per process type
// (browser, renderer, GPU, utility) as PSS, so memory shared between processes is not counted twice,
// plus the page's JS heap and DOM nodes after a forced garbage collection and whether any <video> still holds
// a source. Variants isolate where 4K memory goes: the film the player picks, the 1080p film served in its
// place at the same screen size, and no film at all (the still fallback).
// Usage: node scripts/assets/intro-memory.mjs <site> <outDir> <label> [replays=20]
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const [site, outDir, label, replaysArg] = process.argv.slice(2);
const REPLAYS = Number(replaysArg ?? 20);
fs.mkdirSync(outDir, { recursive: true });
// The approved build (main) has no introFilm.json and no 1080p rendition: there the forced variant is skipped.
const filmPath = "components/cinematic/introFilm.json";
const film = fs.existsSync(filmPath) ? JSON.parse(fs.readFileSync(filmPath, "utf8")) : { renditions: [] };
const desktop1080 = film.renditions.find((r) => !r.portrait && !r.lite && r.width === 1920 && /avc1/.test(r.type));

const VARIANTS = [
  { name: "4k-film", ctx: { viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 } },
  { name: "4k-screen-1080-film", ctx: { viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 }, force: desktop1080 },
  { name: "4k-screen-no-film", ctx: { viewport: { width: 3840, height: 2160 }, deviceScaleFactor: 1 }, noFilm: true },
  { name: "1080-laptop", ctx: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 } },
  { name: "mobile", ctx: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
].filter((v) => !("force" in v) || v.force);

const kids = () => {
  const m = new Map();
  for (const d of fs.readdirSync("/proc").filter((x) => /^\d+$/.test(x))) {
    try {
      const st = fs.readFileSync(`/proc/${d}/stat`, "utf8");
      m.set(Number(d), Number(st.slice(st.lastIndexOf(")") + 2).split(" ")[1]));
    } catch {}
  }
  return m;
};
/** PSS in MB by Chrome process type, over every descendant of this script (the browser it launched). */
const memory = () => {
  const k = kids(), all = [process.pid];
  for (let i = 0; i < all.length; i++) for (const [p, pp] of k) if (pp === all[i]) all.push(p);
  const out = { browser: 0, renderer: 0, gpu: 0, utility: 0, other: 0 };
  for (const pid of all.slice(1)) {
    try {
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8");
      if (!/chrom/i.test(cmd)) continue;
      const pss = Number(/^Pss:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"))?.[1] ?? 0) / 1024;
      const t = /--type=([a-z-]+)/.exec(cmd)?.[1];
      const key = !t ? "browser" : t === "renderer" ? "renderer" : t === "gpu-process" ? "gpu" : t === "utility" ? "utility" : "other";
      out[key] += pss;
    } catch {}
  }
  for (const key in out) out[key] = Math.round(out[key]);
  out.total = Object.values(out).reduce((a, b) => a + b, 0);
  return out;
};

async function pageState(cdp, page) {
  await cdp.send("HeapProfiler.collectGarbage");
  const { metrics } = await cdp.send("Performance.getMetrics");
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const videos = await page.evaluate(() => [...document.querySelectorAll("video")].map((v) => ({ src: v.currentSrc || v.getAttribute("src") || "", readyState: v.readyState })));
  return { jsHeapMB: Math.round((m.JSHeapUsedSize / 1048576) * 10) / 10, nodes: m.Nodes, listeners: m.JSEventListeners, videosWithSource: videos.filter((v) => v.src).length };
}
const settle = (ms = 1500) => new Promise((r) => setTimeout(r, ms));

async function playToEnd(page) {
  await page.goto(`${site}/?intro=replay`);
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 60_000 });
}

const results = {};
for (const v of VARIANTS) {
  const browser = await chromium.launch({ channel: "chrome" });
  const ctx = await browser.newContext(v.ctx);
  const page = await ctx.newPage();
  await page.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));
  if (v.noFilm) await page.route(/\/video\//, (r) => r.abort());
  if (v.force) {
    const file = path.join("public", v.force.src);
    await page.route(/\/video\/.*\.(mp4|webm)$/, (r) => r.fulfill({ path: file, contentType: "video/mp4" }));
  }
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Performance.enable");
  const films = [];
  page.on("request", (r) => /\/video\//.test(r.url()) && films.push(new URL(r.url()).pathname));
  await page.goto("about:blank");
  await settle();
  const r = { before: { process: memory() } };

  // First visit: the whole intro, sampled every 200 ms.
  let peak = { total: 0 };
  const sampler = setInterval(() => {
    const m = memory();
    if (m.total > peak.total) peak = m;
  }, 200);
  await page.goto(`${site}/`);
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 60_000 });
  clearInterval(sampler);
  r.peakDuringIntro = { process: peak };
  await settle(3000);
  r.afterCompletion = { process: memory(), page: await pageState(cdp, page) };

  // Skip half-way through the film.
  await page.goto(`${site}/?intro=replay`);
  await page.locator(".film[data-playing], .film[data-mode='still']").waitFor({ timeout: 30_000 });
  await settle(1500);
  await page.getByRole("button", { name: /Skip intro/ }).click();
  await page.locator(".intro").waitFor({ state: "hidden", timeout: 10_000 });
  await settle(3000);
  r.afterSkip = { process: memory(), page: await pageState(cdp, page) };

  // Navigate into an experience.
  await page.locator('a.portal[href="/recruiter"]').click();
  await page.waitForURL(/\/recruiter$/);
  await settle(3000);
  r.afterNavigation = { process: memory(), page: await pageState(cdp, page) };

  r.replays = [];
  for (let i = 1; i <= REPLAYS; i++) {
    await playToEnd(page);
    await settle(800);
    r.replays.push({ n: i, process: memory(), page: await pageState(cdp, page) });
  }
  r.filmsFetched = [...new Set(films)];
  r.forcedFilm = v.force?.src ?? null;
  await browser.close();
  results[v.name] = r;
  const t = (x) => x.process.total;
  console.log(label, v.name, JSON.stringify({ before: t(r.before), peak: t(r.peakDuringIntro), afterCompletion: t(r.afterCompletion), afterSkip: t(r.afterSkip), afterNavigation: t(r.afterNavigation), replay1: t(r.replays[0]), replayLast: t(r.replays.at(-1)), heapReplay1: r.replays[0].page.jsHeapMB, heapReplayLast: r.replays.at(-1).page.jsHeapMB, peakGpu: r.peakDuringIntro.process.gpu, peakRenderer: r.peakDuringIntro.process.renderer, films: r.filmsFetched }));
}
fs.writeFileSync(path.join(outDir, `${label}-memory.json`), JSON.stringify(results, null, 2));
