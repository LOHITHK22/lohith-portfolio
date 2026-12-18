"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { markIntroSeen } from "@/lib/experiencePreference";
import { IDENTITY, INTRO, RENDITIONS, pickIntroRendition, type Rendition } from "./introMedia";

const FLY_MS = 700; // the film settles into the home band
const FADE_MS = 600; // fallback when there is no band to land in
const STILL_MS = 4200; // length of the still fallback (end frame + the same reveal on a timer)

/** Stops decoding and lets the browser drop the film's buffers (a 4K film holds hundreds of MB while loaded). */
function release(video: HTMLVideoElement) {
  video.pause();
  if (!video.hasAttribute("src")) return;
  video.removeAttribute("src");
  video.load();
}

/**
 * Animates the whole intro so its picture lands exactly on the home band's copy of the same last frame:
 * scale and offset map the film's object-fit: cover picture onto the band image's box, and a clip-path
 * shrinks the visible area to the band. One image throughout, so there is never a second portrait, a black frame or a jump.
 */
function flyToBand(root: HTMLElement, portrait: boolean): Animation | null {
  const band = document.querySelector<HTMLElement>(".home-band");
  const img = band?.querySelector("img");
  if (!band || !img || typeof root.animate !== "function") return null;
  const B = band.getBoundingClientRect();
  const I = img.getBoundingClientRect(); // the whole frame, at its own aspect ratio
  if (B.height < 8 || B.bottom <= 0 || B.top >= window.innerHeight || I.width < 8) return null;
  const { width: iw, height: ih } = portrait ? INTRO.mobileSize : INTRO.desktopSize;
  const vw = root.clientWidth;
  const vh = root.clientHeight;
  const sf = Math.max(vw / iw, vh / ih); // the film: object-fit cover, centred
  const xf = (vw - iw * sf) / 2;
  const yf = (vh - ih * sf) / 2;
  const s = I.width / (iw * sf);
  const tx = I.left - xf * s;
  const ty = I.top - yf * s;
  const inset = `inset(${(B.top - ty) / s}px ${vw - (B.right - tx) / s}px ${vh - (B.bottom - ty) / s}px ${(B.left - tx) / s}px)`;
  return root.animate(
    [
      { transform: "translate(0px, 0px) scale(1)", clipPath: "inset(0px 0px 0px 0px)" },
      { transform: `translate(${tx}px, ${ty}px) scale(${s})`, clipPath: inset },
    ],
    { duration: FLY_MS, easing: "cubic-bezier(0.22, 0.61, 0.12, 1)", fill: "forwards" },
  );
}

/**
 * First-visit intro: the real walking film (Design A, see docs/INTRO_VIDEO.md). LOHITH is baked into the film
 * behind the subject; KOVURI and the roles are live text revealed from the video clock (INTRO.beats). It ends
 * when the film ends, on Skip or on Escape: the picture then settles into the home band above the selector,
 * which is interactive from the moment the transition starts.
 *
 * The film's source is set only when the intro actually plays, so returning visitors (hidden before paint
 * by the gate in app/page.tsx), reduced motion and no-JS never download it. If the film cannot play (data
 * saver, autoplay refused, codec or network error) the last frame is shown with the same reveal instead.
 */
export function CinematicIntro() {
  const [state, setState] = useState<"playing" | "leaving" | "done">("playing");
  const [still, setStill] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const finish = useCallback(() => {
    const video = videoRef.current;
    // Skipped mid-film: show the last frame first, so the picture that settles is the band's picture.
    if (video && !video.ended && rootRef.current?.dataset.mode !== "still") {
      rootRef.current?.setAttribute("data-skipped", "");
      setStill(true);
    }
    video?.pause();
    setState((s) => (s === "playing" ? "leaving" : s));
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    const param = new URLSearchParams(window.location.search).get("intro");
    if (html.dataset.intro === "skip" || param === "skip") {
      setState("done");
      return;
    }
    const root = rootRef.current!;
    const video = videoRef.current!;
    const main = document.getElementById("main-content");
    main?.setAttribute("inert", "");
    root.querySelector<HTMLButtonElement>(".intro__skip")?.focus({ preventScroll: true });

    const cleanups: (() => void)[] = [];
    const later = (fn: () => void, ms: number) => {
      const t = window.setTimeout(fn, ms);
      cleanups.push(() => window.clearTimeout(t));
    };
    const listen = <K extends keyof HTMLVideoElementEventMap>(type: K, fn: () => void) => {
      video.addEventListener(type, fn);
      cleanups.push(() => video.removeEventListener(type, fn));
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish();
    window.addEventListener("keydown", onKey);
    cleanups.push(() => window.removeEventListener("keydown", onKey));

    const setBeat = (t: number) => {
      root.dataset.beat = t >= INTRO.beats.roles ? "roles" : t >= INTRO.beats.kovuri ? "kovuri" : "word";
    };
    const goStill = () => {
      if (root.dataset.mode === "still") return;
      root.dataset.mode = "still";
      release(video);
      setStill(true);
      later(() => setBeat(INTRO.beats.kovuri), 500);
      later(() => setBeat(INTRO.beats.roles), 900);
      later(finish, STILL_MS);
    };

    const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
    const viewer = {
      portrait: window.matchMedia(INTRO.portraitQuery).matches,
      width: window.innerWidth,
      height: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      saveData: nav.connection?.saveData,
      effectiveType: nav.connection?.effectiveType,
      canPlay: (type: string) => video.canPlayType(type) !== "",
    };
    // Above 1080p, step down until the device says it decodes the file smoothly (unknown counts as yes).
    const choose = async (list: readonly Rendition[]): Promise<Rendition | null> => {
      const r = pickIntroRendition(list, viewer);
      if (!r || r.width * r.height <= 1920 * 1080 || !navigator.mediaCapabilities) return r;
      const info = await navigator.mediaCapabilities
        .decodingInfo({ type: "file", video: { contentType: r.type, width: r.width, height: r.height, bitrate: 8e6, framerate: 30 } })
        .catch(() => null);
      return !info || info.smooth ? r : choose(list.filter((x) => x.width * x.height < r.width * r.height));
    };

    const start = (r: Rendition | null) => {
      if (!r) return goStill();
      video.src = r.src;
      // Beats follow the video clock (also when seeked or paused), not a parallel timer.
      const tick = () => setBeat(video.currentTime);
      let rvfc = 0;
      const frame = () => {
        tick();
        rvfc = video.requestVideoFrameCallback(frame);
      };
      if ("requestVideoFrameCallback" in video) {
        rvfc = video.requestVideoFrameCallback(frame);
        cleanups.push(() => video.cancelVideoFrameCallback(rvfc));
      }
      listen("timeupdate", tick);
      listen("seeked", tick);
      listen("playing", () => root.setAttribute("data-playing", ""));
      listen("ended", finish);
      listen("error", goStill);
      video.play().catch(goStill);
    };
    let cancelled = false;
    cleanups.push(() => (cancelled = true));
    choose(RENDITIONS).then((r) => !cancelled && start(r), goStill);
    // Nothing playing after a few seconds (very slow network): stop waiting and show the still.
    later(() => video.currentTime === 0 && goStill(), 3500);

    return () => {
      cleanups.forEach((fn) => fn());
      release(video);
      main?.removeAttribute("inert");
    };
  }, [finish]);

  useEffect(() => {
    if (state !== "leaving") return;
    markIntroSeen();
    const html = document.documentElement;
    const root = rootRef.current!;
    // The selector is usable as soon as it starts to appear; it rises in under the settling picture.
    document.getElementById("main-content")?.removeAttribute("inert");
    html.dataset.reveal = "";
    let anim: Animation | null = null;
    let over = false;
    let t2 = 0;
    const end = () => {
      if (over) return;
      over = true;
      if (videoRef.current) release(videoRef.current);
      html.dataset.intro = "skip";
      setState("done");
      document.getElementById("choose-heading")?.focus({ preventScroll: true });
    };
    const go = () => {
      anim = flyToBand(root, window.matchMedia(INTRO.portraitQuery).matches);
      if (anim) {
        root.classList.add("is-flying");
        anim.finished.then(end, end);
      } else {
        root.classList.add("is-fading");
        t2 = window.setTimeout(end, FADE_MS);
      }
    };
    // After a Skip the picture cuts to the last frame first (the band shows that frame), then settles.
    const t1 = window.setTimeout(go, root.hasAttribute("data-skipped") ? 280 : 0);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      anim?.cancel();
    };
  }, [state]);

  if (state === "done") return null;

  return (
    <div ref={rootRef} className={`intro film ${state === "leaving" ? "is-leaving" : ""}`} data-beat="word" aria-label="Introduction" role="region">
      {/* The film's first frame, so the screen is never empty while the video starts. */}
      <picture className="film__frame">
        <source media={INTRO.portraitQuery} srcSet={INTRO.mobile.firstSrcSet} sizes="max(100vw, 56.25vh)" {...INTRO.mobileSize} />
        {/* eslint-disable-next-line @next/next/no-img-element -- static poster, sized by CSS */}
        <img src={INTRO.desktop.first} srcSet={INTRO.desktop.firstSrcSet} sizes="max(100vw, 177.78vh)" alt="" {...INTRO.desktopSize} fetchPriority="high" decoding="async" />
      </picture>
      <video ref={videoRef} className="film__video" muted playsInline preload="auto" disablePictureInPicture aria-hidden="true" tabIndex={-1} />
      {still && (
        <picture className="film__frame film__frame--end">
          <source media={INTRO.portraitQuery} srcSet={INTRO.mobile.endSrcSet} sizes="max(100vw, 56.25vh)" {...INTRO.mobileSize} />
          {/* eslint-disable-next-line @next/next/no-img-element -- static still, sized by CSS */}
          <img src={INTRO.desktop.end} srcSet={INTRO.desktop.endSrcSet} sizes="max(100vw, 177.78vh)" alt="" {...INTRO.desktopSize} decoding="async" />
        </picture>
      )}
      <div className="film__vignette" />
      <p className="sr-only">Lohith Kovuri. {IDENTITY.join(", ")}.</p>
      <div className="film__second" aria-hidden="true">
        <span className="film__kovuri">KOVURI</span>
        <span className="film__roles">
          {IDENTITY.map((r) => (
            <span key={r}>{r.toUpperCase()}</span>
          ))}
        </span>
      </div>
      <button type="button" className="intro__skip cine-focus" onClick={finish}>
        Skip intro <span className="intro__esc" aria-hidden="true">· Esc</span>
      </button>
    </div>
  );
}
