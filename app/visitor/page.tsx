import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Github, Linkedin, Mail } from "lucide-react";
import { profile } from "@/data/profile";
import { experience } from "@/data/experience";
import { education } from "@/data/education";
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

const role = (id: string) => experience.find((e) => e.id === id)!;
const school = (id: string) => education.find((e) => e.id === id)!;

/*
 * One chapter of the story. `scene` picks a CSS-only backdrop (design-system.css, .chapter--*); its
 * decorative layer drifts with scroll through CSS scroll-driven animations where supported. Text never
 * depends on scroll: nothing is hidden, pinned or hijacked.
 */
function Chapter({ n, title, id, when, scene, children }: { n: string; title: string; id: string; when?: string; scene: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`chapter chapter--${scene} relative scroll-mt-16 overflow-hidden border-t border-cine-line`}>
      <div aria-hidden="true" className="chapter__scene" />
      <span aria-hidden="true" className="chapter__num">{n}</span>
      <div className="shell-wide relative z-10 py-20 sm:py-28">
        <p className="eyebrow text-cine-hi">
          Chapter {n}
          {when && <span className="text-cine-fg2"> · {when}</span>}
        </p>
        <h2 id={`${id}-h`} className="f-display mt-3 max-w-[18ch] text-[length:var(--t-3xl)]">{title}</h2>
        <div className="mt-10">{children}</div>
      </div>
    </section>
  );
}

export default function VisitorPage() {
  const mgr = school("mgr"), rowan = school("rowan"), worldpay = role("worldpay"), uline = role("uline");
  return (
    <div className="min-h-screen bg-cine-bg text-cine-fg">
      <ExperienceNav
        mode="visitor"
        theme="cinema"
        links={[
          { href: "#time", label: "Time machine" },
          { href: "#start", label: "Beginnings" },
          { href: "#payments", label: "Payments to data" },
          { href: "#masters", label: "Master's" },
          { href: "#building", label: "Building" },
          { href: "#future", label: "Next" },
          { href: "/explorer", label: "AI Lab" },
        ]}
      />
      <main id="main-content">
        <section id="time" aria-labelledby="person-h" className="stage grain relative">
          <div className="stage__light" style={{ ["--lx" as string]: "70%", ["--ly" as string]: "40%" }} />
          <div className="shell-wide relative z-10 py-16 sm:py-24">
            <p className="eyebrow text-cine-hi">My story · the time machine</p>
            <h1 id="person-h" className="f-display mt-4 max-w-[20ch] text-[length:var(--t-3xl)]">
              What happens <span className="text-cine-hi">after</span> a system finds a problem?
            </h1>
            <p className="mt-6 max-w-[60ch] text-[length:var(--t-md)] leading-relaxed text-cine-fg">{storyOpening[0]}</p>
            <p className="mt-3 font-mono text-xs text-cine-fg3">— {profile.name}</p>
            <div className="mt-12">
              <TimeDial />
            </div>
          </div>
        </section>

        <Chapter n="01" title="Where I started" id="start" when={mgr.period} scene="start">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <p className="max-w-[56ch] text-[length:var(--t-md)] leading-relaxed text-cine-fg2">
              <span className="text-cine-fg">{mgr.location}.</span> I studied for a {mgr.degree} at {mgr.institution}, from {mgr.period.replace("–", "to")}. This is where the story begins.
            </p>
            <dl className="grid content-start gap-4 border-l border-cine-line pl-6 text-sm">
              <div><dt className="text-cine-fg3">Degree</dt><dd className="mt-1 text-cine-fg">{mgr.degree}</dd></div>
              <div><dt className="text-cine-fg3">Where</dt><dd className="mt-1 text-cine-fg">{mgr.institution}, {mgr.location}</dd></div>
            </dl>
          </div>
        </Chapter>

        <Chapter n="02" title="From payments to data engineering" id="payments" when={worldpay.period} scene="payments">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="max-w-[56ch] space-y-4 text-[length:var(--t-md)] leading-relaxed text-cine-fg2">
              <p><span className="text-cine-fg">{worldpay.role}, {worldpay.company}.</span> {worldpay.summary}</p>
              <p>{storyOpening[1].split(". ")[0]}.</p>
            </div>
            <ul className="grid content-start gap-3 border-l border-cine-line pl-6 text-sm text-cine-fg2">
              {worldpay.bullets.slice(0, 3).map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        </Chapter>

        <Chapter n="03" title="My master's journey" id="masters" when={rowan.period} scene="masters">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <p className="max-w-[56ch] text-[length:var(--t-md)] leading-relaxed text-cine-fg2">
              <span className="text-cine-fg">{rowan.location}.</span> Next came an {rowan.degree} at {rowan.institution}{rowan.detail ? ` (${rowan.detail.replace("Concentration: ", "concentrating on ")})` : ""}, and finished in {rowan.period.split("–")[1].trim()}.
            </p>
            <dl className="grid content-start gap-4 border-l border-cine-line pl-6 text-sm">
              <div><dt className="text-cine-fg3">Degree</dt><dd className="mt-1 text-cine-fg">{rowan.degree}</dd></div>
              {rowan.detail && <div><dt className="text-cine-fg3">Focus</dt><dd className="mt-1 text-cine-fg">{rowan.detail.replace("Concentration: ", "")}</dd></div>}
            </dl>
          </div>
        </Chapter>

        <Chapter n="04" title="Building intelligent systems" id="building" when={`${uline.period}`} scene="building">
          <p className="max-w-[60ch] text-[length:var(--t-md)] leading-relaxed text-cine-fg2">
            <span className="text-cine-fg">{uline.role}, {uline.company}.</span> {uline.summary} {storyOpening[2]}
          </p>
          <div className="mt-12">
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
            Also in development, in private repositories:{" "}
            {unpublishedProjects.map((p, k) => (
              <span key={p.id}>
                {k > 0 && " and "}
                <Link href={`/projects/${p.id}`} className="underline underline-offset-4 hover:text-cine-hi">{p.name}</Link>
              </span>
            ))}
            .
          </p>
          </div>
          <h3 className="mt-16 font-mono text-xs uppercase tracking-[0.2em] text-cine-fg2">Where my attention goes</h3>
          <div className="mt-6">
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
          </div>
        </Chapter>

        <section id="future" aria-labelledby="future-h" className="stage grain relative border-t border-cine-line">
          <div className="stage__light" style={{ ["--ly" as string]: "80%" }} />
          <div className="shell-wide relative z-10 py-24 sm:py-36">
            <p className="eyebrow text-cine-hi">Chapter 05 · What I am pursuing next</p>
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
              Prefer the short version? <Link href="/recruiter" className="whitespace-nowrap text-cine-fg underline underline-offset-4">Professional profile</Link> ·{" "}
              <Link href="/developer" className="whitespace-nowrap text-cine-fg underline underline-offset-4">The engineering</Link> ·{" "}
              <Link href="/explorer" className="whitespace-nowrap text-cine-fg underline underline-offset-4">Try the AI Lab</Link>
            </p>
          </div>
        </section>
      </main>
      <ExperienceExtras mode="visitor" />
    </div>
  );
}
