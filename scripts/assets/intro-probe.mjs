// In-page instrumentation for the real intro (CI only; see intro-lab-browser.mjs). Measurements only, no judgement.
// A copy of this probe also lives in scripts/agents/nova-intro.mjs on the agents branch (NOVA); keep them in step.

/** addInitScript: runs before the page's own scripts. */
export const INTRO_INIT = () => {
  const S = (window.__intro = { loaf: [], beats: {}, frames: [], firstFrame: null, playingAt: null, posterAtPlay: null, endedAt: null, selectorAt: null, maxGapMs: null, occlusion: null, errors: [] });
  try {
    new PerformanceObserver((l) => l.getEntries().forEach((e) => S.loaf.push(Math.round(e.duration)))).observe({ type: "long-animation-frame", buffered: true });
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
    let best = 0, by = 0;
    for (let y = Math.round(H * 0.05); y < H * 0.6; y++) { const f = frac(y, y + 1, 0, W); if (f > best) { best = f; by = y; } }
    const y0 = Math.max(0, by - Math.round(H * 0.02)), y1 = Math.min(H, by + Math.round(H * 0.02));
    const centre = frac(y0, y1, Math.round(W * 0.46), Math.round(W * 0.54));
    const sides = (frac(y0, y1, Math.round(W * 0.06), Math.round(W * 0.38)) + frac(y0, y1, Math.round(W * 0.62), Math.round(W * 0.94))) / 2;
    return { at: Math.round(v.currentTime * 100) / 100, bandY: Math.round((by / H) * 100) / 100, sides: Math.round(sides * 100) / 100, centre: Math.round(centre * 100) / 100, subjectInFront: sides >= 0.2 && centre <= 0.35 * sides };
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
    longFrames: { over50: S.loaf.filter((d) => d > 50).length, over100: S.loaf.filter((d) => d > 100).length, worstMs: Math.max(0, ...S.loaf) },
    transition: S.endedAt ? { endedToSelectorMs: S.selectorAt ? S.selectorAt - S.endedAt : null, maxBlankGapMs: S.maxGapMs } : null,
    occlusion: S.occlusion,
  };
};
