#!/usr/bin/env node
// Seven-day pilot reporting. Daily summaries of each *completed* UTC day since the pilot started (as recorded in
// control/pilot.json on agent-data at activation), built only from recorded data: ASTRA's run records, ECHO's
// ledger (operational entries only) and GitHub's own workflow-run timings. Nothing is estimated or inferred;
// what the data cannot say (false positives) is reported as needing a human verdict.
//
//   node scripts/agents/pilot-report.mjs --data-dir DIR     (pilot-report job in portfolio-agents.yml)
//
// Idempotent: a day already summarised is not rewritten; the final report is written once seven days exist.
import fs from "node:fs";
import path from "node:path";
import { kindOf } from "../../lib/engineeringOps.mjs";

export const PILOT_DAYS = 7;
const dayOf = (iso) => String(iso ?? "").slice(0, 10);
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const NOT_FINDINGS = new Set(["ASTRA", "SCRIBE", "ATLAS", "FORGE"]); // they coordinate, record, route or package

/** Completed UTC days from the pilot start up to (not including) today. */
export function completedDays(startedAt, now) {
  const out = [];
  for (let d = dayOf(startedAt); d < dayOf(now); d = addDays(d, 1)) out.push(d);
  return out;
}

/** One day's summary. `runs`: ASTRA run records; `entries`: ECHO ledger; `actionsRuns`: GitHub workflow runs. */
export function buildDay(day, { runs = [], entries = [], actionsRuns = [] }) {
  const astra = runs.filter((r) => dayOf(r.startedAt) === day && !r.dryRun);
  const mend = entries.filter((e) => dayOf(e.at) === day && kindOf(e) === "operational" && e.trigger !== "local");
  const agentLines = astra.flatMap((r) => r.agents.filter((a) => a.status !== "skipped").map((a) => ({ ...a, runUrl: r.runUrl })));
  const executed = {};
  for (const a of agentLines) (executed[a.agent] ??= { runs: 0, failures: 0 }).runs++, a.status === "failure" && executed[a.agent].failures++;
  if (mend.length) executed.MEND = { runs: mend.length, failures: mend.filter((e) => e.outcome === "failed" || e.errors?.length).length };
  const atlasTasks = astra.flatMap((r) => r.agents.find((a) => a.agent === "ATLAS")?.tasks ?? []);
  const mendTasks = mend.flatMap((e) => e.discovered ?? []);
  const decisions = [...atlasTasks.map((t) => t.decision?.action), ...mendTasks.map((t) => t.action)];
  const prs = [...mend.filter((e) => e.pr).map((e) => e.pr), ...astra.filter((r) => r.pr?.action === "created").map((r) => r.pr.url)];
  const wf = actionsRuns.filter((r) => dayOf(r.run_started_at ?? r.created_at) === day && r.status === "completed");
  const minutes = wf.reduce((n, r) => n + Math.max(0, Date.parse(r.updated_at) - Date.parse(r.run_started_at ?? r.created_at)) / 60_000, 0);
  return {
    day,
    agentsExecuted: executed,
    defectsDetected: agentLines.filter((a) => !NOT_FINDINGS.has(a.agent)).reduce((n, a) => n + (a.findings?.length ?? 0), 0) + mendTasks.reduce((n, t) => n + (t.findings ?? 0), 0),
    defectsPrioritized: atlasTasks.length + mendTasks.length,
    repairsAttempted: mend.filter((e) => e.implementation).length,
    repairsVerified: mend.filter((e) => e.implementation && e.verifier?.pass).length,
    draftPrsOpened: prs,
    duplicatesPrevented: decisions.filter((d) => d === "verify-only" || d === "defer").length,
    escalated: decisions.filter((d) => d === "escalate").length,
    failedOperations: [...agentLines.filter((a) => a.status === "failure").map((a) => ({ agent: a.agent, detail: (a.errors?.[0] ?? a.summary).slice(0, 200), url: a.runUrl })), ...mend.filter((e) => e.outcome === "failed").map((e) => ({ agent: "MEND", detail: e.errors?.[0] ?? "failed before a decision", url: e.runUrl }))],
    falsePositives: "needs a human verdict (not inferred)",
    safetySuspensions: mend.filter((e) => e.safety?.suspended).map((e) => ({ url: e.runUrl, codes: e.safety.trips.map((t) => t.code) })),
    executionMinutes: Math.round(([...astra.map((r) => Date.parse(r.finishedAt) - Date.parse(r.startedAt)), ...mend.map((e) => (e.finishedAt ? Date.parse(e.finishedAt) - Date.parse(e.at) : 0))].reduce((n, ms) => n + (ms > 0 ? ms : 0), 0) / 60_000) * 10) / 10,
    actions: { workflowRuns: wf.length, wallClockMinutes: Math.round(minutes * 10) / 10, billedUsd: 0, note: "public repository: standard GitHub-hosted runners are free" },
    modelCostUsd: mend.reduce((n, e) => n + (e.costUsd ?? 0), 0),
  };
}

export function dayMarkdown(s) {
  const exec = Object.entries(s.agentsExecuted).map(([k, v]) => `${k} ${v.runs}${v.failures ? ` (${v.failures} failed)` : ""}`).join(", ") || "none";
  return [
    `## ${s.day}`,
    `- Agents executed: ${exec}`,
    `- Defects detected: ${s.defectsDetected} · prioritized: ${s.defectsPrioritized} · escalated: ${s.escalated} · duplicates prevented: ${s.duplicatesPrevented}`,
    `- Repairs attempted: ${s.repairsAttempted} · independently verified: ${s.repairsVerified} · draft PRs opened: ${s.draftPrsOpened.length}${s.draftPrsOpened.length ? ` (${s.draftPrsOpened.join(", ")})` : ""}`,
    `- Failed operations: ${s.failedOperations.length}${s.failedOperations.map((f) => `\n  - ${f.agent}: ${f.detail} (${f.url})`).join("")}`,
    `- Safety suspensions: ${s.safetySuspensions.length ? s.safetySuspensions.map((x) => `${x.codes.join(", ")} (${x.url})`).join("; ") : "none"}`,
    `- False positives: ${s.falsePositives}`,
    `- Execution time: ${s.executionMinutes} min · GitHub Actions: ${s.actions.workflowRuns} run(s), ${s.actions.wallClockMinutes} wall-clock min, $${s.actions.billedUsd.toFixed(2)} · model cost: $${s.modelCostUsd.toFixed(2)}`,
  ].join("\n");
}

/** The seven-day report, only from seven complete daily summaries. */
export function finalReport(pilot, days) {
  if (days.length < PILOT_DAYS) return null;
  const d = days.slice(0, PILOT_DAYS);
  const sum = (f) => d.reduce((n, x) => n + f(x), 0);
  return [
    `# Seven-day autonomous maintenance pilot: ${d[0].day} to ${d[PILOT_DAYS - 1].day}`,
    "",
    `Started ${pilot.startedAt} (${pilot.startedBy ?? "owner approval"}). Totals from the daily summaries below; every figure comes from recorded runs.`,
    "",
    `- Defects detected: ${sum((x) => x.defectsDetected)} · prioritized: ${sum((x) => x.defectsPrioritized)} · escalated: ${sum((x) => x.escalated)} · duplicates prevented: ${sum((x) => x.duplicatesPrevented)}`,
    `- Repairs attempted: ${sum((x) => x.repairsAttempted)} · verified: ${sum((x) => x.repairsVerified)} · draft PRs: ${sum((x) => x.draftPrsOpened.length)}`,
    `- Failed operations: ${sum((x) => x.failedOperations.length)} · safety suspensions: ${sum((x) => x.safetySuspensions.length)}`,
    `- GitHub Actions: ${sum((x) => x.actions.workflowRuns)} runs, ${Math.round(sum((x) => x.actions.wallClockMinutes))} wall-clock minutes, $0.00 · model cost: $${sum((x) => x.modelCostUsd).toFixed(2)}`,
    "- False positives: need the owner's verdict on each finding (not inferred).",
    "",
    ...d.map(dayMarkdown),
  ].join("\n");
}

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return fallback; } };

async function main() {
  const dir = process.argv[process.argv.indexOf("--data-dir") + 1];
  const pilot = readJson(path.join(dir, "control", "pilot.json"), null);
  if (!pilot?.startedAt) return console.log("Pilot not started (no control/pilot.json startedAt): nothing to summarise.");
  const days = completedDays(pilot.startedAt, new Date().toISOString());
  const outDir = path.join(dir, "pilot");
  fs.mkdirSync(path.join(outDir, "daily"), { recursive: true });
  const todo = days.filter((d) => !fs.existsSync(path.join(outDir, "daily", `${d}.json`)));
  if (todo.length) {
    const runs = readJson(path.join(dir, "activity.json"), { runs: [] }).runs;
    const entries = readJson(path.join(dir, "improvements", "history.json"), { entries: [] }).entries;
    const repo = process.env.GITHUB_REPOSITORY;
    const actionsRuns = [];
    for (const d of todo) {
      const res = await fetch(`https://api.github.com/repos/${repo}/actions/runs?created=${d}&per_page=100`, { headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: "application/vnd.github+json" } });
      if (!res.ok) throw new Error(`GitHub workflow runs for ${d}: HTTP ${res.status}`); // no summary rather than a wrong one
      actionsRuns.push(...(await res.json()).workflow_runs);
    }
    for (const d of todo) {
      const s = buildDay(d, { runs, entries, actionsRuns });
      fs.writeFileSync(path.join(outDir, "daily", `${d}.json`), JSON.stringify(s, null, 2) + "\n");
      console.log(dayMarkdown(s));
    }
  }
  const all = days.map((d) => readJson(path.join(outDir, "daily", `${d}.json`), null)).filter(Boolean);
  fs.writeFileSync(path.join(outDir, "summary.md"), [`# Pilot daily summaries (started ${pilot.startedAt})`, "", `${all.length} of ${PILOT_DAYS} days complete.`, "", ...all.map(dayMarkdown)].join("\n\n") + "\n");
  const final = finalReport(pilot, all);
  if (final && !fs.existsSync(path.join(outDir, "final-report.md"))) fs.writeFileSync(path.join(outDir, "final-report.md"), final + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Pilot: ${all.length} of ${PILOT_DAYS} days summarised.\n`);
}

if (process.argv[1]?.endsWith("pilot-report.mjs")) main().catch((e) => { console.error(e); process.exitCode = 1; });
