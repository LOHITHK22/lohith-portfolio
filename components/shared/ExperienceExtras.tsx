"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { ExperienceId } from "@/data/experiences";
import { track } from "@/lib/analytics";
import { OPEN_ASK_EVENT } from "@/lib/askEvents";
import { CommandPaletteLazy, whenIdle } from "@/components/CommandPaletteLazy";

const loadAsk = () => import("@/components/assistant/AskLohith");
const AskLohith = dynamic(() => loadAsk().then((m) => m.AskLohith), { ssr: false });

/**
 * Per-experience client extras: assistant, command menu and the page-view event (QR codes included).
 * Both panels start closed, so their code is fetched when the page is idle and mounted on first use;
 * a click that lands before that is replayed (lib/askEvents.ts).
 */
export function ExperienceExtras({ mode }: { mode: ExperienceId }) {
  const [ask, setAsk] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("careerfair") === "true") {
      track("qr_landing_view");
      track("careerfair_mode_view");
    }
    if (mode === "recruiter") track("recruiter_mode_open", { source: "route" });
  }, [mode]);

  useEffect(() => {
    if (ask) return;
    whenIdle(() => void loadAsk());
    const onOpen = () => setAsk(true);
    window.addEventListener(OPEN_ASK_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_ASK_EVENT, onOpen);
  }, [ask]);

  return (
    <>
      {ask && <AskLohith mode={mode} />}
      <CommandPaletteLazy />
    </>
  );
}
