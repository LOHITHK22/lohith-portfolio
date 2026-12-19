"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { ArrowRight } from "lucide-react";
import { allExperienceModes, experienceModes, type ExperienceId } from "@/data/experiences";
import { profile } from "@/data/profile";
import { milestones } from "@/data/timeline";
import { PIPELINEMEDIC_GRAPH, PIPELINEMEDIC_LLM_STEPS, pipelineMedicExcerpts } from "@/data/codeExcerpts";
import film from "@/components/cinematic/introFilm.json";
import { getPreference, rememberEnabled, savePreference, setRemember } from "@/lib/experiencePreference";

/*
 * Three art-directed portals (the AI Lab is reached from Developer and Visitor): ivory editorial with the real
 * photograph, graphite and silver with real code, warm light over the real milestones. Every layer is CSS/SVG
 * or real content: no generated imagery. Layers carry data-depth; the pointer moves them by different amounts (--mx/--my set per
 * portal, mouse only), which reads as parallax. All motion is CSS and stops under reduced motion.
 */

function RecruiterArt() {
  return (
    <div className="portal__art portal__art--recruiter" aria-hidden="true">
      <span className="portal__rule" data-depth="1" />
      <div className="portal__print" data-depth="3">
        <Image src={profile.portrait.src} alt="" fill sizes="(min-width:1024px) 14vw, 30vw" className="object-cover object-[50%_18%]" />
      </div>
      <span className="portal__tag" data-depth="2">Resume · PDF</span>
    </div>
  );
}

// PipelineMedic's real incident graph as legible chips (LLM steps marked), beside a verbatim excerpt of its source.
// The first lines of a real excerpt (data/codeExcerpts.ts, pinned to a commit of the public repository).
const EXCERPT = pipelineMedicExcerpts[0];
const EXCERPT_LINES = EXCERPT.code.split("\n").filter((l) => !l.startsWith("#")).slice(0, 4);
function DeveloperArt() {
  return (
    <div className="portal__art portal__art--developer" aria-hidden="true">
      <div className="portal__graph" data-depth="2">
        <span className="portal__graph-title">PipelineMedic AI · incident graph</span>
        <ol>
          {PIPELINEMEDIC_GRAPH.map((n) => (
            <li key={n} data-llm={PIPELINEMEDIC_LLM_STEPS.has(n) || undefined}>
              {n.replace(" (LLM)", "")}
              <em>{PIPELINEMEDIC_LLM_STEPS.has(n) ? "LLM" : "code"}</em>
            </li>
          ))}
        </ol>
      </div>
      <pre className="portal__code" data-depth="1">
        <span className="portal__code-path">{EXCERPT.path}</span>
        {"\n" + EXCERPT_LINES.join("\n")}
      </pre>
    </div>
  );
}

// The journey: a still from the real walking footage as a warm print, over the real milestones (data/timeline.ts).
const WALK_STILL = film.posters.portraitFirst[0].src;
function VisitorArt() {
  const items = milestones.slice(-4);
  return (
    <div className="portal__art portal__art--visitor" aria-hidden="true">
      <span className="portal__light" data-depth="1" />
      <ol className="portal__journey" data-depth="2">
        {items.map((m) => (
          <li key={m.id}>
            <span className="portal__year">{m.year}</span>
            <span className="portal__step">{m.title}</span>
          </li>
        ))}
      </ol>
      <div className="portal__still" data-depth="3">
        <Image src={WALK_STILL} alt="" fill sizes="(min-width:1024px) 12vw, 26vw" className="object-cover object-[50%_35%]" />
        <span>{items[0].year} → {items[items.length - 1].year}</span>
      </div>
    </div>
  );
}

const ART: Partial<Record<ExperienceId, () => JSX.Element>> = { recruiter: RecruiterArt, developer: DeveloperArt, visitor: VisitorArt };

export function ExperienceSelector() {
  const [active, setActive] = useState<ExperienceId | null>(null);
  const [saved, setSaved] = useState<ExperienceId | null>(null);
  const [remember, setRememberState] = useState(true);
  const refs = useRef<(HTMLAnchorElement | null)[]>([]);

  useEffect(() => {
    setSaved(getPreference());
    setRememberState(rememberEnabled());
  }, []);

  // Arrow keys move between portals (they also stay in normal Tab order).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = refs.current.findIndex((el) => el === document.activeElement);
    if (i < 0) return;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? i + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? i - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const n = experienceModes.length;
    refs.current[(next + n) % n]?.focus();
  };

  // Parallax for mouse pointers only; two custom properties on the hovered portal, no React state.
  const onPointerMove = (e: PointerEvent<HTMLAnchorElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
    e.currentTarget.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
  };

  // Selecting: the destination's colour opens from the click point, then the route changes. Modified clicks
  // (new tab), reduced motion and no-JS keep plain link behaviour.
  const router = useRouter();
  const [launch, setLaunch] = useState<{ id: ExperienceId; href: string; x: number; y: number } | null>(null);
  const onSelect = (e: MouseEvent<HTMLAnchorElement>, id: ExperienceId, href: string) => {
    savePreference(id);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    // Keyboard activation has no pointer position: open from the centre of the portal.
    const x = e.detail === 0 ? r.left + r.width / 2 : e.clientX;
    const y = e.detail === 0 ? r.top + r.height / 2 : e.clientY;
    setLaunch({ id, href, x, y });
  };
  useEffect(() => {
    if (!launch) return;
    const t = window.setTimeout(() => router.push(launch.href), 520);
    return () => window.clearTimeout(t);
  }, [launch, router]);

  const savedMode = allExperienceModes.find((m) => m.id === saved);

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
      <div className="portals" data-active={active ?? undefined} onKeyDown={onKeyDown} onMouseLeave={() => setActive(null)}>
        {experienceModes.map((m, i) => {
          const Art = ART[m.id]!;
          return (
            <Link
              key={m.id}
              ref={(el) => {
                refs.current[i] = el;
              }}
              href={m.href}
              className={`portal portal--${m.id} reveal-in`}
              style={{ ["--i" as string]: i + 1 }}
              data-on={active === m.id ? "" : undefined}
              onMouseEnter={() => setActive(m.id)}
              onFocus={() => setActive(m.id)}
              onBlur={() => setActive(null)}
              onPointerMove={onPointerMove}
              onClick={(e) => onSelect(e, m.id, m.href)}
            >
              <Art />
              <span className="portal__text">
                <span className="portal__num">
                  {m.num} — {m.label.toUpperCase()}
                </span>
                <span className="portal__title">{m.title}</span>
                <span className="portal__desc">{m.description}</span>
                <span className="portal__cta">
                  {m.cta} <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                </span>
              </span>
            </Link>
          );
        })}
      </div>
      {launch && <div aria-hidden="true" className={`portal-curtain portal-curtain--${launch.id}`} style={{ ["--x" as string]: `${launch.x}px`, ["--y" as string]: `${launch.y}px` }} />}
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
