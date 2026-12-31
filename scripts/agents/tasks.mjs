// Typed, versioned task contract for the engineering loop (schema portfolio.task/v1). Every task MEND, ATLAS
// and ECHO handle is one of these; the same shape is the JARVIS submission format (docs/JARVIS_PORTFOLIO_CONTRACT.md,
// agents/contracts/task.v1.schema.json). Pure functions; unit-tested in tests/autonomy.test.mjs.
import crypto from "node:crypto";

export const TASK_SCHEMA = "portfolio.task/v1";

/** The loop's stages: what each consumes, produces, and how it fails. Recorded per task in `stages`. */
export const STAGES = {
  observe: { input: "live site + repository", output: "raw page HTML and HTTP statuses", failure: "site unreachable -> sentinel-failure finding" },
  detect: { input: "observations", output: "findings {detector,page,where,value}", failure: "detector error -> run recorded with errors, nothing repaired" },
  investigate: { input: "findings", output: "typed tasks with evidence, expected and actual behaviour", failure: "incomplete evidence -> task marked unverified, never repaired" },
  prioritize: { input: "tasks", output: "P0-P4 tier and score", failure: "unknown detector -> lowest priority, reported only" },
  plan: { input: "tasks, open PRs/issues/branches, ECHO history, policy", output: "one decision per task; at most one selected", failure: "history or PR list unavailable -> verify-only, publication blocked" },
  repair: { input: "selected task + clean checkout of the planned base commit (main; demo/* for demonstrations)", output: "patch limited to the repair's allowed files", failure: "no edits -> rejected and escalated" },
  verify: { input: "patch only, fresh runner, read-only token", output: "required checks + before/after findings + verified commit", failure: "any check missing, failed or on another commit -> rejected" },
  propose: { input: "verifier verdict + policy gate", output: "agent/mend-* branch and draft PR (or the PR text when Actions may not open PRs)", failure: "gate closed -> not published, reason recorded" },
  approval: { input: "draft PR", output: "human merge or close", failure: "closed unmerged -> recorded as human-rejected; ECHO stops proposing it" },
  "post-deploy": { input: "merged change on production", output: "detector re-run on the live site", failure: "defect still present -> task reopened and escalated" },
  record: { input: "every stage's output", output: "ECHO ledger entry + durable task state on agent-data", failure: "publish failed -> run fails visibly; next run treats history as unavailable" },
};

export const DISPOSITIONS = ["open", "in-progress", "proposed", "approved-not-pushed", "verified-not-proposed", "rejected", "escalated", "reported", "skipped", "deferred", "duplicate", "blocked", "unverified", "human-accepted", "human-rejected", "resolved", "regressed"];

const hash = (s) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 10);
export const findingKey = (f) => `${f.detector}|${f.page}|${f.where}`;

/** A finding is verified evidence only if it says where (page, where) and what was observed (value). */
export const hasEvidence = (f) => Boolean(f && f.detector && f.page && f.where && f.value !== undefined && f.value !== null && String(f.value) !== "");

/**
 * Build a task from an ATLAS task (one detector, its findings). The id is stable for the same set of
 * defect instances, so a rerun after an interruption resumes the same task instead of creating a new one.
 */
export function makeTask({ atlasTask, executionId, repository, commit, at, repair = null, source = null }) {
  const keys = [...new Set(atlasTask.findings.map(findingKey))].sort();
  const verified = atlasTask.findings.some(hasEvidence);
  return {
    schema: TASK_SCHEMA,
    id: `T-${atlasTask.detector}-${hash(keys.join("\n"))}`,
    defect: atlasTask.detector,
    parentExecutionId: executionId,
    source: source ?? atlasTask.owner,
    detector: atlasTask.detector,
    createdAt: at,
    updatedAt: at,
    repository,
    commit,
    category: atlasTask.category,
    severity: atlasTask.severity,
    priority: atlasTask.tier,
    score: atlasTask.priority,
    verified,
    evidence: atlasTask.findings.filter(hasEvidence).map(({ detector, page, where, value, expected }) => ({ detector, page, where, value: String(value).slice(0, 300), ...(expected ? { expected } : {}) })),
    expected: atlasTask.expected ?? `the ${atlasTask.detector} detector reports nothing on any checked page`,
    actual: `${atlasTask.findings.length} instance(s) on ${new Set(atlasTask.findings.map((f) => f.page)).size} page(s)`,
    proposedChange: repair ? { repair: repair.id, summary: repair.summary } : null,
    risk: repair?.risk ?? (atlasTask.repair ? "unknown" : "not-repairable"),
    allowedPaths: repair ? [String(repair.allowedFiles)] : [],
    acceptance: repair
      ? [`every ${atlasTask.detector} finding is gone after the repair`, "no new finding on any detector", "every required verification check passes on the verified commit", "the diff stays inside the allowed paths and the size limits"]
      : [],
    verification: null,
    retries: 0,
    cost: { estimatedUsd: 0, actualUsd: 0 },
    disposition: "open",
    decision: atlasTask.decision ?? null,
    stages: [],
  };
}

/** Append a stage result (idempotent: the same stage+status for the same execution is recorded once). */
export function recordStage(task, { stage, status, at, executionId = task.parentExecutionId, output = null, evidence = null }) {
  if (!STAGES[stage]) throw new Error(`unknown stage ${stage}`);
  if (task.stages.some((s) => s.stage === stage && s.status === status && s.executionId === executionId)) return task;
  return { ...task, updatedAt: at, stages: [...task.stages, { stage, status, at, executionId, ...(output ? { output } : {}), ...(evidence ? { evidence } : {}) }] };
}

const REQUIRED = ["schema", "id", "parentExecutionId", "source", "detector", "createdAt", "repository", "commit", "category", "severity", "priority", "evidence", "expected", "actual", "risk", "allowedPaths", "acceptance", "retries", "cost", "disposition", "stages"];

/** Contract check used before a task is stored or accepted from outside (e.g. JARVIS). Returns errors. */
export function validateTask(t) {
  const errors = [];
  if (!t || typeof t !== "object") return ["not an object"];
  for (const k of REQUIRED) if (t[k] === undefined || t[k] === null) errors.push(`missing ${k}`);
  if (t.schema && t.schema !== TASK_SCHEMA) errors.push(`unsupported schema ${t.schema}`);
  if (t.priority && !/^P[0-4]$/.test(t.priority)) errors.push(`priority ${t.priority} is not P0-P4`);
  if (t.disposition && !DISPOSITIONS.includes(t.disposition)) errors.push(`unknown disposition ${t.disposition}`);
  if (t.commit && !/^[0-9a-f]{7,40}$/.test(t.commit)) errors.push("commit is not a SHA");
  if (Array.isArray(t.evidence) && t.verified && !t.evidence.length) errors.push("verified task without evidence");
  if (t.cost && (t.cost.actualUsd > 0 || t.cost.estimatedUsd > 0)) errors.push("paid work is not allowed (cost must be 0)");
  return errors;
}

/**
 * Durable task store (agent-data/improvements/tasks.json). Merges this run's tasks into the stored ones by
 * id; a task left "in-progress" by an interrupted run is resumed with retries+1, and escalated once it runs
 * out of attempts.
 */
export function mergeTasks(store, tasks, { maxAttempts = 2, at } = {}) {
  const byId = new Map((store?.tasks ?? []).map((t) => [t.id, t]));
  const out = [];
  for (const t of tasks) {
    const prev = byId.get(t.id);
    if (!prev) {
      out.push(t);
      continue;
    }
    byId.delete(t.id);
    const interrupted = prev.disposition === "in-progress";
    const retries = prev.retries + (interrupted ? 1 : 0);
    const merged = { ...t, createdAt: prev.createdAt, stages: [...prev.stages, ...t.stages.filter((s) => !prev.stages.some((p) => p.stage === s.stage && p.status === s.status && p.executionId === s.executionId))], retries };
    if (interrupted && retries >= maxAttempts) {
      merged.disposition = "escalated";
      merged.decision = { action: "escalate", reason: `interrupted ${retries} time(s); a human decides` };
    }
    out.push(merged);
  }
  // Tasks not seen this run keep their state; open ones the detectors no longer report are resolved.
  for (const prev of byId.values()) out.push(["open", "reported", "deferred", "unverified"].includes(prev.disposition) ? { ...prev, disposition: "resolved", updatedAt: at } : prev);
  return { schema: "portfolio.tasks/v1", updatedAt: at, tasks: out.slice(0, 200) };
}
