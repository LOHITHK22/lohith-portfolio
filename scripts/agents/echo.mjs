// ECHO: the improvement pipeline's execution history. One ledger entry per pipeline run, built only from
// what the stages wrote (nothing is inferred or embellished), kept on the data-only agent-data branch as
// improvements/history.json and shown on /agents. Pure functions; unit-tested.

export function ledgerEntry({ runId, runUrl = null, at, trigger, plan, task = null, repair = null, verify = null, evaluation = null, proposal = null, errors = [], verdict = null, gate = null, tasks = null, finishedAt = null, kind = null, historyLoaded = null, stop = null }) {
  const selected = plan?.tasks?.find((t) => t.id === plan.selected) ?? null;
  // v5.1: an emergency stop at any checkpoint, or a publication safety refusal (stale base, changed patch or
  // tree, branch owned by other work), blocks the run.
  // A stop before detection leaves nothing selected: still "blocked", never "nothing-to-repair".
  // A run whose detection never completed made no decision: "failed", never "nothing-to-repair".
  const outcome = stop
    ? "blocked"
    : !plan && errors.length
    ? "failed"
    : !selected
    ? "nothing-to-repair"
    : proposal?.refused
      ? "blocked"
      : !repair
      ? "stopped-before-repair"
      : !evaluation
        ? "stopped-before-evaluation"
        : evaluation.propose
          ? proposal?.pr || proposal?.branch
            ? "proposed"
            : "approved-not-pushed"
          : selected.decision.action === "verify-only" && !evaluation.reasons.some((r) => !/^open PR|verify-only/.test(r))
            ? "verified-not-proposed"
            : gate && !gate.allowed && verdict?.pass
              ? "blocked"
              : "rejected";
  return {
    id: runId,
    at,
    trigger,
    runUrl,
    discovered: (plan?.tasks ?? []).map((t) => ({ id: t.id, title: t.title, owner: t.owner, tier: t.tier, findings: t.findings.length, action: t.decision.action, reason: t.decision.reason })),
    selected: selected ? { id: selected.id, repair: selected.repair, action: selected.decision.action } : null,
    issue: task?.url ?? null,
    implementation: repair ? { repair: repair.repair, files: repair.files, changedLines: evaluation?.changedLines ?? null } : null,
    verification: verify ? { checks: verify.checks, attempts: verify.attempts ?? {}, findingsAfter: verify.after?.length ?? null } : null,
    comparison: evaluation?.comparison ?? null,
    outcome,
    reasons: [...(stop && !(evaluation?.reasons ?? []).some((r) => r.startsWith("emergency stop at")) ? [`emergency stop at ${stop.checkpoint}: ${stop.reason}`] : []), ...(evaluation?.reasons ?? [])],
    stop,
    publication: proposal && !proposal.offline ? { stage: proposal.stage ?? null, published: proposal.published ?? null, reused: proposal.reused ?? null, commit: proposal.commit ?? null } : null,
    pr: proposal?.pr ?? null,
    branch: proposal?.commit ? proposal.branch : null, // only a branch this run actually pushed (or resumed)
    costUsd: 0, // deterministic detectors and typed repairs: no model calls
    errors,
    // v5: the independent verifier, the autonomy gate, the typed tasks and timing.
    kind: kind ?? (trigger === "fixture" ? "test" : trigger === "demonstration" ? "demonstration" : "operational"),
    finishedAt,
    durationMs: finishedAt && at ? Math.max(0, Date.parse(finishedAt) - Date.parse(at)) : null,
    duplicates: plan?.duplicates ?? 0,
    historyLoaded,
    verifier: verdict ? { pass: verdict.pass, reasons: verdict.reasons, files: verdict.files, changedLines: verdict.changedLines, commit: verify?.commit ?? null } : null,
    gate: gate ?? null,
    tasks: (tasks ?? []).map((t) => ({ id: t.id, defect: t.defect, priority: t.priority, disposition: t.disposition, retries: t.retries, stages: t.stages.map(({ stage, status, at }) => ({ stage, status, at })) })),
  };
}

export function appendEntry(history, entry, keep = 100) {
  const entries = [entry, ...(history?.entries ?? []).filter((e) => e.id !== entry.id)].slice(0, keep);
  return { updatedAt: entry.at, entries };
}

/** How many times this repair was rejected for this task: ATLAS stops retrying after its limit. */
export function rejectedAttempts(history, taskId, repairId) {
  return (history?.entries ?? []).filter((e) => e.selected?.id === taskId && e.implementation?.repair === repairId && e.outcome === "rejected").length;
}

const isMerged = (d) => d === "MERGED";
const isClosed = (d) => d === "CLOSED";

/**
 * Explicit, auditable lessons from past outcomes, keyed by task id. `prStates` maps PR URL -> OPEN | MERGED |
 * CLOSED (read from GitHub). ECHO only reports these; ATLAS applies them with fixed rules (atlas.decide).
 * Nothing here changes a policy, a permission or a verification rule.
 */
export function lessons(history, prStates = {}) {
  const out = {};
  const get = (id) => (out[id] ??= { recurring: 0, humanRejected: null, mergedBy: null, regressedAfterMerge: null });
  for (const e of history?.entries ?? []) {
    if (e.kind && e.kind !== "operational") continue; // tests and demonstrations teach nothing about the live site
    for (const d of e.discovered ?? []) if (d.action === "report" || d.action === "escalate") get(d.id).recurring++;
    if (e.pr && e.selected) {
      if (isClosed(prStates[e.pr])) get(e.selected.id).humanRejected ??= e.pr;
      if (isMerged(prStates[e.pr])) get(e.selected.id).mergedBy ??= e.pr;
    }
  }
  // A task that is found again after its fix was merged: the fix did not hold.
  for (const l of Object.values(out)) l.regressedAfterMerge = l.mergedBy;
  return out;
}

/** Maintenance effectiveness from the ledger: real counts only, no estimates. */
export function summarize(history, prStates = {}) {
  const all = history?.entries ?? [];
  const entries = all.filter((e) => !e.kind || e.kind === "operational");
  const prs = entries.filter((e) => e.pr);
  const attempted = entries.filter((e) => e.implementation);
  const verified = entries.filter((e) => e.verifier?.pass || ["proposed", "approved-not-pushed", "verified-not-proposed"].includes(e.outcome));
  const durations = entries.map((e) => e.durationMs).filter((d) => typeof d === "number");
  const byRepair = {};
  for (const e of attempted) {
    const r = (byRepair[e.implementation.repair] ??= { attempted: 0, verified: 0, accepted: 0, rejected: 0 });
    r.attempted++;
    if (verified.includes(e)) r.verified++;
    if (e.pr && isMerged(prStates[e.pr])) r.accepted++;
    if (e.outcome === "rejected" || (e.pr && isClosed(prStates[e.pr]))) r.rejected++;
  }
  return {
    runs: entries.length,
    testRuns: all.length - entries.length,
    findings: entries.reduce((n, e) => n + (e.discovered ?? []).reduce((m, d) => m + d.findings, 0), 0),
    attempted: attempted.length,
    verified: verified.length,
    rejected: entries.filter((e) => e.outcome === "rejected").length,
    blocked: entries.filter((e) => e.outcome === "blocked").length,
    escalated: entries.reduce((n, e) => n + (e.discovered ?? []).filter((d) => d.action === "escalate").length, 0),
    proposed: prs.length,
    humanAccepted: prs.filter((e) => isMerged(prStates[e.pr])).length,
    humanRejected: prs.filter((e) => isClosed(prStates[e.pr])).length, // counted as false positives
    pendingApproval: prs.filter((e) => prStates[e.pr] === "OPEN").length,
    duplicates: entries.reduce((n, e) => n + (e.duplicates ?? 0), 0),
    verificationFailures: entries.filter((e) => (e.reasons ?? []).some((r) => /check (failed|did not run)|verification/.test(r))).length,
    avgDurationMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    costUsd: entries.reduce((n, e) => n + (e.costUsd ?? 0), 0),
    byRepair,
  };
}
