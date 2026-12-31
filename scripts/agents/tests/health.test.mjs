// /agents "Agent health": recorded runs only, newest first, demonstrations and dry runs excluded.
import test from "node:test";
import assert from "node:assert/strict";
import { agentHealth } from "../../../lib/engineeringOps.mjs";

const now = new Date("2026-12-30T12:00:00Z");
const run = (startedAt, status, agents, extra = {}) => ({ startedAt, status, runUrl: `https://run/${startedAt}`, trigger: "schedule", agents, ...extra });
const a = (agent, status, extra = {}) => ({ agent, status, findings: [], ...extra });

test("latest result, last success and last failure come from the newest records", () => {
  const runs = [
    run("2026-12-25T17:00:00Z", "failure", [a("SENTINEL", "failure", { errors: ["e2e tests failed"] }), a("NOVA", "success", { findings: [{}, {}] })]),
    run("2026-12-29T17:00:00Z", "success", [a("SENTINEL", "success", { startedAt: "2026-12-29T17:00:00Z", finishedAt: "2026-12-29T17:00:30Z" }), a("NOVA", "success", { findings: [{}] }), a("PRISM", "skipped")]),
    run("2026-12-30T09:00:00Z", "success", [a("NOVA", "success", { findings: [{}, {}, {}] })], { dryRun: true }),
  ];
  const h = agentHealth(runs, [], {}, now);
  assert.equal(h.agents.SENTINEL.latest.status, "success");
  assert.equal(h.agents.SENTINEL.lastFail.at, "2026-12-25T17:00:00Z");
  assert.equal(h.agents.SENTINEL.lastFail.detail, "e2e tests failed");
  assert.equal(h.agents.SENTINEL.avgMs, 30_000);
  assert.equal(h.agents.PRISM, undefined, "skipped is not a run");
  assert.equal(h.openFindings, 1, "latest non-dry run only");
  assert.deepEqual(h.failed, []);
  assert.equal(h.lastSuccess.at, "2026-12-29T17:00:00Z");
  assert.deepEqual(h.d7, { executions: 2, failures: 1 });
});

test("MEND and ECHO health come from operational ledger entries; demonstrations and merged PRs are told apart", () => {
  const entries = [
    { id: "1", at: "2026-12-28T10:41:00Z", finishedAt: "2026-12-28T10:49:00Z", trigger: "schedule", outcome: "proposed", pr: "https://pr/40", errors: [], costUsd: 0 },
    { id: "2", at: "2026-12-29T10:41:00Z", trigger: "workflow_dispatch", kind: "demonstration", outcome: "proposed", pr: "https://pr/31", errors: [] },
    { id: "3", at: "2026-11-01T10:41:00Z", trigger: "schedule", outcome: "failed", errors: ["detect"], costUsd: 0 },
  ];
  const h = agentHealth([], entries, { "https://pr/40": "MERGED", "https://pr/31": "MERGED" }, now);
  assert.equal(h.agents.MEND.latest.at, "2026-12-28T10:41:00Z");
  assert.equal(h.agents.MEND.lastFail.at, "2026-11-01T10:41:00Z");
  assert.equal(h.agents.MEND.avgMs, 480_000);
  assert.equal(h.humanApproved, 1, "the merged demonstration PR is not a production approval");
  assert.deepEqual(h.d30, { executions: 1, failures: 0 });
  assert.equal(h.openFindings, null);
});

test("FORGE's old 'success' with a refused PR in the same record counts as a failure", () => {
  const runs = [run("2026-12-30T17:00:00Z", "success", [a("FORGE", "success")], { pr: { action: "blocked", reason: "GitHub POST /pulls → 403" } })];
  const h = agentHealth(runs, [], {}, now);
  assert.equal(h.agents.FORGE.latest.status, "failure");
  assert.match(h.agents.FORGE.lastFail.detail, /publication refused: GitHub POST \/pulls → 403/);
  assert.deepEqual(h.failed, ["FORGE"]);
});
