import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, GitPullRequest, CircleDot, Github } from "lucide-react";
import { SubpageNav } from "@/components/SubpageNav";
import { Footer } from "@/components/Footer";
import { agentControl, maintenanceAgents } from "@/data/maintenanceAgents";
import { getActivity, getPrism, getImprovements, getScheduleStatus, scheduleState, REVALIDATE_SECONDS, type AgentRun, type AgentStatus, type LedgerEntry, type PrismState, type RunRecord, type ScheduleStatus } from "@/lib/agentData";

export const revalidate = REVALIDATE_SECONDS;

export const metadata: Metadata = {
  title: "Agent Activity Center",
  description: "What this portfolio's maintenance agents actually ran: status, last successful execution, tasks found, verified repairs, pull requests, before/after results and failures, read from their run records.",
};

const REPO = "https://github.com/LOHITHK22/lohith-portfolio";
const STATUS: Record<AgentStatus, { label: string; cls: string }> = {
  success: { label: "Success", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" },
  "no-change": { label: "No change", cls: "border-slate-400/30 bg-slate-400/10 text-slate-300" },
  partial: { label: "Partial", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  failure: { label: "Failure", cls: "border-rose-400/40 bg-rose-400/10 text-rose-300" },
  skipped: { label: "Skipped", cls: "border-white/10 bg-white/[0.03] text-slate-400" },
};

function Badge({ status }: { status: AgentStatus }) {
  const s = STATUS[status] ?? STATUS.skipped;
  return <span className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${s.cls}`}>{s.label}</span>;
}

const PRISM_STATE: Record<PrismState, { label: string; cls: string }> = {
  "awaiting-approval": { label: "Awaiting approval", cls: "border-slate-400/30 bg-slate-400/10 text-slate-300" },
  approved: { label: "Approved · implementing", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  "pr-open": { label: "PR open · in review", cls: "border-teal/40 bg-teal/10 text-teal" },
  merged: { label: "Merged", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" },
  "pr-closed": { label: "PR closed", cls: "border-white/10 bg-white/[0.03] text-slate-400" },
  closed: { label: "Declined", cls: "border-white/10 bg-white/[0.03] text-slate-400" },
};

const utc = (iso?: string | null) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "n/a");

function Panel({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-white/10 bg-ink-900/60 ${className}`}>
      <h2 className="border-b border-white/[0.07] px-5 py-3 font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-slate-400">{title}</h2>
      <div className="p-5">{children}</div>
    </section>
  );
}

function lastRunOf(runs: RunRecord[], agent: string): { run: RunRecord; a: AgentRun } | null {
  for (const run of runs) {
    const a = run.agents.find((x) => x.agent === agent && x.status !== "skipped");
    if (a) return { run, a };
  }
  return null;
}

const OUTCOME: Record<LedgerEntry["outcome"], { label: string; cls: string }> = {
  proposed: { label: "Proposed (draft PR)", cls: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" },
  "approved-not-pushed": { label: "Passed, not pushed", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  "verified-not-proposed": { label: "Verified, not proposed", cls: "border-teal/40 bg-teal/10 text-teal" },
  rejected: { label: "Rejected", cls: "border-rose-400/40 bg-rose-400/10 text-rose-300" },
  "nothing-to-repair": { label: "Nothing to repair", cls: "border-slate-400/30 bg-slate-400/10 text-slate-300" },
  "stopped-before-repair": { label: "Stopped before repair", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  "stopped-before-evaluation": { label: "Stopped before evaluation", cls: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
};

function lastFailureOf(runs: RunRecord[], agent: string): { run: RunRecord; a: AgentRun } | null {
  for (const run of runs) {
    const a = run.agents.find((x) => x.agent === agent && x.status === "failure");
    if (a) return { run, a };
  }
  return null;
}

// A daily agent whose last recorded execution is older than this is shown as stale, not as current.
const STALE_MS = 3 * 24 * 3600 * 1000;

function lastSuccessOf(runs: RunRecord[], agent: string): { run: RunRecord; a: AgentRun } | null {
  for (const run of runs) {
    const a = run.agents.find((x) => x.agent === agent && (x.status === "success" || x.status === "no-change"));
    if (a) return { run, a };
  }
  return null;
}

type Evidence = { status: React.ReactNode; lastOk: { at: string; url: string | null } | null; tasks: string; changes: React.ReactNode; verification: string; failure: string | null; cost: string };

/** Everything shown on an agent card comes from a run record or the ECHO ledger; missing data says so. */
function evidenceFor(id: string, name: string, runs: RunRecord[], ledger: LedgerEntry[], prismCost: number | null): Evidence {
  if (["mend", "atlas", "echo"].includes(id)) {
    const latest = ledger[0];
    const ok = ledger.find((e) => !e.errors.length && !e.outcome.startsWith("stopped"));
    const proposed = ledger.filter((e) => e.outcome === "proposed");
    const v = latest?.verification;
    return {
      status: latest ? <span className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${OUTCOME[latest.outcome].cls}`}>{OUTCOME[latest.outcome].label}</span> : <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">No pipeline run recorded</span>,
      lastOk: ok ? { at: ok.at, url: ok.runUrl } : null,
      tasks: latest ? (id === "echo" ? `${ledger.length} run(s) recorded` : `${latest.discovered.length} task(s) in the latest run`) : "n/a",
      changes: id === "mend" ? (proposed.length ? <>{proposed.length} draft PR/branch proposal(s){proposed[0].pr ? <> · <a href={proposed[0].pr} className="text-teal hover:underline">latest</a></> : null}</> : "None proposed by the pipeline yet") : "Reports only",
      verification: v ? `${Object.values(v.checks).filter(Boolean).length}/${Object.keys(v.checks).length} checks passed in the latest run` : "No verification in the latest run",
      failure: latest && (latest.outcome === "rejected" || latest.outcome.startsWith("stopped")) ? latest.reasons[0] ?? latest.errors[0] ?? null : null,
      cost: "$0 (no model calls)",
    };
  }
  const last = lastRunOf(runs, name);
  const ok = lastSuccessOf(runs, name);
  const prs = runs.filter((r) => r.pr && name === "FORGE");
  return {
    status: last ? <Badge status={last.a.status} /> : <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">Not run yet</span>,
    lastOk: ok ? { at: ok.a.finishedAt ?? ok.run.startedAt, url: ok.run.runUrl } : null,
    tasks: last ? `${last.a.findings.length} finding(s) in its last run` : "n/a",
    changes: name === "FORGE" ? (prs.length ? <>{prs.length} resource proposal(s) · <a href={prs[0].pr!.url} className="text-teal hover:underline">latest</a></> : "None yet") : "Reports only",
    verification: last?.a.smoke ? `${last.a.smoke.filter((c) => c.ok).length}/${last.a.smoke.length} browser checks passed` : last?.a.checks ? `${last.a.checks.filter((c) => c.ok).length}/${last.a.checks.length} checks passed` : "n/a",
    failure: last && last.a.status === "failure" ? last.a.errors[0] ?? last.a.summary : null,
    cost: name === "PRISM" ? (prismCost != null ? `$${prismCost.toFixed(2)} last run` : "$0 (no API key set)") : "$0 (no model calls)",
  };
}

export default async function AgentsPage() {
  const [{ runs, error, source, updatedAt, fetchedAt }, prism, improvements, schedule] = await Promise.all([getActivity(), getPrism(), getImprovements(), getScheduleStatus()]);
  const ledger = improvements.entries;
  const prismCost = prism.index?.lastRun?.llm?.costUsd ?? null;
  const astraSchedule = schedule.items.find((x) => x.workflow === "portfolio-agents.yml");
  const mendSchedule = schedule.items.find((x) => x.workflow === "mend.yml");
  const astraState = schedule.error ? null : scheduleState(astraSchedule);
  const mendState = schedule.error ? null : scheduleState(mendSchedule);
  const lastScheduled = runs.find((r) => r.trigger === "schedule");
  const scheduleNote = (label: string, s: ScheduleStatus | undefined) => {
    const st = scheduleState(s);
    if (st === "unknown") return `${label}: no scheduled run has happened yet.`;
    if (st === "off") return `${label}: off. The latest scheduled run (${utc(s!.lastScheduled!.at)}) was skipped because the schedule switch is disabled${s!.skipped > 1 ? `; ${s!.skipped} of the last ${s!.scheduledRuns} scheduled runs were skipped` : ""}.`;
    return `${label}: on. The latest scheduled run (${utc(s!.lastScheduled!.at)}) ${s!.lastScheduled!.conclusion ? `ended ${s!.lastScheduled!.conclusion}` : "is in progress"}.`;
  };
  const prismItems = prism.index?.items ?? [];
  const latest = runs[0];
  const sentinel = lastRunOf(runs, "SENTINEL");
  const pulse = lastRunOf(runs, "PULSE");
  const tracked = runs
    .flatMap((r) => [
      ...(r.pr ? [{ kind: "pr" as const, title: r.pr.action === "blocked" ? "Resource proposal (open PR manually)" : `Pull request #${r.pr.number}`, url: r.pr.url, at: r.startedAt }] : []),
      ...r.agents.flatMap((a) => (a.issues ?? []).map((i) => ({ kind: "issue" as const, title: i.title ?? `Issue #${i.number}`, url: i.url, at: r.startedAt }))),
    ])
    .filter((x, i, arr) => arr.findIndex((y) => y.url === x.url) === i)
    .slice(0, 12);

  return (
    <>
      <SubpageNav current="/agents" />
      <main id="main-content" className="min-h-screen bg-ink-950 pb-20">
        <div className="section-shell pt-12 sm:pt-16">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.3em] text-teal">Portfolio operations</p>
          <h1 className="mt-4 font-hero text-4xl font-black leading-[0.98] tracking-[-0.03em] text-white sm:text-6xl">
            Agent Activity <span className="text-teal">Center</span>
          </h1>
          <p className="mt-5 max-w-3xl text-base leading-relaxed text-slate-300">
            {maintenanceAgents.length} maintenance agents {astraState === "on" ? "run daily" : "run when started"} on GitHub Actions: they research, check my repositories, test this site in a real
            browser, measure performance and visual quality, plan and verify repairs, and record what happened. Everything below is read from their
            actual run records; nothing is shown that a run did not produce. Changes wait for my review as pull requests; no agent can push to the
            production branch, merge or deploy.
          </p>
          <p className="mt-3 max-w-3xl text-sm text-slate-400">
            All of them are deterministic Node.js scripts. PRISM can also ask Claude to refine its prompts, under a hard monthly
            spending cap, only when an API key is configured. All of them are separate from the{" "}
            <Link href="/#ai-team" className="text-teal hover:underline">narrated presentation characters</Link> on the homepage.
            Source: <a href={`${REPO}/tree/main/scripts/agents`} className="text-teal hover:underline" target="_blank" rel="noopener noreferrer">scripts/agents</a>.
          </p>

          {!schedule.error && (
            <div role="status" data-testid="schedule-status" data-state={astraState ?? "unknown"} className={`mt-6 rounded-xl border px-4 py-3 text-sm ${astraState === "on" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" : "border-amber-400/30 bg-amber-400/10 text-amber-200"}`}>
              <p>{scheduleNote("Scheduled monitoring", astraSchedule)}</p>
              <p className="mt-1">{scheduleNote("Scheduled repairs (MEND)", mendSchedule)}</p>
              {astraState !== "on" && <p className="mt-1">Runs listed below were started by hand or by a code change, not by a schedule.</p>}
            </div>
          )}
          {schedule.error && (
            <p role="status" className="mt-6 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
              Schedule status could not be read from GitHub right now ({schedule.error}); it is not assumed.
            </p>
          )}

          {/* Status strip */}
          <div className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
            {[
              { k: "Last run", v: latest ? utc(latest.startedAt) : "No runs yet" },
              { k: "Result", v: latest ? <Badge status={latest.status} /> : "n/a" },
              { k: "Trigger", v: latest ? (latest.trigger === "schedule" ? "Daily schedule" : latest.trigger === "workflow_dispatch" ? "Manual dispatch" : latest.trigger) + (latest.dryRun ? " · dry run" : "") : "n/a" },
              { k: "Log", v: latest?.runUrl ? <a href={latest.runUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-teal hover:underline">GitHub Actions <ExternalLink className="h-3 w-3" /></a> : "n/a" },
            ].map((c) => (
              <div key={c.k} className="bg-ink-900 px-5 py-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-400">{c.k}</p>
                <div className="mt-1.5 text-sm font-semibold text-white">{c.v}</div>
              </div>
            ))}
          </div>

          <p data-testid="data-freshness" data-fetched-at={fetchedAt} className="mt-3 font-mono text-[11px] text-slate-400">
            Data read {utc(fetchedAt)}{updatedAt ? ` · run log last written ${utc(updatedAt)}` : ""} · refreshed at most every {REVALIDATE_SECONDS / 60} minutes
          </p>

          {error && (
            <p role="status" className="mt-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
              The activity log could not be loaded right now ({error}). Nothing is shown rather than stale or invented data.
            </p>
          )}
          {!runs.length && !error && (
            <p role="status" className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
              No cloud runs have been recorded yet. The first results appear here after the workflow runs on GitHub Actions.
            </p>
          )}

          {/* Agents */}
          <ul className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {maintenanceAgents.map((ag) => {
              const last = lastRunOf(runs, ag.name);
              const failed = lastFailureOf(runs, ag.name);
              const ev = evidenceFor(ag.id, ag.name, runs, ledger, prismCost);
              const ctl = agentControl[ag.id];
              const lastAt = last ? Date.parse(last.a.finishedAt ?? last.run.startedAt) : NaN;
              const stale = ag.runner === "astra" && Number.isFinite(lastAt) && Date.parse(fetchedAt) - lastAt > STALE_MS;
              // "Scheduled" only when the agent is part of the latest scheduled run: an agent that exists only on
              // a branch (NOVA today) is not run by main's schedule even while that schedule is on.
              const inSchedule = ag.runner === "mend" || !lastScheduled || lastScheduled.agents.some((x) => x.agent === ag.name);
              const sched = ag.runner === "mend" ? mendState : astraState === "on" && !inSchedule ? "absent" : astraState;
              return (
                <li key={ag.id} data-testid={`agent-${ag.id}`} className="flex flex-col rounded-2xl border border-white/10 bg-ink-900/60 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-hero text-xl font-black tracking-tight text-white">{ag.name}</p>
                      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-teal">{ag.role}</p>
                    </div>
                    <span data-testid="agent-status">{ev.status}</span>
                  </div>
                  {ctl && (
                    <p className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em]">
                      <span data-testid="agent-mode" className="rounded border border-white/15 px-1.5 py-0.5 text-slate-200">{ctl.mode}</span>
                      <span data-testid="agent-schedule" className={`rounded border px-1.5 py-0.5 ${sched === "on" ? "border-emerald-400/30 text-emerald-200" : sched === "off" ? "border-amber-400/30 text-amber-200" : "border-white/15 text-slate-400"}`}>
                        {sched === "on" ? "Scheduled" : sched === "off" ? "Schedule off · manual only" : sched === "absent" ? "Not in scheduled runs" : "No scheduled run yet"}
                      </span>
                      {stale && <span data-testid="agent-stale" className="rounded border border-amber-400/30 px-1.5 py-0.5 text-amber-200">Stale data</span>}
                    </p>
                  )}
                  <p className="mt-3 text-sm leading-relaxed text-slate-300">{ag.does}</p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-400">
                    <span className="font-semibold text-slate-400">Never: </span>
                    {ag.never}
                  </p>
                  <div className="mt-4 border-t border-white/[0.07] pt-3 text-xs text-slate-400">
                    {last ? (
                      <>
                        <p data-testid="last-executed" className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">Last executed {utc(last.a.finishedAt ?? last.run.startedAt)}</p>
                        <p className="mt-1.5 leading-relaxed text-slate-300">{last.a.summary}</p>
                      </>
                    ) : null}
                    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                      <dt className="text-slate-400">Last success</dt>
                      <dd data-testid="last-success">{ev.lastOk ? (ev.lastOk.url ? <a href={ev.lastOk.url} className="text-teal hover:underline">{utc(ev.lastOk.at)}</a> : utc(ev.lastOk.at)) : "None recorded"}</dd>
                      <dt className="text-slate-400">Tasks</dt>
                      <dd>{ev.tasks}</dd>
                      <dt className="text-slate-400">Changes</dt>
                      <dd>{ev.changes}</dd>
                      <dt className="text-slate-400">Verification</dt>
                      <dd>{ev.verification}</dd>
                      {ev.failure && (
                        <>
                          <dt className="text-rose-300">Failure</dt>
                          <dd data-testid="failure" className="text-rose-200">{ev.failure}</dd>
                        </>
                      )}
                      <dt className="text-slate-400">Last failure</dt>
                      <dd data-testid="last-failure">{failed ? (failed.run.runUrl ? <a href={failed.run.runUrl} className="text-rose-200 hover:underline">{utc(failed.a.finishedAt ?? failed.run.startedAt)}</a> : utc(failed.a.finishedAt ?? failed.run.startedAt)) : "None recorded"}</dd>
                      <dt className="text-slate-400">Model / cost</dt>
                      <dd>{ag.llm === "No" ? ev.cost : `${ag.llm}; ${ev.cost}`}</dd>
                      {ctl && (
                        <>
                          <dt className="text-slate-400">Autonomy</dt>
                          <dd>{ctl.autonomy}</dd>
                          <dt className="text-slate-400">Permissions</dt>
                          <dd>{ctl.permissions}</dd>
                        </>
                      )}
                    </dl>
                  </div>
                </li>
              );
            })}
          </ul>

          <Panel title="Improvement pipeline · detection → prioritisation (ATLAS) → repair proposal (MEND) → independent verification → human review" className="mt-10">
            {ledger.length ? (
              <ol className="space-y-4">
                {ledger.slice(0, 8).map((e) => (
                  <li key={e.id} data-testid="ledger-entry" data-outcome={e.outcome} className="rounded-xl border border-white/[0.07] p-4 text-sm text-slate-300">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${OUTCOME[e.outcome].cls}`}>{OUTCOME[e.outcome].label}</span>
                      <span className="font-mono text-[11px] text-slate-400">{utc(e.at)} · {e.trigger}</span>
                      {e.runUrl && <a href={e.runUrl} className="inline-flex items-center gap-1 text-xs text-teal hover:underline">run <ExternalLink className="h-3 w-3" /></a>}
                      {e.pr && <a href={e.pr} className="inline-flex items-center gap-1 text-xs text-teal hover:underline"><GitPullRequest className="h-3 w-3" /> draft PR</a>}
                    </div>
                    <ul className="mt-2 space-y-1 text-xs">
                      {e.discovered.map((t) => (
                        <li key={t.id}>
                          <span className="font-mono text-slate-400">{t.tier}</span> {t.title} <span className="text-slate-400">({t.findings}) → {t.owner}</span>: <span className="text-slate-200">{t.action}</span>
                          <span className="text-slate-400"> · {t.reason}</span>
                        </li>
                      ))}
                    </ul>
                    {e.implementation && (
                      <p className="mt-2 text-xs">
                        Repair <code className="text-slate-200">{e.implementation.repair}</code> on {e.implementation.files.join(", ") || "no files"}
                        {e.verification && <> · verification {Object.values(e.verification.checks).filter(Boolean).length}/{Object.keys(e.verification.checks).length} passed</>}
                        {e.comparison && <> · before → after: {e.comparison.resolved.length} resolved, {e.comparison.remaining.length} remaining, {e.comparison.regressions.length} new</>}
                      </p>
                    )}
                    {e.reasons.length > 0 && <p className="mt-1 text-xs text-slate-400">Why not proposed: {e.reasons.join("; ")}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-slate-400">{improvements.error ? `The pipeline history could not be loaded (${improvements.error}).` : "No pipeline runs recorded yet."}</p>
            )}
          </Panel>

          {latest && (
            <div className="mt-10 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Panel title={`Findings · ${utc(latest.startedAt)}`}>
                {latest.agents.some((a) => a.findings.length || a.errors.length) ? (
                  <div className="space-y-5">
                    {latest.agents
                      .filter((a) => a.findings.length || a.errors.length)
                      .map((a) => (
                        <div key={a.agent}>
                          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal">{a.agent}</p>
                          <ul className="mt-2 space-y-2">
                            {a.findings.map((f, i) => (
                              <li key={i} className="text-sm leading-snug">
                                {f.url ? (
                                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="font-medium text-white hover:text-teal">
                                    {f.title}
                                  </a>
                                ) : (
                                  <span className="font-medium text-white">{f.title}</span>
                                )}
                                {f.detail && <span className="block text-xs text-slate-400">{f.detail}</span>}
                              </li>
                            ))}
                            {a.errors.map((e, i) => (
                              <li key={`e${i}`} className="font-mono text-xs text-rose-300">error: {e}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-400">No findings in the latest run. A run with nothing to report is a valid result.</p>
                )}
              </Panel>

              <div className="space-y-5">
                <Panel title="Pull requests & issues">
                  {tracked.length ? (
                    <ul className="space-y-2.5">
                      {tracked.map((t) => (
                        <li key={t.url} className="flex items-start gap-2 text-sm">
                          {t.kind === "pr" ? <GitPullRequest className="mt-0.5 h-4 w-4 shrink-0 text-teal" /> : <CircleDot className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />}
                          <a href={t.url} target="_blank" rel="noopener noreferrer" className="text-slate-200 hover:text-teal">
                            {t.title}
                            <span className="block font-mono text-[10px] text-slate-400">{utc(t.at)}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-400">None opened by the agents yet.</p>
                  )}
                </Panel>

                <Panel title="Tests · SENTINEL">
                  {sentinel ? (
                    <div className="space-y-4 text-sm">
                      {sentinel.a.ci ? (
                        <ul className="grid grid-cols-2 gap-2">
                          {Object.entries(sentinel.a.ci.steps).map(([k, v]) => (
                            <li key={k} className="flex items-center justify-between rounded-lg border border-white/[0.07] px-3 py-2">
                              <span className="text-slate-300">{k}</span>
                              <span className={`font-mono text-[11px] ${v === "success" ? "text-emerald-300" : v === "failure" ? "text-rose-300" : "text-slate-400"}`}>{v}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-slate-400">Build and test job not part of the latest SENTINEL run.</p>
                      )}
                      <ul className="space-y-1">
                        {(sentinel.a.checks ?? []).map((c) => (
                          <li key={c.path} className="flex items-baseline justify-between gap-3 font-mono text-xs">
                            <span className={c.ok ? "text-slate-300" : "text-rose-300"}>{c.ok ? "✓" : "✗"} {c.path}</span>
                            <span className="text-slate-400">{c.ok ? `${c.ms} ms` : c.reason}</span>
                          </li>
                        ))}
                        {(sentinel.a.smoke ?? []).map((c) => (
                          <li key={c.name} className={`font-mono text-xs ${c.ok ? "text-slate-300" : "text-rose-300"}`}>
                            {c.ok ? "✓" : "✗"} {c.name}
                            {c.reason ? ` · ${c.reason}` : ""}
                          </li>
                        ))}
                      </ul>
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">Checked {utc(sentinel.run.startedAt)}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400">No test results recorded yet.</p>
                  )}
                </Panel>
              </div>
            </div>
          )}

          <Panel title="Improvement prompts · PRISM" className="mt-5">
            {prismItems.length ? (
              <>
                <ul className="divide-y divide-white/[0.06]">
                  {prismItems.slice(0, 12).map((it) => {
                    const st = it.state ? PRISM_STATE[it.state] : null;
                    return (
                      <li key={it.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <p className="text-sm font-medium leading-snug text-white">{it.title}</p>
                          <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">
                            {[it.tier, it.category, it.priority != null ? `priority ${it.priority}` : null, it.source === "claude" ? "refined by Claude" : it.source === "rules" ? "rule-based" : null, it.proposedAt]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                            {it.prompt && (
                              <a href={`${prism.promptBase}/${it.prompt}`} target="_blank" rel="noopener noreferrer" className="text-teal hover:underline">Prompt</a>
                            )}
                            {it.issue && (
                              <a href={it.issue.url} target="_blank" rel="noopener noreferrer" className="text-teal hover:underline">Issue #{it.issue.number}</a>
                            )}
                            {it.pr && (
                              <a href={it.pr.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-teal hover:underline">
                                <GitPullRequest className="h-3 w-3" /> PR #{it.pr.number}
                              </a>
                            )}
                            {it.ownerAction && <span className="text-amber-300">Needs an asset from me</span>}
                          </p>
                        </div>
                        {st ? (
                          <span className={`inline-flex shrink-0 items-center self-start rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${st.cls}`}>{st.label}</span>
                        ) : (
                          <span className="shrink-0 self-start font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400">Saved · no issue</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {prism.index?.lastRun && (
                  <p className="mt-4 text-xs text-slate-400">
                    Last PRISM run {utc(prism.index.lastRun.at)}: {prism.index.lastRun.summary}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-slate-400">
                {prism.error
                  ? `PRISM's recommendations could not be loaded right now (${prism.error}).`
                  : "PRISM has not published any recommendations yet. It runs weekly; each prompt appears here with its issue, approval state and pull request."}
              </p>
            )}
            <p className="mt-3 text-xs text-slate-400">
              Flow: PRISM writes a prompt → I approve it with a label → Claude Code implements it on a branch → SENTINEL runs the tests and PRISM
              compares before/after screenshots on the pull request → I review and merge, or not.
            </p>
          </Panel>

          {pulse?.a.measurements?.length ? (
            <Panel title={`Performance · PULSE · ${utc(pulse.run.startedAt)}`} className="mt-5">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] text-left text-sm">
                  <thead className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">
                    <tr>
                      {["Page", "TTFB", "FCP", "LCP", "CLS", "Transfer", "A11y findings"].map((h) => (
                        <th key={h} className="pb-2 pr-4 font-semibold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="font-mono text-xs text-slate-200">
                    {pulse.a.measurements.map((m) => (
                      <tr key={m.page} className="border-t border-white/[0.06]">
                        <td className="py-2 pr-4 text-teal">{m.page}</td>
                        <td className="pr-4">{m.ttfb ?? "n/a"} ms</td>
                        <td className="pr-4">{m.fcp ?? "n/a"} ms</td>
                        <td className="pr-4">{m.lcp ?? "n/a"} ms</td>
                        <td className="pr-4">{m.cls ?? "n/a"}</td>
                        <td className="pr-4">{m.transferKB ?? "n/a"} KB</td>
                        <td>{m.a11y?.length ?? m.a11yCount ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-400">
                Median of {pulse.a.measurements[0].samples} page loads from a GitHub-hosted runner in Chrome. These are measured timings, not Lighthouse scores.
              </p>
            </Panel>
          ) : null}

          {/* History */}
          <Panel title="Execution history" className="mt-5">
            {runs.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-sm">
                  <thead className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">
                    <tr>
                      <th className="pb-2 pr-4 font-semibold">Started</th>
                      <th className="pb-2 pr-4 font-semibold">Trigger</th>
                      <th className="pb-2 pr-4 font-semibold">Result</th>
                      <th className="pb-2 pr-4 font-semibold">Agents</th>
                      <th className="pb-2 font-semibold">Log</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.slice(0, 30).map((r) => (
                      <tr key={r.id} className="border-t border-white/[0.06] align-middle">
                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-300">{utc(r.startedAt)}</td>
                        <td className="pr-4 text-xs text-slate-400">{r.trigger === "schedule" ? "schedule" : "manual"}{r.dryRun ? " · dry run" : ""}</td>
                        <td className="pr-4"><Badge status={r.status} /></td>
                        <td className="pr-4">
                          <span className="flex flex-wrap gap-1">
                            {r.agents.filter((a) => !["ASTRA", "SCRIBE"].includes(a.agent)).map((a) => (
                              <span key={a.agent} title={`${a.agent}: ${a.status}`} className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${STATUS[a.status]?.cls ?? ""} border`}>
                                {a.agent.slice(0, 3)}
                              </span>
                            ))}
                          </span>
                        </td>
                        <td>
                          {r.runUrl ? (
                            <a href={r.runUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-teal hover:underline">
                              Run <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400">n/a</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-slate-400">No runs recorded yet.</p>
            )}
          </Panel>

          <p className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
            <a href={`${REPO}/actions/workflows/portfolio-agents.yml`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-teal">
              <Github className="h-3.5 w-3.5" /> Workflow
            </a>
            <a href={source} target="_blank" rel="noopener noreferrer" className="hover:text-teal">Raw activity log</a>
            <span>Refreshed at most every {REVALIDATE_SECONDS / 60} minutes.</span>
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
