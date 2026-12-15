"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowRight } from "lucide-react";
import { experienceModes, type ExperienceId } from "@/data/experiences";
import { profile } from "@/data/profile";
import { getPreference, rememberEnabled, savePreference, setRemember } from "@/lib/experiencePreference";

/** Per-portal art. Each is CSS/SVG only; the recruiter and visitor panels use the real portraits. */
function PortalArt({ id }: { id: ExperienceId }) {
  if (id === "recruiter")
    return (
      <div className="portal__art">
        <Image src={profile.portrait.src} alt="" fill sizes="(min-width:1024px) 40vw, 100vw" className="object-cover object-[50%_22%] opacity-25 mix-blend-multiply grayscale" />
      </div>
    );
  if (id === "visitor")
    return (
      <div className="portal__art">
        <Image src={profile.heroPortrait.src} alt="" fill sizes="(min-width:1024px) 40vw, 100vw" className="object-contain object-bottom opacity-60 [filter:sepia(.5)_saturate(1.2)_brightness(.7)]" />
      </div>
    );
  if (id === "developer")
    return (
      <div className="portal__art">
        <svg aria-hidden="true" className="absolute inset-x-6 top-8 hidden h-28 w-[calc(100%-3rem)] text-d-green/50 lg:block" viewBox="0 0 320 110" fill="none" stroke="currentColor" strokeWidth="1">
          {[["Detect", 4], ["Diagnose", 84], ["Policy", 164], ["Validate", 244]].map(([t, x]) => (
            <g key={t as string}>
              <rect x={x as number} y="38" width="70" height="30" rx="2" />
              <text x={(x as number) + 35} y="57" textAnchor="middle" fill="currentColor" stroke="none" fontSize="9" fontFamily="monospace">{t}</text>
            </g>
          ))}
          <path d="M74 53h10M154 53h10M234 53h10" />
          <path d="M199 68v24H39V68" strokeDasharray="3 3" />
        </svg>
      </div>
    );
  return (
    <div className="portal__art">
      <svg aria-hidden="true" className="absolute inset-0 h-full w-full" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
        {[[60, 80], [150, 50], [250, 90], [330, 60], [110, 170], [210, 150], [300, 190], [180, 240]].map(([x, y], i, a) =>
          a.slice(i + 1, i + 3).map(([x2, y2], j) => <line key={`${i}-${j}`} x1={x} y1={y} x2={x2} y2={y2} stroke="rgba(255,120,73,.25)" />)
        )}
        {[[60, 80], [150, 50], [250, 90], [330, 60], [110, 170], [210, 150], [300, 190], [180, 240]].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="3.5" fill="#ff7849" className="portal__pulse" style={{ animationDelay: `${i * 0.45}s` }} />
        ))}
      </svg>
    </div>
  );
}

export function ExperienceSelector() {
  const [active, setActive] = useState<ExperienceId | null>(null);
  const [saved, setSaved] = useState<ExperienceId | null>(null);
  const [remember, setRememberState] = useState(true);
  const refs = useRef<(HTMLAnchorElement | null)[]>([]);

  useEffect(() => {
    setSaved(getPreference());
    setRememberState(rememberEnabled());
  }, []);

  // Arrow keys move between portals (the panels still sit in normal Tab order).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = refs.current.findIndex((el) => el === document.activeElement);
    if (i < 0) return;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? i + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    refs.current[(next + 4) % 4]?.focus();
  };

  const savedMode = experienceModes.find((m) => m.id === saved);

  return (
    <div>
      {savedMode && (
        <p className="mb-5 flex flex-wrap items-center gap-3 text-sm text-cine-fg2">
          Last time you chose <strong className="font-semibold text-cine-fg">{savedMode.label}</strong>.
          <Link href={savedMode.href} className="cine-focus inline-flex min-h-[44px] items-center gap-2 rounded-full border border-cine-line px-4 text-cine-fg hover:border-cine-hi">
            Continue <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </p>
      )}
      <div
        className="portals"
        data-active={active ?? undefined}
        onKeyDown={onKeyDown}
        onMouseLeave={() => setActive(null)}
      >
        {experienceModes.map((m, i) => (
          <Link
            key={m.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            href={m.href}
            className={`portal portal--${m.id}`}
            data-on={active === m.id ? "" : undefined}
            onMouseEnter={() => setActive(m.id)}
            onFocus={() => setActive(m.id)}
            onBlur={() => setActive(null)}
            onClick={() => savePreference(m.id)}
          >
            <PortalArt id={m.id} />
            <span className="portal__num">{m.num} · {m.label}</span>
            <span className="portal__title">{m.title}</span>
            <span id={`portal-desc-${m.id}`} className={`portal__desc ${m.id === "recruiter" ? "text-r-fg2" : "text-cine-fg2"}`}>
              {m.description}
            </span>
            <span className={`portal__cta ${m.id === "recruiter" ? "text-r-accent" : "text-cine-hi"}`}>
              {m.cta} <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </span>
          </Link>
        ))}
      </div>
      <label className="mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-3 text-sm text-cine-fg2">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => {
            setRemember(e.target.checked);
            setRememberState(e.target.checked);
            if (!e.target.checked) setSaved(null);
          }}
          className="h-4 w-4 accent-[var(--c-accent)]"
        />
        Remember my choice on this device
      </label>
    </div>
  );
}
