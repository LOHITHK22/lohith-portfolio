import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { profile } from "@/data/profile";
import { ExperienceNav } from "@/components/navigation/ExperienceNav";
import { ExperienceExtras } from "@/components/shared/ExperienceExtras";
import { TeamSection } from "@/components/TeamSection";
import { AgentTeamLazy } from "@/components/AgentTeamLazy";
import { AILab } from "@/components/AILab";
import { EngineeringPlayground } from "@/components/EngineeringPlayground";
import { AgentRun } from "@/components/explorer/AgentRun";

export const metadata: Metadata = {
  title: "AI Lab",
  description: `Interactive demonstrations by ${profile.name}: a pipeline incident simulation, SQL data-quality cases, agent orchestration traces, MCP and RAG evaluation demos.`,
  alternates: { canonical: "/explorer" },
};

// Honest labels for everything in the lab.
const DISCLOSURE: [string, string, string][] = [
  ["Meet my AI team", "Scripted", "Seven presentation characters with pre-recorded voices. Not autonomous agents."],
  ["Pipeline Incident Commander", "Simulation", "Runs in your browser, modelled on PipelineMedic AI's real policy file."],
  ["SQL Detective", "Real SQL, local data", "Your queries run in a disposable SQLite database inside your browser."],
  ["Agent orchestration", "Illustrative", "Hand-written traces that show the control flow. Nothing executes."],
  ["AI Lab demos", "Simulation", "Each is linked to the PipelineMedic source file it is based on."],
  ["Ask Lohith", "Live only if configured", "Uses a model on the server when available; otherwise a local search of this site, labelled as such."],
  ["Agent activity center", "Real", "Results of scheduled GitHub Actions runs that maintain this site."],
];

export default function ExplorerPage() {
  return (
    <div className="min-h-screen bg-cine-bg text-cine-fg">
      <ExperienceNav
        mode="explorer"
        theme="cinema"
        links={[
          { href: "#ai-team", label: "AI team" },
          { href: "#playground", label: "Playground" },
          { href: "#agent-run", label: "Orchestration" },
          { href: "#ai-lab", label: "AI Lab" },
          { href: "#labels", label: "What's real" },
        ]}
      />
      <main id="main-content">
        <section id="top" className="stage grain relative border-b border-cine-line">
          <div className="stage__light" style={{ ["--ly" as string]: "10%" }} />
          <svg aria-hidden="true" className="absolute inset-0 h-full w-full opacity-40" preserveAspectRatio="none" viewBox="0 0 100 40">
            {[8, 16, 24, 32].map((y) => (
              <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="rgba(255,120,73,.18)" strokeWidth="0.05" />
            ))}
          </svg>
          <div className="shell-wide relative z-10 py-20 sm:py-28">
            <p className="eyebrow text-cine-hi">Explorer · AI engineering laboratory</p>
            <h1 className="f-display mt-4 text-[length:var(--t-3xl)]">Don&rsquo;t read about it. Try it.</h1>
            <p className="mt-5 max-w-[56ch] text-[length:var(--t-md)] leading-relaxed text-cine-fg2">
              Command a broken pipeline, solve data mysteries in SQL, watch an agent get stopped by its own evaluator, and see why the dangerous tools never run.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              <Link href="/playground/incident-commander" className="cine-focus inline-flex min-h-[48px] items-center gap-2 rounded-full bg-cine-accent px-5 text-sm font-semibold text-black hover:bg-cine-hi">
                Start an incident <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link href="/playground/sql-detective" className="cine-focus inline-flex min-h-[48px] items-center gap-2 rounded-full border border-cine-line px-5 text-sm hover:border-cine-hi">
                Solve a SQL case
              </Link>
              <Link href="/agent-hq" className="cine-focus inline-flex min-h-[48px] items-center gap-2 rounded-full border border-cine-line px-5 text-sm hover:border-cine-hi">
                Visit Agent HQ
              </Link>
            </div>
          </div>
        </section>

        {/* The older AI Lab sections, remapped into the v2 palette (app/design-system.css .v2-lab). */}
        <div className="v2-lab">
        <TeamSection />
        <div className="pt-16 sm:pt-24">
          <EngineeringPlayground />
        </div>

        <section id="agent-run" aria-labelledby="run-h" className="scroll-mt-16 border-y border-cine-line">
          <div className="shell-wide py-16 sm:py-24">
            <p className="eyebrow text-cine-hi">Agent orchestration</p>
            <h2 id="run-h" className="f-display mt-3 text-[length:var(--t-2xl)]">Planner, executor, evaluator, approval</h2>
            <p className="mt-3 max-w-[64ch] text-cine-fg2">
              The control flow behind PipelineMedic&rsquo;s safety model, generalised into read-only traces: one success and three ways a run is stopped safely.
            </p>
            <div className="mt-10">
              <AgentRun />
            </div>
          </div>
        </section>

        <AILab />
        </div>

        <section id="labels" aria-labelledby="labels-h" className="scroll-mt-16 border-t border-cine-line">
          <div className="shell-wide py-16 pb-28">
            <h2 id="labels-h" className="f-display text-[length:var(--t-xl)]">What&rsquo;s live, what&rsquo;s scripted</h2>
            <table className="mt-6 w-full text-left text-sm">
              <caption className="sr-only">How each experience in the lab works</caption>
              <thead className="text-xs uppercase tracking-wider text-cine-fg3">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-normal">Experience</th>
                  <th scope="col" className="py-2 pr-4 font-normal">Type</th>
                  <th scope="col" className="hidden py-2 font-normal sm:table-cell">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cine-line border-y border-cine-line">
                {DISCLOSURE.map(([name, kind, detail]) => (
                  <tr key={name}>
                    <th scope="row" className="py-3 pr-4 font-semibold">
                      {name}
                      <span className="mt-1 block text-xs font-normal text-cine-fg2 sm:hidden">{detail}</span>
                    </th>
                    <td className="py-3 pr-4 font-mono text-xs text-cine-hi">{kind}</td>
                    <td className="hidden py-3 text-cine-fg2 sm:table-cell">{detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <AgentTeamLazy />
      <ExperienceExtras mode="explorer" />
    </div>
  );
}
