"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { milestones } from "@/data/timeline";

const FIRST = milestones[0].year;
const LAST = milestones[milestones.length - 1].year;
const SWEEP = 270; // degrees of the dial used by the years, starting at -135 (7:30 on a clock)
const angleOf = (year: number) => -135 + ((year - FIRST) / (LAST - FIRST)) * SWEEP;
const YEARS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);

/**
 * The time machine: a mechanical dial whose hand points at a year. Drag the dial, use the arrow
 * keys, or tap a milestone. Years without a documented event are shown dimmed and are never
 * given invented content.
 */
export function TimeDial() {
  const [i, setI] = useState(milestones.length - 1);
  const dial = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);
  const m = milestones[i];

  const pickFromPointer = (e: PointerEvent<SVGSVGElement>) => {
    const r = dial.current!.getBoundingClientRect();
    const deg = (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
    let best = 0;
    milestones.forEach((x, k) => {
      if (Math.abs(angleOf(x.year) - deg) < Math.abs(angleOf(milestones[best].year) - deg)) best = k;
    });
    // Same-year milestones share an angle; keep the current one if it is already in that year.
    if (milestones[best].year !== m.year) setI(best);
  };

  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (e.key === "Home") setI(0);
    else if (e.key === "End") setI(milestones.length - 1);
    else if (!step) return;
    else setI((v) => Math.min(milestones.length - 1, Math.max(0, v + step)));
    e.preventDefault();
  };

  return (
    <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Timeline"
        aria-valuemin={0}
        aria-valuemax={milestones.length - 1}
        aria-valuenow={i}
        aria-valuetext={`${m.year}: ${m.title}`}
        onKeyDown={onKey}
        className="cine-focus mx-auto w-full max-w-[26rem] touch-none rounded-full"
      >
        <svg
          ref={dial}
          viewBox="0 0 400 400"
          className="w-full cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            pickFromPointer(e);
          }}
          onPointerMove={(e) => dragging.current && pickFromPointer(e)}
          onPointerUp={() => (dragging.current = false)}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="dial-glow" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#ff7849" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#050505" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="200" cy="200" r="196" fill="url(#dial-glow)" />
          <circle cx="200" cy="200" r="180" fill="none" stroke="rgba(244,241,234,.18)" />
          <circle cx="200" cy="200" r="150" fill="none" stroke="rgba(244,241,234,.08)" strokeDasharray="2 6" />
          {Array.from({ length: 60 }, (_, k) => {
            const a = (k * 6 * Math.PI) / 180;
            const r1 = k % 5 ? 172 : 164;
            return <line key={k} x1={200 + Math.sin(a) * r1} y1={200 - Math.cos(a) * r1} x2={200 + Math.sin(a) * 180} y2={200 - Math.cos(a) * 180} stroke="rgba(244,241,234,.25)" />;
          })}
          {YEARS.map((y) => {
            const a = (angleOf(y) * Math.PI) / 180;
            const has = milestones.some((x) => x.year === y);
            const on = y === m.year;
            return (
              <text key={y} x={200 + Math.sin(a) * 128} y={204 - Math.cos(a) * 128} textAnchor="middle" fontSize={on ? 19 : 14} fontFamily="var(--f-mono)" fill={on ? "#ff7849" : has ? "#f4f1ea" : "rgba(244,241,234,.28)"}>
                {y}
              </text>
            );
          })}
          <g className="dial-hand" style={{ transform: `rotate(${angleOf(m.year)}deg)` }}>
            <line x1="200" y1="214" x2="200" y2="62" stroke="#ff4d24" strokeWidth="3" strokeLinecap="round" />
            <circle cx="200" cy="62" r="5" fill="#ff7849" />
          </g>
          <circle cx="200" cy="200" r="12" fill="#151412" stroke="#ff7849" />
        </svg>
      </div>
      <div aria-live="polite">
        <p className="f-display text-[length:var(--t-3xl)] text-cine-hi">{m.year}</p>
        <h3 className="mt-2 text-[length:var(--t-xl)] font-semibold">{m.title}</h3>
        <p className="mt-3 max-w-[48ch] text-[length:var(--t-md)] leading-relaxed text-cine-fg2">{m.detail}</p>
        <ol className="mt-8 flex flex-wrap gap-2" aria-label="Milestones">
          {milestones.map((x, k) => (
            <li key={x.id}>
              <button
                type="button"
                onClick={() => setI(k)}
                aria-pressed={k === i}
                className="cine-focus min-h-[44px] rounded-full border border-cine-line px-3 font-mono text-xs text-cine-fg2 hover:text-cine-fg aria-pressed:border-cine-hi aria-pressed:text-cine-fg"
              >
                {x.year} · {x.title}
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-cine-fg3">Drag the dial, use the arrow keys, or pick a milestone. Dimmed years have no documented event.</p>
      </div>
    </div>
  );
}
