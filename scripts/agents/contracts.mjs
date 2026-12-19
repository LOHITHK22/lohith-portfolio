// Generates the external contract files from the code that enforces them, so they cannot drift:
//   agents/contracts/task.v1.schema.json  (JSON Schema of portfolio.task/v1)
//   agents/contracts/capabilities.json    (levels, limits, stages, repairs, interfaces)
// node scripts/agents/contracts.mjs          write the files
// The unit test (tests/autonomy.test.mjs) fails if the committed files differ from build().
import fs from "node:fs";
import { STAGES, DISPOSITIONS, TASK_SCHEMA } from "./tasks.mjs";
import { REPAIRS } from "./mend/core.mjs";
import { LEVELS, DEFAULT_LIMITS, MAX_AUTONOMOUS_LEVEL } from "./policy.mjs";
import { REQUIRED_CHECKS } from "./verifier.mjs";

const DATA = "https://raw.githubusercontent.com/LOHITHK22/lohith-portfolio/agent-data";

export function build() {
  const str = { type: "string" };
  const schema = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://github.com/LOHITHK22/lohith-portfolio/blob/main/agents/contracts/task.v1.schema.json",
    title: TASK_SCHEMA,
    description: "Typed engineering task. scripts/agents/tasks.mjs validateTask() is the reference validator.",
    type: "object",
    required: ["schema", "id", "parentExecutionId", "source", "detector", "createdAt", "repository", "commit", "category", "severity", "priority", "evidence", "expected", "actual", "risk", "allowedPaths", "acceptance", "retries", "cost", "disposition", "stages"],
    properties: {
      schema: { const: TASK_SCHEMA },
      id: { type: "string", pattern: "^T-" },
      defect: str, parentExecutionId: str, source: str, detector: str,
      createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" },
      repository: str, commit: { type: "string", pattern: "^[0-9a-f]{7,40}$" }, category: str,
      severity: { enum: ["critical", "high", "medium", "low", "info"] },
      priority: { enum: ["P0", "P1", "P2", "P3", "P4"] },
      verified: { type: "boolean" },
      evidence: { type: "array", items: { type: "object", required: ["detector", "page", "where", "value"], properties: { detector: str, page: str, where: str, value: str, expected: str } } },
      expected: str, actual: str,
      proposedChange: { type: ["object", "null"], properties: { repair: { enum: REPAIRS.map((r) => r.id) }, summary: str } },
      risk: str,
      allowedPaths: { type: "array", items: str },
      acceptance: { type: "array", items: str },
      verification: { type: ["object", "null"] },
      retries: { type: "integer", minimum: 0 },
      cost: { type: "object", required: ["estimatedUsd", "actualUsd"], properties: { estimatedUsd: { const: 0 }, actualUsd: { const: 0 } } },
      disposition: { enum: DISPOSITIONS },
      stages: { type: "array", items: { type: "object", required: ["stage", "status", "at"], properties: { stage: { enum: Object.keys(STAGES) }, status: str, at: str, executionId: str } } },
    },
  };
  const capabilities = {
    schema: "portfolio.capabilities/v1",
    system: "lohith-portfolio engineering loop",
    independentOfJarvis: true,
    levels: LEVELS.map((name, level) => ({ level, name, autonomous: level <= MAX_AUTONOMOUS_LEVEL })),
    limits: DEFAULT_LIMITS,
    stages: STAGES,
    requiredVerificationChecks: REQUIRED_CHECKS,
    repairs: REPAIRS.map((r) => ({ id: r.id, detector: r.detector, risk: r.risk, allowedFiles: String(r.allowedFiles), maxChangedLines: r.maxChangedLines, summary: r.summary })),
    interfaces: {
      statusRead: { status: "available", auth: "none (public data branch)", urls: [`${DATA}/activity.json`, `${DATA}/improvements/history.json`, `${DATA}/improvements/tasks.json`] },
      capabilityDiscovery: { status: "available", url: "https://github.com/LOHITHK22/lohith-portfolio/blob/main/agents/contracts/capabilities.json" },
      taskSubmission: { status: "designed, not implemented", transport: "repository_dispatch event portfolio.task.v1 (or workflow_dispatch of mend.yml with a task input)", auth: "GitHub App installation token for this repository, actions:write only", rules: ["validated against task.v1.schema.json and validateTask()", "may only name an existing typed repair", "the defect is re-detected before any repair; unverifiable tasks are rejected", "duplicates are matched by task id (same defect instances -> same id)"] },
      approval: { status: "available", how: "human review of the draft pull request; merge and deploy are never automated" },
      evaluation: { status: "available", how: "scripts/agents/verifier.mjs in a separate job; the submitter cannot change its rules" },
      budget: { status: "available", how: "maxUsdPerRun is 0 and cannot be raised by configuration" },
      cancellation: { status: "available", how: "repository variable AUTONOMY_EMERGENCY_STOP=true or agents/config.json autonomy.emergencyStop=true; re-checked before publication" },
      evidence: { status: "available", how: "GitHub Actions artifacts mend-1-detect … mend-6-record, ECHO ledger and task store on agent-data" },
    },
    costs: { modelCallsUsdPerRun: 0, paidApis: false },
  };
  return { schema, capabilities };
}

const json = (v) => JSON.stringify(v, null, 2) + "\n";
export const FILES = { "agents/contracts/task.v1.schema.json": (b) => json(b.schema), "agents/contracts/capabilities.json": (b) => json(b.capabilities) };

if (process.argv[1]?.endsWith("contracts.mjs")) {
  const b = build();
  fs.mkdirSync("agents/contracts", { recursive: true });
  for (const [f, render] of Object.entries(FILES)) fs.writeFileSync(f, render(b));
  console.log(Object.keys(FILES).join("\n"));
}
