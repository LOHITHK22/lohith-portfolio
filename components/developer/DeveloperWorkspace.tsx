"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Github } from "lucide-react";
import { flagshipProjects, type FlagshipProject } from "@/data/projects";
import { caseStudies, type CaseStudy } from "@/data/caseStudies";
import { unpublishedProjects } from "@/data/unpublishedProjects";
import { pipelineMedicExcerpts } from "@/data/codeExcerpts";
import { ArchitectureExplorer } from "@/components/ArchitectureExplorer";
import { RecoveryPaths } from "./RecoveryPaths";
import { IncidentFlow } from "./IncidentFlow";

const NOT_DOCUMENTED = "Not documented in a public source yet.";

/** The eleven case-study questions, answered only from data/projects.ts and data/caseStudies.ts. */
function questions(p: FlagshipProject, s: CaseStudy): [string, string][] {
  const repo = s.sourceKind === "repo";
  const tests = s.stats.filter((x) => /test/.test(x.label));
  return [
    ["What problem existed?", p.problem],
    ["Why this architecture?", s.decisions.map((d) => `${d.title}: ${d.body}`).join(" ")],
    ["What alternatives were considered?", NOT_DOCUMENTED],
    ["What did I implement?", `${p.solution} Personal project, built by me.`],
    ["What was technically difficult?", p.challenge],
    ["How was it tested?", tests.length ? tests.map((t) => `${t.value} ${t.label}`).join(", ") + " (per the repository README)." : NOT_DOCUMENTED],
    ["What failed, and how was it handled?", repo ? "Repairs that do not hold are detected by independent re-measurement and rolled back. " + s.limitations[s.limitations.length - 1] : NOT_DOCUMENTED],
    ["What results were measured?", p.impact],
    ["What remains incomplete?", s.limitations.join(" ")],
    ["What would I improve?", repo ? "The documented gaps are the next steps: verifying the OpenAI and Azure providers end to end (only the mock is verified today) and fixing the dedup-key collision." : NOT_DOCUMENTED],
  ];
}

/**
 * Evidence status, from the brief's scale (Implemented, Verified, Experimental, In development, Planned):
 * Verified = checked against a public repository; Implemented = built, described from the resume, no public
 * code to check; In development = private and unfinished. Nothing here is labelled from a roadmap.
 */
type EvidenceStatus = "Verified" | "Implemented" | "In development";
const statusOf = (id: string): EvidenceStatus =>
  unpublishedProjects.some((p) => p.id === id) ? "In development" : caseStudies[id]?.sourceKind === "repo" ? "Verified" : "Implemented";
const STATUS_CLS: Record<EvidenceStatus, string> = {
  Verified: "border-d-green/50 text-d-green",
  Implemented: "border-d-line text-d-fg",
  "In development": "border-d-amber/50 text-d-amber",
};

export function DeveloperWorkspace() {
  const items = [...flagshipProjects.map((p) => ({ id: p.id, name: p.name, verified: true })), ...unpublishedProjects.map((p) => ({ id: p.id, name: p.name, verified: false }))].map((it) => ({ ...it, status: statusOf(it.id) }));
  const [active, setActive] = useState(items[0].id);
  const project = flagshipProjects.find((p) => p.id === active);
  const study = project && caseStudies[project.id];
  const unpublished = unpublishedProjects.find((p) => p.id === active);

  return (
    <div className="grid overflow-hidden rounded-md border border-d-line bg-d-bg2 lg:grid-cols-[15rem_minmax(0,1fr)_20rem]">
      {/* Left: repositories (tabs on mobile, a rail on desktop) */}
      <div role="group" aria-label="Choose a project" className="no-scrollbar flex gap-1 overflow-x-auto border-b border-d-line p-2 lg:flex-col lg:border-b-0 lg:border-r">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            aria-pressed={it.id === active}
            aria-controls="workspace-panel"
            onClick={() => setActive(it.id)}
            className="cine-focus flex min-h-[44px] shrink-0 items-center justify-between gap-2 rounded px-3 text-left font-mono text-[13px] text-d-fg2 hover:bg-d-bg3 hover:text-d-fg aria-pressed:bg-d-bg3 aria-pressed:text-d-fg"
          >
            <span>{it.name}</span>
            <span data-testid="evidence-status" className={`shrink-0 rounded border px-1 text-[10px] uppercase tracking-wide ${STATUS_CLS[it.status]}`}>{it.status}</span>
          </button>
        ))}
      </div>

      <div id="workspace-panel" role="region" aria-label="Selected project" className="min-w-0 p-5 sm:p-7">
        {project && study ? (
          <>
            <p className="flex flex-wrap items-center gap-2 font-mono text-xs text-d-green">
              {project.id}
              <span className={`rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${STATUS_CLS[statusOf(project.id)]}`}>{statusOf(project.id)}</span>
            </p>
            <h3 className="mt-1 text-2xl font-semibold text-d-fg">{project.name}</h3>
            <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-d-fg2">{project.tagline}.</p>
            {project.id === "pipelinemedic-ai" && (
              <>
                <h4 className="mt-8 font-mono text-xs uppercase tracking-[0.2em] text-d-fg2">One incident, stage by stage</h4>
                <div className="mt-3">
                  <IncidentFlow />
                </div>
                <h4 className="mt-10 font-mono text-xs uppercase tracking-[0.2em] text-d-fg2">Architecture</h4>
              </>
            )}
            <div className="mt-6">
              <ArchitectureExplorer key={project.id} architecture={project.architecture} details={study.stepDetails} />
            </div>
            {project.id === "pipelinemedic-ai" && (
              <>
                <h4 className="mt-10 font-mono text-xs uppercase tracking-[0.2em] text-d-fg2">Recovery paths</h4>
                <div className="mt-3">
                  <RecoveryPaths />
                </div>
                <h4 className="mt-10 font-mono text-xs uppercase tracking-[0.2em] text-d-fg2">From the source</h4>
                {pipelineMedicExcerpts.map((x) => (
                  <figure key={x.id} className="mt-4 overflow-hidden rounded border border-d-line">
                    <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-d-line bg-d-bg3 px-3 py-2 text-xs">
                      <span className="font-semibold text-d-fg">{x.title}</span>
                      <a href={x.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] items-center gap-1 font-mono text-d-fg2 hover:text-d-green">
                        {x.path} <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
                      </a>
                    </figcaption>
                    <pre tabIndex={0} aria-label={`${x.path} excerpt`} className="overflow-x-auto bg-d-bg p-4 font-mono text-[13px] leading-[1.7] text-[#d9e4dd]">
                      <code>{x.code}</code>
                    </pre>
                    <p className="border-t border-d-line px-3 py-2 text-xs text-d-fg2">{x.why}</p>
                  </figure>
                ))}
              </>
            )}
            <h4 className="mt-10 font-mono text-xs uppercase tracking-[0.2em] text-d-fg2">Case study, question by question</h4>
            <dl className="mt-3 divide-y divide-d-line border-y border-d-line">
              {questions(project, study).map(([q, a]) => (
                <div key={q} className="grid gap-1 py-3 sm:grid-cols-[14rem_1fr] sm:gap-4">
                  <dt className="text-sm font-semibold text-d-fg">{q}</dt>
                  <dd className={`text-sm leading-relaxed ${a === NOT_DOCUMENTED ? "italic text-d-fg2/80" : "text-d-fg2"}`}>{a}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : unpublished ? (
          <>
            <ul aria-label="Status" className="flex flex-wrap gap-2 font-mono text-[11px]">
              {unpublished.labels.map((l) => (
                <li key={l} className="rounded border border-d-line px-2 py-1 text-d-fg2">{l}</li>
              ))}
            </ul>
            <h3 className="mt-3 text-2xl font-semibold text-d-fg">{unpublished.name}</h3>
            <p className="mt-3 max-w-[70ch] text-sm leading-relaxed text-d-fg2">{unpublished.summary}</p>
            <p className="mt-3 max-w-[70ch] text-sm leading-relaxed text-d-fg2">The code is private while it is being built, so there is nothing public to inspect yet.</p>
            <Link href={`/projects/${unpublished.id}`} className="mt-5 inline-flex min-h-[44px] items-center gap-1 text-sm text-d-green hover:underline">
              Project page <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </>
        ) : null}
      </div>

      {/* Right: status, numbers, decisions, evidence */}
      <aside aria-label="Project facts" className="border-t border-d-line p-5 text-sm lg:border-l lg:border-t-0">
        {project && study ? (
          <>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-d-fg2">Status</p>
            <p className={`mt-1 ${study.sourceKind === "repo" ? "text-d-green" : "text-d-amber"}`}>{study.source}</p>
            <dl className="mt-5 grid grid-cols-2 gap-3">
              {study.stats.map((s) => (
                <div key={s.label} className="rounded border border-d-line p-3">
                  <dt className="text-[11px] leading-tight text-d-fg2">{s.label}</dt>
                  <dd className="mt-1 font-mono text-lg text-d-fg">{s.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.2em] text-d-fg2">Stack</p>
            <p className="mt-1 text-d-fg2">{project.tech.join(" · ")}</p>
            <p className="mt-6 font-mono text-[11px] uppercase tracking-[0.2em] text-d-fg2">Evidence</p>
            <ul className="mt-1 space-y-1">
              {study.evidence.map((e) => (
                <li key={e.label}>
                  <a href={e.href} className="inline-flex min-h-[32px] items-center gap-1 text-d-fg hover:text-d-green" {...(e.href?.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                    {e.label} <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href={`/projects/${project.id}`} className="cine-focus inline-flex min-h-[44px] items-center rounded border border-d-line px-3 hover:border-d-green">
                Full case study
              </Link>
              {project.githubUrl && (
                <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" className="cine-focus inline-flex min-h-[44px] items-center gap-1 rounded border border-d-line px-3 hover:border-d-green">
                  <Github aria-hidden="true" className="h-4 w-4" /> Repo
                </a>
              )}
            </div>
          </>
        ) : (
          <p className="text-d-fg2">In development. Results will be published with the code.</p>
        )}
      </aside>
    </div>
  );
}
