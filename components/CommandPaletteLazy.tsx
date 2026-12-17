"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const load = () => import("./CommandPalette");
// `ssr: false` is only permitted inside a Client Component, so the dynamic() call lives here.
const CommandPalette = dynamic(() => load().then((m) => m.CommandPalette), { ssr: false });

/** Runs `fn` once the page has loaded and the main thread is idle (never competes with first paint). */
export function whenIdle(fn: () => void) {
  const go = () => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout: 4000 });
    else setTimeout(fn, 1500); // Safari has no requestIdleCallback
  };
  if (document.readyState === "complete") go();
  else window.addEventListener("load", go, { once: true });
}

type EarlyWindow = Window & { __lkPalette?: boolean; __lkPaletteOff?: () => void };

// Runs inline while the HTML is parsed, so Ctrl/Cmd+K pressed before React hydrates (when the effect below
// has not registered its listener yet) is remembered instead of lost. The effect replays it and removes this.
const EARLY_KEY_SCRIPT = `(function(){var w=window;if(w.__lkPaletteOff)return;function k(e){if((e.metaKey||e.ctrlKey)&&e.key&&e.key.toLowerCase()==="k"){e.preventDefault();w.__lkPalette=true}}w.addEventListener("keydown",k);w.__lkPaletteOff=function(){w.removeEventListener("keydown",k)}})();`;

/**
 * The command menu is closed until someone asks for it, so its code is not part of page load: it is
 * fetched when the page is idle, and mounted (already open) on the first Ctrl/Cmd+K or menu button press.
 */
export function CommandPaletteLazy() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    const w = window as EarlyWindow;
    w.__lkPaletteOff?.();
    if (w.__lkPalette) {
      w.__lkPalette = false;
      setMounted(true); // a press that arrived before hydration
      return;
    }
    whenIdle(() => void load());
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMounted(true);
      }
    };
    const onOpen = () => setMounted(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-command-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-command-palette", onOpen);
    };
  }, [mounted]);

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: EARLY_KEY_SCRIPT }} />
      {mounted && <CommandPalette defaultOpen />}
    </>
  );
}
