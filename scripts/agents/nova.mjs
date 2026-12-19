// NOVA: visual quality checks in a real browser, with motion allowed (unlike PRISM's still screenshots).
// For each configured page and viewport it measures: how far any playing video is upscaled and how much of it
// object-fit crops away, the sharpness and edge shimmer of real decoded video frames, the size and contrast of
// key text, whether key content is cut off on a phone, horizontal overflow, long animation frames, and the
// heading typography across pages. evaluateNova() turns measurements into findings (pure, unit-tested);
// ATLAS routes them and PRISM turns them into prompts. NOVA never changes code.
import { result } from "./lib.mjs";

/** Runs in the page (init script): long animation frames and the first presented video frame. */
export const NOVA_INIT = () => {
  window.__nova = { loaf: [], firstVideoFrame: null };
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__nova.loaf.push(Math.round(e.duration)))).observe({ type: "long-animation-frame", buffered: true });
  } catch {}
  document.addEventListener(
    "playing",
    (e) => {
      const v = e.target;
      if (window.__nova.firstVideoFrame != null || !v.requestVideoFrameCallback) return;
      v.requestVideoFrameCallback(() => (window.__nova.firstVideoFrame = Math.round(performance.now())));
    },
    true
  );
};

/** Runs in the page after load. Returns plain measurements; no judgement here. */
export const NOVA_PROBE = async () => {
  const lum = (c) => {
    const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
    const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return { L: 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), a: m[3] ?? 1 };
  };
  const bgOf = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage !== "none" || n.tagName === "VIDEO" || n.querySelector?.(":scope > video, :scope > picture, :scope > img")) return null; // over media: contrast unknown
      const c = lum(s.backgroundColor);
      if (c.a >= 0.99) return c.L;
    }
    return lum("rgb(255,255,255)").L;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05 && r.top < innerHeight;
  };
  // Key text: headings in the first screen and anything marked as the site's name or roles.
  const keys = [...document.querySelectorAll("h1, h2, [data-nova-key], .film__kovuri, .film__roles")].filter(visible).slice(0, 12);
  const text = keys.map((el) => {
    const s = getComputedStyle(el);
    const bg = bgOf(el);
    const fg = lum(s.color).L;
    const contrast = bg == null ? null : Math.round(((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)) * 100) / 100;
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(), text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 40), px: parseFloat(s.fontSize), weight: Number(s.fontWeight) || 400, family: s.fontFamily.split(",")[0].replace(/["']/g, ""),
      contrast, clippedX: r.left < -1 || r.right > innerWidth + 1, clippedText: el.scrollWidth > el.clientWidth + 1 && s.overflow !== "visible",
    };
  });
  const videos = [];
  for (const v of [...document.querySelectorAll("video")].filter((x) => x.currentSrc && x.videoWidth && visible(x))) {
    const r = v.getBoundingClientRect();
    const fit = getComputedStyle(v).objectFit;
    const s = fit === "cover" ? Math.max(r.width / v.videoWidth, r.height / v.videoHeight) : Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
    const shown = fit === "cover" ? (Math.min(r.width, v.videoWidth * s) * Math.min(r.height, v.videoHeight * s)) / (v.videoWidth * s * v.videoHeight * s) : 1;
    // Sharpness and edge shimmer from three consecutive decoded frames (same-origin video only).
    let sharpness = null, shimmer = null;
    try {
      const W = 320, H = Math.round((320 * v.videoHeight) / v.videoWidth);
      const cv = Object.assign(document.createElement("canvas"), { width: W, height: H });
      const cx = cv.getContext("2d", { willReadFrequently: true });
      const grab = () => {
        cx.drawImage(v, 0, 0, W, H);
        const d = cx.getImageData(0, 0, W, H).data;
        const g = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
        return g;
      };
      const frames = [];
      for (let k = 0; k < 3 && !v.paused && !v.ended; k++) {
        await new Promise((res) => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => res()) : setTimeout(res, 34)));
        frames.push(grab());
      }
      if (frames.length === 3) {
        const [a, b, c] = frames;
        let lap = 0, lapN = 0, sh = 0, shN = 0;
        for (let y = 1; y < H - 1; y++)
          for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            const l = 4 * b[i] - b[i - 1] - b[i + 1] - b[i - W] - b[i + W];
            lap += l * l;
            lapN++;
            if (Math.abs(b[i + 1] - b[i - 1]) + Math.abs(b[i + W] - b[i - W]) > 60) {
              sh += Math.abs(c[i] - 2 * b[i] + a[i]); // steady motion ~0; flicker does not cancel
              shN++;
            }
          }
        sharpness = Math.round(lap / lapN);
        shimmer = shN ? Math.round((sh / shN) * 10) / 10 : 0;
      }
    } catch {}
    videos.push({ src: v.currentSrc.replace(location.origin, ""), intrinsic: [v.videoWidth, v.videoHeight], upscale: Math.round(s * devicePixelRatio * 100) / 100, shownFraction: Math.round(shown * 100) / 100, sharpness, shimmer });
  }
  const loaf = window.__nova?.loaf ?? [];
  return {
    overflowX: document.documentElement.scrollWidth - innerWidth,
    text,
    videos,
    firstVideoFrameMs: window.__nova?.firstVideoFrame ?? null,
    animation: { longFrames: loaf.length, over100: loaf.filter((d) => d > 100).length, worstMs: Math.max(0, ...loaf) },
  };
};

const DEFAULTS = { maxUpscale: 1.5, minShownFraction: 0.45, minSharpness: 40, maxShimmer: 6, minKeyTextPx: 14, minContrast: 4.5, minContrastLarge: 3, maxOver100Frames: 2, maxHeadingFamilies: 2 };

/** Findings from NOVA measurements. `screens` = [{ page, viewport: "1440x900", m: <NOVA_PROBE result> }]. */
export function evaluateNova(screens, thresholds = {}) {
  const t = { ...DEFAULTS, ...thresholds };
  const out = [];
  const add = (detector, page, where, value) => out.push({ detector, page, where, value });
  for (const { page, viewport, m } of screens) {
    if (m.overflowX > 1) add("nova-layout", page, viewport, `page is ${m.overflowX}px wider than the screen`);
    for (const v of m.videos) {
      if (v.upscale > t.maxUpscale) add("nova-video-clarity", page, viewport, `${v.src} (${v.intrinsic.join("x")}) shown at ${v.upscale}x its native pixels`);
      if (v.sharpness != null && v.sharpness < t.minSharpness) add("nova-video-clarity", page, viewport, `${v.src}: frame sharpness ${v.sharpness} (min ${t.minSharpness})`);
      if (v.shownFraction < t.minShownFraction) add("nova-mobile-crop", page, viewport, `${v.src}: only ${Math.round(v.shownFraction * 100)}% of the frame is visible`);
      if (v.shimmer != null && v.shimmer > t.maxShimmer) add("nova-video-shimmer", page, viewport, `${v.src}: edge shimmer ${v.shimmer} (max ${t.maxShimmer})`);
    }
    for (const x of m.text) {
      const large = x.px >= 24 || (x.px >= 18.66 && x.weight >= 700);
      if (x.px < t.minKeyTextPx) add("nova-typography", page, viewport, `"${x.text}" ${x.px}px (min ${t.minKeyTextPx})`);
      if (x.contrast != null && x.contrast < (large ? t.minContrastLarge : t.minContrast)) add("nova-typography", page, viewport, `"${x.text}" contrast ${x.contrast}:1`);
      if ((x.clippedX || x.clippedText) && /^390/.test(viewport)) add("nova-mobile-crop", page, viewport, `"${x.text}" is cut off`);
    }
    if (m.animation.over100 > t.maxOver100Frames) add("nova-animation", page, viewport, `${m.animation.over100} frames over 100 ms (worst ${m.animation.worstMs} ms) in the first seconds`);
  }
  const families = new Set(screens.flatMap((s) => s.m.text.filter((x) => x.tag === "h1").map((x) => x.family)));
  if (families.size > t.maxHeadingFamilies) add("nova-consistency", "*", "h1", `${families.size} different h1 font families: ${[...families].join(", ")}`);
  return out;
}

export async function runNova({ config, capture }) {
  let screens;
  try {
    screens = await capture();
  } catch (e) {
    return result("NOVA", "failure", `Visual checks could not run: ${e.message.split("\n")[0]}`, { errors: [e.message], screens: [] });
  }
  const findings = evaluateNova(screens, config.nova?.thresholds);
  const vids = screens.flatMap((s) => s.m.videos.map((v) => `${s.page}@${s.viewport} ${v.intrinsic.join("x")} x${v.upscale}`));
  const summary = `${screens.length} screen(s) checked in motion; ${vids.length ? `video: ${vids.join(", ")}` : "no playing video found"}; ${findings.length} finding(s).`;
  return result("NOVA", "success", summary, {
    screens: screens.map(({ page, viewport, m }) => ({ page, viewport, ...m })),
    detectorFindings: findings,
    findings: findings.map((f) => ({ title: `${f.page} @ ${f.where}: ${f.value}`, detail: f.detector })),
  });
}
