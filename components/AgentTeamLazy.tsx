"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence } from "framer-motion";
import { OPEN_AGENT_TEAM_EVENT } from "@/lib/agentTeamEvents";
import { track } from "@/lib/analytics";

// The command center (and its audio) is only downloaded once someone opens it.
const AgentTeamExperience = dynamic(
  () => import("./AgentTeamExperience").then((m) => m.AgentTeamExperience),
  { ssr: false }
);

/** Opens the AI team overlay on request (the "Meet my AI team" button in TeamSection, or the constellation).
 *  There is no floating launcher: fixed buttons covered page content on phones. */
export function AgentTeamLazy() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onOpen = () => {
      track("ai_team_open");
      setOpen(true);
    };
    window.addEventListener(OPEN_AGENT_TEAM_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_AGENT_TEAM_EVENT, onOpen);
  }, []);

  return <AnimatePresence>{open && <AgentTeamExperience onClose={() => setOpen(false)} />}</AnimatePresence>;
}
