"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { markIntroSeen } from "@/lib/experiencePreference";
import { IDENTITY, INTRO, RENDITIONS, pickIntroRendition, type Rendition } from "./introMedia";

const LEAVE_MS = 1100; // matches --m-scene
const STILL_MS = 4200; // length of the still fallback (end frame + the same reveal on a timer)

/**
 * First-visit intro: the real walking film (assets/source/lohith-intro.mp4, built by
 * scripts/assets/build-intro.py). LOHITH is baked into the film behind the subject; KOVURI and the roles are
 * live text revealed from the video clock at timestamps measured from the footage (INTRO.beats). It ends
 * when the film ends, on Skip or on Escape, and hands focus to the selector.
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
    videoRef.current?.pause();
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
      video.pause();
      setStill(true);
      later(() => setBeat(INTRO.beats.kovuri), 500);
      later(() => setBeat(INTRO.beats.roles), 900);
      later(finish, STILL_MS);
    };

    const nav = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string; downlink?: number } };
    const viewer = {
      portrait: window.matchMedia(INTRO.portraitQuery).matches,
      width: window.innerWidth,
      height: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      saveData: nav.connection?.saveData,
      effectiveType: nav.connection?.effectiveType,
      downlinkMbps: nav.connection?.downlink,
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
      main?.removeAttribute("inert");
    };
  }, [finish]);

  useEffect(() => {
    if (state !== "leaving") return;
    markIntroSeen();
    document.getElementById("main-content")?.removeAttribute("inert");
    const t = window.setTimeout(() => {
      document.documentElement.dataset.intro = "skip";
      setState("done");
      document.getElementById("choose-heading")?.focus({ preventScroll: true });
    }, LEAVE_MS);
    return () => window.clearTimeout(t);
  }, [state]);

  if (state === "done") return null;

  return (
    <div ref={rootRef} className={`intro film ${state === "leaving" ? "is-leaving" : ""}`} data-beat="word" aria-label="Introduction" role="region">
      {/* The film's first frame, so the screen is never empty while the video starts. */}
      <picture className="film__frame">
        <source media={INTRO.portraitQuery} srcSet={INTRO.mobile.firstSrcSet} sizes="max(100vw, 56.25vh)" width={608} height={1080} />
        {/* eslint-disable-next-line @next/next/no-img-element -- static poster, sized by CSS */}
        <img src={INTRO.desktop.first} srcSet={INTRO.desktop.firstSrcSet} sizes="max(100vw, 177.78vh)" alt="" width={1600} height={900} fetchPriority="high" decoding="async" />
      </picture>
      <video ref={videoRef} className="film__video" muted playsInline preload="auto" disablePictureInPicture aria-hidden="true" tabIndex={-1} />
      {still && (
        <picture className="film__frame film__frame--end">
          <source media={INTRO.portraitQuery} srcSet={INTRO.mobile.end} width={608} height={1080} />
          {/* eslint-disable-next-line @next/next/no-img-element -- static still, sized by CSS */}
          <img src={INTRO.desktop.end} alt="" width={1600} height={900} decoding="async" />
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
        Skip intro <span aria-hidden="true">· Esc</span>
      </button>
    </div>
  );
}
