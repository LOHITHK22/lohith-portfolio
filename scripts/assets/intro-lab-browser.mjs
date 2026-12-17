// Browser measurements for the intro lab (CI only, .github/workflows/intro-lab.yml).
//   media <baseUrl> <labDir> <out.json>  time to first frame under throttled networks, and dropped frames
//                                         during real-time playback, for each candidate encode
//   page  <siteUrl> <outDir> <label>      records the real page (film -> name reveal -> selector) at
//                                         1440x900 and 390x844
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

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
  for (const [tag, viewport] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, recordVideo: { dir: outDir, size: viewport }, hasTouch: viewport.width < 600 });
    const page = await ctx.newPage();
    await page.route("**/api/ask", (r) => r.fulfill({ json: { answer: "not configured", live: false } }));
    await page.goto(`${base}/`);
    await page.locator(".intro").waitFor({ state: "hidden", timeout: 30_000 });
    await page.waitForTimeout(1500);
    const video = page.video();
    await ctx.close();
    fs.renameSync(await video.path(), path.join(outDir, `${label}-intro-to-selector-${tag}.webm`));
  }
}
await browser.close();
