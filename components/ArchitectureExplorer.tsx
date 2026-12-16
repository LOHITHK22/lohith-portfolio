"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Pause, Play } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/**
 * Clickable architecture diagram: each "→" step is a node. Select a node to
 * read what happens there, or play the flow to walk through it in order.
 */
export function ArchitectureExplorer({ architecture, details }: { architecture: string; details: string[] }) {
  const reducedMotion = useReducedMotion();
  const steps = architecture.split("→").map((s) => s.trim());
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    timerRef.current = window.setTimeout(
      () => {
        if (active >= steps.length - 1) setPlaying(false);
        else setActive((a) => a + 1);
      },
      reducedMotion ? 1800 : 2600
    );
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [playing, active, steps.length, reducedMotion]);

  const togglePlay = () => {
    if (!playing && active >= steps.length - 1) setActive(0);
    setPlaying((p) => !p);
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-d-fg2">Select a component, or play the flow.</p>
        <button type="button" onClick={togglePlay} className="cine-focus inline-flex min-h-[44px] items-center gap-2 rounded border border-d-line px-3 font-mono text-[13px] text-d-fg hover:border-d-green" aria-pressed={playing}>
          {playing ? <Pause aria-hidden="true" className="h-4 w-4" /> : <Play aria-hidden="true" className="h-4 w-4" />}
          {playing ? "Pause flow" : "Play flow"}
        </button>
      </div>

      <ol className="mt-4 flex flex-col gap-2 md:flex-row md:flex-wrap md:items-stretch">
        {steps.map((step, i) => {
          const isActive = i === active;
          const done = i < active;
          return (
            <li key={i} className="flex flex-col items-stretch md:flex-row md:items-center">
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setActive(i);
                }}
                aria-current={isActive ? "step" : undefined}
                className={`cine-focus relative min-h-[44px] rounded border px-3 py-2.5 text-left text-[13px] leading-snug transition-colors md:max-w-[15rem] ${
                  isActive
                    ? "border-d-green bg-d-green/10 text-d-fg shadow-[0_0_0_1px_rgba(126,226,168,0.35)]"
                    : done
                      ? "border-d-green/40 text-d-fg"
                      : "border-d-line text-d-fg2 hover:border-d-fg2 hover:text-d-fg"
                }`}
              >
                <span className="mb-0.5 block font-mono text-[11px] text-d-fg2">{String(i + 1).padStart(2, "0")}</span>
                {step}
              </button>
              {i < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`mx-auto my-1 h-4 w-px transition-colors duration-500 md:mx-1.5 md:my-0 md:h-px md:w-5 ${
                    i < active ? "bg-d-green" : "bg-d-line"
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-4 min-h-[6rem] rounded border border-d-line bg-d-bg p-4" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active}
            initial={{ opacity: 0, y: reducedMotion ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.2 }}
          >
            <p className="font-mono text-[11px] uppercase tracking-wider text-d-green">
              Step {active + 1} of {steps.length}
            </p>
            <p className="mt-1 text-[15px] font-semibold text-d-fg">{steps[active]}</p>
            <p className="mt-1.5 text-[15px] leading-relaxed text-d-fg2">{details[active]}</p>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
