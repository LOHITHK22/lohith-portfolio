import type { Metadata } from "next";
import Link from "next/link";
import { SubpageNav } from "@/components/SubpageNav";
import { Footer } from "@/components/Footer";
import { AgentMap } from "@/components/agents/AgentMap";
import { agentControl, maintenanceAgents } from "@/data/maintenanceAgents";
import { productionOps, operationalTasks, nextCron, agentHealth, REPAIR_CATEGORIES } from "@/lib/engineeringOps.mjs";
import { getActivity, getPrism, getImprovements, getTasks, getControl, engineeringMetrics, getScheduleStatus, getRepairPrs, scheduleState, REVALIDATE_SECONDS, type AgentRun, type AgentStatus, type LedgerEntry, type PrismState, type RunRecord, type ScheduleStatus } from "@/lib/agentData";
import "./ops.css";

export const revalidate = REVALIDATE_SECONDS;

export const metadata: Metadata = {
  title: "Agent Activity Center",
  description: "What this portfolio's maintenance agents actually ran: architecture, execution timeline, findings by severity, repair proposals, approvals, costs and evidence links, read from their run records.",
};

const REPO = "https://github.com/LOHITHK22/lohith-portfolio";
type Tone = "ok" | "warn" | "bad" | "plain" | undefined;
const STATUS: Record<AgentStatus, { label: string; tone: Tone }> = {
  success: { label: "Success", tone: "ok" },
  "no-change": { label: "No change", tone: undefined },
  partial: { label: "Partial", tone: "warn" },
  failure: { label: "Failure", tone: "bad" },
  skipped: { label: "Skipped", tone: undefined },
};
const TONE_OF: Record<AgentStatus, Tone> = { success: "ok", "no-change": undefined, partial: "warn", failure: "bad", skipped: undefined };

function Chip({ tone, children, testId }: { tone?: Tone; children: React.ReactNode; testId?: string }) {
  return (
    <span className="ops-chip" data-tone={tone} data-testid={testId}>
      {children}
    </span>
  );
}

function Badge({ status }: { status: AgentStatus }) {
  const s = STATUS[status] ?? STATUS.skipped;
  return <Chip tone={s.tone}>{s.label}</Chip>;
}

const PRISM_STATE: Record<PrismState, { label: string; tone: Tone }> = {
  "awaiting-approval": { label: "Awaiting approval", tone: "warn" },
  approved: { label: "Approved · implementing", tone: "warn" },
  "pr-open": { label: "PR open · in review", tone: "warn" },
  merged: { label: "Merged", tone: "ok" },
  "pr-closed": { label: "PR closed", tone: undefined },
  closed: { label: "Declined", tone: undefined },
};

const OUTCOME: Record<LedgerEntry["outcome"], { label: string; tone: Tone }> = {
  proposed: { label: "Proposed (draft PR)", tone: "ok" },
  "approved-not-pushed": { label: "Passed, not pushed", tone: "warn" },
  "verified-not-proposed": { label: "Verified, not proposed", tone: undefined },
  rejected: { label: "Rejected", tone: "bad" },
  "nothing-to-repair": { label: "Nothing to repair", tone: undefined },
  "stopped-before-repair": { label: "Stopped before repair", tone: "warn" },
  "stopped-before-evaluation": { label: "Stopped before evaluation", tone: "warn" },
  blocked: { label: "Blocked (emergency stop or publication check)", tone: "warn" },
  failed: { label: "Failed before a decision", tone: "bad" },
};

const utc = (iso?: string | null) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "n/a");

function find(runs: RunRecord[], agent: string, ok: (a: AgentRun) => boolean): { run: RunRecord; a: AgentRun } | null {
  for (const run of runs) {
    const a = run.agents.find((x) => x.agent === agent && ok(x));
    if (a) return { run, a };
  }
  return null;
}
const lastRunOf = (runs: RunRecord[], agent: string) => find(runs, agent, (x) => x.status !== "skipped");
const lastFailureOf = (runs: RunRecord[], agent: string) => find(runs, agent, (x) => x.status === "failure");
const lastSuccessOf = (runs: RunRecord[], agent: string) => find(runs, agent, (x) => x.status === "success" || x.status === "no-change");

// A daily agent whose last recorded execution is older than this is shown as stale, not as current.
const STALE_MS = 3 * 24 * 3600 * 1000;

type Evidence = { status: React.ReactNode; lastOk: { at: string; url: string | null } | null; tasks: string; changes: React.ReactNode; verification: string; failure: string | null; cost: string };

/** Everything shown on an agent card comes from a run record or the ECHO ledger; missing data says so. */
function evidenceFor(id: string, name: string, runs: RunRecord[], ledger: LedgerEntry[], prismCost: number | null): Evidence {
  if (["mend", "atlas", "echo"].includes(id)) {
    const latest = ledger[0];
    const ok = ledger.find((e) => !e.errors.length && !e.outcome.startsWith("stopped"));
    const proposed = ledger.filter((e) => e.outcome === "proposed");
    const v = latest?.verification;
    return {
      status: latest ? <Chip tone={OUTCOME[latest.outcome].tone}>{OUTCOME[latest.outcome].label}</Chip> : <Chip tone="plain">No pipeline run recorded</Chip>,
      lastOk: ok ? { at: ok.at, url: ok.runUrl } : null,
      tasks: latest ? (id === "echo" ? `${ledger.length} run(s) recorded` : `${latest.discovered.length} task(s) in the latest run`) : "n/a",
      changes: id === "mend" ? (proposed.length ? <>{proposed.length} draft PR/branch proposal(s){proposed[0].pr ? <> · <a href={proposed[0].pr} className="ops-link">latest</a></> : null}</> : "None proposed by the pipeline yet") : "Reports only",
      verification: v ? `${Object.values(v.checks).filter(Boolean).length}/${Object.keys(v.checks).length} checks passed in the latest run` : "No verification in the latest run",
      failure: latest && (latest.outcome === "rejected" || latest.outcome.startsWith("stopped")) ? latest.reasons[0] ?? latest.errors[0] ?? null : null,
      cost: "$0 (no model calls)",
    };
  }
  const last = lastRunOf(runs, name);
  const ok = lastSuccessOf(runs, name);
  const prs = runs.filter((r) => r.pr && name === "FORGE");
  return {
    status: last ? <Badge status={last.a.status} /> : <Chip tone="plain">Not run yet</Chip>,
    lastOk: ok ? { at: ok.a.finishedAt ?? ok.run.startedAt, url: ok.run.runUrl } : null,
    tasks: last ? `${last.a.findings.length} finding(s) in its last run` : "n/a",
    changes: name === "FORGE" ? (prs.length ? <>{prs.length} resource proposal(s) · <a href={prs[0].pr!.url} className="ops-link">latest</a></> : "None yet") : "Reports only",
    verification: last?.a.smoke ? `${last.a.smoke.filter((c) => c.ok).length}/${last.a.smoke.length} browser checks passed` : last?.a.checks ? `${last.a.checks.filter((c) => c.ok).length}/${last.a.checks.length} checks passed` : "n/a",
    failure: last && last.a.status === "failure" ? last.a.errors[0] ?? last.a.summary : null,
    cost: name === "PRISM" ? (prismCost != null ? `$${prismCost.toFixed(2)} last run` : "$0 (no API key set)") : "$0 (no model calls)",
  };
}

export default async function AgentsPage() {
  const [{ runs, error, source, updatedAt, fetchedAt }, prism, improvements, schedule, taskData, control, repairPrList] = await Promise.all([getActivity(), getPrism(), getImprovements(), getScheduleStatus(), getTasks(), getControl(), getRepairPrs()]);
  const ledger = improvements.entries;
  // Demonstration tasks share ids with production defects; only production work is counted or listed.
  const prodTasks = operationalTasks(taskData.tasks, improvements.all) as typeof taskData.tasks;
  const eng = engineeringMetrics(ledger, prodTasks, improvements.prStates);
  const ops = productionOps(improvements.all, taskData.tasks);
  type Seen = { at: string; url?: string | null; status?: string; detail?: string };
  const health = agentHealth(runs, improvements.all, improvements.prStates) as {
    agents: Record<string, { latest: Seen; lastOk: Seen | null; lastFail: Seen | null; avgMs: number | null }>;
    healthy: number; failed: string[]; lastSuccess: Seen | null; openFindings: number | null; humanApproved: number;
    d7: { executions: number; failures: number }; d30: { executions: number; failures: number }; costUsd30: number;
  };
  const healthUnavailable = Boolean(error && improvements.error);
  const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
  const prismCost = prism.index?.lastRun?.llm?.costUsd ?? null;
  const astraSchedule = schedule.items.find((x) => x.workflow === "portfolio-agents.yml");
  const mendSchedule = schedule.items.find((x) => x.workflow === "mend.yml");
  const astraState = schedule.error ? null : scheduleState(astraSchedule);
  const mendState = schedule.error ? null : scheduleState(mendSchedule);
  const notRunning = [
    ...maintenanceAgents.filter((a) => !health.agents[a.name]).map((a) => `${a.name}: no recorded run`),
    ...(mendState === "off" ? ["MEND: weekly schedule off"] : []),
    ...(control !== "off" ? ["MEND and FORGE publication: held by the emergency stop"] : []),
  ];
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
  // The last run in which the monitoring agents ran and the run as a whole succeeded.
  const lastMonitoringOk = runs.find((r) => r.status === "success" && r.agents.some((a) => a.agent === "SENTINEL" && (a.status === "success" || a.status === "no-change")));
  const okRuns = runs.filter((r) => r.status === "success").length;
  const failedRuns = runs.filter((r) => r.status === "failure").length;
  const tracked = runs
    .flatMap((r) => [
      ...(r.pr ? [{ kind: "pr" as const, title: r.pr.action === "blocked" ? "Resource proposal (open PR manually)" : `Pull request #${r.pr.number}`, url: r.pr.url, at: r.startedAt }] : []),
      ...r.agents.flatMap((a) => (a.issues ?? []).map((i) => ({ kind: "issue" as const, title: i.title ?? `Issue #${i.number}`, url: i.url, at: r.startedAt }))),
    ])
    .filter((x, i, arr) => arr.findIndex((y) => y.url === x.url) === i)
    .slice(0, 12);

  // Monitoring runs and repair-pipeline runs on one time line, newest first.
  const timeline = [
    ...runs.slice(0, 20).map((r) => ({
      at: r.startedAt,
      tone: TONE_OF[r.status],
      what: `Monitoring run · ${r.trigger === "schedule" ? "daily schedule" : "started by hand"}${r.dryRun ? " · dry run" : ""} · ${STATUS[r.status]?.label ?? r.status}`,
      agents: r.agents.filter((a) => a.status !== "skipped" && !["ASTRA", "SCRIBE"].includes(a.agent)).map((a) => ({ name: a.agent, tone: TONE_OF[a.status], n: a.findings.length })),
      url: r.runUrl,
    })),
    ...ledger.slice(0, 10).map((e) => ({
      at: e.at,
      tone: OUTCOME[e.outcome].tone,
      what: `Repair pipeline (ATLAS → MEND → verification → ECHO) · ${OUTCOME[e.outcome].label}`,
      agents: e.discovered.map((t) => ({ name: `${t.tier} ${t.owner}`, tone: undefined as Tone, n: t.findings })),
      url: e.runUrl,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  // Severity as ATLAS assigned it in the latest repair-pipeline run (run findings carry no severity of their own).
  const tiers = ["P0", "P1", "P2", "P3", "P4"].map((t) => ({ t, n: (ledger[0]?.discovered ?? []).filter((d) => d.tier === t).length }));
  const tierMax = Math.max(1, ...tiers.map((x) => x.n));

  return (
    <div className="ops">
      <SubpageNav current="/agents" />
      <main id="main-content" className="min-h-screen pb-20">
        <div className="ops-shell">
          <header className="ops-hero">
            <p className="ops-label">Portfolio operations</p>
            <h1>Agent Activity Center</h1>
            <p className="lead">
              {maintenanceAgents.length} small programs look after this site. They {astraState === "on" ? "run daily" : "run when started"} on GitHub Actions, check that pages,
              links and performance are healthy, and suggest fixes. None of them can publish anything: every change waits for me to review it.
            </p>
            <p className="tech">
              Everything below is read from their run records; nothing is shown that a run did not produce. All are deterministic Node.js scripts; PRISM can
              ask Claude to refine its prompts under a hard monthly cap, only when an API key is configured. They are separate from the{" "}
              <Link href="/explorer#ai-team" className="ops-link">narrated presentation characters</Link> in the AI Lab. Source:{" "}
              <a href={`${REPO}/tree/main/scripts/agents`} className="ops-link" target="_blank" rel="noopener noreferrer">scripts/agents</a>.
            </p>

            <div className="ops-figures">
              <div>
                <p className="ops-label">Last successful monitoring run</p>
                <b>{lastMonitoringOk ? lastMonitoringOk.startedAt.slice(0, 10) : "None"}</b>
                <span>
                  {lastMonitoringOk ? (
                    <>
                      {utc(lastMonitoringOk.startedAt)}
                      {lastMonitoringOk.runUrl && <> · <a href={lastMonitoringOk.runUrl} className="ops-link" target="_blank" rel="noopener noreferrer">evidence</a></>}
                    </>
                  ) : (
                    "No successful run recorded"
                  )}
                </span>
              </div>
              <div>
                <p className="ops-label">Runs recorded</p>
                <b>{runs.length + ledger.length}</b>
                <span>{runs.length} monitoring ({okRuns} succeeded, {failedRuns} failed) · {ledger.length} repair pipeline</span>
              </div>
              <div>
                <p className="ops-label">Repairs proposed</p>
                <b>{ledger.filter((e) => e.outcome === "proposed").length}</b>
                <span>Each is a draft pull request that needs my approval</span>
              </div>
              <div>
                <p className="ops-label">Recorded model cost</p>
                <b>${(prismCost ?? 0).toFixed(2)}</b>
                <span>PRISM&apos;s last run; no other agent calls a model</span>
              </div>
            </div>

            {!schedule.error && (
              <div role="status" data-testid="schedule-status" data-state={astraState ?? "unknown"} className="ops-note">
                <p>{scheduleNote("Scheduled monitoring", astraSchedule)}</p>
                <p>{scheduleNote("Scheduled repairs (MEND)", mendSchedule)}</p>
                {astraState !== "on" && <p>Runs listed below were started by hand or by a code change, not by a schedule.</p>}
              </div>
            )}
            {schedule.error && (
              <p role="status" className="ops-note" data-warn>
                Schedule status could not be read from GitHub right now ({schedule.error}); it is not assumed.
              </p>
            )}
            <p data-testid="data-freshness" data-fetched-at={fetchedAt} className="ops-fresh">
              Data read {utc(fetchedAt)}{updatedAt ? ` · run log last written ${utc(updatedAt)}` : ""} · refreshed at most every {REVALIDATE_SECONDS / 60} minutes
            </p>
            {error && (
              <p role="status" className="ops-note" data-warn data-testid="activity-state">
                The activity log could not be loaded right now ({error}). Nothing is shown rather than stale or invented data.
              </p>
            )}
            {!runs.length && !error && <p role="status" className="ops-note" data-testid="activity-state">No cloud runs have been recorded yet. The first results appear here after the workflow runs on GitHub Actions.</p>}
          </header>

          <section className="ops-section" aria-labelledby="h-arch">
            <p className="ops-label">Architecture</p>
            <h2 id="h-arch">How the agents work together</h2>
            <p className="sub">Select an agent to see what it receives and what it passes on. The connections are the ones in the code.</p>
            <AgentMap agents={maintenanceAgents.map((a) => ({ id: a.id, name: a.name, role: a.role, does: a.does }))} />
          </section>

          <section className="ops-section" aria-labelledby="h-health" data-testid="agent-health">
            <p className="ops-label">Agent health</p>
            <h2 id="h-health">Every registered agent, from its recorded runs</h2>
            <p className="sub">
              Detection, repair and deployment are separate steps: agents detect and propose, and a repair reaches production only when I merge its pull request, which deploys it through the normal release. Dry runs, local runs and demonstrations are not counted. Each result links to its run.
            </p>
            <dl className="ops-metrics">
              {[
                ["Registered agents", String(maintenanceAgents.length), "health-registered"],
                ["Active schedules", astraState === null || mendState === null ? "unavailable" : `${[astraState, mendState].filter((x) => x === "on").length} of 2 (daily monitoring ${astraState}, weekly repairs ${mendState})`, "health-schedules"],
                ["Healthy agents (latest result)", healthUnavailable ? "unavailable" : `${health.healthy} of ${Object.keys(health.agents).length} with a recorded run`, "health-healthy"],
                ["Failed agents (latest result)", healthUnavailable ? "unavailable" : health.failed.length ? health.failed.join(", ") : "None", "health-failed"],
                ["Disabled or not running", notRunning.length ? notRunning.join(" · ") : "None", "health-disabled"],
                ["Last successful run", healthUnavailable ? "unavailable" : health.lastSuccess ? utc(health.lastSuccess.at) : "None recorded", "health-last-ok"],
                ["Findings detected (latest monitoring run)", error ? "unavailable" : health.openFindings === null ? "None recorded" : String(health.openFindings), "health-findings"],
                ["Activity, last 7 days", healthUnavailable ? "unavailable" : `${health.d7.executions} executions · ${health.d7.failures} failed`, "health-7d"],
                ["Activity, last 30 days", healthUnavailable ? "unavailable" : `${health.d30.executions} executions · ${health.d30.failures} failed`, "health-30d"],
                ["Repairs independently verified", String(ops.verified), "health-verified"],
                ["Repairs approved by me (merged)", improvements.error ? "unavailable" : String(health.humanApproved), "health-approved"],
                ["Repairs deployed by agents", "0: agents cannot deploy; merging deploys", "health-deployed"],
                ["Operating cost, last 30 days", `$${(health.costUsd30 + (prismCost ?? 0)).toFixed(2)} model calls · $0.00 GitHub Actions (public repository)`, "health-cost"],
              ].map(([k, v, id]) => (
                <div key={id}>
                  <dt>{k}</dt>
                  <dd data-testid={id}>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="ops-scroll">
              <table data-testid="health-table">
                <caption className="sr-only">Latest result, last success, last failure and average duration of each agent</caption>
                <thead>
                  <tr><th scope="col">Agent</th><th scope="col">Latest result</th><th scope="col">Last success</th><th scope="col">Last failure</th><th scope="col">Average duration</th></tr>
                </thead>
                <tbody>
                  {maintenanceAgents.map((a) => {
                    const h = health.agents[a.name];
                    const at = (x: Seen | null | undefined, label?: string) => (x ? (x.url ? <a href={x.url} className="ops-link" target="_blank" rel="noopener noreferrer">{label ? `${label} · ` : ""}{utc(x.at)}</a> : <>{label ? `${label} · ` : ""}{utc(x.at)}</>) : healthUnavailable ? "unavailable" : "None recorded");
                    return (
                      <tr key={a.id} data-testid={`health-${a.id}`}>
                        <th scope="row">{a.name}</th>
                        <td>{at(h?.latest, h?.latest.status)}</td>
                        <td>{at(h?.lastOk)}</td>
                        <td>{at(h?.lastFail)}</td>
                        <td>{h?.avgMs == null ? "n/a" : h.avgMs < 60_000 ? `${Math.round(h.avgMs / 1000)} s` : `${(h.avgMs / 60_000).toFixed(1)} min`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="ops-section" aria-labelledby="h-ops" data-testid="ops-production">
            <p className="ops-label">Production operations</p>
            <h2 id="h-ops">Scheduled maintenance</h2>
            <p className="sub" data-testid="ops-separation">
              Production runs: {ops.runs} · demonstrations: {ops.demonstrations} · controlled tests: {ops.tests}. Only production runs are counted here; demonstrations run on an isolated demo/* branch and are listed further down. Scheduled times are when GitHub queues the run; it often starts later.
            </p>
            <dl className="ops-metrics">
              {[
                ["Last monitoring execution", latest ? `${utc(latest.startedAt)} · ${latest.status}` : error ? "unavailable" : "None recorded", "ops-last-monitoring"],
                ["Last maintenance execution", ops.lastMaintenance ? `${utc(ops.lastMaintenance.at)} · ${ops.lastMaintenance.outcome}` : improvements.error ? "unavailable" : "None recorded", "ops-last-maintenance"],
                ["Next scheduled monitoring", astraState === "on" ? utc(nextCron("23 9 * * *")!.toISOString()) : astraState === "off" ? "Not scheduled: the daily schedule is off" : astraState === null ? "unavailable" : "Not known yet", "ops-next-monitoring"],
                ["Next scheduled maintenance", mendState === "on" ? `${utc(nextCron("41 10 * * 1")!.toISOString())}${control === "off" ? "" : ": repairs nothing while the emergency stop is on"}` : mendState === null ? "unavailable" : mendState === "off" ? "Not scheduled: weekly repairs are off" : "Not known yet", "ops-next-maintenance"],
                ["Open autonomous repair PRs", repairPrList.error ? "unavailable" : `${repairPrList.production.length} production · ${repairPrList.demonstration.length} demonstration`, "ops-open-prs"],
                ["Human approvals pending", repairPrList.error ? "unavailable" : String(repairPrList.production.length), "ops-pending"],
                ["Verified repairs", String(ops.verified), "ops-verified"],
                ["Rejected repairs", String(ops.rejected), "ops-rejected"],
                ["Escalated tasks", taskData.error ? "unavailable" : String(ops.escalated), "ops-escalated"],
                ["Last successful verification", ops.lastVerification ? utc(ops.lastVerification.at) : "None recorded", "ops-last-verified"],
                ["Actual model spending", `$${ops.costUsd.toFixed(2)} MEND · ${prismCost != null ? `$${prismCost.toFixed(2)} PRISM last run` : "$0.00 PRISM (no API key)"}`, "ops-spend"],
                ["Emergency stop", { on: "On: nothing is repaired or published", off: "Off", unset: "Not set: repairs fail closed", unavailable: "Unreadable: repairs fail closed" }[control], "ops-stop"],
                ["Automatic safety suspension", ops.suspended ? `${utc(ops.suspended.at)} (${ops.suspended.codes.join(", ")})` : "None", "ops-safety"],
              ].map(([k, v, id]) => (
                <div key={id}>
                  <dt>{k}</dt>
                  {/* data-schedule marks the only values that may lie in the future: planned runs, never recorded activity. */}
                  <dd data-testid={id} data-schedule={id.startsWith("ops-next") ? "next" : undefined}>{v}</dd>
                </div>
              ))}
            </dl>
            {repairPrList.production.length > 0 && (
              <ul className="ops-tasks" data-testid="ops-pr-list">
                {repairPrList.production.map((p) => (
                  <li key={p.number}>
                    <a href={p.url} className="ops-link">#{p.number}</a> {p.title}{p.draft ? " · draft" : ""}
                  </li>
                ))}
              </ul>
            )}
            <h3>Supported repair categories</h3>
            <p className="sub">MEND repairs only these defects, each with its own tested typed repair. Anything else, and anything ambiguous, is escalated to me. It never edits personal content, employment or resume details, creative assets, dependencies, permissions, workflows or secrets.</p>
            <ul className="ops-tasks" data-testid="ops-categories">
              {REPAIR_CATEGORIES.map((c) => (
                <li key={c.id}>{c.label}</li>
              ))}
            </ul>
          </section>

          <section className="ops-section" aria-labelledby="h-eng" data-testid="engineering-activity">
            <p className="ops-label">Engineering activity</p>
            <h2 id="h-eng">Detect, repair, verify, propose</h2>
            <p className="sub">
              Counts from the repair pipeline&apos;s records (operational runs only{improvements.nonOperational ? `; ${improvements.nonOperational} test or demonstration run(s) are excluded` : ""}). A rate shows
              &ldquo;n/a&rdquo; until there is something to divide. Merging and deploying always need a human.
            </p>
            <dl className="ops-metrics">
              {[
                ["Monitoring runs", String(runs.length), "eng-runs"],
                ["Last successful monitoring", lastMonitoringOk ? utc(lastMonitoringOk.startedAt) : "None", "eng-last-ok"],
                ["Open engineering tasks", taskData.error ? "unavailable" : String(eng.openTasks), "eng-open"],
                ["Repairs attempted", String(eng.attempted), "eng-attempted"],
                ["Verified repairs", String(eng.verified), "eng-verified"],
                ["Rejected repairs", String(eng.rejected), "eng-rejected"],
                ["Draft pull requests", String(eng.draftPrs), "eng-prs"],
                ["Waiting for a human", String(eng.pendingApproval), "eng-pending"],
                ["Repair success rate", pct(eng.successRate), "eng-success"],
                ["Average repair run", eng.avgDurationMs === null ? "n/a" : `${Math.round(eng.avgDurationMs / 60000)} min`, "eng-duration"],
                ["False-positive rate", pct(eng.falsePositiveRate), "eng-fp"],
                ["Model cost (pipeline)", `$${eng.costUsd.toFixed(2)}`, "eng-cost"],
                ["Emergency stop", { on: "On: nothing is repaired or published", off: "Off", unset: "Not set: repairs fail closed", unavailable: "Unreadable: repairs fail closed" }[control], "eng-stop"],
              ].map(([k, v, id]) => (
                <div key={id}>
                  <dt>{k}</dt>
                  <dd data-testid={id}>{v}</dd>
                </div>
              ))}
            </dl>
            <p className="ops-fresh">Tasks last written {taskData.updatedAt ? utc(taskData.updatedAt) : "never"} · data read {utc(fetchedAt)}</p>
            {prodTasks.length ? (
              <ol className="ops-tasks">
                {prodTasks.slice(0, 8).map((t) => (
                  <li key={t.id} data-testid="eng-task" data-disposition={t.disposition}>
                    <details>
                      <summary>
                        <b>{t.priority}</b> {t.defect} · {t.disposition}
                        {t.proposedChange ? ` · repair ${t.proposedChange.repair}` : ""}
                      </summary>
                      <p className="sub">
                        Detected by {t.source} at {t.evidence.length} location(s){t.evidence[0] ? `, e.g. ${t.evidence[0].page} (${t.evidence[0].where})` : ""}. Attempts: {t.retries}.
                      </p>
                      <ol className="ops-steps">
                        {t.stages.map((st, i) => (
                          <li key={i}>
                            <span>{st.stage}</span> {st.status} <time dateTime={st.at}>{utc(st.at)}</time>
                          </li>
                        ))}
                      </ol>
                    </details>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="sub" data-testid="eng-empty">
                {taskData.error ? `Engineering tasks could not be loaded (${taskData.error}).` : "No engineering tasks recorded yet: the repair pipeline has not published a typed task."}
              </p>
            )}
            {improvements.demonstrations.length > 0 && (
              <div data-testid="eng-demos">
                <h3>Demonstrations</h3>
                <p className="sub">Controlled runs on an isolated demo/* test branch with a known harmless defect. They are not production repairs and are not counted above.</p>
                <ul className="ops-tasks">
                  {improvements.demonstrations.map((d) => (
                    <li key={d.id} data-testid="eng-demo" data-outcome={d.outcome}>
                      {utc(d.at)} · {d.outcome}
                      {d.stop ? ` · emergency stop at ${d.stop.checkpoint}` : ""}
                      {d.branch ? ` · branch ${d.branch}` : ""}
                      {d.pr ? <> · <a href={d.pr}>draft PR</a></> : ""}
                      {d.runUrl ? <> · <a href={d.runUrl}>run</a></> : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="ops-section ops-two" aria-label="Execution timeline and findings by severity">
            <div className="ops-panel">
              <h2 className="ops-label ops-panel-title">Execution timeline</h2>
              {timeline.length ? (
                <ol className="ops-timeline">
                  {timeline.map((t) => (
                    <li key={`${t.at}-${t.what}`} data-tone={t.tone}>
                      <span className="when">{utc(t.at)}</span>
                      <p className="what">
                        {t.what}
                        {t.url && <> · <a href={t.url} className="ops-link" target="_blank" rel="noopener noreferrer">run</a></>}
                      </p>
                      <span className="agents">
                        {t.agents.map((a) => (
                          <Chip key={a.name} tone={a.tone ?? "plain"}>{a.name}{a.n ? ` · ${a.n}` : ""}</Chip>
                        ))}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="sub">No runs recorded yet.</p>
              )}
            </div>
            <div className="ops-panel">
              <h2 className="ops-label ops-panel-title">Findings by severity</h2>
              {ledger[0] ? (
                <>
                  <div className="ops-bars">
                    {tiers.map((x) => (
                      <div key={x.t} data-tier={x.t}>
                        <b>{x.t}</b>
                        <i><em style={{ width: `${(x.n / tierMax) * 100}%` }} /></i>
                        <span>{x.n}</span>
                      </div>
                    ))}
                  </div>
                  <ul className="ops-list ops-gap">
                    {ledger[0].discovered.map((d) => (
                      <li key={d.id}><strong>{d.tier} · {d.title}</strong> → {d.owner}: {d.action} ({d.reason})</li>
                    ))}
                  </ul>
                  <p className="sub ops-gap">Tiers as ATLAS assigned them in the repair pipeline run of {utc(ledger[0].at)}. P0 is the most urgent.</p>
                </>
              ) : (
                <p className="sub">No tasks have been prioritised yet.</p>
              )}
            </div>
          </section>

          <section className="ops-section" aria-labelledby="h-agents">
            <p className="ops-label">The agents</p>
            <h2 id="h-agents">What each agent does, and cannot do</h2>
            <p className="sub">Status and dates come from each agent&apos;s latest run. Open a card for how it works, its tools and its limits.</p>
            <ul className="ops-agents">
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
                  <li key={ag.id} id={`agent-${ag.id}`} data-testid={`agent-${ag.id}`} className="ops-agent">
                    <div className="ops-agent__head">
                      <div>
                        <h3 className="ops-agent__name">{ag.name}</h3>
                        <p className="ops-label ops-agent__role">{ag.role}</p>
                      </div>
                      <span data-testid="agent-status">{ev.status}</span>
                    </div>
                    {ctl && (
                      <p className="ops-agent__chips">
                        <Chip tone="plain" testId="agent-mode">{ctl.mode}</Chip>
                        <Chip testId="agent-schedule" tone={sched === "on" ? "ok" : sched === "off" ? "warn" : undefined}>
                          {sched === "on" ? "Scheduled" : sched === "off" ? "Schedule off · manual only" : sched === "absent" ? "Not in scheduled runs" : "No scheduled run yet"}
                        </Chip>
                        {stale && <Chip tone="warn" testId="agent-stale">Stale data</Chip>}
                      </p>
                    )}
                    <p className="ops-agent__does">{ag.does}</p>
                    {last && (
                      <>
                        <p data-testid="last-executed" className="ops-label ops-gap">Last executed {utc(last.a.finishedAt ?? last.run.startedAt)}</p>
                        <p className="summary-line">{last.a.summary}</p>
                      </>
                    )}
                    <dl className="ops-facts">
                      <dt>Last success</dt>
                      <dd data-testid="last-success">{ev.lastOk ? (ev.lastOk.url ? <a href={ev.lastOk.url} className="ops-link">{utc(ev.lastOk.at)}</a> : utc(ev.lastOk.at)) : "None recorded"}</dd>
                      <dt>Last failure</dt>
                      <dd data-testid="last-failure">
                        {failed ? (failed.run.runUrl ? <a href={failed.run.runUrl} className="ops-link">{utc(failed.a.finishedAt ?? failed.run.startedAt)}</a> : utc(failed.a.finishedAt ?? failed.run.startedAt)) : "None recorded"}
                      </dd>
                      {ev.failure && (
                        <>
                          <dt>Failure</dt>
                          <dd data-testid="failure" className="bad">{ev.failure}</dd>
                        </>
                      )}
                      <dt>Cost</dt>
                      <dd>{ev.cost}</dd>
                    </dl>
                    <details>
                      <summary>How {ag.name} works</summary>
                      <h4>How it works</h4>
                      <ol>{ag.how.map((h) => <li key={h}>{h}</li>)}</ol>
                      <h4>Tools</h4>
                      <ul>{ag.tools.map((t) => <li key={t}>{t}</li>)}</ul>
                      <h4>Cannot</h4>
                      <p>{ag.never}</p>
                      <dl className="ops-facts">
                        <dt>Tasks</dt>
                        <dd>{ev.tasks}</dd>
                        <dt>Changes</dt>
                        <dd>{ev.changes}</dd>
                        <dt>Verification</dt>
                        <dd>{ev.verification}</dd>
                        <dt>Model</dt>
                        <dd>{ag.llm}</dd>
                        {ctl && (
                          <>
                            <dt>Autonomy</dt>
                            <dd>{ctl.autonomy}</dd>
                            <dt>Permissions</dt>
                            <dd>{ctl.permissions}</dd>
                          </>
                        )}
                        <dt>Source</dt>
                        <dd><a href={`${REPO}/blob/main/${ag.file}`} className="ops-link" target="_blank" rel="noopener noreferrer">{ag.file}</a></dd>
                      </dl>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="ops-section" aria-labelledby="h-pipeline">
            <p className="ops-label">Repairs and approvals</p>
            <h2 id="h-pipeline">Improvement pipeline · detection → prioritisation (ATLAS) → repair proposal (MEND) → independent verification → human review</h2>
            <p className="sub">A repair becomes a draft pull request only if every check passes; even then it waits for me to approve and merge it.</p>
            {ledger.length ? (
              <ol className="ops-list">
                {ledger.slice(0, 8).map((e) => (
                  <li key={e.id} data-testid="ledger-entry" data-outcome={e.outcome} className="ops-entry">
                    <div className="row">
                      <Chip tone={OUTCOME[e.outcome].tone}>{OUTCOME[e.outcome].label}</Chip>
                      <span className="ops-label">{utc(e.at)} · {e.trigger}</span>
                      {e.runUrl && <a href={e.runUrl} className="ops-link" target="_blank" rel="noopener noreferrer">run</a>}
                      {e.pr && <a href={e.pr} className="ops-link">draft PR</a>}
                    </div>
                    <ul>
                      {e.discovered.map((t) => (
                        <li key={t.id}>
                          <strong>{t.tier}</strong> {t.title} ({t.findings}) → {t.owner}: <strong>{t.action}</strong> · {t.reason}
                        </li>
                      ))}
                    </ul>
                    {e.implementation && (
                      <p>
                        Repair <code>{e.implementation.repair}</code> on {e.implementation.files.join(", ") || "no files"}
                        {e.verification && <> · verification {Object.values(e.verification.checks).filter(Boolean).length}/{Object.keys(e.verification.checks).length} passed</>}
                        {e.comparison && <> · before → after: {e.comparison.resolved.length} resolved, {e.comparison.remaining.length} remaining, {e.comparison.regressions.length} new</>}
                      </p>
                    )}
                    {e.reasons.length > 0 && <p>Why not proposed: {e.reasons.join("; ")}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="sub">{improvements.error ? `The pipeline history could not be loaded (${improvements.error}).` : "No pipeline runs recorded yet."}</p>
            )}
          </section>

          {latest && (
            <section className="ops-section ops-two" aria-label="Latest findings, pull requests and tests">
              <div className="ops-panel">
                <h2 className="ops-label ops-panel-title">Findings · {utc(latest.startedAt)}</h2>
                {latest.agents.some((a) => a.findings.length || a.errors.length) ? (
                  <ul className="ops-list">
                    {latest.agents
                      .filter((a) => a.findings.length || a.errors.length)
                      .flatMap((a) => [
                        ...a.findings.map((f, i) => (
                          <li key={`${a.agent}${i}`}>
                            <span className="ops-label">{a.agent}</span>{" "}
                            {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="ops-link">{f.title}</a> : <strong>{f.title}</strong>}
                            {f.detail && <span className="ops-block">{f.detail}</span>}
                          </li>
                        )),
                        ...a.errors.map((e, i) => <li key={`${a.agent}e${i}`} className="ops-bad">{a.agent} error: {e}</li>),
                      ])}
                  </ul>
                ) : (
                  <p className="sub">No findings in the latest run. A run with nothing to report is a valid result.</p>
                )}
              </div>
              <div className="ops-stack">
                <div className="ops-panel">
                  <h2 className="ops-label ops-panel-title">Pull requests and issues</h2>
                  {tracked.length ? (
                    <ul className="ops-list">
                      {tracked.map((t) => (
                        <li key={t.url}>
                          <Chip tone="plain">{t.kind === "pr" ? "PR" : "Issue"}</Chip>{" "}
                          <a href={t.url} target="_blank" rel="noopener noreferrer" className="ops-link">{t.title}</a> · {utc(t.at)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="sub">None opened by the agents yet.</p>
                  )}
                </div>
                <div className="ops-panel">
                  <h2 className="ops-label ops-panel-title">Tests · SENTINEL</h2>
                  {sentinel ? (
                    <ul className="ops-list">
                      {sentinel.a.ci &&
                        Object.entries(sentinel.a.ci.steps).map(([k, v]) => (
                          <li key={k}>{k}: <strong className={v === "success" ? "ops-ok" : v === "failure" ? "ops-bad" : undefined}>{v}</strong></li>
                        ))}
                      {(sentinel.a.checks ?? []).map((c) => <li key={c.path}>{c.ok ? "✓" : "✗"} {c.path} · {c.ok ? `${c.ms} ms` : c.reason}</li>)}
                      {(sentinel.a.smoke ?? []).map((c) => <li key={c.name}>{c.ok ? "✓" : "✗"} {c.name}{c.reason ? ` · ${c.reason}` : ""}</li>)}
                      <li className="ops-label">Checked {utc(sentinel.run.startedAt)}</li>
                    </ul>
                  ) : (
                    <p className="sub">No test results recorded yet.</p>
                  )}
                </div>
              </div>
            </section>
          )}

          <section className="ops-section" aria-labelledby="h-prism">
            <p className="ops-label">Design review</p>
            <h2 id="h-prism">Improvement prompts · PRISM</h2>
            <p className="sub">PRISM writes a prompt → I approve it with a label → Claude Code implements it on a branch → SENTINEL tests it and PRISM compares screenshots → I merge it, or not.</p>
            {prismItems.length ? (
              <ul className="ops-list">
                {prismItems.slice(0, 12).map((it) => {
                  const st = it.state ? PRISM_STATE[it.state] : null;
                  return (
                    <li key={it.id} className="ops-entry">
                      <div className="row">
                        {st ? <Chip tone={st.tone}>{st.label}</Chip> : <Chip tone="plain">Saved · no issue</Chip>}
                        <strong>{it.title}</strong>
                      </div>
                      <p>
                        {[it.tier, it.category, it.priority != null ? `priority ${it.priority}` : null, it.source === "claude" ? "refined by Claude" : it.source === "rules" ? "rule-based" : null, it.proposedAt].filter(Boolean).join(" · ")}
                        {it.prompt && <> · <a href={`${prism.promptBase}/${it.prompt}`} target="_blank" rel="noopener noreferrer" className="ops-link">prompt</a></>}
                        {it.issue && <> · <a href={it.issue.url} target="_blank" rel="noopener noreferrer" className="ops-link">issue #{it.issue.number}</a></>}
                        {it.pr && <> · <a href={it.pr.url} target="_blank" rel="noopener noreferrer" className="ops-link">PR #{it.pr.number}</a></>}
                        {it.ownerAction && <> · needs an asset from me</>}
                      </p>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="sub">{prism.error ? `PRISM's recommendations could not be loaded right now (${prism.error}).` : "PRISM has not published any recommendations yet."}</p>
            )}
            {prism.index?.lastRun && <p className="sub ops-gap">Last PRISM run {utc(prism.index.lastRun.at)}: {prism.index.lastRun.summary}</p>}
          </section>

          {pulse?.a.measurements?.length ? (
            <section className="ops-section" aria-labelledby="h-pulse">
              <p className="ops-label">Performance</p>
              <h2 id="h-pulse">PULSE · {utc(pulse.run.startedAt)}</h2>
              <p className="sub">Median of {pulse.a.measurements[0].samples} page loads from a GitHub-hosted runner in Chrome. Measured timings, not Lighthouse scores.</p>
              <div className="ops-panel ops-scroll">
                <table>
                  <thead>
                    <tr>{["Page", "TTFB", "FCP", "LCP", "CLS", "Transfer", "A11y findings"].map((h) => <th key={h}>{h}</th>)}</tr>
                  </thead>
                  <tbody>
                    {pulse.a.measurements.map((m) => (
                      <tr key={m.page}>
                        <td className="mono">{m.page}</td>
                        <td className="mono">{m.ttfb ?? "n/a"} ms</td>
                        <td className="mono">{m.fcp ?? "n/a"} ms</td>
                        <td className="mono">{m.lcp ?? "n/a"} ms</td>
                        <td className="mono">{m.cls ?? "n/a"}</td>
                        <td className="mono">{m.transferKB ?? "n/a"} KB</td>
                        <td className="mono">{m.a11y?.length ?? m.a11yCount ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className="ops-section" aria-labelledby="h-history">
            <p className="ops-label">Evidence</p>
            <h2 id="h-history">Execution history</h2>
            {runs.length ? (
              <div className="ops-panel ops-scroll">
                <table>
                  <thead>
                    <tr><th>Started</th><th>Trigger</th><th>Result</th><th>Agents</th><th>Log</th></tr>
                  </thead>
                  <tbody>
                    {runs.slice(0, 30).map((r) => (
                      <tr key={r.id}>
                        <td className="mono">{utc(r.startedAt)}</td>
                        <td>{r.trigger === "schedule" ? "schedule" : "manual"}{r.dryRun ? " · dry run" : ""}</td>
                        <td><Badge status={r.status} /></td>
                        <td>
                          <span className="ops-chips">
                            {r.agents.filter((a) => !["ASTRA", "SCRIBE"].includes(a.agent)).map((a) => (
                              <Chip key={a.agent} tone={TONE_OF[a.status] ?? "plain"}>{a.agent.slice(0, 3)}</Chip>
                            ))}
                          </span>
                        </td>
                        <td>{r.runUrl ? <a href={r.runUrl} target="_blank" rel="noopener noreferrer" className="ops-link">Run</a> : "n/a"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="sub">No runs recorded yet.</p>
            )}
            <p className="ops-foot">
              <a href={`${REPO}/actions/workflows/portfolio-agents.yml`} target="_blank" rel="noopener noreferrer" className="ops-link">Workflow</a>
              <a href={source} target="_blank" rel="noopener noreferrer" className="ops-link">Raw activity log</a>
              <span>Refreshed at most every {REVALIDATE_SECONDS / 60} minutes.</span>
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
