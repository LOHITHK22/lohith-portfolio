import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { maintenanceAgents } from "@/data/maintenanceAgents";
import { adminConfig, csrfToken, readSession, ACTIONS, SESSION_COOKIE } from "@/lib/admin/session.mjs";
import { ownerData } from "@/lib/admin/github";
import { agentHealth, newestFirst, productionOps } from "@/lib/engineeringOps.mjs";
import { getActivity, getControl, getImprovements, getRepairPrs, getScheduleStatus, getTasks, scheduleState, type LedgerEntry } from "@/lib/agentData";
import "../../agents/ops.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Command center", robots: { index: false, follow: false, nocache: true } };

const utc = (iso?: string | null) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "n/a");
const RUNNABLE = ACTIONS["run-agent"].targets as string[];

/** A plain HTML form (works without JavaScript); the server re-checks everything. */
function ActionForm({ action, target = "", csrf, label }: { action: keyof typeof ACTIONS; target?: string; csrf: string; label: string }) {
  const phrase = ACTIONS[action].phrase(target);
  return (
    <form method="post" action="/admin/actions" className="admin-form">
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="target" value={target} />
      <input type="hidden" name="csrf" value={csrf} />
      <label>
        <span className="sr-only">Type {phrase} to confirm: {label}</span>
        <input name="confirm" required autoComplete="off" placeholder={`Type ${phrase}`} pattern={phrase.replace(/[.*+?^${}()|[\]\\#]/g, "\\$&")} />
      </label>
      <button type="submit">{label}</button>
    </form>
  );
}

export default async function CommandCenter({ searchParams }: { searchParams: { result?: string } }) {
  const cfg = adminConfig();
  if (!cfg) notFound(); // not configured: the route does not exist
  const session = readSession(cookies().get(SESSION_COOKIE)?.value, cfg);
  if (!session) redirect("/admin/login");
  const csrf = csrfToken(session, cfg);

  const [activity, improvements, taskData, control, prs, schedule, owner] = await Promise.all([getActivity(), getImprovements(), getTasks(), getControl(), getRepairPrs(), getScheduleStatus(), ownerData(session.token)]);
  const health = agentHealth(activity.runs, improvements.all, improvements.prStates) as unknown as { agents: Record<string, { latest: { status: string; at: string; url?: string }; lastFail: { at: string; url?: string; detail?: string } | null; avgMs: number | null }>; d30: { executions: number; failures: number } };
  const ops = productionOps(improvements.all, taskData.tasks);
  const astra = scheduleState(schedule.items.find((x) => x.workflow === "portfolio-agents.yml"));
  const mend = scheduleState(schedule.items.find((x) => x.workflow === "mend.yml"));
  const runs = owner.runs.value ?? [];
  const failed = runs.filter((r) => r.conclusion === "failure");
  const minutes = runs.filter((r) => r.status === "completed").reduce((n, r) => n + Math.max(0, Date.parse(r.updated_at) - Date.parse(r.run_started_at)) / 60_000, 0);
  const history = [
    ...activity.runs.map((r) => ({ at: r.startedAt, what: `Monitoring run · ${r.trigger} · ${r.status}`, url: r.runUrl })),
    ...(newestFirst(improvements.all) as LedgerEntry[]).map((e) => ({ at: e.at, what: `MEND · ${e.kind ?? "operational"} · ${e.outcome}`, url: e.runUrl })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 25);

  return (
    <div className="ops">
      <main id="main-content" className="min-h-screen pb-20">
        <div className="ops-shell">
          <header className="ops-hero">
            <p className="ops-label">Owner only · signed in as {session.login}</p>
            <h1>Command center</h1>
            <p className="lead">Operate the maintenance agents. Every action asks for a typed confirmation, runs with your own GitHub account and is written to the audit history. Merging, approving and deploying stay on GitHub.</p>
            <form method="post" action="/admin/logout"><button type="submit" className="ops-link">Sign out</button></form>
            {searchParams.result && <p id="result" role="status" className="ops-note" data-warn={searchParams.result.startsWith("Done") ? undefined : ""}>{searchParams.result}</p>}
          </header>

          <section className="ops-section" aria-labelledby="h-status">
            <p className="ops-label">Status</p>
            <h2 id="h-status">Emergency stop and schedules</h2>
            <dl className="ops-metrics">
              {[
                ["Emergency stop", { on: "On: nothing is repaired or published", off: "Off", unset: "Not set: fails closed", unavailable: "Unreadable: fails closed" }[control]],
                ["Daily monitoring", schedule.error ? "unavailable" : astra],
                ["Weekly repairs (MEND)", schedule.error ? "unavailable" : mend],
                ["Repair PRs awaiting your review", prs.error ? "unavailable" : String(prs.production.length)],
                ["Verified · rejected repairs", `${ops.verified} · ${ops.rejected}`],
                ["Executions, last 30 days", `${health.d30.executions} (${health.d30.failures} failed)`],
              ].map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
            <div className="admin-actions">
              {control === "off" ? <ActionForm action="stop-on" csrf={csrf} label="Turn the emergency stop on" /> : <ActionForm action="stop-off" csrf={csrf} label="Release the emergency stop" />}
              <ActionForm action="run-mend" csrf={csrf} label="Run MEND once" />
            </div>
            <p className="sub">The schedule switches are repository variables; change them on GitHub (Settings → Variables). This page does not hold that permission.</p>
          </section>

          <section className="ops-section" aria-labelledby="h-agents">
            <p className="ops-label">Agents</p>
            <h2 id="h-agents">Health and individual runs</h2>
            <div className="ops-scroll">
              <table>
                <thead><tr><th scope="col">Agent</th><th scope="col">Latest</th><th scope="col">Last failure</th><th scope="col">Avg</th><th scope="col">Run now</th></tr></thead>
                <tbody>
                  {maintenanceAgents.map((a) => {
                    const h = health.agents[a.name];
                    return (
                      <tr key={a.id}>
                        <th scope="row">{a.name}</th>
                        <td>{h ? <a href={h.latest.url} className="ops-link">{h.latest.status} · {utc(h.latest.at)}</a> : "None recorded"}</td>
                        <td>{h?.lastFail ? <a href={h.lastFail.url} className="ops-link" title={h.lastFail.detail}>{utc(h.lastFail.at)}</a> : "None"}</td>
                        <td>{h?.avgMs == null ? "n/a" : `${Math.round(h.avgMs / 1000)} s`}</td>
                        <td>{RUNNABLE.includes(a.id) ? <ActionForm action="run-agent" target={a.id} csrf={csrf} label={`Run ${a.name}`} /> : "via its pipeline"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="ops-section" aria-labelledby="h-approvals">
            <p className="ops-label">Pending approvals</p>
            <h2 id="h-approvals">Repair and resource proposals</h2>
            {owner.pulls.error && <p className="ops-note" data-warn>Pull requests could not be loaded ({owner.pulls.error}).</p>}
            {owner.pulls.value?.length === 0 && <p className="sub">No agent pull request is open.</p>}
            {owner.pulls.value?.map((p) => (
              <details key={p.number} className="ops-entry">
                <summary><a href={p.html_url} className="ops-link">#{p.number}</a> {p.title} · {p.head.ref} → {p.base.ref}{p.draft ? " · draft" : ""} · {utc(p.created_at)}</summary>
                {p.diff ? <pre className="admin-diff">{p.diff}</pre> : <p className="sub">Diff not loaded here; open the pull request.</p>}
              </details>
            ))}
          </section>

          <section className="ops-section" aria-labelledby="h-issues">
            <p className="ops-label">Issues</p>
            <h2 id="h-issues">Open issues</h2>
            {owner.issues.error && <p className="ops-note" data-warn>Issues could not be loaded ({owner.issues.error}).</p>}
            <ul className="ops-list">
              {owner.issues.value?.map((i) => (
                <li key={i.number} className="ops-entry">
                  <div className="row"><a href={i.html_url} className="ops-link">#{i.number}</a> {i.title} · {i.labels.map((l) => l.name).join(", ")} · {utc(i.created_at)}</div>
                  <ActionForm action="close-issue" target={String(i.number)} csrf={csrf} label={`Close #${i.number}`} />
                </li>
              ))}
            </ul>
          </section>

          <section className="ops-section" aria-labelledby="h-failures">
            <p className="ops-label">Failure investigation</p>
            <h2 id="h-failures">Failed workflow runs, last 30 days</h2>
            {owner.runs.error && <p className="ops-note" data-warn>Workflow runs could not be loaded ({owner.runs.error}).</p>}
            <ul className="ops-list">
              {failed.length === 0 && owner.runs.value && <li>None.</li>}
              {failed.slice(0, 20).map((r) => (
                <li key={r.id}><a href={r.html_url} className="ops-link">{r.name}</a> · {r.event} · {r.head_branch} · {utc(r.run_started_at)}</li>
              ))}
            </ul>
          </section>

          <section className="ops-section" aria-labelledby="h-usage">
            <p className="ops-label">Resource usage and cost</p>
            <h2 id="h-usage">Last 30 days</h2>
            <dl className="ops-metrics">
              <div><dt>Workflow runs</dt><dd>{owner.runs.value ? String(runs.length) : "unavailable"}</dd></div>
              <div><dt>Wall-clock minutes</dt><dd>{owner.runs.value ? Math.round(minutes).toString() : "unavailable"}</dd></div>
              <div><dt>GitHub Actions cost</dt><dd>$0.00 (public repository)</dd></div>
              <div><dt>Model cost</dt><dd>${ops.costUsd.toFixed(2)}</dd></div>
            </dl>
          </section>

          <section className="ops-section" aria-labelledby="h-history">
            <p className="ops-label">Execution history</p>
            <h2 id="h-history">Newest first</h2>
            <ul className="ops-list">
              {history.map((h) => <li key={`${h.at}${h.what}`}>{utc(h.at)} · {h.url ? <a href={h.url} className="ops-link">{h.what}</a> : h.what}</li>)}
            </ul>
          </section>

          <section className="ops-section" aria-labelledby="h-audit">
            <p className="ops-label">Audit history</p>
            <h2 id="h-audit">Owner actions (control/audit.json on agent-data)</h2>
            {owner.audit.error && <p className="ops-note" data-warn>Audit history could not be loaded ({owner.audit.error}).</p>}
            <ul className="ops-list">
              {owner.audit.value?.length === 0 && <li>No owner actions recorded yet.</li>}
              {owner.audit.value?.map((e) => <li key={`${e.at}${e.action}`}>{utc(e.at)} · {e.login} · {e.action} {e.target} · {e.result}</li>)}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
