"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Stage } from "./Stage";
import { markIntroSeen } from "@/lib/experiencePreference";

const FULL_MS = 4600;
const LITE_MS = 3800;
const LEAVE_MS = 1100; // matches --m-scene

/**
 * First-visit intro overlay. The timeline itself is CSS (`.intro-playing` in design-system.css);
 * this controller only decides whether to play, adapts to weak devices, handles Skip / Escape,
 * moves the warm light with the pointer, and hands focus to the selector when it ends.
 * Returning visitors and reduced-motion users never see it (the inline gate in app/page.tsx hides
 * it before paint), and it never runs on other routes.
 */
export function CinematicIntro() {
  const [state, setState] = useState<"playing" | "leaving" | "done">("playing");
  const rootRef = useRef<HTMLDivElement>(null);

  const finish = useCallback(() => {
    setState((s) => (s === "playing" ? "leaving" : s));
  }, []);

  useEffect(() => {
    const html = document.documentElement;
    const param = new URLSearchParams(window.location.search).get("intro");
    if (html.dataset.intro === "skip" || (param === "skip")) {
      setState("done");
      return;
    }
    const root = rootRef.current!;
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    const lite =
      (nav.deviceMemory ?? 8) <= 4 ||
      nav.connection?.saveData === true ||
      (navigator.hardwareConcurrency ?? 8) <= 4 ||
      window.matchMedia("(max-width: 640px)").matches;
    root.classList.toggle("is-lite", lite);

    const main = document.getElementById("main-content");
    main?.setAttribute("inert", "");
    root.querySelector<HTMLButtonElement>(".intro__skip")?.focus({ preventScroll: true });

    const timer = window.setTimeout(finish, lite ? LITE_MS : FULL_MS);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && finish();
    window.addEventListener("keydown", onKey);

    // Interactive key light and camera drift (fine pointers only), rAF-throttled, no React re-renders.
    const stage = root.querySelector<HTMLElement>("[data-stage]");
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      if (raf || !stage) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        stage.style.setProperty("--lx", `${(e.clientX / window.innerWidth) * 100}%`);
        stage.style.setProperty("--ly", `${(e.clientY / window.innerHeight) * 100}%`);
        stage.style.setProperty("--cx", ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
        stage.style.setProperty("--cy", ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      });
    };
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (fine) window.addEventListener("pointermove", onMove);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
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
    <div ref={rootRef} className={`intro intro-playing ${state === "leaving" ? "is-leaving" : ""}`} aria-label="Introduction" role="region">
      <Stage variant="full" priority />
      <button type="button" className="intro__skip cine-focus" onClick={finish}>
        Skip intro <span aria-hidden="true">· Esc</span>
      </button>
    </div>
  );
}
