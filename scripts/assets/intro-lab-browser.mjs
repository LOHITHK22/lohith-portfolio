// Browser measurements for the intro lab (CI only, .github/workflows/intro-lab.yml).
//   media <baseUrl> <labDir> <out.json>  time to first frame under throttled networks, and dropped frames
//                                         during real-time playback, for each candidate encode
//   page  <siteUrl> <outDir> <label>      the real page, desktop 1920x1080 and phone 390x844 (3x, 4x CPU slowdown,
//                                         4G): a recording through to the selector with intro-probe.mjs metrics,
//                                         lossless stills at 3.2 s and 4.5 s, and the reduced-motion path
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { INTRO_INIT, INTRO_RESULT } from "./intro-probe.mjs";

const [mode, base, a2, a3] = process.argv.slice(2);
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
// Lighthouse's "slow 4G" and a typical good 4G link.
const NETWORKS = { slow4g: { latency: 150, down: 1.6e6 }, fast4g: { latency: 40, down: 9e6 } };

async function firstFrame(url, net) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(`${base}/blank.html`);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: net.latency, downloadThroughput: net.down / 8, uploadThroughput: 750e3 / 8 });
  const ms = await page.evaluate(
    (src) =>
      new Promise((res) => {
        const v = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
        document.body.append(v);
        const t0 = performance.now();
        v.requestVideoFrameCallback(() => res(Math.round(performance.now() - t0)));
        v.src = src;
        v.play().catch(() => {});
        setTimeout(() => res(null), 60_000);
      }),
    url,
  );
  await ctx.close();
  return ms;
}

async function playback(url) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await ctx.newPage();
  await page.goto(`${base}/blank.html`);
  const q = await page.evaluate(
    (src) =>
      new Promise((res) => {
        const v = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
        v.style.cssText = "position:fixed;inset:0;width:100%;height:100%;object-fit:cover";
        document.body.append(v);
        v.onended = () => {
          const p = v.getVideoPlaybackQuality();
          res({ dropped: p.droppedVideoFrames, total: p.totalVideoFrames });
        };
        v.onerror = () => res({ error: v.error?.message ?? "media error" });
        v.src = src;
        v.play().catch((e) => res({ error: String(e) }));
        setTimeout(() => res({ error: "timeout" }), 60_000);
      }),
    url,
  );
  await ctx.close();
  return q;
}

if (mode === "media") {
  const labDir = a2;
  fs.writeFileSync(path.join(labDir, "blank.html"), "<!doctype html><title>lab</title><body style='margin:0;background:#000'>");
  const out = {};
  for (const design of fs.readdirSync(labDir)) {
    for (const variant of ["desktop", "mobile"]) {
      const dir = path.join(labDir, design, variant);
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir).filter((f) => /\.(mp4|webm)$/.test(f))) {
        const name = file.replace(/\.(mp4|webm)$/, "").replace(/^shipped$/, `shipped-${file.split(".").pop()}`);
        if (!/shipped|crf19|crf28|crf30|baseline/.test(name)) continue; // the candidates and the baselines
        const url = `${base}/${design}/${variant}/${file}`;
        const r = { firstFrameMs: await firstFrame(url, NETWORKS.slow4g), firstFrameFast4gMs: await firstFrame(url, NETWORKS.fast4g), ...(await playback(url)) };
        out[`${design.replace(/^intro-lab-/, "")}/${variant}/${name}`] = r;
        console.log(design, variant, name, JSON.stringify(r));
      }
    }
  }
  fs.writeFileSync(a3, JSON.stringify(out, null, 2));
} else if (mode === "page") {
  const [outDir, label] = [a2, a3];
  fs.mkdirSync(outDir, { recursive: true });
  const VIEWPORTS = [
    ["desktop", { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, null],
    ["mobile", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, { cpu: 4, ...NETWORKS.fast4g }],
  ];
  const results = fs.existsSync(path.join(outDir, "page-metrics.json")) ? JSON.parse(fs.readFileSync(path.join(outDir, "page-metrics.json"), "utf8")) : {};
  const prep = async (ctx, throttle) => {
    const page = await ctx.newPage();
    await page.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));
    if (throttle) {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle.cpu });
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: throttle.latency, downloadThroughput: throttle.down / 8, uploadThroughput: 750e3 / 8 });
    }
    return page;
  };
  const mediaTime = (page, t) => page.waitForFunction((t) => (window.__intro?.frames.at(-1)?.[1] ?? 0) >= t, t, { polling: 50, timeout: 60_000 });
  for (const [tag, opts, throttle] of VIEWPORTS) {
    // 1. Measured playback, recorded, nothing interferes with the film.
    const ctx = await browser.newContext({ ...opts, recordVideo: { dir: outDir, size: opts.viewport } });
    const page = await prep(ctx, throttle);
    await page.addInitScript(INTRO_INIT);
    await page.goto(`${base}/`);
    await page.locator(".intro").waitFor({ state: "hidden", timeout: 60_000 });
    await page.waitForTimeout(1500);
    const m = await page.evaluate(INTRO_RESULT);
    await page.screenshot({ path: path.join(outDir, `${label}-${tag}-selector.png`) });
    const video = page.video();
    await ctx.close();
    fs.renameSync(await video.path(), path.join(outDir, `${label}-intro-to-selector-${tag}.webm`));
    // 2. Lossless stills of the decoded film in the page: poster, sunglasses touch, name reveal.
    const ctx2 = await browser.newContext(opts);
    const p2 = await prep(ctx2, null);
    await p2.addInitScript(INTRO_INIT);
    await p2.goto(`${base}/`, { waitUntil: "commit" });
    await p2.locator(".film__frame img").first().waitFor({ timeout: 30_000 });
    await p2.screenshot({ path: path.join(outDir, `${label}-${tag}-poster.png`) });
    for (const t of [3.2, 4.5]) {
      await mediaTime(p2, t);
      await p2.evaluate(() => document.querySelector(".film__video").pause());
      await p2.waitForTimeout(300); // let the reveal transition settle on the paused frame
      await p2.screenshot({ path: path.join(outDir, `${label}-${tag}-${t}s.png`) });
      await p2.evaluate(() => document.querySelector(".film__video").play());
    }
    await ctx2.close();
    // 3. Reduced motion: no film is downloaded and the selector is there at once.
    const ctx3 = await browser.newContext({ ...opts, reducedMotion: "reduce" });
    const p3 = await prep(ctx3, null);
    let mediaRequests = 0;
    p3.on("request", (r) => /\.(mp4|webm)(\?|$)/.test(r.url()) && mediaRequests++);
    await p3.goto(`${base}/`);
    const heading = p3.locator("#choose-heading");
    await heading.waitFor({ timeout: 10_000 });
    await p3.waitForTimeout(1500);
    const reduced = { mediaRequests, introShown: await p3.locator(".intro").isVisible(), selectorVisible: await heading.isVisible() };
    await p3.screenshot({ path: path.join(outDir, `${label}-${tag}-reduced-motion.png`) });
    await ctx3.close();
    results[`${label}/${tag}`] = { ...m, reducedMotion: reduced };
    console.log(label, tag, JSON.stringify(results[`${label}/${tag}`]));
  }
  fs.writeFileSync(path.join(outDir, "page-metrics.json"), JSON.stringify(results, null, 2));
}
await browser.close();
