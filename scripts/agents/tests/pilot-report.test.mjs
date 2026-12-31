// Pilot reporting: completed days only, recorded data only, demonstrations excluded, final report only after 7 days.
import test from "node:test";
import assert from "node:assert/strict";
import { completedPeriods, expiredControl, buildDay, finalReport, dayMarkdown, PILOT_DAYS } from "../pilot-report.mjs";
import { readStop } from "../mend/publish.mjs";

const run = (at, agents, extra = {}) => ({ startedAt: at, finishedAt: new Date(Date.parse(at) + 90_000).toISOString(), runUrl: `https://run/${at}`, agents, ...extra });
const entry = (at, extra = {}) => ({ id: `gh-${at}`, at, finishedAt: new Date(Date.parse(at) + 480_000).toISOString(), trigger: "schedule", runUrl: `https://mend/${at}`, discovered: [], costUsd: 0, errors: [], ...extra });

const P = (day, from) => ({ day, from, to: new Date(Date.parse(from) + 86_400_000).toISOString() });

test("only complete 24-hour periods from the exact start are summarised, never more than seven", () => {
  assert.deepEqual(completedPeriods("2026-12-31T15:00:00Z", "2027-01-02T08:00:00Z"), [P(1, "2026-12-31T15:00:00.000Z")]);
  assert.deepEqual(completedPeriods("2026-12-31T15:00:00Z", "2027-01-01T14:59:59Z"), [], "23h59m is not a day");
  assert.equal(completedPeriods("2026-12-31T15:00:00Z", "2027-01-07T14:59:59Z").length, 6, "167h59m: six periods");
  const all = completedPeriods("2026-12-31T15:00:00Z", "2027-03-01T00:00:00Z");
  assert.equal(all.length, PILOT_DAYS);
  assert.equal(all.at(-1).to, "2027-01-07T15:00:00.000Z", "the seventh ends exactly 168 hours after the start");
});

test("pilot expiry: publication stops at 168 hours, whenever the check runs, and only the owner restarts it", () => {
  const live = { emergencyStop: false, pilotStartedAt: "2026-12-31T15:00:00Z", pilotEndsAt: "2027-01-07T15:00:00Z" };
  const at = (iso) => readStop({ control: () => live, now: Date.parse(iso) });
  assert.equal(at("2027-01-07T14:59:59Z").stopped, false, "inside the window");
  assert.equal(at("2027-01-07T15:00:00Z").stopped, true, "at exactly 168 hours");
  // A workflow GitHub delayed by 10 hours, or a manual rerun a week later: the clock at the checkpoint decides.
  assert.match(at("2027-01-08T01:00:00Z").reason, /pilot ended 2027-01-07T15:00:00Z/);
  assert.equal(at("2027-01-14T15:00:00Z").stopped, true);
  assert.equal(readStop({ control: () => ({ ...live, pilotEndsAt: "soon" }), now: 0 }).stopped, true, "unreadable end: fail closed");
  assert.equal(readStop({ control: () => ({ emergencyStop: false }), now: Date.parse("2030-01-01") }).stopped, false, "after the owner approves continuing (no window)");
  // The daily report also turns the stop itself on, so older code (a rerun of a pre-pilot run) is refused too.
  assert.equal(expiredControl(live, "2027-01-07T14:59:00Z"), null);
  const stopped = expiredControl(live, "2027-01-07T20:00:00Z");
  assert.equal(stopped.emergencyStop, true);
  assert.equal(stopped.pilotEndsAt, live.pilotEndsAt);
  assert.match(stopped.reason, /owner approves continuing/);
  assert.equal(expiredControl(stopped, "2027-01-08T00:00:00Z"), null, "already stopped: nothing rewritten");
  assert.equal(expiredControl({ emergencyStop: false }, "2030-01-01T00:00:00Z"), null);
});

test("missed scheduled runs are reported per period, skipped runs separately from runs GitHub never started", () => {
  const p = P(2, "2027-01-01T15:00:00.000Z");
  const wf = (path, created_at, conclusion = "success") => ({ event: "schedule", path, created_at, conclusion, status: "completed", run_started_at: created_at, updated_at: created_at });
  const s = buildDay(p, { actionsRuns: [
    wf(".github/workflows/portfolio-agents.yml", "2027-01-02T01:10:00Z"),
    wf(".github/workflows/mend.yml", "2027-01-01T10:41:00Z"), // before the period: belongs to day 1
  ] });
  assert.deepEqual(s.scheduledRuns["monitoring (Portfolio agents)"], { started: 1, skipped: 0 });
  assert.deepEqual(s.missedScheduledRuns, ["repairs (MEND): GitHub started no scheduled run in this period"]);
  const off = buildDay(p, { actionsRuns: [wf(".github/workflows/portfolio-agents.yml", "2027-01-02T01:10:00Z"), wf(".github/workflows/mend.yml", "2027-01-02T10:41:00Z", "skipped")] });
  assert.deepEqual(off.missedScheduledRuns, ["repairs (MEND): skipped (its schedule switch was off)"]);
  assert.match(dayMarkdown(off), /Missed scheduled runs: repairs \(MEND\): skipped/);
});

test("a day's summary counts what was recorded, and leaves demonstrations and dry runs out", () => {
  const day = P(4, "2027-01-04T00:00:00.000Z");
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
  const s = buildDay(P(6, "2027-01-06T00:00:00.000Z"), { runs: [run("2027-01-06T17:00:00Z", [{ agent: "SENTINEL", status: "success", findings: [] }])], entries: [], actionsRuns: [] });
  assert.equal(s.defectsDetected, 0);
  assert.equal(s.repairsAttempted, 0);
  assert.deepEqual(s.failedOperations, []);
});

test("the final report needs seven real daily summaries", () => {
  const days = completedPeriods("2027-01-01T09:00:00Z", "2027-02-01T00:00:00Z").map((p) => buildDay(p, {}));
  assert.equal(finalReport({ startedAt: "2027-01-01T09:00:00Z" }, days.slice(0, 6)), null);
  assert.match(finalReport({ startedAt: "2027-01-01T09:00:00Z" }, days), /^# Seven-day autonomous maintenance pilot: 2027-01-01T09:00:00.000Z to 2027-01-08T09:00:00.000Z/);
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
