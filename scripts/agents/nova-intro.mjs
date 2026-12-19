// NOVA · intro inspection: checks the real cinematic intro in a browser (CI only). Loads the page, lets the film
// play untouched, and measures it with the probe below (a copy of scripts/assets/intro-probe.mjs on the cinematic
// branch; keep them in step). evaluateIntro() turns the measurements into findings (pure, unit-tested).
//   node scripts/agents/nova-intro.mjs --site http://localhost:3200 --out out/nova-intro
// Evidence written to --out: measurements.json, findings.json, screenshots, a Playwright trace and a recording
// per viewport. NOVA never changes the film or the page.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { ROOT } from "./lib.mjs";

/** addInitScript: runs before the page's own scripts. */
export const INTRO_INIT = () => {
  const S = (window.__intro = { loaf: [], beats: {}, frames: [], firstFrame: null, playingAt: null, posterAtPlay: null, endedAt: null, selectorAt: null, maxGapMs: null, occlusion: null, errors: [] });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => S.loaf.push({ d: Math.round(e.duration), t: Math.round(e.startTime) }))).observe({ type: "long-animation-frame", buffered: true });
  } catch {}
  const visible = (el) => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > innerHeight) return false;
    let o = 1;
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === "none" || s.visibility === "hidden") return false;
      o *= Number(s.opacity);
    }
    return o > 0.5;
  };
  const filmVisible = () => {
    const f = document.querySelector(".intro");
    if (!f) return false;
    const s = getComputedStyle(f);
    return s.display !== "none" && Number(s.opacity) > 0.05;
  };
  // Is LOHITH behind him? In a decoded frame, find the brightest horizontal band (the letters) and compare the
  // centre (where he stands) with the sides: letters in front would make the centre as bright as the sides.
  const occlusion = (v) => {
    const W = 480, H = Math.round((480 * v.videoHeight) / v.videoWidth);
    const cx = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true });
    cx.drawImage(v, 0, 0, W, H);
    const d = cx.getImageData(0, 0, W, H).data;
    const bright = (x, y) => { const i = (y * W + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] > 150; };
    const frac = (y0, y1, x0, x1) => { let n = 0, b = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { n++; b += bright(x, y); } return b / Math.max(1, n); };
    // Every row where the letters show on both sides; he is in front if, in a run of those rows (2% of the height),
    // the centre stays dark. Letters in front of him would make the centre bright in every letter row. (The single
    // brightest row was used before: in the portrait film that is the top of the letters, above his head.)
    const cx0 = Math.round(W * 0.46), cx1 = Math.round(W * 0.54);
    const rows = [];
    for (let y = Math.round(H * 0.05); y < H * 0.6; y++) {
      const sd = (frac(y, y + 1, Math.round(W * 0.06), Math.round(W * 0.38)) + frac(y, y + 1, Math.round(W * 0.62), Math.round(W * 0.94))) / 2;
      if (sd >= 0.2) rows.push({ y, sd, c: frac(y, y + 1, cx0, cx1) });
    }
    const hidden = rows.filter((r) => r.c <= 0.35 * r.sd);
    const mean = (xs, k) => (xs.length ? xs.reduce((n, r) => n + r[k], 0) / xs.length : 0);
    const band = hidden.length ? hidden : rows;
    const by = band.length ? band[Math.floor(band.length / 2)].y : 0;
    return {
      at: Math.round(v.currentTime * 100) / 100, bandY: Math.round((by / H) * 100) / 100, letterRows: rows.length, hiddenRows: hidden.length,
      sides: Math.round(mean(band, "sd") * 100) / 100, centre: Math.round(mean(band, "c") * 100) / 100,
      subjectInFront: hidden.length >= Math.max(2, Math.round(H * 0.02)),
    };
  };
  document.addEventListener("error", (e) => e.target?.tagName === "VIDEO" && S.errors.push(e.target.error?.message ?? "media error"), true);
  document.addEventListener(
    "playing",
    (e) => {
      const v = e.target;
      if (v.tagName !== "VIDEO" || S.playingAt != null) return;
      S.playingAt = Math.round(performance.now());
      const poster = document.querySelector(".film__frame img");
      S.posterAtPlay = Boolean(poster?.complete && poster.naturalWidth > 0);
      const frame = (now, meta) => {
        if (S.firstFrame == null) S.firstFrame = Math.round(now);
        S.frames.push([Math.round(now), Math.round(meta.mediaTime * 1000) / 1000]);
        if (!S.occlusion && meta.mediaTime >= 4.5) try { S.occlusion = occlusion(v); } catch (err) { S.occlusion = { error: String(err) }; }
        if (!v.ended) v.requestVideoFrameCallback(frame);
      };
      v.requestVideoFrameCallback(frame);
      v.addEventListener("ended", () => {
        S.endedAt = Math.round(performance.now());
        S.quality = (({ droppedVideoFrames, totalVideoFrames }) => ({ dropped: droppedVideoFrames, total: totalVideoFrames }))(v.getVideoPlaybackQuality());
        S.media = { src: v.currentSrc.replace(location.origin, ""), duration: Math.round(v.duration * 100) / 100, width: v.videoWidth, height: v.videoHeight };
        let gap = 0, worst = 0;
        const t = setInterval(() => {
          const sel = visible(document.getElementById("choose-heading"));
          if (!sel && !filmVisible()) worst = Math.max(worst, (gap += 25));
          else gap = 0;
          if (sel && S.selectorAt == null) S.selectorAt = Math.round(performance.now());
          if (S.selectorAt != null || performance.now() - S.endedAt > 6000) { S.maxGapMs = worst; clearInterval(t); }
        }, 25);
      });
    },
    true
  );
  new MutationObserver((ms) => {
    for (const m of ms) {
      const el = m.target;
      if (!el.classList?.contains("intro")) continue;
      const v = el.querySelector("video");
      const beat = el.dataset.beat, mode = el.dataset.mode;
      if (beat && S.beats[beat] == null) S.beats[beat] = v && !v.paused ? Math.round(v.currentTime * 100) / 100 : `still+${Math.round(performance.now())}`;
      if (mode) S.mode = mode;
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-beat", "data-mode"] });
};

/** After the intro has finished: plain numbers. */
export const INTRO_RESULT = () => {
  const S = window.__intro;
  const f = S.frames;
  let stalls = 0, worstGap = 0;
  for (let i = 1; i < f.length; i++) {
    const d = f[i][0] - f[i - 1][0];
    worstGap = Math.max(worstGap, d);
    if (d > 84) stalls++; // > 2.5 frame intervals at 30 fps without a new frame
  }
  return {
    media: S.media ?? null, mode: S.mode ?? "video", errors: S.errors,
    firstFrameMs: S.firstFrame, posterAtPlay: S.posterAtPlay,
    beats: S.beats, presentedFrames: f.length, quality: S.quality ?? null, stalls, worstFrameGapMs: worstGap,
    longFrames: {
      over50: S.loaf.filter((x) => x.d > 50).length, over100: S.loaf.filter((x) => x.d > 100).length, worstMs: Math.max(0, ...S.loaf.map((x) => x.d)),
      // Where the frames over 100 ms fall: before the film plays (page load), while it plays, or after it ends.
      over100At: S.loaf.filter((x) => x.d > 100).map((x) => ({ ms: x.d, phase: S.playingAt == null || x.t < S.playingAt ? "load" : S.endedAt == null || x.t < S.endedAt ? "film" : "after" })),
    },
    transition: S.endedAt ? { endedToSelectorMs: S.selectorAt ? S.selectorAt - S.endedAt : null, maxBlankGapMs: S.maxGapMs } : null,
    occlusion: S.occlusion,
  };
};

// The approved film (Phase 4.8): cut B, 5.33 s; desktop renditions at 1080p, 1440p and 2160p, the portrait
// film at 1080x1920 (components/cinematic/introFilm.json on the cinematic branch).
export const INTRO_EXPECT = {
  durationS: 5.33, durationTolS: 0.3,
  dims: { desktop: [[1920, 1080], [2560, 1440], [3840, 2160]], mobile: [[1080, 1920]] },
  beats: { kovuri: 3.0, roles: 3.4 }, beatTolS: 0.25,
  maxFirstFrameMs: { desktop: 2500, mobile: 3500 },
  maxDroppedPct: 2, maxStalls: 3, maxLongFramesOver100: 2, maxBlankGapMs: 100, maxSelectorAfterEndMs: 1500,
};

/** Findings (detector, page, where, value) from one inspection: [{ viewport, m, reduced }]. */
export function evaluateIntro(results, expect = INTRO_EXPECT) {
  const out = [];
  const add = (detector, where, value) => out.push({ detector, page: "/", where, value });
  for (const { viewport, m, reduced } of results) {
    const form = viewport.startsWith("mobile") ? "mobile" : "desktop";
    if (!m.media) {
      add("nova-intro-playback", viewport, `the film did not play to the end (mode ${m.mode}${m.errors?.length ? `, errors: ${m.errors.join("; ")}` : ""})`);
      continue;
    }
    if (Math.abs(m.media.duration - expect.durationS) > expect.durationTolS) add("nova-intro-playback", viewport, `duration ${m.media.duration} s (expected ${expect.durationS} s)`);
    if (!expect.dims[form].some(([w, h]) => w === m.media.width && h === m.media.height)) add("nova-intro-playback", viewport, `${m.media.width}x${m.media.height} is not an expected ${form} size`);
    if (!m.posterAtPlay) add("nova-intro-poster", viewport, "the poster was not on screen before the first frame");
    if (m.firstFrameMs == null || m.firstFrameMs > expect.maxFirstFrameMs[form]) add("pulse-video-startup", viewport, `first frame at ${m.firstFrameMs} ms (limit ${expect.maxFirstFrameMs[form]})`);
    for (const [beat, at] of Object.entries(expect.beats)) {
      const got = m.beats?.[beat];
      if (typeof got !== "number" || Math.abs(got - at) > expect.beatTolS) add("nova-intro-timing", viewport, `${beat} revealed at ${got} (expected ${at} s on the video clock)`);
    }
    if (m.quality && m.quality.total && (m.quality.dropped / m.quality.total) * 100 > expect.maxDroppedPct) add("nova-animation", viewport, `${m.quality.dropped}/${m.quality.total} frames dropped`);
    if (m.stalls > expect.maxStalls) add("nova-animation", viewport, `${m.stalls} playback stalls (worst gap ${m.worstFrameGapMs} ms)`);
    if (m.longFrames?.over100 > expect.maxLongFramesOver100) add("nova-animation", viewport, `${m.longFrames.over100} long animation frames over 100 ms (worst ${m.longFrames.worstMs} ms)`);
    if (!m.occlusion || m.occlusion.error || !m.occlusion.subjectInFront) add("nova-intro-layering", viewport, `LOHITH not verified behind the subject (${JSON.stringify(m.occlusion)})`);
    const tr = m.transition;
    if (!tr || tr.endedToSelectorMs == null || tr.endedToSelectorMs > expect.maxSelectorAfterEndMs) add("nova-intro-transition", viewport, `selector after the film: ${tr?.endedToSelectorMs ?? "never"} ms`);
    if (tr && tr.maxBlankGapMs > expect.maxBlankGapMs) add("nova-intro-transition", viewport, `${tr.maxBlankGapMs} ms with neither film nor selector on screen`);
    if (reduced && (reduced.mediaRequests > 0 || reduced.introShown || !reduced.selectorVisible)) add("nova-intro-reduced-motion", viewport, `reduced motion: ${reduced.mediaRequests} video request(s), intro shown ${reduced.introShown}, selector visible ${reduced.selectorVisible}`);
  }
  return out;
}

const VIEWPORTS = [
  ["desktop-1920", { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 }, null],
  ["desktop-1440", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, null],
  ["mobile-390", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, { cpu: 4, latency: 40, down: 9e6 }],
];

export async function inspectIntro({ site, outDir, channel = process.env.PW_CHANNEL || "chrome" }) {
  const { chromium } = createRequire(path.join(ROOT, "package.json"))("@playwright/test");
  const browser = await chromium.launch({ channel, args: ["--autoplay-policy=no-user-gesture-required"] });
  fs.mkdirSync(outDir, { recursive: true });
  const results = [];
  try {
    for (const [viewport, opts, throttle] of VIEWPORTS) {
      const ctx = await browser.newContext({ ...opts, recordVideo: { dir: outDir, size: opts.viewport } });
      await ctx.tracing.start({ screenshots: true, snapshots: true });
      const page = await ctx.newPage();
      if (throttle) {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle.cpu });
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: throttle.latency, downloadThroughput: throttle.down / 8, uploadThroughput: 750e3 / 8 });
      }
      await page.addInitScript(INTRO_INIT);
      await page.goto(`${site}/`);
      // Evidence screenshots while it plays (taken from outside the page; the film is not paused).
      for (const t of [0.5, 3.2, 4.6]) {
        await page.waitForFunction((t) => (window.__intro?.frames.at(-1)?.[1] ?? 0) >= t, t, { polling: 50, timeout: 60_000 }).catch(() => {});
        await page.screenshot({ path: path.join(outDir, `${viewport}-${t}s.png`) });
      }
      await page.locator(".intro").waitFor({ state: "hidden", timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(outDir, `${viewport}-selector.png`) });
      const m = await page.evaluate(INTRO_RESULT);
      await ctx.tracing.stop({ path: path.join(outDir, `${viewport}-trace.zip`) });
      const video = page.video();
      await ctx.close();
      fs.renameSync(await video.path(), path.join(outDir, `${viewport}-recording.webm`));
      // Reduced motion: no film is downloaded and the selector is there at once.
      const rctx = await browser.newContext({ ...opts, reducedMotion: "reduce" });
      const rp = await rctx.newPage();
      let mediaRequests = 0;
      rp.on("request", (r) => /\.(mp4|webm)(\?|$)/.test(r.url()) && mediaRequests++);
      await rp.goto(`${site}/`);
      await rp.locator("#choose-heading").waitFor({ timeout: 15_000 }).catch(() => {});
      await rp.waitForTimeout(1500);
      const reduced = { mediaRequests, introShown: await rp.locator(".intro").isVisible(), selectorVisible: await rp.locator("#choose-heading").isVisible() };
      await rp.screenshot({ path: path.join(outDir, `${viewport}-reduced-motion.png`) });
      await rctx.close();
      results.push({ viewport, m, reduced });
      console.log(viewport, JSON.stringify({ m, reduced }));
    }
  } finally {
    await browser.close();
  }
  const findings = evaluateIntro(results);
  fs.writeFileSync(path.join(outDir, "measurements.json"), JSON.stringify(results, null, 2));
  fs.writeFileSync(path.join(outDir, "findings.json"), JSON.stringify(findings, null, 2));
  return { results, findings };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("nova-intro.mjs")) {
  const a = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean).map((x) => x.trim().split(/\s+/)));
  const { findings } = await inspectIntro({ site: a.site ?? "http://localhost:3200", outDir: a.out ?? "nova-intro" });
  console.log(`${findings.length} finding(s)`);
  for (const f of findings) console.log(`- ${f.detector} @ ${f.where}: ${f.value}`);
}
