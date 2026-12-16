"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { milestones } from "@/data/timeline";

const FIRST = milestones[0].year;
const LAST = milestones[milestones.length - 1].year;
const SWEEP = 270; // degrees of the dial used by the years, starting at -135 (7:30 on a clock)
const angleOf = (year: number) => -135 + ((year - FIRST) / (LAST - FIRST)) * SWEEP;
const YEARS = Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i);

/** A gear outline as an SVG path: `teeth` square-ish teeth between radii r and r + depth. */
function gear(cx: number, cy: number, r: number, teeth: number, depth: number) {
  const pts: string[] = [];
  for (let k = 0; k < teeth * 4; k++) {
    const a = (k / (teeth * 4)) * Math.PI * 2;
    const rr = k % 4 < 2 ? r + depth : r;
    pts.push(`${(cx + Math.sin(a) * rr).toFixed(1)} ${(cy - Math.cos(a) * rr).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}
const GEAR_A = gear(118, 300, 54, 14, 7);
const GEAR_B = gear(292, 116, 38, 10, 6);

/**
 * The time machine: a mechanical clock whose hand points at a year. Drag the dial, use the arrow
 * keys, or tap a milestone. Years without a documented event are shown dimmed and are never
 * given invented content. Depth comes from a bezel, a recessed face and gears turning behind it;
 * the hand settles with a little overshoot (inertia), and a faint ghost hand follows the pointer.
 * All decorative motion is CSS and stops under prefers-reduced-motion.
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
          onPointerMove={(e) => {
            if (dragging.current) return pickFromPointer(e);
            if (e.pointerType !== "mouse") return;
            const r = e.currentTarget.getBoundingClientRect();
            const deg = (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI;
            e.currentTarget.style.setProperty("--ghost", `${Math.max(-135, Math.min(135, deg))}deg`);
          }}
          onPointerUp={() => (dragging.current = false)}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="dial-bezel" cx="40%" cy="30%" r="80%">
              <stop offset="0%" stopColor="#2a2622" />
              <stop offset="70%" stopColor="#14120f" />
              <stop offset="100%" stopColor="#060505" />
            </radialGradient>
            <radialGradient id="dial-face" cx="50%" cy="42%" r="62%">
              <stop offset="0%" stopColor="#1a1411" />
              <stop offset="80%" stopColor="#0b0908" />
              <stop offset="100%" stopColor="#030303" />
            </radialGradient>
            <radialGradient id="dial-glow" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#ff7849" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#050505" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="200" cy="200" r="198" fill="url(#dial-bezel)" />
          <circle cx="200" cy="200" r="184" fill="url(#dial-face)" />
          {/* Skeleton gears engraved into the face, turning slowly. */}
          <g className="dial-gears" fill="none" stroke="rgba(255,154,118,.22)" strokeWidth="1.2">
            <path d={GEAR_A} className="dial-gear dial-gear--a" />
            <circle cx="118" cy="300" r="12" />
            <path d={GEAR_B} className="dial-gear dial-gear--b" />
            <circle cx="292" cy="116" r="9" />
          </g>
          <circle cx="200" cy="200" r="196" fill="url(#dial-glow)" />
          {/* Knurled bezel edge. */}
          {Array.from({ length: 120 }, (_, k) => {
            const a = (k * 3 * Math.PI) / 180;
            return <line key={`k${k}`} x1={200 + Math.sin(a) * 189} y1={200 - Math.cos(a) * 189} x2={200 + Math.sin(a) * 197} y2={200 - Math.cos(a) * 197} stroke="rgba(244,241,234,.12)" />;
          })}
          <circle cx="200" cy="200" r="180" fill="none" stroke="rgba(244,241,234,.22)" />
          <circle cx="200" cy="200" r="150" fill="none" stroke="rgba(244,241,234,.08)" strokeDasharray="2 6" />
          {/* Sweep indicator: a short bright arc that circles the face continuously. */}
          <circle cx="200" cy="200" r="184" fill="none" stroke="#ff7849" strokeOpacity=".7" strokeWidth="2" strokeDasharray="22 1134" className="dial-sweep" />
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
          <line x1="200" y1="200" x2="200" y2="70" className="dial-ghost" stroke="#f4f1ea" strokeOpacity=".18" strokeWidth="1.5" strokeDasharray="3 5" />
          <g className="dial-hand" style={{ transform: `rotate(${angleOf(m.year)}deg)` }}>
            <line x1="200" y1="216" x2="200" y2="62" stroke="rgba(0,0,0,.6)" strokeWidth="6" strokeLinecap="round" transform="translate(3 4)" />
            <line x1="200" y1="214" x2="200" y2="62" stroke="#ff4d24" strokeWidth="3" strokeLinecap="round" />
            <circle cx="200" cy="62" r="5" fill="#ff7849" />
            <circle cx="200" cy="62" r="11" fill="none" stroke="#ff7849" strokeOpacity=".5" className="dial-tip" />
          </g>
          <circle cx="200" cy="200" r="15" fill="#151412" stroke="#ff7849" />
          <circle cx="200" cy="200" r="4" fill="#ff7849" />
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
