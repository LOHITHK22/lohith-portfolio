// Pilot reporting: completed days only, recorded data only, demonstrations excluded, final report only after 7 days.
import test from "node:test";
import assert from "node:assert/strict";
import { completedDays, buildDay, finalReport, dayMarkdown, PILOT_DAYS } from "../pilot-report.mjs";

const run = (at, agents, extra = {}) => ({ startedAt: at, finishedAt: new Date(Date.parse(at) + 90_000).toISOString(), runUrl: `https://run/${at}`, agents, ...extra });
const entry = (at, extra = {}) => ({ id: `gh-${at}`, at, finishedAt: new Date(Date.parse(at) + 480_000).toISOString(), trigger: "schedule", runUrl: `https://mend/${at}`, discovered: [], costUsd: 0, errors: [], ...extra });

test("only completed UTC days since the start are summarised", () => {
  assert.deepEqual(completedDays("2026-12-31T15:00:00Z", "2027-01-02T08:00:00Z"), ["2026-12-31", "2027-01-01"]);
  assert.deepEqual(completedDays("2026-12-31T15:00:00Z", "2026-12-31T23:59:00Z"), []);
});

test("a day's summary counts what was recorded, and leaves demonstrations and dry runs out", () => {
  const day = "2027-01-04";
  const runs = [
    run("2027-01-04T17:00:00Z", [
      { agent: "SENTINEL", status: "success", findings: [{ title: "a" }] },
      { agent: "NOVA", status: "success", findings: [{ title: "b" }, { title: "c" }] },
      { agent: "PRISM", status: "skipped", findings: [{ title: "ignored" }] },
      { agent: "SYNC", status: "failure", findings: [], errors: ["GitHub 502"] },
      { agent: "ATLAS", status: "success", findings: [{ title: "routing line, not a defect" }], tasks: [{ decision: { action: "report" } }, { decision: { action: "escalate" } }] },
    ], { pr: { action: "created", url: "https://pr/50" } }),
    run("2027-01-04T18:00:00Z", [{ agent: "NOVA", status: "success", findings: [{ title: "dry" }] }], { dryRun: true }),
    run("2027-01-05T17:00:00Z", [{ agent: "NOVA", status: "success", findings: [{ title: "next day" }] }]),
  ];
  const entries = [
    entry("2027-01-04T10:41:00Z", { discovered: [{ action: "propose", findings: 3 }, { action: "verify-only", findings: 1 }], implementation: { files: ["lib/site.ts"] }, verifier: { pass: true }, pr: "https://pr/51" }),
    entry("2027-01-04T11:00:00Z", { kind: "demonstration", implementation: {}, verifier: { pass: true }, pr: "https://pr/31" }),
  ];
  const actionsRuns = [
    { status: "completed", run_started_at: "2027-01-04T17:00:00Z", updated_at: "2027-01-04T17:20:00Z" },
    { status: "in_progress", run_started_at: "2027-01-04T18:00:00Z", updated_at: "2027-01-04T18:05:00Z" },
  ];
  const s = buildDay(day, { runs, entries, actionsRuns });
  assert.equal(s.defectsDetected, 3 + 4, "SENTINEL 1 + NOVA 2 + MEND's 4 findings; skipped, dry-run and ATLAS lines excluded");
  assert.equal(s.defectsPrioritized, 4);
  assert.equal(s.escalated, 1);
  assert.equal(s.duplicatesPrevented, 1);
  assert.equal(s.repairsAttempted, 1, "the demonstration is not counted");
  assert.equal(s.repairsVerified, 1);
  assert.deepEqual(s.draftPrsOpened, ["https://pr/51", "https://pr/50"]);
  assert.deepEqual(s.failedOperations.map((f) => f.agent), ["SYNC"]);
  assert.equal(s.agentsExecuted.SYNC.failures, 1);
  assert.equal(s.agentsExecuted.MEND.runs, 1);
  assert.equal(s.actions.workflowRuns, 1, "runs still in progress are not counted");
  assert.equal(s.actions.wallClockMinutes, 20);
  assert.equal(s.executionMinutes, 1.5 + 8);
  assert.equal(s.modelCostUsd, 0);
  assert.match(s.falsePositives, /human verdict/);
  assert.match(dayMarkdown(s), /Repairs attempted: 1 · independently verified: 1 · draft PRs opened: 2/);
});

test("a healthy day with nothing to repair is a valid summary", () => {
  const s = buildDay("2027-01-06", { runs: [run("2027-01-06T17:00:00Z", [{ agent: "SENTINEL", status: "success", findings: [] }])], entries: [], actionsRuns: [] });
  assert.equal(s.defectsDetected, 0);
  assert.equal(s.repairsAttempted, 0);
  assert.deepEqual(s.failedOperations, []);
});

test("the final report needs seven real daily summaries", () => {
  const days = Array.from({ length: PILOT_DAYS }, (_, i) => buildDay(`2027-01-0${i + 1}`, {}));
  assert.equal(finalReport({ startedAt: "2027-01-01T00:00:00Z" }, days.slice(0, 6)), null);
  assert.match(finalReport({ startedAt: "2027-01-01T00:00:00Z" }, days), /^# Seven-day autonomous maintenance pilot: 2027-01-01 to 2027-01-07/);
});

test("pilot-report job: agent-data writes and Actions reads only, after FORGE's record, main only", async () => {
  const { default: yaml } = await import("js-yaml");
  const fs = await import("node:fs");
  const wf = yaml.load(fs.readFileSync(new URL("../../../.github/workflows/portfolio-agents.yml", import.meta.url), "utf8"));
  const j = wf.jobs["pilot-report"];
  assert.deepEqual(j.permissions, { contents: "write", actions: "read" });
  assert.deepEqual(j.needs, ["agents", "forge-record"]);
  assert.match(j.if, /always\(\)/);
  assert.match(j.if, /refs\/heads\/main/);
  assert.doesNotMatch(JSON.stringify(j), /MEND_APP|create-github-app-token|--force/);
  assert.match(j.steps.at(-1).run, /HEAD:refs\/heads\/agent-data/);
});
