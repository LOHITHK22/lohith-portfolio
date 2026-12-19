// ECHO: the improvement pipeline's execution history. One ledger entry per pipeline run, built only from
// what the stages wrote (nothing is inferred or embellished), kept on the data-only agent-data branch as
// improvements/history.json and shown on /agents. Pure functions; unit-tested.

export function ledgerEntry({ runId, runUrl = null, at, trigger, plan, task = null, repair = null, verify = null, evaluation = null, proposal = null, errors = [] }) {
  const selected = plan?.tasks?.find((t) => t.id === plan.selected) ?? null;
  const outcome = !selected
    ? "nothing-to-repair"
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
    reasons: evaluation?.reasons ?? [],
    pr: proposal?.pr ?? null,
    branch: proposal?.branch ?? null,
    costUsd: 0, // deterministic detectors and typed repairs: no model calls
    errors,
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
