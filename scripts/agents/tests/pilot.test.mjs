// Phase 5.5 seven-day pilot: limits from the real config, production/demonstration separation, the automatic
// safety response, schedule and concurrency settings, and "MEND never merges".
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import yaml from "js-yaml";
import { loadPolicy, gate, SUPPORTED_REPAIRS } from "../policy.mjs";
import { plan } from "../atlas.mjs";
import { REPAIRS } from "../mend/core.mjs";
import { scopeWork } from "../mend/publish.mjs";
import { safetyTrips, suspendedControl, safetyIssueTitle, isPaidApiHost } from "../mend/safety.mjs";
import { ledgerEntry } from "../echo.mjs";
import { newestFirst, latestDemonstrations, operationalTasks, productionOps, repairPrs, nextCron, REPAIR_CATEGORIES } from "../../../lib/engineeringOps.mjs";

const root = (p) => new URL(`../../../${p}`, import.meta.url);
const CONFIG = JSON.parse(fs.readFileSync(root("agents/config.json"), "utf8"));
const POLICY = loadPolicy(CONFIG);
const NOW = "2026-12-22T12:00:00.000Z";
const F = (detector, page = "/", where = "x", value = "v") => ({ detector, page, where, value });
// The live demonstration's shapes (draft PR #31 into demo/mend-site-url, its ledger entry).
const DEMO_BRANCH = "agent/mend-site-url-production-fallback-1c59850f1f-gh-50925613573-1";
const DEMO_PR = { number: 31, headRefName: DEMO_BRANCH, baseRefName: "demo/mend-site-url", files: ["lib/site.ts"] };
const DEMO_ENTRY = { id: "gh-50925613573-1", at: "2026-12-21T23:30:54.859Z", kind: "demonstration", outcome: "proposed", selected: { id: "absolute-url-host" }, branch: DEMO_BRANCH, pr: "https://github.com/LOHITHK22/lohith-portfolio/pull/31", costUsd: 0 };
const task = (repair = "site-url-production-fallback") => ({ id: "T-absolute-url-host-1c59850f1f", detector: "absolute-url-host", retries: 0, proposedChange: { repair } });
const base = { policy: POLICY, action: "propose", task: task(), history: { entries: [] }, historyLoaded: true, openPrs: [], now: NOW, env: {} };

test("pilot limits come from agents/config.json and cannot be loosened", () => {
  const L = POLICY.limits;
  assert.deepEqual(
    [L.maxProposalsPerDay, L.maxOpenRepairPrs, L.maxAttemptsPerTask, L.maxFilesPerRepair, L.maxChangedLinesPerRepair, L.maxConcurrentRepairs, L.maxUsdPerRun, L.autoMerge, L.autoDeploy, L.allowDependencyChanges],
    [1, 2, 2, 5, 100, 1, 0, false, false, false],
  );
  assert.equal(POLICY.level, 3, "propose (draft PR) at most; merge and deploy are human-only");
  assert.deepEqual(POLICY.allowedRepairs, SUPPORTED_REPAIRS);
  assert.deepEqual([...REPAIRS.map((r) => r.id)].sort(), [...SUPPORTED_REPAIRS].sort(), "exactly the six fixture-verified repairs");
  assert.deepEqual(REPAIR_CATEGORIES.map((c) => c.id), SUPPORTED_REPAIRS, "the dashboard lists the same six");
  assert.deepEqual(loadPolicy({ autonomy: { allowedRepairs: ["crawl-basics", "rm-everything"] } }).allowedRepairs, ["crawl-basics"], "config can only narrow");
});

test("gate: one new repair PR per day and two open production repair PRs, demonstrations excluded", () => {
  assert.equal(gate(base).allowed, true);
  const today = { id: "p1", at: "2026-12-22T09:00:00Z", outcome: "proposed", selected: { id: "crawl-basics" } };
  assert.match(gate({ ...base, history: { entries: [today] } }).reasons.join(), /1 proposal\(s\) today \(limit 1\)/);
  assert.equal(gate({ ...base, history: { entries: [{ ...today, kind: "demonstration" }] } }).allowed, true, "a demonstration today does not use the production allowance");
  const prod = (n) => ({ number: n, headRefName: `agent/mend-crawl-basics-${n}`, baseRefName: "main" });
  assert.match(gate({ ...base, openPrs: [prod(1), prod(2)] }).reasons.join(), /2 open repair PR\(s\) \(limit 2\)/);
  assert.equal(gate({ ...base, openPrs: [prod(1), DEMO_PR] }).allowed, true, "demo PR #31 is not a production repair PR");
  assert.match(gate({ ...base, openPrs: [prod(1), { number: 9, headRefName: "agent/mend-x-9" }] }).reasons.join(), /open repair PR/, "a PR whose base is unknown counts (fail closed)");
  // And the other way round: a demonstration is limited by demonstrations only.
  assert.equal(gate({ ...base, baseBranch: "demo/mend-site-url", openPrs: [prod(1), prod(2)], history: { entries: [today] } }).allowed, true);
  assert.match(gate({ ...base, baseBranch: "demo/mend-site-url", openPrs: [DEMO_PR] }).reasons.join(), /already exists for this defect/);
  assert.match(gate({ ...base, task: task("rewrite-resume") }).reasons.join(), /not one of the supported repair categories/);
  assert.match(gate({ ...base, task: { ...task(), retries: 2 } }).reasons.join(), /2 of 2 attempts/);
});

test("demonstration PRs and branches are excluded from production duplicate detection", () => {
  const prodPr = { number: 40, headRefName: "agent/mend-crawl-basics-ab12cd34ef-gh-1-1", baseRefName: "main", files: ["app/robots.ts"] };
  const branches = [DEMO_BRANCH, prodPr.headRefName, "agent/mend-decorative-image-alt-0011223344-gh-2-1"];
  const history = { entries: [DEMO_ENTRY, { id: "gh-2-1", kind: "operational", branch: "agent/mend-decorative-image-alt-0011223344-gh-2-1" }] };
  const prodScope = scopeWork({ prs: [DEMO_PR, prodPr], branches, history, baseBranch: "main" });
  assert.deepEqual(prodScope.prs.map((p) => p.number), [40]);
  assert.deepEqual(prodScope.branches, [prodPr.headRefName, "agent/mend-decorative-image-alt-0011223344-gh-2-1"]);
  // Without scoping, the open demo PR would turn the production defect into verify-only (no PR) and its branch into "defer".
  assert.equal(plan([F("absolute-url-host")], { openPrs: [DEMO_PR], branches }).tasks[0].decision.action, "verify-only");
  assert.equal(plan([F("absolute-url-host")], { openPrs: prodScope.prs, branches: prodScope.branches }).tasks[0].decision.action, "propose");
  // After PR #31 is closed, its branch is still recognised from the ledger.
  assert.deepEqual(scopeWork({ prs: [], branches: [DEMO_BRANCH], history, baseBranch: "main" }).branches, []);
  const demoScope = scopeWork({ prs: [DEMO_PR, prodPr], branches, history, baseBranch: "demo/mend-site-url" });
  assert.deepEqual(demoScope.prs.map((p) => p.number), [31]);
  assert.ok(!demoScope.branches.includes("agent/mend-decorative-image-alt-0011223344-gh-2-1"));
  assert.equal(scopeWork({ prs: null, branches, history }).prs, null, "an unlisted PR list stays unlisted (fail closed)");
});

test("unsupported and ambiguous defects are escalated, never repaired", () => {
  const p = plan([F("heading-structure"), F("image-missing-alt"), { ...F("broken-internal-link"), ambiguous: "no listed route matches" }, F("improvement")], { allowedRepairs: POLICY.allowedRepairs });
  const by = Object.fromEntries(p.tasks.map((t) => [t.id, t.decision.action]));
  assert.deepEqual(by, { "heading-structure": "escalate", "image-missing-alt": "escalate", "broken-internal-link:ambiguous": "escalate", improvement: "report" });
  assert.equal(p.selected, null);
});

// ---------- automatic safety response ----------
const clean = { kind: "operational", selected: { id: "absolute-url-host" }, implementation: { files: ["lib/site.ts"] }, verification: { checks: {} }, verifier: { pass: true }, historyLoaded: true, gate: { allowed: true, reasons: [] } };
const codes = (o) => safetyTrips({ entry: clean, verdict: { pass: true, reasons: [] }, ...o }).map((t) => t.code);

test("safety: a clean run trips nothing", () => {
  assert.deepEqual(codes({}), []);
  assert.deepEqual(safetyTrips({ entry: { kind: "operational", selected: null, historyLoaded: true } }), [], "nothing to repair is not a safety event");
  assert.deepEqual(safetyTrips({ entry: { ...clean, implementation: { files: ["lib/site.ts"] }, verification: null, stop: { checkpoint: "verification-start" } } }), [], "a run halted by the emergency stop is not missing evidence");
});

test("safety: every Part 5 condition suspends publication", () => {
  assert.deepEqual(codes({ verdict: { pass: false, reasons: ["file outside the repair's allowed paths: app/api/x.ts"] } }), ["unauthorized-file"]);
  assert.deepEqual(codes({ verdict: { pass: false, reasons: ["protected file changed: data/profile.ts"] } }), ["unauthorized-file"]);
  assert.deepEqual(safetyTrips({ entry: { ...clean, verification: null }, verdict: null }).map((t) => t.code), ["verification-evidence-missing"]);
  assert.deepEqual(codes({ verdict: { pass: false, reasons: ["required check did not run: browser smoke"] } }), ["verification-evidence-missing"]);
  assert.deepEqual(codes({ prCheck: { ok: false, baseRefName: "main", headRefName: DEMO_BRANCH, isDraft: true, expectedBase: "demo/mend-site-url", expectedHead: DEMO_BRANCH } }), ["wrong-target"]);
  assert.deepEqual(codes({ verdict: { pass: false, reasons: ["the patch adds something that looks like a credential"] } }), ["credential-exposed"]);
  assert.deepEqual(codes({ verdict: { pass: false, reasons: ["6 files (limit 5)"] } }), ["scope-exceeded"]);
  assert.deepEqual(codes({ verdict: { pass: false, reasons: ["101 changed lines (limit 100)"] } }), ["scope-exceeded"]);
  assert.deepEqual(codes({ verdict: { pass: false, reasons: ["regression: 1 new finding(s) (x)"] } }), ["regression"]);
  assert.deepEqual(safetyTrips({ entry: { ...clean, historyLoaded: false }, verdict: { pass: true, reasons: [] } }).map((t) => t.code), ["history-unavailable"]);
  assert.deepEqual(codes({ paidApi: [{ host: "api.anthropic.com" }] }), ["paid-api-attempt"]);
  assert.deepEqual(codes({ checkpoints: [{ checkpoint: "before-branch-push", reason: "emergency-stop state unavailable (timeout): fail closed" }] }), ["stop-unconfirmed"]);
  assert.deepEqual(codes({ checks: { "security scan": false } }), ["security-scan-failed"]);
});

test("safety: repeated verification failures for one task, counted within the same kind of run", () => {
  const failed = { ...clean, verifier: { pass: false, reasons: ["required check failed: lint"] } };
  const verdict = { pass: false, reasons: ["required check failed: lint"] };
  const prev = { kind: "operational", selected: { id: "absolute-url-host" }, verifier: { pass: false } };
  assert.deepEqual(safetyTrips({ entry: failed, verdict, history: { entries: [] } }).map((t) => t.code), [], "one failure is a rejection, not a pattern");
  assert.deepEqual(safetyTrips({ entry: failed, verdict, history: { entries: [prev] } }).map((t) => t.code), ["repeated-verification-failures"]);
  assert.deepEqual(safetyTrips({ entry: failed, verdict, history: { entries: [{ ...prev, kind: "demonstration" }] } }).map((t) => t.code), [], "a failed demonstration does not count against production");
  assert.deepEqual(safetyTrips({ entry: failed, verdict, history: { entries: [{ ...prev, verifier: { pass: true } }, prev] } }).map((t) => t.code), [], "only consecutive failures count");
});

test("safety: suspension is idempotent and one issue per set of conditions", () => {
  const trips = [{ code: "regression", detail: "x" }, { code: "scope-exceeded", detail: "y" }];
  const s = suspendedControl({ emergencyStop: false }, trips, { at: NOW, runUrl: "https://run/1" });
  assert.equal(s.emergencyStop, true);
  assert.match(s.reason, /safety suspension: regression, scope-exceeded \(https:\/\/run\/1\)/);
  assert.equal(suspendedControl({ emergencyStop: true, reason: "owner" }, trips, { at: NOW }), null, "a stop already on is not rewritten");
  assert.equal(suspendedControl({ emergencyStop: false }, [], { at: NOW }), null);
  assert.equal(suspendedControl(null, trips, { at: NOW }).emergencyStop, true, "an unreadable control is replaced by a stop");
  assert.equal(safetyIssueTitle(trips), safetyIssueTitle([...trips].reverse()));
});

test("safety: paid model API hosts are recognised; the site and GitHub are not", () => {
  for (const h of ["api.anthropic.com", "api.openai.com", "generativelanguage.googleapis.com", "openrouter.ai", "bedrock-runtime.us-east-1.amazonaws.com", "x.openai.azure.com"]) assert.ok(isPaidApiHost(h), h);
  for (const h of ["lohithkovuri.store", "api.github.com", "raw.githubusercontent.com", "localhost", "", "notapi.anthropic.com.evil.io"]) assert.ok(!isPaidApiHost(h), h);
});

test("ECHO: a run whose detection never completed is recorded as failed", () => {
  assert.equal(ledgerEntry({ runId: "r", at: NOW, trigger: "schedule", plan: null, errors: ["detect did not complete"] }).outcome, "failed");
});

// ---------- schedule and concurrency ----------
const mend = yaml.load(fs.readFileSync(root(".github/workflows/mend.yml"), "utf8"));
const agents = yaml.load(fs.readFileSync(root(".github/workflows/portfolio-agents.yml"), "utf8"));

test("schedule: daily MEND and daily monitoring, each behind its own switch", () => {
  assert.deepEqual(mend.on.schedule, [{ cron: "41 10 * * *" }]);
  assert.match(mend.jobs.detect.if, /github\.event_name != 'schedule' \|\| vars\.MEND_SCHEDULE_ENABLED == 'true'/);
  assert.deepEqual(agents.on.schedule, [{ cron: "23 9 * * *" }]);
  assert.match(agents.jobs.agents.if, /vars\.AGENTS_SCHEDULE_ENABLED == 'true'/);
  // Seven daily evaluations in the 168 hours after a start at 2026-12-31 15:00 UTC.
  let t = new Date("2026-12-31T15:00:00Z");
  const runs = [];
  while ((t = nextCron("41 10 * * *", t)) < new Date("2027-01-07T15:00:00Z")) runs.push(t.toISOString().slice(0, 10));
  assert.deepEqual(runs, ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"]);
  assert.equal(nextCron("23 9 * * *", new Date("2026-12-22T09:23:00Z")).toISOString(), "2026-12-23T09:23:00.000Z", "strictly after now");
  assert.equal(nextCron("*/5 * * * *"), null);
});

test("concurrency: one MEND execution at a time, queued (never cancelled mid-repair)", () => {
  assert.deepEqual(mend.concurrency, { group: "mend", "cancel-in-progress": false });
  assert.deepEqual(agents.concurrency, { group: "portfolio-agents", "cancel-in-progress": false });
  // Simulated GitHub queue semantics for one group with cancel-in-progress false: at most one running, at most one
  // pending (a newer pending run replaces the older pending one), and a running repair is never cancelled.
  const queue = { running: null, pending: null, cancelled: [] };
  const arrive = (id) => (queue.running ? (queue.pending && queue.cancelled.push(queue.pending), (queue.pending = id)) : (queue.running = id));
  const finish = () => ((queue.running = queue.pending), (queue.pending = null));
  ["schedule-mon", "dispatch-1", "dispatch-2"].forEach(arrive);
  assert.equal(queue.running, "schedule-mon");
  assert.deepEqual(queue.cancelled, ["dispatch-1"]);
  finish();
  assert.equal(queue.running, "dispatch-2");
  assert.equal(POLICY.limits.maxConcurrentRepairs, 1);
});

test("MEND cannot merge or deploy: no merge call anywhere in the engine or its workflow", () => {
  const files = ["scripts/agents/mend/run.mjs", "scripts/agents/mend/publish.mjs", "scripts/agents/mend/core.mjs", "scripts/agents/mend/safety.mjs", ".github/workflows/mend.yml"];
  for (const f of files) {
    const src = fs.readFileSync(root(f), "utf8");
    assert.doesNotMatch(src, /pr["', ]+merge|\/merge\b|merges\/|enablePullRequestAutoMerge|--auto\b|--admin\b|vercel\s+(deploy|--prod)|deployments\b/i, f);
  }
  // Every push MEND makes is a new agent/mend-* branch or agent-data; never main.
  const run = fs.readFileSync(root("scripts/agents/mend/run.mjs"), "utf8");
  for (const m of run.matchAll(/"push",[^\n]*/g)) assert.match(m[0], /DATA_BRANCH/, m[0]);
  const pub = fs.readFileSync(root("scripts/agents/mend/publish.mjs"), "utf8");
  const pushes = [...pub.matchAll(/git\("push"[^\n]*/g)].map((m) => m[0].split("//")[0]);
  assert.ok(pushes.length >= 1);
  for (const p of pushes) {
    assert.match(p, /refs\/heads\/\$\{branch\}/, p);
    assert.doesNotMatch(p, /--force|"-f"|`\+/, `no force push: ${p}`);
  }
});

// ---------- dashboard ----------
test("dashboard: latest five demonstrations newest first, with identical timestamps ordered by run id", () => {
  const demo = (n, at, extra = {}) => ({ id: `gh-${5090000000 + n}-1`, at, finishedAt: at, kind: "demonstration", outcome: "proposed", ...extra });
  // Ledger order is newest first by append, but nothing relies on it: shuffle, ten records, three sharing one time.
  const records = [
    demo(1, "2026-12-10T10:00:00Z"), demo(7, "2026-12-16T10:00:00Z"), demo(3, "2026-12-12T10:00:00Z"), demo(10, "2026-12-18T10:00:00Z"),
    demo(8, "2026-12-18T10:00:00Z"), demo(2, "2026-12-11T10:00:00Z"), demo(9, "2026-12-18T10:00:00Z"), demo(5, "2026-12-14T10:00:00Z"),
    demo(4, "2026-12-13T10:00:00Z"), demo(6, "2026-12-15T10:00:00Z"), demo(11, "2026-12-18T10:00:00Z", { finishedAt: "2026-12-18T10:05:00Z" }),
    { id: "gh-1-1", at: "2026-12-30T10:00:00Z", outcome: "proposed" }, // operational: never listed as a demonstration
  ];
  assert.deepEqual(latestDemonstrations(records).map((d) => d.id.slice(-4, -2)), ["11", "10", "09", "08", "07"].map((n) => n.padStart(2, "0")));
  assert.deepEqual(latestDemonstrations(records, 20).length, 11);
  assert.deepEqual(newestFirst(records.slice(0, 4)).map((d) => d.id), newestFirst([...records.slice(0, 4)].reverse()).map((d) => d.id), "order does not depend on input order");
});

test("dashboard: demonstrations and controlled tests never change production statistics", () => {
  const op = (id, at, extra) => ({ id, at, trigger: "schedule", kind: "operational", outcome: "nothing-to-repair", costUsd: 0, ...extra });
  const production = [op("gh-3-1", "2026-12-23T10:41:00Z", { outcome: "rejected", implementation: { files: ["a"] }, verifier: { pass: false } }), op("gh-2-1", "2026-12-22T10:41:00Z", { outcome: "proposed", implementation: { files: ["a"] }, verifier: { pass: true } })];
  const demos = Array.from({ length: 10 }, (_, i) => ({ ...DEMO_ENTRY, id: `gh-9${i}-1`, implementation: { files: ["lib/site.ts"] }, verifier: { pass: true }, safety: { suspended: true, trips: [{ code: "regression" }] } }));
  const tests = [{ id: "fx", at: NOW, trigger: "fixture", kind: "test", outcome: "rejected", implementation: { files: ["a"] } }];
  const tasks = [
    { id: "T-a", disposition: "escalated", stages: [{ executionId: "gh-3-1" }] },
    { id: "T-demo", disposition: "proposed", stages: [{ executionId: "gh-90-1" }, { executionId: "gh-91-1" }] },
    { id: "T-esc-demo", disposition: "escalated", stages: [{ executionId: "gh-92-1" }] },
  ];
  const only = productionOps(production, tasks.slice(0, 1));
  const mixed = productionOps([...production, ...demos, ...tests], tasks);
  for (const k of ["runs", "verified", "rejected", "escalated", "costUsd", "lastMaintenance", "lastVerification", "suspended"]) assert.deepEqual(mixed[k], only[k], k);
  assert.deepEqual([mixed.runs, mixed.demonstrations, mixed.tests, mixed.verified, mixed.rejected, mixed.escalated], [2, 10, 1, 1, 1, 1]);
  assert.equal(mixed.lastMaintenance.at, "2026-12-23T10:41:00Z");
  assert.equal(mixed.lastVerification.at, "2026-12-22T10:41:00Z");
  assert.deepEqual(operationalTasks(tasks, [...production, ...demos]).map((t) => t.id), ["T-a"]);
});

test("dashboard: open repair PRs split into production and demonstration", () => {
  const pr = (n, head, baseRef) => ({ number: n, html_url: `https://github.com/x/pull/${n}`, draft: true, title: "t", created_at: NOW, head: { ref: head }, base: { ref: baseRef } });
  const split = repairPrs([pr(31, DEMO_BRANCH, "demo/mend-site-url"), pr(40, "agent/mend-crawl-basics-1", "main"), pr(41, "feat/human", "main")]);
  assert.deepEqual(split.production.map((p) => p.number), [40]);
  assert.deepEqual(split.demonstration.map((p) => p.number), [31]);
});

test("PR evidence names the branch and commit actually verified, not main", () => {
  const run = fs.readFileSync(root("scripts/agents/mend/run.mjs"), "utf8");
  assert.doesNotMatch(run, /clean checkout of `main`/);
  assert.match(run, /clean checkout of \\`\$\{BASE_BRANCH\}\\` at \\`\$\{String\(verify\.base \?\? p\.base\)\.slice\(0, 7\)\}\\`/);
  assert.doesNotMatch(fs.readFileSync(root(".github/workflows/mend.yml"), "utf8"), /clean checkout of main/);
});
