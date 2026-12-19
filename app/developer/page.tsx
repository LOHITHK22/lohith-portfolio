import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, FileText, FlaskConical, Github, Mail, Network } from "lucide-react";
import { profile } from "@/data/profile";
import { ExperienceNav } from "@/components/navigation/ExperienceNav";
import { ExperienceExtras } from "@/components/shared/ExperienceExtras";
import { DeveloperWorkspace } from "@/components/developer/DeveloperWorkspace";
import { getLatestCi, getPublicRepos } from "@/lib/github";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: { absolute: `${profile.name} | AI Agents, MCP & Data Infrastructure` },
  description: "Architecture, source excerpts, safety decisions, tests and limitations for PipelineMedic AI, RAG Sentinel and two data platforms.",
  alternates: { canonical: "/developer" },
};

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

export default async function DeveloperPage() {
  const [gh, ci] = await Promise.all([getPublicRepos(), getLatestCi("PipelineMedic-AI")]);
  const quick = [
    { href: profile.githubUrl, label: "GitHub", Icon: Github, ext: true },
    { href: "#workspace", label: "Architecture", Icon: Network },
    { href: "#workspace", label: "Projects", Icon: ArrowUpRight },
    { href: "/explorer", label: "AI Lab", Icon: FlaskConical },
    { href: profile.resumeUrl, label: "Resume", Icon: FileText, ext: true },
    { href: `mailto:${profile.email}`, label: "Contact", Icon: Mail },
  ];

  return (
    <div className="min-h-screen bg-d-bg text-d-fg">
      <ExperienceNav
        mode="developer"
        theme="graphite"
        links={[
          { href: "#workspace", label: "Workspace" },
          { href: "#practice", label: "How it's tested" },
          { href: "#github", label: "Repositories" },
        ]}
      />
      <main id="main-content">
        <section className="relative border-b border-d-line [background:linear-gradient(rgba(126,226,168,.05)_1px,transparent_1px)_0_0/32px_32px,linear-gradient(90deg,rgba(126,226,168,.05)_1px,transparent_1px)_0_0/32px_32px]">
          <div className="shell-wide py-14 sm:py-20">
            <p className="font-mono text-xs text-d-green">~/lohith $ cat README.md</p>
            <h1 className="mt-4 text-[length:var(--t-2xl)] font-semibold tracking-tight">{profile.name}</h1>
            <p className="mt-2 max-w-[48ch] text-[length:var(--t-lg)] text-d-fg2">Building reliable AI agents and data infrastructure.</p>
            <ul className="mt-8 flex flex-wrap gap-2">
              {quick.map(({ href, label, Icon, ext }) => (
                <li key={label}>
                  <a
                    href={href}
                    {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className="cine-focus inline-flex min-h-[44px] items-center gap-2 rounded border border-d-line bg-d-bg2 px-3 font-mono text-[13px] hover:border-d-green"
                  >
                    <Icon aria-hidden="true" className="h-4 w-4 text-d-green" /> {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="workspace" aria-labelledby="ws-h" className="shell-wide scroll-mt-20 py-14">
          <h2 id="ws-h" className="font-mono text-xs uppercase tracking-[0.2em] text-d-fg2">Project engineering workspace</h2>
          <p className="mt-2 max-w-[70ch] text-sm text-d-fg2">
            Personal projects, each labelled by its evidence: <span className="text-d-green">Verified</span> against a public repository,{" "}
            <span className="text-d-fg">Implemented</span> (built; described from the resume, no public code to check) or{" "}
            <span className="text-d-amber">In development</span> (private and unfinished). Nothing on this page is a roadmap item.
          </p>
          <div className="mt-6">
            <DeveloperWorkspace />
          </div>
        </section>

        <section id="practice" aria-labelledby="practice-h" className="border-y border-d-line bg-d-bg2">
          <div className="shell-wide grid gap-8 py-14 md:grid-cols-3">
            <h2 id="practice-h" className="text-xl font-semibold md:col-span-3">How this portfolio is engineered</h2>
            {[
              { t: "Tests on every run", b: "Lint, type check, agent unit tests, a production build and Playwright end-to-end tests run daily in GitHub Actions. Security checks run on every pull request to main.", href: "https://github.com/LOHITHK22/lohith-portfolio/tree/main/.github/workflows", l: "Workflows" },
              { t: "Maintenance agents", b: "Eight scheduled, mostly deterministic agents check links, pages and performance and open issues. They cannot deploy or push to main.", href: "/agents", l: "Agent activity center" },
              { t: "Single source of truth", b: "Every job date, metric and project fact on this site is read from typed data files built from the resume and public repositories.", href: "https://github.com/LOHITHK22/lohith-portfolio/tree/main/data", l: "data/" },
            ].map((x) => (
              <div key={x.t} className="border-t border-d-line pt-4">
                <h3 className="font-semibold">{x.t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-d-fg2">{x.b}</p>
                <a href={x.href} className="mt-2 inline-flex min-h-[40px] items-center gap-1 font-mono text-[13px] text-d-green hover:underline" {...(x.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                  {x.l} <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
                </a>
              </div>
            ))}
          </div>
        </section>

        <section id="github" aria-labelledby="gh-h" className="shell-wide scroll-mt-20 py-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="gh-h" className="text-xl font-semibold">Public repositories</h2>
            <p className="font-mono text-xs text-d-fg2">
              {gh ? `Cached from the GitHub API, ${fmt(gh.fetchedAt)} (refreshed at most hourly). Not a live status.` : "GitHub could not be reached just now; showing links only."}
            </p>
          </div>
          {ci && (
            <p className="mt-4 rounded border border-d-line bg-d-bg2 p-3 font-mono text-[13px]">
              PipelineMedic-AI · latest CI run on main ({ci.workflow}):{" "}
              <span className={ci.conclusion === "success" ? "text-d-green" : "text-d-amber"}>{ci.conclusion ?? ci.status}</span>, {fmt(ci.updatedAt)} ·{" "}
              <a href={ci.url} target="_blank" rel="noopener noreferrer" className="underline">run</a>
            </p>
          )}
          {gh ? (
            <ul className="mt-6 grid gap-px overflow-hidden rounded border border-d-line bg-d-line sm:grid-cols-2 lg:grid-cols-3">
              {gh.repos.slice(0, 12).map((r) => (
                <li key={r.name} className="bg-d-bg">
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="cine-focus block h-full p-4 hover:bg-d-bg2">
                    <span className="font-mono text-sm text-d-fg">{r.name}</span>
                    {r.description && <span className="mt-1 block text-xs leading-relaxed text-d-fg2">{r.description}</span>}
                    <span className="mt-2 block font-mono text-[11px] text-d-fg2">
                      {r.language ?? "n/a"} · pushed {fmt(r.pushedAt)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <a href={`${profile.githubUrl}?tab=repositories`} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex min-h-[44px] items-center gap-2 text-d-green underline">
              View all repositories on GitHub
            </a>
          )}
        </section>
        <p className="shell-wide pb-24 text-xs text-d-fg2">
          Want to try the systems instead of reading about them? <Link href="/explorer" className="text-d-green underline">Enter the AI Lab</Link>.
        </p>
      </main>
      <ExperienceExtras mode="developer" />
    </div>
  );
}
