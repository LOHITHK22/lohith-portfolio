// Pure helpers for the public /agents dashboard's production-operations view. Plain JavaScript so the agent
// unit tests (scripts/agents/tests/dashboard.test.mjs) run them without a build; lib/agentData.ts and
// app/agents/page.tsx import them. Every value comes from records; nothing is estimated or invented.

/** The repair categories MEND may use (scripts/agents/policy.mjs SUPPORTED_REPAIRS), in plain words. */
export const REPAIR_CATEGORIES = [
  { id: "site-url-production-fallback", label: "Published URLs naming the wrong origin" },
  { id: "external-link-noopener", label: "New-tab links without rel=noopener" },
  { id: "crawl-basics", label: "Missing robots.txt or sitemap.xml" },
  { id: "internal-link-route", label: "Internal links with a wrong-case route" },
  { id: "sitemap-remove-dead", label: "Sitemap entries for pages that do not load" },
  { id: "decorative-image-alt", label: "Decorative images without alt=\"\"" },
];

const time = (s) => {
  const n = Date.parse(s ?? "");
  return Number.isFinite(n) ? n : -Infinity;
};
const byIdDesc = (a, b) => String(b.id ?? "").localeCompare(String(a.id ?? ""), "en", { numeric: true });

/** Newest first: by start time, then finish time, then run id (numeric), so identical timestamps still order. */
export const newestFirst = (entries) => [...(entries ?? [])].sort((a, b) => time(b.at) - time(a.at) || time(b.finishedAt) - time(a.finishedAt) || byIdDesc(a, b));

export const kindOf = (e) => e?.kind ?? "operational";

/** The latest `n` demonstrations, newest first. */
export const latestDemonstrations = (entries, n = 5) => newestFirst((entries ?? []).filter((e) => kindOf(e) === "demonstration")).slice(0, n);

/**
 * Tasks from production work only. A task whose every stage came from a demonstration or test run (by execution
 * id in the ledger) is left out, so demonstrations never change production counts.
 */
export function operationalTasks(tasks, allEntries) {
  const nonOperational = new Set((allEntries ?? []).filter((e) => kindOf(e) !== "operational").map((e) => e.id));
  return (tasks ?? []).filter((t) => t.kind ? t.kind === "operational" : !(t.stages ?? []).length || !(t.stages ?? []).every((s) => nonOperational.has(s.executionId ?? t.parentExecutionId)));
}

/** Next time a "M H * * D" or "M H * * *" UTC cron fires strictly after `now`; null for any other form. */
export function nextCron(cron, now = new Date()) {
  const m = String(cron).trim().match(/^(\d{1,2}) (\d{1,2}) \* \* (\*|[0-6])$/);
  if (!m) return null;
  const [min, hour, dow] = [Number(m[1]), Number(m[2]), m[3] === "*" ? null : Number(m[3])];
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, min));
  for (let i = 0; i < 8; i++, d.setUTCDate(d.getUTCDate() + 1)) if (d > now && (dow === null || d.getUTCDay() === dow)) return d;
  return null;
}

/** Open agent repair PRs from GitHub's pull list, split by what they target: production (main) or a demonstration branch. */
export function repairPrs(pulls) {
  const mend = (pulls ?? []).filter((p) => String(p.head?.ref ?? "").startsWith("agent/mend-"));
  const pick = ({ number, html_url, draft, title, created_at, base }) => ({ number, url: html_url, draft: Boolean(draft), title, createdAt: created_at, base: base?.ref ?? null });
  return {
    production: mend.filter((p) => p.base?.ref === "main").map(pick),
    demonstration: mend.filter((p) => String(p.base?.ref ?? "").startsWith("demo/")).map(pick),
  };
}

/**
 * The production-operations summary from the ECHO ledger (every kind) and the task store. Only operational runs
 * count; demonstrations and controlled tests are counted separately.
 */
export function productionOps(allEntries, tasks = []) {
  const all = (allEntries ?? []).filter((e) => e.trigger !== "local");
  const ops = newestFirst(all.filter((e) => kindOf(e) === "operational"));
  const verified = (e) => Boolean(e.verifier?.pass) || ["proposed", "approved-not-pushed", "verified-not-proposed"].includes(e.outcome);
  const opTasks = operationalTasks(tasks, all);
  return {
    runs: ops.length,
    demonstrations: all.filter((e) => kindOf(e) === "demonstration").length,
    tests: all.filter((e) => kindOf(e) === "test").length,
    lastMaintenance: ops[0] ? { at: ops[0].at, outcome: ops[0].outcome, url: ops[0].runUrl ?? null } : null,
    lastVerification: (() => {
      const e = ops.find((x) => x.implementation && verified(x));
      return e ? { at: e.at, url: e.runUrl ?? null } : null;
    })(),
    verified: ops.filter((e) => e.implementation && verified(e)).length,
    rejected: ops.filter((e) => e.outcome === "rejected").length,
    escalated: opTasks.filter((t) => t.disposition === "escalated").length,
    suspended: ops.find((e) => e.safety?.suspended) ? { at: ops.find((e) => e.safety?.suspended).at, codes: ops.find((e) => e.safety?.suspended).safety.trips.map((t) => t.code) } : null,
    costUsd: ops.reduce((n, e) => n + (e.costUsd ?? 0), 0),
  };
}

const isMerged = (s) => String(s?.state ?? s ?? "").toUpperCase() === "MERGED"; // ECHO prStates: OPEN | MERGED | CLOSED | UNKNOWN

/**
 * Agent health from recorded runs only: ASTRA's run records (dry and local runs excluded) and MEND's
 * operational ledger entries (ECHO). Per agent: latest result, last success, last failure, average recorded
 * duration. Windows count executions and failures in the last 7 and 30 days. Nothing is estimated.
 */
export function agentHealth(runs, entries, prStates = {}, now = new Date()) {
  const t = now.getTime();
  const recs = [...(runs ?? [])].filter((r) => !r.dryRun && r.trigger !== "local").sort((a, b) => time(b.startedAt) - time(a.startedAt));
  const ops = newestFirst((entries ?? []).filter((e) => kindOf(e) === "operational" && e.trigger !== "local"));
  const agents = {};
  const see = (name, status, at, url, ms, detail) => {
    const x = (agents[name] ??= { latest: null, lastOk: null, lastFail: null, durations: [] });
    x.latest ??= { status, at, url };
    if (status === "failure") x.lastFail ??= { at, url, detail };
    else x.lastOk ??= { at, url };
    if (ms > 0) x.durations.push(ms);
  };
  for (const r of recs) for (const a of r.agents ?? []) {
    if (a.status === "skipped") continue;
    // Before Phase 5.6, FORGE recorded "success" while its PR was refused; the same record holds pr.action "blocked".
    const blocked = a.agent === "FORGE" && r.pr?.action === "blocked";
    see(a.agent, blocked ? "failure" : a.status, r.startedAt, r.runUrl, time(a.finishedAt) - time(a.startedAt), blocked ? `publication refused: ${r.pr.reason ?? "blocked"}` : a.errors?.[0] ?? a.summary);
  }
  for (const e of ops) {
    const failed = e.outcome === "failed" || (e.errors?.length ?? 0) > 0;
    const ms = e.finishedAt ? time(e.finishedAt) - time(e.at) : 0;
    see("MEND", failed ? "failure" : "success", e.at, e.runUrl, ms, e.errors?.[0]);
    see("ECHO", "success", e.at, e.runUrl, 0);
  }
  for (const x of Object.values(agents)) x.avgMs = x.durations.length ? x.durations.reduce((n, d) => n + d, 0) / x.durations.length : null;
  const window = (days) => {
    const since = t - days * 86_400_000;
    const r = recs.filter((x) => time(x.startedAt) >= since), m = ops.filter((x) => time(x.at) >= since);
    return { executions: r.length + m.length, failures: r.filter((x) => x.status === "failure").length + m.filter((x) => x.outcome === "failed" || x.errors?.length).length };
  };
  const latestRun = recs[0];
  return {
    agents,
    healthy: Object.values(agents).filter((x) => x.latest.status !== "failure").length,
    failed: Object.entries(agents).filter(([, x]) => x.latest.status === "failure").map(([k]) => k),
    lastSuccess: (() => { const r = recs.find((x) => x.status !== "failure"); return r ? { at: r.startedAt, url: r.runUrl } : null; })(),
    openFindings: latestRun ? (latestRun.agents ?? []).filter((a) => a.status !== "skipped" && !["ASTRA", "SCRIBE", "ATLAS", "FORGE"].includes(a.agent)).reduce((n, a) => n + (a.findings?.length ?? 0), 0) : null,
    humanApproved: ops.filter((e) => e.pr && isMerged(prStates[e.pr])).length,
    d7: window(7),
    d30: window(30),
    costUsd30: ops.filter((e) => time(e.at) >= t - 30 * 86_400_000).reduce((n, e) => n + (e.costUsd ?? 0), 0),
  };
}
