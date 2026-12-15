"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import type { ExperienceId } from "@/data/experiences";
import { track } from "@/lib/analytics";

const AskLohith = dynamic(() => import("@/components/assistant/AskLohith").then((m) => m.AskLohith), { ssr: false });
const CommandPalette = dynamic(() => import("@/components/CommandPalette").then((m) => m.CommandPalette), { ssr: false });

/** Per-experience client extras: assistant, command menu and the page-view event (QR codes included). */
export function ExperienceExtras({ mode }: { mode: ExperienceId }) {
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("careerfair") === "true") {
      track("qr_landing_view");
      track("careerfair_mode_view");
    }
    if (mode === "recruiter") track("recruiter_mode_open", { source: "route" });
  }, [mode]);
  return (
    <>
      <AskLohith mode={mode} />
      <CommandPalette />
    </>
  );
}
