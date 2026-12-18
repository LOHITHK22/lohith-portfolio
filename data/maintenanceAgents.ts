// The real maintenance agents (scripts/agents/*.mjs, run by GitHub Actions).
// Not to be confused with the narrated presentation characters in agentTeam.ts.
export type MaintenanceAgent = {
  id: string;
  name: string;
  role: string;
  does: string;
  never: string;
  file: string;
  /** Which workflow runs it: ASTRA's maintenance run or the MEND improvement pipeline. */
  runner: "astra" | "mend";
  /** Whether a language model can be involved. */
  llm: string;
};

export const maintenanceAgents: MaintenanceAgent[] = [
  {
    id: "astra",
    name: "ASTRA",
    role: "Orchestrator",
    does: "Starts each run, executes the agents in order with failure isolation, enforces the request budget, and skips duplicate scheduled runs.",
    never: "Push to main. Its git helper only accepts the agent-data branch and agent/* proposal branches.",
    file: "scripts/agents/astra.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "scout",
    name: "SCOUT",
    role: "Research",
    does: "Reads allowlisted feeds (MCP releases, arXiv, Hugging Face, OpenAI, selected repos), keeps fresh, relevant, non-duplicate items, and verifies each link resolves.",
    never: "Rewrite or embellish claims. Descriptions are the source's own summary, trimmed to plain text.",
    file: "scripts/agents/scout.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "sync",
    name: "SYNC",
    role: "GitHub projects",
    does: "Checks approved repositories for new commits, releases and the latest CI conclusion since the previous run.",
    never: "Declare a feature finished because a commit exists. It reports evidence for review.",
    file: "scripts/agents/sync.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "sentinel",
    name: "SENTINEL",
    role: "Testing",
    does: "Checks live pages, links and key interactions in a real browser, reads lint/typecheck/build/e2e results, and files one issue per confirmed failure.",
    never: "Change code to make a test pass. A failure must reproduce on a second attempt before an issue is filed.",
    file: "scripts/agents/sentinel.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "pulse",
    name: "PULSE",
    role: "Performance",
    does: "Measures TTFB, FCP, LCP, CLS and transfer size (median of 3 loads) plus an automated DOM accessibility check, and compares with the previous run.",
    never: "Report scores it did not measure. These are runner timings, not Lighthouse scores.",
    file: "scripts/agents/pulse.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "forge",
    name: "FORGE",
    role: "Improvement",
    does: "Packages verified resource proposals and dead-link removals into one pull request, and escalates checks that fail three runs in a row.",
    never: "Edit the production branch or application code. Every change waits for the owner to merge it.",
    file: "scripts/agents/forge.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "prism",
    name: "PRISM",
    role: "Prompt engineer",
    does: "Weekly, compares live screenshots with the approved design, audits mobile layout, code and the other agents' results, and writes ranked implementation prompts for Claude Code as GitHub issues.",
    never: "Change code itself. Claude Code implements a prompt only after I approve it, on a separate branch, and the pull request still needs my review.",
    file: "scripts/agents/prism.mjs",
    runner: "astra",
    llm: "Optional: one capped Claude request a week when ANTHROPIC_API_KEY is set (not set today)",
  },
  {
    id: "scribe",
    name: "SCRIBE",
    role: "Activity reporter",
    does: "Writes the sanitized run record shown on this page and the summary on the GitHub Actions run, with links to logs, issues and pull requests.",
    never: "Add claims of its own. It records exactly what the other agents returned.",
    file: "scripts/agents/scribe.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "nova",
    name: "NOVA",
    role: "Visual quality",
    does: "Loads pages in a real browser with motion on and measures video upscaling, crop, frame sharpness and edge shimmer, key-text size and contrast, phone crops, overflow, long animation frames and heading consistency.",
    never: "Change footage or code. Its findings go to ATLAS and PRISM; a human decides.",
    file: "scripts/agents/nova.mjs",
    runner: "astra",
    llm: "No",
  },
  {
    id: "atlas",
    name: "ATLAS",
    role: "Task planner",
    does: "Turns every agent's findings into prioritised tasks (P0–P3), assigns each to the agent that can act on it, and decides: propose, verify only, defer, escalate, report or skip.",
    never: "Start work that duplicates or competes with an open pull request, or retry a rejected repair more than twice.",
    file: "scripts/agents/atlas.mjs",
    runner: "mend",
    llm: "No",
  },
  {
    id: "mend",
    name: "MEND",
    role: "Repair pipeline",
    does: "Applies a typed repair to a clean checkout of main, verifies it in a separate read-only job (lint, types, tests, production build, detectors), compares before and after, and opens a draft PR only if every rule holds.",
    never: "Generate code with a model, push to main, merge or deploy.",
    file: "scripts/agents/mend/run.mjs",
    runner: "mend",
    llm: "No",
  },
  {
    id: "echo",
    name: "ECHO",
    role: "Execution history",
    does: "Records every pipeline run (tasks found, decision, files changed, checks, before/after, PR, reasons, cost) on the agent-data branch; this page reads it.",
    never: "Record anything a stage did not write. A run that stopped early is recorded as stopped.",
    file: "scripts/agents/echo.mjs",
    runner: "mend",
    llm: "No",
  },
];

/** How far each agent may act on its own. Read from its code and the workflow permissions; no agent can merge or deploy. */
export type AgentMode = "Orchestration" | "Monitoring" | "Recommendation" | "Repair proposal · approval required" | "Record keeping";

const ASTRA_JOB = "Runs in ASTRA's job: contents write (agent-data and agent/* branches only, enforced in code), issues write, pull requests write";
export const agentControl: Record<string, { mode: AgentMode; autonomy: string; permissions: string }> = {
  astra: { mode: "Orchestration", autonomy: "Starts and sequences the agents; cannot merge or deploy", permissions: ASTRA_JOB },
  scout: { mode: "Monitoring", autonomy: "Collects and checks items; publishes nothing itself", permissions: ASTRA_JOB },
  sync: { mode: "Monitoring", autonomy: "Reports repository evidence for review", permissions: ASTRA_JOB },
  sentinel: { mode: "Monitoring", autonomy: "Files an issue for a failure that reproduces twice", permissions: ASTRA_JOB },
  pulse: { mode: "Monitoring", autonomy: "Measures and compares; changes nothing", permissions: ASTRA_JOB },
  forge: { mode: "Recommendation", autonomy: "Opens pull requests that wait for the owner to merge", permissions: ASTRA_JOB },
  prism: { mode: "Recommendation", autonomy: "Writes implementation prompts as issues; work starts only after the owner approves", permissions: ASTRA_JOB },
  scribe: { mode: "Record keeping", autonomy: "Writes the run record this page reads", permissions: ASTRA_JOB },
  nova: { mode: "Monitoring", autonomy: "Measures motion and video quality; findings go to ATLAS and PRISM", permissions: ASTRA_JOB },
  atlas: { mode: "Recommendation", autonomy: "Prioritises findings and decides propose, verify, defer, escalate, report or skip; changes nothing", permissions: "contents read, pull requests read (MEND detect job)" },
  mend: { mode: "Repair proposal · approval required", autonomy: "Proposes a typed repair as a draft pull request only after an independent read-only verification; the owner reviews and merges", permissions: "Repair and verify jobs: read only. Propose job: contents write (agent/mend-* branches only), issues and pull requests write" },
  echo: { mode: "Record keeping", autonomy: "Records each pipeline run, including stopped ones", permissions: "contents write (agent-data branch only)" },
};
