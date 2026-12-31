// Reads the maintenance agents' output. Run history lives on the data-only
// `agent-data` branch (written by GitHub Actions), so the dashboard updates
// without a redeploy. The curated resource library is committed to main and
// only changes through reviewed pull requests.
import curated from "@/data/agents/resources.json";
import { latestDemonstrations, repairPrs } from "@/lib/engineeringOps.mjs";

const DATA_BASE = process.env.AGENT_DATA_URL ?? "https://raw.githubusercontent.com/LOHITHK22/lohith-portfolio/agent-data";
export const REVALIDATE_SECONDS = 600;

export type AgentStatus = "success" | "no-change" | "partial" | "failure" | "skipped";
export type Finding = { title: string; url?: string; detail?: string };
export type AgentRun = {
  agent: string;
  status: AgentStatus;
  summary: string;
  startedAt?: string;
  finishedAt?: string;
  findings: Finding[];
  errors: string[];
  checks?: { path: string; ok: boolean; reason?: string; ms?: number }[];
  ci?: { steps: Record<string, string>; runUrl?: string } | null;
  smoke?: { name: string; ok: boolean; reason?: string }[] | null;
  issues?: { action: string; number?: number; url: string; title?: string }[];
  measurements?: { page: string; samples: number; ttfb: number | null; fcp: number | null; lcp: number | null; cls: number | null; load: number | null; transferKB: number | null; a11y?: string[]; a11yCount?: number }[];
  sources?: { id: string; status: string; items: number; kept: number; error?: string }[];
  repos?: { repo: string; status: string; commits: number; ci?: { conclusion: string; url: string } | null; error?: string }[];
};
export type RunRecord = {
  id: string;
  startedAt: string;
  finishedAt: string;
  trigger: string;
  runUrl: string | null;
  commit: string | null;
  mode: string;
  dryRun: boolean;
  status: AgentStatus;
  pr: { action: string; number?: number; url: string } | null;
  budget?: { used: number; max: number };
  agents: AgentRun[];
};
export type Resource = {
  id: string;
  title: string;
  url: string;
  source: string;
  category: string;
  kind: string;
  published: string;
  summary: string;
  addedAt?: string;
  autoPublishedAt?: string;
};

async function fetchData<T>(file: string): Promise<{ data: T | null; error: string | null }> {
  try {
    const res = await fetch(`${DATA_BASE}/${file}`, { next: { revalidate: REVALIDATE_SECONDS } });
    if (res.status === 404) return { data: null, error: null }; // no runs published yet
    if (!res.ok) return { data: null, error: `HTTP ${res.status}` };
    return { data: (await res.json()) as T, error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "fetch failed" };
  }
}

export async function getActivity() {
  const { data, error } = await fetchData<{ runs: RunRecord[]; updatedAt?: string }>("activity.json");
  // Local test runs never appear on the public dashboard.
  const runs = (data?.runs ?? []).filter((r) => r.trigger !== "local");
  return { runs, error, source: `${DATA_BASE}/activity.json`, updatedAt: data?.updatedAt ?? null, fetchedAt: new Date().toISOString() };
}

export async function getResources() {
  const { data } = await fetchData<{ items: Resource[] }>("resources-live.json");
  return {
    curated: (curated as { items: Resource[] }).items,
    autoPublished: data?.items ?? [],
  };
}

export type PrismState = "awaiting-approval" | "approved" | "pr-open" | "merged" | "pr-closed" | "closed";
export type PrismItem = {
  id: string;
  title: string;
  tier?: "P0" | "P1" | "P2" | "P3";
  category?: string;
  priority?: number;
  source?: "rules" | "claude";
  ownerAction?: boolean;
  prompt?: string;
  proposedAt?: string;
  runUrl?: string | null;
  issue?: { number: number; url: string } | null;
  state?: PrismState;
  pr?: { number: number; url: string; state: string } | null;
};
export type PrismIndex = {
  updatedAt: string | null;
  lastRun?: { at: string; status: AgentStatus; summary: string; dryRun: boolean; llm: { model: string | null; costUsd: number; skipped: string | null } | null };
  items: PrismItem[];
};

export async function getPrism() {
  const { data, error } = await fetchData<PrismIndex>("prism/index.json");
  return { index: data, error, promptBase: DATA_BASE.replace("raw.githubusercontent.com", "github.com").replace(/\/agent-data$/, "/blob/agent-data") };
}

export const RESOURCE_CATEGORIES = [
  { id: "llms", label: "LLMs" },
  { id: "agents", label: "Agents" },
  { id: "mcp", label: "MCP" },
  { id: "rag", label: "RAG" },
  { id: "evaluation", label: "Evaluation" },
  { id: "data-engineering", label: "Data engineering" },
] as const;

// ---------- Improvement pipeline (MEND -> ATLAS -> ECHO) ----------

export type LedgerEntry = {
  id: string;
  at: string;
  trigger: string;
  runUrl: string | null;
  discovered: { id: string; title: string; owner: string; tier: string; findings: number; action: string; reason: string }[];
  selected: { id: string; repair: string | null; action: string } | null;
  issue: string | null;
  implementation: { repair: string; files: string[]; changedLines: number | null } | null;
  verification: { checks: Record<string, boolean>; attempts: Record<string, number>; findingsAfter: number | null } | null;
  comparison: { resolved: string[]; remaining: string[]; regressions: string[] } | null;
  outcome: "proposed" | "approved-not-pushed" | "verified-not-proposed" | "rejected" | "nothing-to-repair" | "stopped-before-repair" | "stopped-before-evaluation" | "blocked" | "failed";
  reasons: string[];
  pr: string | null;
  branch: string | null;
  costUsd: number;
  errors: string[];
  // v5 (Phase 5.0) fields; absent on older entries.
  kind?: "operational" | "test" | "demonstration";
  durationMs?: number | null;
  verifier?: { pass: boolean; reasons: string[]; files: string[]; changedLines: number; commit: string | null } | null;
  gate?: { allowed: boolean; reasons: string[] } | null;
  // Phase 5.1: the emergency-stop checkpoint that halted the run, if any.
  stop?: { checkpoint: string; reason: string; at: string } | null;
  finishedAt?: string | null;
  // Phase 5.5: the automatic safety suspension this run caused, if any.
  safety?: { suspended: boolean; trips: { code: string; detail: string }[] } | null;
};

type PrState = "OPEN" | "MERGED" | "CLOSED" | "UNKNOWN";

/** Operational runs only; fixture tests and demonstrations are counted separately and never mixed in. */
export async function getImprovements() {
  const { data, error } = await fetchData<{ updatedAt: string; entries: LedgerEntry[]; prStates?: Record<string, PrState> }>("improvements/history.json");
  const all = (data?.entries ?? []).filter((e) => e.trigger !== "local");
  const entries = all.filter((e) => !e.kind || e.kind === "operational");
  // Demonstrations (isolated demo/* test branches) are shown separately, latest five newest first, and never
  // counted as production repairs.
  const demonstrations = latestDemonstrations(all, 5) as LedgerEntry[];
  return { all, entries, nonOperational: all.length - entries.length, demonstrations, prStates: data?.prStates ?? {}, error };
}

export type EngineeringTask = {
  id: string;
  defect: string;
  detector: string;
  source: string;
  priority: string;
  disposition: string;
  createdAt: string;
  updatedAt: string;
  retries: number;
  evidence: { page: string; where: string; value: string }[];
  proposedChange: { repair: string; summary: string } | null;
  stages: { stage: string; status: string; at: string; executionId?: string }[];
};

/** Durable task state written by ECHO (agent-data/improvements/tasks.json). */
export async function getTasks() {
  const { data, error } = await fetchData<{ updatedAt: string; tasks: EngineeringTask[] }>("improvements/tasks.json");
  return { tasks: data?.tasks ?? [], updatedAt: data?.updatedAt ?? null, error };
}

/** The live emergency stop (agent-data/control/autonomy.json), as MEND reads it: anything but a boolean is "fails closed". */
export async function getControl(): Promise<"on" | "off" | "unset" | "unavailable"> {
  const { data, error } = await fetchData<{ emergencyStop?: unknown }>("control/autonomy.json");
  if (error) return "unavailable";
  if (!data) return "unset";
  return data.emergencyStop === true ? "on" : data.emergencyStop === false ? "off" : "unavailable";
}

const OPEN_DISPOSITIONS = ["open", "in-progress", "escalated", "reported", "deferred", "blocked", "proposed", "approved-not-pushed", "unverified"];

/** Counts from records only. A rate is null (shown as "n/a") until there is something to divide. */
export function engineeringMetrics(ledger: LedgerEntry[], tasks: EngineeringTask[], prStates: Record<string, PrState>) {
  const attempted = ledger.filter((e) => e.implementation);
  const verified = attempted.filter((e) => e.verifier?.pass || ["proposed", "approved-not-pushed", "verified-not-proposed"].includes(e.outcome));
  const prs = ledger.filter((e) => e.pr);
  const decided = prs.filter((e) => prStates[e.pr!] === "MERGED" || prStates[e.pr!] === "CLOSED");
  const durations = ledger.map((e) => e.durationMs).filter((d): d is number => typeof d === "number");
  return {
    openTasks: tasks.filter((t) => OPEN_DISPOSITIONS.includes(t.disposition)).length,
    attempted: attempted.length,
    verified: verified.length,
    rejected: ledger.filter((e) => e.outcome === "rejected").length,
    pendingApproval: prs.filter((e) => prStates[e.pr!] === "OPEN" || !prStates[e.pr!]).length,
    draftPrs: prs.length,
    successRate: attempted.length ? verified.length / attempted.length : null,
    falsePositiveRate: decided.length ? decided.filter((e) => prStates[e.pr!] === "CLOSED").length / decided.length : null,
    avgDurationMs: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    costUsd: ledger.reduce((n, e) => n + (e.costUsd ?? 0), 0),
  };
}

/** Open MEND repair PRs, live from GitHub's public API: production (into main) and demonstration (into demo/*). */
export type RepairPr = { number: number; url: string; draft: boolean; title: string; createdAt: string; base: string | null };
export async function getRepairPrs(): Promise<{ production: RepairPr[]; demonstration: RepairPr[]; error: string | null }> {
  try {
    const res = await fetch(`${GITHUB_API}/repos/LOHITHK22/lohith-portfolio/pulls?state=open&per_page=100`, { headers: { accept: "application/vnd.github+json" }, next: { revalidate: REVALIDATE_SECONDS } });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const split = repairPrs(await res.json()) as { production: RepairPr[]; demonstration: RepairPr[] };
    return { ...split, error: null };
  } catch (e) {
    return { production: [], demonstration: [], error: e instanceof Error ? e.message : "unavailable" };
  }
}

export type ScheduleStatus = { workflow: string; scheduledRuns: number; skipped: number; lastScheduled: { at: string; conclusion: string | null; url: string } | null };
const GITHUB_API = process.env.AGENT_GITHUB_API ?? "https://api.github.com";

/** off: the latest scheduled run was skipped (switch disabled). unknown: no scheduled run has happened yet. */
export function scheduleState(s: ScheduleStatus | undefined): "on" | "off" | "unknown" {
  if (!s?.lastScheduled) return "unknown";
  return s.lastScheduled.conclusion === "skipped" ? "off" : "on";
}

/** Whether scheduled maintenance actually runs, from GitHub's public API (no token; cached like the rest). */
export async function getScheduleStatus(workflows = ["portfolio-agents.yml", "mend.yml"]): Promise<{ items: ScheduleStatus[]; error: string | null }> {
  try {
    const items = await Promise.all(
      workflows.map(async (w) => {
        const res = await fetch(`${GITHUB_API}/repos/LOHITHK22/lohith-portfolio/actions/workflows/${w}/runs?event=schedule&per_page=30`, {
          headers: { accept: "application/vnd.github+json" },
          next: { revalidate: REVALIDATE_SECONDS },
        });
        if (res.status === 404) return { workflow: w, scheduledRuns: 0, skipped: 0, lastScheduled: null };
        if (!res.ok) throw new Error(`GitHub API ${res.status}`);
        const { workflow_runs: runs = [] } = (await res.json()) as { workflow_runs?: { created_at: string; conclusion: string | null; html_url: string }[] };
        return {
          workflow: w,
          scheduledRuns: runs.length,
          skipped: runs.filter((r) => r.conclusion === "skipped").length,
          lastScheduled: runs[0] ? { at: runs[0].created_at, conclusion: runs[0].conclusion, url: runs[0].html_url } : null,
        };
      })
    );
    return { items, error: null };
  } catch (e) {
    return { items: [], error: e instanceof Error ? e.message : "unavailable" };
  }
}
