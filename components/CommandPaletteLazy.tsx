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

/**
 * The command menu is closed until someone asks for it, so its code is not part of page load: it is
 * fetched when the page is idle, and mounted (already open) on the first Ctrl/Cmd+K or menu button press.
 */
export function CommandPaletteLazy() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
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

  return mounted ? <CommandPalette defaultOpen /> : null;
}
