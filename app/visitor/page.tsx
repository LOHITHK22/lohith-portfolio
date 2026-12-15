import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Github, Linkedin, Mail } from "lucide-react";
import { profile } from "@/data/profile";
import { flagshipProjects } from "@/data/projects";
import { unpublishedProjects } from "@/data/unpublishedProjects";
import { interests, storyFuture, storyOpening } from "@/data/story";
import { ExperienceNav } from "@/components/navigation/ExperienceNav";
import { ExperienceExtras } from "@/components/shared/ExperienceExtras";
import { TimeDial } from "@/components/visitor/TimeDial";

export const metadata: Metadata = {
  title: "My story",
  description: `How ${profile.name} went from payments and supply chain data to building AI agents that repair pipelines safely.`,
  alternates: { canonical: "/visitor" },
};

// Each project story gets its own light and scene name (art direction, not data).
const SCENES: Record<string, { scene: string; bg: string; accent: string }> = {
  "pipelinemedic-ai": { scene: "The recovery control room", bg: "radial-gradient(60% 70% at 80% 20%, rgba(255,77,36,.28), transparent 70%), repeating-linear-gradient(90deg, rgba(255,255,255,.03) 0 1px, transparent 1px 48px), #0b0807", accent: "#ff7849" },
  "rag-sentinel": { scene: "The evaluation laboratory", bg: "radial-gradient(60% 70% at 20% 30%, rgba(222,232,240,.16), transparent 70%), #0a0b0c", accent: "#dfe7ee" },
  "aws-streaming-platform": { scene: "The river of events", bg: "repeating-linear-gradient(180deg, rgba(126,226,168,.06) 0 2px, transparent 2px 22px), radial-gradient(60% 60% at 70% 70%, rgba(126,226,168,.14), transparent 70%), #070a09", accent: "#7ee2a8" },
  retailbench: { scene: "The benchmark track", bg: "linear-gradient(115deg, transparent 0 46%, rgba(245,177,76,.12) 46% 54%, transparent 54%), #0b0906", accent: "#f5b14c" },
};

function Chapter({ n, title, id, children, className = "" }: { n: string; title: string; id: string; children: React.ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`relative scroll-mt-16 border-t border-cine-line ${className}`}>
      <div className="shell-wide py-20 sm:py-28">
        <p className="eyebrow text-cine-hi">Chapter {n}</p>
        <h2 id={`${id}-h`} className="f-display mt-3 text-[length:var(--t-3xl)]">{title}</h2>
        <div className="mt-12">{children}</div>
      </div>
    </section>
  );
}

export default function VisitorPage() {
  return (
    <div className="min-h-screen bg-cine-bg text-cine-fg">
      <ExperienceNav
        mode="visitor"
        theme="cinema"
        links={[
          { href: "#person", label: "The person" },
          { href: "#time", label: "Time machine" },
          { href: "#universe", label: "Universe" },
          { href: "#build", label: "What I build" },
          { href: "#future", label: "The future" },
        ]}
      />
      <main id="main-content">
        <section id="person" aria-labelledby="person-h" className="stage grain relative min-h-[88svh]">
          <div className="stage__light" />
          <div className="shell-wide relative z-10 grid min-h-[88svh] items-end gap-8 py-16 lg:grid-cols-[1.1fr_1fr] lg:items-center">
            <div className="order-2 lg:order-1">
              <p className="eyebrow text-cine-hi">Chapter 01 · The person</p>
              <h1 id="person-h" className="f-display mt-4 text-[length:var(--t-3xl)]">
                What happens <span className="text-cine-hi">after</span> a system finds a problem?
              </h1>
              <div className="mt-8 max-w-[58ch] space-y-5 text-[length:var(--t-md)] leading-relaxed text-cine-fg2">
                {storyOpening.map((p, k) => (
                  <p key={k} className={k === 0 ? "text-cine-fg" : ""}>{p}</p>
                ))}
              </div>
              <p className="mt-6 font-mono text-xs text-cine-fg3">— {profile.name}</p>
            </div>
            <div className="relative order-1 mx-auto aspect-square w-full max-w-md lg:order-2">
              <Image
                src={profile.heroPortrait.src}
                alt={profile.heroPortrait.alt}
                fill
                priority
                sizes="(min-width: 1024px) 40vw, 90vw"
                className="object-contain object-bottom [filter:sepia(.25)_saturate(.95)_contrast(1.05)_drop-shadow(-12px_0_28px_rgba(255,77,36,.25))] [mask-image:linear-gradient(to_top,transparent,#000_25%)]"
              />
            </div>
          </div>
        </section>

        <Chapter n="02" title="The time machine" id="time">
          <TimeDial />
        </Chapter>

        <Chapter n="03" title="The creative universe" id="universe">
          <ul className="grid gap-px overflow-hidden rounded-sm border border-cine-line bg-cine-line sm:grid-cols-2 lg:grid-cols-3">
            {interests.map((x, k) => (
              <li key={x.id} className="bg-cine-bg">
                <Link href={x.href} className="cine-focus group relative flex h-full min-h-[15rem] flex-col justify-between overflow-hidden p-7">
                  <span aria-hidden="true" className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[radial-gradient(circle,rgba(255,120,73,.35),transparent_70%)] opacity-0 transition-opacity duration-700 group-hover:opacity-100 group-focus-visible:opacity-100" />
                  <span className="font-mono text-xs text-cine-fg3">{String(k + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="f-display block text-[length:var(--t-xl)]">{x.title}</span>
                    <span className="mt-3 block text-sm leading-relaxed text-cine-fg2">{x.line}</span>
                    <span className="mt-4 inline-flex items-center gap-1 font-mono text-xs uppercase tracking-[0.14em] text-cine-hi">
                      {x.linkLabel} <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Chapter>

        <Chapter n="04" title="What I build" id="build">
          <div className="space-y-6">
            {flagshipProjects.map((p) => {
              const s = SCENES[p.id];
              return (
                <article key={p.id} className="relative overflow-hidden rounded-sm border border-cine-line" style={{ background: s?.bg }}>
                  <div className="grid gap-8 p-7 sm:p-12 lg:grid-cols-[1.3fr_1fr]">
                    <div>
                      <p className="font-mono text-xs uppercase tracking-[0.2em]" style={{ color: s?.accent }}>{s?.scene}</p>
                      <h3 className="f-display mt-3 text-[length:var(--t-2xl)]">{p.name}</h3>
                      <p className="mt-4 max-w-[52ch] leading-relaxed text-cine-fg2">{p.problem}</p>
                      <p className="mt-3 max-w-[52ch] leading-relaxed">{p.solution}</p>
                      <Link href={`/projects/${p.id}`} className="cine-focus mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-cine-line px-4 text-sm hover:border-cine-hi">
                        Read the story <ArrowRight aria-hidden="true" className="h-4 w-4" />
                      </Link>
                    </div>
                    <dl className="grid content-end gap-6">
                      {p.metrics.map((m) => (
                        <div key={m.label}>
                          <dt className="text-sm text-cine-fg2">{m.label}</dt>
                          <dd className="f-display text-[length:var(--t-xl)]" style={{ color: s?.accent }}>{m.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </article>
              );
            })}
          </div>
          <p className="mt-8 text-sm text-cine-fg2">
            Also in progress, with details not yet published:{" "}
            {unpublishedProjects.map((p, k) => (
              <span key={p.id}>
                {k > 0 && " and "}
                <Link href={`/projects/${p.id}`} className="underline underline-offset-4 hover:text-cine-hi">{p.name}</Link>
              </span>
            ))}
            .
          </p>
        </Chapter>

        <section id="future" aria-labelledby="future-h" className="stage grain relative border-t border-cine-line">
          <div className="stage__light" style={{ ["--ly" as string]: "80%" }} />
          <div className="shell-wide relative z-10 py-24 sm:py-36">
            <p className="eyebrow text-cine-hi">Chapter 05 · The future</p>
            <p className="mt-6 max-w-[40ch] text-[length:var(--t-lg)] leading-relaxed">{storyFuture}</p>
            <h2 id="future-h" className="f-display mt-12 text-[length:var(--t-3xl)]">
              Let&rsquo;s build something <span className="text-cine-hi">reliable.</span>
            </h2>
            <div className="mt-10 flex flex-wrap gap-2">
              <a href={`mailto:${profile.email}`} className="cine-focus inline-flex min-h-[48px] items-center gap-2 rounded-full bg-cine-accent px-5 text-sm font-semibold text-black hover:bg-cine-hi">
                <Mail aria-hidden="true" className="h-4 w-4" /> Say hello
              </a>
              <a href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer" className="cine-focus inline-flex min-h-[48px] items-center gap-2 rounded-full border border-cine-line px-5 text-sm hover:border-cine-hi">
                <Linkedin aria-hidden="true" className="h-4 w-4" /> LinkedIn
              </a>
              <a href={profile.githubUrl} target="_blank" rel="noopener noreferrer" className="cine-focus inline-flex min-h-[48px] items-center gap-2 rounded-full border border-cine-line px-5 text-sm hover:border-cine-hi">
                <Github aria-hidden="true" className="h-4 w-4" /> GitHub
              </a>
            </div>
            <p className="mt-12 text-sm text-cine-fg2">
              Prefer the short version? <Link href="/recruiter" className="text-cine-fg underline underline-offset-4">Professional profile</Link> ·{" "}
              <Link href="/developer" className="text-cine-fg underline underline-offset-4">The engineering</Link>
            </p>
          </div>
        </section>
      </main>
      <ExperienceExtras mode="visitor" />
    </div>
  );
}
