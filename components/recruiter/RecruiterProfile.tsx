import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Contact, Download, ExternalLink, Github, Linkedin, Mail } from "lucide-react";
import { profile } from "@/data/profile";
import { experience } from "@/data/experience";
import { education, certifications } from "@/data/education";
import { flagshipProjects } from "@/data/projects";
import { skillGroups } from "@/data/skills";
import { achievements, experienceSummary } from "@/data/achievements";

const ext = { target: "_blank", rel: "noopener noreferrer" } as const;
const btn = "cine-focus inline-flex min-h-[48px] items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors sm:px-5";

// Capability framing for the six skill areas the brief asks for, built from data/skills.ts groups.
const CAPABILITIES = [
  { title: "Applied AI and agentic systems", ids: ["ai-genai"], pick: ["LLM APIs", "Tool calling", "MCP server (Python SDK)"] },
  { title: "Data engineering", ids: ["data-streaming"] },
  { title: "Python and SQL", ids: ["languages", "databases"], pick: ["Python", "SQL", "R", "FastAPI", "pytest", "Snowflake", "Amazon Redshift", "PostgreSQL"] },
  { title: "Machine learning and evaluation", ids: ["ai-genai"], pick: ["LLM and RAG evaluation", "XGBoost", "SHAP", "A/B testing"] },
  { title: "Cloud infrastructure", ids: ["data-streaming"], pick: ["AWS (S3, EMR, Glue)", "Terraform"] },
  { title: "Analytics and visualization", ids: ["visualization", "databases"], pick: ["Tableau", "Power BI", "Excel", "Dimensional modeling", "Data validation"] },
].map((c) => {
  const all = skillGroups.filter((g) => c.ids.includes(g.id)).flatMap((g) => g.skills);
  return { title: c.title, skills: c.pick ? c.pick.filter((s) => all.includes(s)) : all };
});

export function RecruiterProfile() {
  const current = experience.find((e) => e.current) ?? experience[0];
  const ms = education.find((e) => e.id === "rowan")!;

  return (
    <main id="main-content" className="bg-r-bg text-r-fg">
      {/* Hero: who, what, where, and the resume in one interaction. */}
      <section className="shell-wide grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-[1.35fr_1fr]">
        <div>
          <div className="flex items-center gap-4">
            {/* Phones: a small portrait beside the name instead of a full-height photo below the buttons. */}
            <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-sm bg-r-bg2 lg:hidden">
              <Image src={profile.portrait.src} alt={profile.portrait.alt} fill sizes="64px" className="object-cover object-[50%_20%]" />
            </div>
            <div>
              <p className="eyebrow text-r-accent">Professional profile</p>
              <h1 className="f-display mt-2 text-[length:var(--t-3xl)] lg:mt-4">{profile.name}</h1>
            </div>
          </div>
          <p className="mt-3 text-[length:var(--t-lg)] font-semibold">Applied AI &amp; Data Engineering</p>
          <p className="mt-5 max-w-[60ch] text-[length:var(--t-md)] leading-relaxed text-r-fg2">
            I build AI and data systems that automate reporting, detect pipeline failures and help teams make reliable decisions.
          </p>
          <dl className="mt-7 grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
            {[
              ["Current position", `${current.role}, ${current.company} (${current.period})`],
              ["Experience", experienceSummary],
              ["Education", `${ms.degree}, ${ms.institution}`],
              ["Location", `${profile.location} · ${profile.locationNote}`],
            ].map(([k, v]) => (
              <div key={k} className="border-t border-r-line pt-3">
                <dt className="eyebrow text-r-fg2">{k}</dt>
                <dd className="mt-1 font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {/* Phones: a two-column grid of equal buttons, resume first and full width. */}
          <div className="no-print mt-8 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <a href={profile.resumeUrl} download={profile.resumeFileName} className={`${btn} col-span-2 justify-center bg-r-fg text-r-bg hover:bg-r-accent sm:justify-start`}>
              <Download aria-hidden="true" className="h-4 w-4" /> Download resume
            </a>
            <a href={`mailto:${profile.email}`} className={`${btn} justify-center border border-r-fg/25 hover:border-r-fg`}>
              <Mail aria-hidden="true" className="h-4 w-4" /> Contact me
            </a>
            <a href={profile.linkedinUrl} {...ext} className={`${btn} justify-center border border-r-fg/25 hover:border-r-fg`}>
              <Linkedin aria-hidden="true" className="h-4 w-4" /> LinkedIn
            </a>
            <a href="#projects" className={`${btn} justify-center border border-r-fg/25 hover:border-r-fg sm:border-transparent sm:hover:text-r-accent`}>
              Selected projects <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </a>
            <a href="/event/lohith-kovuri.vcf" download="Lohith_Kovuri.vcf" className={`${btn} justify-center border border-r-fg/25 hover:border-r-fg sm:border-transparent sm:hover:text-r-accent`}>
              <Contact aria-hidden="true" className="h-4 w-4" /> Save contact
            </a>
          </div>
        </div>
        <div className="relative mx-auto hidden aspect-[4/5] w-full overflow-hidden rounded-sm bg-r-bg2 lg:block">
          <Image src={profile.portrait.src} alt={profile.portrait.alt} fill priority sizes="34vw" className="object-cover" />
        </div>
      </section>

      <section id="impact" aria-labelledby="impact-h" className="border-y border-r-line bg-white/50">
        <div className="shell-wide py-14">
          <h2 id="impact-h" className="eyebrow text-r-fg2">Professional impact</h2>
          <ul className="mt-8 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {achievements.map((a) => (
              <li key={a.match} className="border-t-2 border-r-fg pt-4">
                <p className="f-display text-[length:var(--t-2xl)] text-r-fg">{a.value}</p>
                <p className="mt-2 max-w-[28ch] text-sm leading-snug text-r-fg2">{a.label}</p>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-r-accent">{a.company}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="experience" aria-labelledby="exp-h" className="shell-wide py-16">
        <h2 id="exp-h" className="f-display text-[length:var(--t-2xl)]">Experience</h2>
        <ol className="mt-10 space-y-12 border-l border-r-line pl-6 sm:pl-10">
          {experience.map((e) => (
            <li key={e.id} className="relative">
              <span aria-hidden="true" className="absolute -left-[1.85rem] top-2 h-3 w-3 rounded-full border-2 border-r-bg bg-r-accent sm:-left-[2.85rem]" />
              <p className="eyebrow text-r-fg2">{e.period}</p>
              <h3 className="mt-1 text-xl font-bold">
                {e.role} · {e.company}
              </h3>
              <p className="mt-2 max-w-[70ch] text-r-fg2">{e.summary}</p>
              <ul className="mt-4 max-w-[75ch] list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed">
                {e.bullets.slice(0, 3).map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <details className="group mt-3 max-w-[75ch]">
                <summary className="cine-focus inline-flex min-h-[44px] cursor-pointer list-none items-center gap-1 rounded text-sm font-semibold text-r-accent [&::-webkit-details-marker]:hidden">
                  <span className="group-open:hidden">More: {e.bullets.length - 3} more results and tools</span>
                  <span className="hidden group-open:inline">Show less</span>
                </summary>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed">
                  {e.bullets.slice(3).map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
                <p className="mt-3 text-sm text-r-fg2">
                  <span className="font-semibold text-r-fg">Tools:</span> {e.tech.join(", ")}
                </p>
              </details>
            </li>
          ))}
        </ol>
      </section>

      <section id="projects" aria-labelledby="proj-h" className="border-t border-r-line bg-r-bg2/60">
        <div className="shell-wide py-16">
          <h2 id="proj-h" className="f-display text-[length:var(--t-2xl)]">Selected projects</h2>
          <p className="mt-2 text-sm text-r-fg2">Personal projects, not employment.</p>
          <div className="mt-10 grid gap-px overflow-hidden rounded-sm border border-r-line bg-r-line md:grid-cols-2">
            {flagshipProjects.map((p) => (
              <article key={p.id} className="flex flex-col bg-r-bg p-6 sm:p-8">
                <h3 className="text-xl font-bold">{p.name}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-r-fg2">{p.tagline}.</p>
                <p className="mt-4 text-sm">
                  <span className="font-semibold">Problem:</span> {p.problem}
                </p>
                <p className="mt-3 text-sm">
                  <span className="font-semibold">Outcome:</span> {p.impact}
                </p>
                <p className="mt-4 text-xs text-r-fg2">{p.tech.join(" · ")}</p>
                <div className="no-print mt-auto flex flex-wrap gap-x-5 pt-5 text-sm font-semibold">
                  <Link href={`/projects/${p.id}`} className="cine-focus inline-flex min-h-[44px] items-center gap-1 rounded text-r-accent hover:underline">
                    Case study <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  </Link>
                  {p.githubUrl ? (
                    <a href={p.githubUrl} {...ext} className="cine-focus inline-flex min-h-[44px] items-center gap-1 rounded hover:underline">
                      <Github aria-hidden="true" className="h-4 w-4" /> Repository
                    </a>
                  ) : (
                    <span className="inline-flex min-h-[44px] items-center text-xs font-normal text-r-fg2">No public repository yet</span>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="skills" aria-labelledby="skills-h" className="shell-wide py-16">
        <h2 id="skills-h" className="f-display text-[length:var(--t-2xl)]">Skills</h2>
        <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((c) => (
            <div key={c.title} className="border-t border-r-line pt-4">
              <h3 className="font-semibold">{c.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-r-fg2">{c.skills.join(", ")}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="education" aria-labelledby="edu-h" className="border-t border-r-line">
        <div className="shell-wide grid gap-10 py-16 md:grid-cols-2">
          <div>
            <h2 id="edu-h" className="f-display text-[length:var(--t-xl)]">Education</h2>
            <ul className="mt-6 space-y-5">
              {education.map((e) => (
                <li key={e.id}>
                  <p className="font-semibold">{e.degree}</p>
                  <p className="text-sm text-r-fg2">
                    {e.institution}, {e.location} · {e.period}
                  </p>
                  {e.detail && <p className="text-sm text-r-fg2">{e.detail}</p>}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="f-display text-[length:var(--t-xl)]">Certifications</h2>
            <ul className="mt-6 space-y-4">
              {certifications.map((c) => (
                <li key={c.id}>
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-sm text-r-fg2">{c.issuer}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="contact" aria-labelledby="contact-h" className="bg-r-fg text-r-bg">
        <div className="shell-wide py-16 sm:py-20">
          <h2 id="contact-h" className="f-display text-[length:var(--t-3xl)]">Let&rsquo;s talk.</h2>
          <p className="mt-4 max-w-[52ch] text-[length:var(--t-md)] text-r-bg/80">{profile.contactCtaLine}</p>
          <div className="mt-8 flex flex-wrap gap-2">
            <a href={`mailto:${profile.email}`} className={`${btn} bg-r-bg text-r-fg hover:bg-white`}>
              <Mail aria-hidden="true" className="h-4 w-4" /> {profile.email}
            </a>
            <a href={profile.linkedinUrl} {...ext} className={`${btn} border border-r-bg/30 hover:border-r-bg`}>
              <Linkedin aria-hidden="true" className="h-4 w-4" /> LinkedIn <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
            </a>
            <a href={profile.githubUrl} {...ext} className={`${btn} border border-r-bg/30 hover:border-r-bg`}>
              <Github aria-hidden="true" className="h-4 w-4" /> GitHub
            </a>
            <a href={profile.resumeUrl} download={profile.resumeFileName} className={`${btn} border border-r-bg/30 hover:border-r-bg`}>
              <Download aria-hidden="true" className="h-4 w-4" /> Resume (PDF)
            </a>
          </div>
          <p className="mt-10 text-xs text-r-bg/60">
            Share this page: <span className="font-mono">lohithkovuri.store/recruiter</span>
          </p>
        </div>
      </section>
    </main>
  );
}
