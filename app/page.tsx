import Link from "next/link";
import { ArrowUpRight, FileText, Github, Linkedin, Mail, RotateCcw } from "lucide-react";
import { profile } from "@/data/profile";
import { flagshipProjects } from "@/data/projects";
import { introGateScript } from "@/lib/experiencePreference";
import { IDENTITY, INTRO } from "@/components/cinematic/introMedia";
import { CinematicIntro } from "@/components/cinematic/CinematicIntro";
import { ExperienceSelector } from "@/components/experience-selector/ExperienceSelector";
import { CommandPaletteLazy } from "@/components/CommandPaletteLazy";

// /?careerfair=true is redirected to /recruiter in next.config.js, so this page stays static.
export default function Home() {
  return (
    <>
      {/* Decides before first paint whether the intro plays (returning visitor, reduced motion, ?intro=). */}
      <script dangerouslySetInnerHTML={{ __html: introGateScript }} />
      <noscript>
        <style>{`.intro{display:none}`}</style>
      </noscript>
      <CinematicIntro />

      <div className="min-h-screen bg-cine-bg text-cine-fg">
        <header className="shell-wide absolute inset-x-0 top-0 z-20 flex h-14 items-center justify-between">
          <span className="font-anton text-lg uppercase tracking-wide">
            <span className="text-cine-hi">LK</span>
          </span>
          <nav aria-label="Quick links" className="flex items-center gap-1 text-sm">
            <a href={profile.resumeUrl} target="_blank" rel="noopener noreferrer" className="cine-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-cine-fg2 hover:text-cine-fg">
              <FileText aria-hidden="true" className="h-4 w-4" /> Resume
            </a>
            {/* A full page load, so the pre-paint gate sees ?intro=replay. */}
            <a href="/?intro=replay" className="cine-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-cine-fg2 hover:text-cine-fg">
              <RotateCcw aria-hidden="true" className="h-4 w-4" /> Replay intro
            </a>
          </nav>
        </header>

        <main id="main-content">
          <section aria-labelledby="hero-name" className="relative">
            {/* The film's last frame: the intro fades straight into it. LOHITH is part of the frame (behind him). */}
            <div className="home-band" style={{ ["--face-y" as string]: INTRO.mobileFaceY.toFixed(3) }}>
              <picture>
                <source media={INTRO.portraitQuery} srcSet={INTRO.mobile.endSrcSet} sizes="100vw" {...INTRO.mobileSize} />
                {/* eslint-disable-next-line @next/next/no-img-element -- static frames from the film */}
                <img
                  src={INTRO.desktop.end}
                  srcSet={INTRO.desktop.endSrcSet}
                  sizes="100vw"
                  {...INTRO.desktopSize}
                  alt="Lohith Kovuri in a black suit in a dark studio, his first name in large silver letters behind him"
                  fetchPriority="high"
                  decoding="async"
                />
              </picture>
            </div>
            <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-cine-bg via-cine-bg/70 to-transparent pt-16">
              <div className="shell-wide flex flex-col gap-1.5 pb-4 sm:flex-row sm:items-end sm:justify-between sm:pb-5">
                <h1 id="hero-name" className="font-anton text-2xl uppercase tracking-[0.08em] sm:text-3xl">
                  {profile.name}
                </h1>
                <p className="f-mono text-[11px] uppercase tracking-[0.26em] text-cine-fg2">{IDENTITY.join(" · ")}</p>
              </div>
            </div>
          </section>

          <section aria-labelledby="choose-heading" className="shell-wide pb-16 pt-5 lg:pt-6">
            <div className="reveal-in flex flex-col gap-1.5 sm:gap-3 lg:flex-row lg:items-end lg:justify-between">
              <h2 id="choose-heading" tabIndex={-1} className="f-display text-[length:var(--t-2xl)] uppercase leading-none tracking-[0.02em] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0">
                Who&rsquo;s visiting today?
              </h2>
              <p className="max-w-md text-[length:var(--t-md)] text-cine-fg2 lg:pb-1 lg:text-right">Choose how you&rsquo;d like to explore my work.</p>
            </div>
            <div className="mt-4 sm:mt-6">
              <ExperienceSelector />
            </div>
          </section>

          {/* Server-rendered summary: the professional facts never depend on the intro or on JavaScript. */}
          <section aria-labelledby="brief-heading" className="border-t border-cine-line">
            <div className="shell-wide grid gap-10 py-14 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <h2 id="brief-heading" className="eyebrow text-cine-fg2">In brief</h2>
                <p className="mt-4 max-w-[var(--w-text)] text-[length:var(--t-lg)] leading-relaxed">{profile.heroParagraph}</p>
                <p className="mt-4 text-cine-fg2">{profile.currentStatus}.</p>
                <div className="mt-6 flex flex-wrap gap-2 text-sm">
                  {[
                    { href: `mailto:${profile.email}`, label: profile.email, Icon: Mail },
                    { href: profile.linkedinUrl, label: "LinkedIn", Icon: Linkedin },
                    { href: profile.githubUrl, label: "GitHub", Icon: Github },
                  ].map(({ href, label, Icon }) => (
                    <a key={href} href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="cine-focus inline-flex min-h-[44px] items-center gap-2 rounded-full border border-cine-line px-4 hover:border-cine-hi">
                      <Icon aria-hidden="true" className="h-4 w-4" /> {label}
                    </a>
                  ))}
                </div>
              </div>
              <div>
                <h2 className="eyebrow text-cine-fg2">Case studies</h2>
                <ul className="mt-4 divide-y divide-cine-line border-y border-cine-line">
                  {flagshipProjects.map((p) => (
                    <li key={p.id}>
                      <Link href={`/projects/${p.id}`} className="cine-focus group flex min-h-[52px] items-center justify-between gap-4 py-3">
                        <span>
                          <span className="font-semibold">{p.name}</span>
                          <span className="block text-sm text-cine-fg2">{p.metrics[0].value} {p.metrics[0].label}</span>
                        </span>
                        <ArrowUpRight aria-hidden="true" className="h-4 w-4 text-cine-fg2 transition-colors group-hover:text-cine-hi" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </main>
        <footer className="shell-wide flex flex-wrap items-center justify-between gap-3 border-t border-cine-line py-3 text-xs text-cine-fg3">
          <p>© {new Date().getFullYear()} {profile.name}</p>
          <nav aria-label="More" className="flex flex-wrap gap-x-4">
            <Link href="/agents" className="cine-focus inline-flex min-h-[44px] items-center hover:text-cine-fg">Agent activity</Link>
            <Link href="/agent-hq" className="cine-focus inline-flex min-h-[44px] items-center hover:text-cine-fg">Agent HQ</Link>
            <Link href="/resources" className="cine-focus inline-flex min-h-[44px] items-center hover:text-cine-fg">AI resources</Link>
            <Link href="/event" className="cine-focus inline-flex min-h-[44px] items-center hover:text-cine-fg">Event mode</Link>
          </nav>
        </footer>
      </div>
      <CommandPaletteLazy />
    </>
  );
}
