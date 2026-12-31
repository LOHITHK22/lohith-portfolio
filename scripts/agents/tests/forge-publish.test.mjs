// FORGE publication: validation, duplicate and existing-branch handling, bounded retries, accurate records,
// and the workflow permissions that keep the App key out of the monitoring job.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import yaml from "js-yaml";
import { validateProposal, planPublication, withRetries, checkLinks, applyResult, BRANCH_PREFIX, MAX_ADDITIONS } from "../forge-publish.mjs";

const item = (n, extra = {}) => ({ id: `https://example.org/a/${n}`, title: `Item ${n}`, url: `https://example.org/a/${n}`, source: "Example", category: "agents", kind: "article", published: "2026-12-20T00:00:00Z", summary: "s", ...extra });
const proposal = (additions, removals = []) => validateProposal({ date: "2026-12-30", runUrl: "https://run", additions, removals });
const go = { stopped: false, reason: null };

test("a malformed proposal from the monitoring job is refused", () => {
  assert.throws(() => validateProposal({ date: "x", additions: [], removals: [] }), /date/);
  assert.throws(() => proposal([item(1, { url: "http://example.org/1" })]), /https/);
  assert.throws(() => proposal([item(1, { category: "shell" })]), /malformed/);
  assert.throws(() => proposal(Array.from({ length: MAX_ADDITIONS + 1 }, (_, i) => item(i))), /exceeds/);
  const p = proposal([{ ...item(1), extra: "<script>" }]);
  assert.equal("extra" in p.additions[0], false, "unknown fields are dropped");
});

test("the emergency stop holds publication; one open FORGE PR at a time", () => {
  const p = proposal([item(1)]);
  assert.equal(planPublication({ proposal: p, mainItems: [], openPrs: [], branches: [], stop: { stopped: true, reason: "emergency stop is on" } }).action, "held");
  const open = planPublication({ proposal: p, mainItems: [], openPrs: [{ number: 36, head: `${BRANCH_PREFIX}consolidated-2026-12-30`, url: "u" }], branches: [], stop: go });
  assert.deepEqual([open.action, open.number], ["exists", 36]);
  // Other PRs (MEND, humans) do not block FORGE.
  assert.equal(planPublication({ proposal: p, mainItems: [], openPrs: [{ number: 31, head: "agent/mend-x", url: "u" }], branches: [], stop: go }).action, "create");
});

test("resources already in the library are not proposed again (URL normalised)", () => {
  const main = [item(1)];
  const dup = { ...item(9), id: "other-id", url: "https://www.example.org/a/1/?utm_source=x" };
  const all = planPublication({ proposal: proposal([dup]), mainItems: main, openPrs: [], branches: [], stop: go });
  assert.equal(all.action, "no-change");
  assert.equal(all.duplicates.length, 1);
  const some = planPublication({ proposal: proposal([dup, item(2), item(2)]), mainItems: main, openPrs: [], branches: [], stop: go });
  assert.equal(some.action, "create");
  assert.deepEqual(some.additions.map((a) => a.title), ["Item 2"], "within-proposal duplicate dropped too");
  assert.equal(JSON.parse(some.content).items.length, 2);
});

test("removals only touch items that are in the library", () => {
  const plan = planPublication({ proposal: proposal([], [{ id: item(1).id, reason: "HTTP 404" }, { id: "not-there" }]), mainItems: [item(1), item(2)], openPrs: [], branches: [], stop: go });
  assert.deepEqual(plan.removals.map((r) => r.id), [item(1).id]);
  assert.deepEqual(JSON.parse(plan.content).items.map((i) => i.title), ["Item 2"]);
});

test("the branch name follows the content: same change reuses its branch, a different change never overwrites", () => {
  const a = planPublication({ proposal: proposal([item(1)]), mainItems: [], openPrs: [], branches: [], stop: go });
  assert.match(a.branch, /^agent\/resources-2026-12-30-[0-9a-f]{8}$/);
  const again = planPublication({ proposal: proposal([item(1)]), mainItems: [], openPrs: [], branches: [a.branch], stop: go });
  assert.deepEqual([again.action, again.branch], ["reuse-branch", a.branch]);
  const other = planPublication({ proposal: proposal([item(2)]), mainItems: [], openPrs: [], branches: [a.branch], stop: go });
  assert.equal(other.action, "create");
  assert.notEqual(other.branch, a.branch);
});

test("retries are bounded: 403 fails at once, server errors at most three attempts", async () => {
  const sleep = async () => {};
  let calls = 0;
  await assert.rejects(withRetries(async () => { calls++; throw Object.assign(new Error("403"), { status: 403 }); }, { sleep }), /403/);
  assert.equal(calls, 1);
  calls = 0;
  const ok = await withRetries(async () => { if (++calls < 3) throw Object.assign(new Error("502"), { status: 502 }); return "pr"; }, { sleep });
  assert.deepEqual(ok, { value: "pr", attempts: 3 });
  calls = 0;
  const err = await withRetries(async () => { calls++; throw new Error("network"); }, { sleep }).catch((e) => e);
  assert.equal(calls, 3);
  assert.equal(err.attempts, 3);
});

test("links that do not answer are left out of the PR", async () => {
  const fetcher = async (url, { method }) => {
    if (url.endsWith("/1")) return { status: 200 };
    if (url.endsWith("/2")) return { status: method === "HEAD" ? 405 : 200 };
    if (url.endsWith("/3")) return { status: 404 };
    throw Object.assign(new Error("fetch failed"), { cause: { code: "ENOTFOUND" } });
  };
  const { ok, dead } = await checkLinks([item(1), item(2), item(3), item(4)], fetcher);
  assert.deepEqual(ok.map((a) => a.title), ["Item 1", "Item 2"]);
  assert.deepEqual(dead.map((a) => String(a.linkStatus)), ["404", "network error: ENOTFOUND"]);
});

test("the run record states the real publication outcome, including partial failure", () => {
  const run = () => ({ runUrl: "https://run/1", status: "success", agents: [{ agent: "FORGE", status: "success", summary: "Prepared +2. Publication: handed to the forge-publish job.", findings: [], errors: [] }] });
  const created = run();
  applyResult(created, { action: "created", pr: { number: 40, url: "https://pr/40" }, attempts: 1 });
  assert.match(created.agents[0].summary, /^Prepared \+2\. Publication: draft PR #40 opened\.$/);
  assert.deepEqual(created.pr, { action: "created", number: 40, url: "https://pr/40" });
  assert.equal(created.agents[0].findings[0].title, "Pull request #40");

  const partial = run();
  applyResult(partial, { action: "failed", stage: "pr", branch: "agent/resources-2026-12-30-abcd1234", error: "GitHub POST → 403" });
  assert.equal(partial.agents[0].status, "failure");
  assert.equal(partial.status, "failure", "the whole run is no longer reported as a success");
  assert.match(partial.agents[0].summary, /FAILED at pr \(branch agent\/resources-2026-12-30-abcd1234 pushed, no PR\)/);

  const silent = run();
  applyResult(silent, null);
  assert.match(silent.agents[0].summary, /did not report a result/);
  assert.equal(silent.agents[0].status, "failure");

  const held = run();
  applyResult(held, { action: "held", reason: "emergency stop is on" });
  assert.equal(held.agents[0].status, "success");
  assert.match(held.agents[0].summary, /Publication: held, emergency stop is on\./);
});

const wf = yaml.load(fs.readFileSync(new URL("../../../.github/workflows/portfolio-agents.yml", import.meta.url), "utf8"));
const jobs = wf.jobs;
const text = (j) => JSON.stringify(jobs[j]);

test("only forge-publish can read the App key; the monitoring job cannot open PRs at all", () => {
  for (const j of Object.keys(jobs)) if (j !== "forge-publish") assert.doesNotMatch(text(j), /MEND_APP_PRIVATE_KEY|create-github-app-token/, j);
  assert.equal(jobs.agents.permissions["pull-requests"], undefined);
  assert.deepEqual(jobs.agents.permissions, { contents: "write", issues: "write" });
  assert.equal(wf.permissions.contents, "read");
});

test("forge-publish: main-only environment, scoped App tokens, read-only GITHUB_TOKEN, nothing installed", () => {
  const j = jobs["forge-publish"];
  assert.equal(j.environment, "mend-propose");
  assert.match(j.if, /github\.ref == 'refs\/heads\/main'/);
  assert.deepEqual(j.permissions, { contents: "read", "pull-requests": "read" });
  assert.doesNotMatch(text("forge-publish"), /npm (ci|install)|setup-node/);
  const branch = j.steps.find((s) => s.id === "app-branch"), pr = j.steps.find((s) => s.id === "app-pr");
  for (const s of [branch, pr]) assert.match(s.uses, /^actions\/create-github-app-token@[0-9a-f]{40}$/);
  assert.deepEqual(Object.keys(branch.with).filter((k) => k.startsWith("permission-")), ["permission-contents"]);
  assert.deepEqual(Object.keys(pr.with).filter((k) => k.startsWith("permission-")).sort(), ["permission-contents", "permission-pull-requests"]);
  assert.equal(pr.with["permission-contents"], "read");
  const run = j.steps.find((s) => String(s.run).includes("forge-publish.mjs publish"));
  assert.equal(run.env.PR_GH_TOKEN, "${{ steps.app-pr.outputs.token }}");
  assert.doesNotMatch(text("forge-publish"), /\|\|\s*(github\.token|secrets\.GITHUB_TOKEN)/, "no fallback to GITHUB_TOKEN");
  for (const c of j.steps.filter((s) => String(s.uses).startsWith("actions/checkout") && s.with?.path === "agent")) assert.equal(c.with["persist-credentials"], false);
});

test("forge-record always runs after an attempted publication and can only write agent-data and issues", () => {
  const j = jobs["forge-record"];
  assert.match(j.if, /always\(\)/);
  assert.deepEqual(j.needs, ["agents", "forge-publish"]);
  assert.deepEqual(j.permissions, { contents: "write", issues: "write" });
  assert.equal(j.steps.find((s) => s.uses === "actions/download-artifact@v4")["continue-on-error"], true, "a missing result is recorded as a failure, not skipped");
});

test("FORGE never force-pushes and never targets main", () => {
  for (const f of ["../forge-publish.mjs", "../astra.mjs"]) {
    const src = fs.readFileSync(new URL(f, import.meta.url), "utf8").split("\n").map((l) => l.replace(/\s\/\/ .*$/, "")).filter((l) => !l.trim().startsWith("//"));
    for (const l of src.filter((l) => /"push"/.test(l))) {
      assert.doesNotMatch(l, /--force|"-f"/, `${f}: ${l.trim()}`);
      assert.doesNotMatch(l, /refs\/heads\/main/, `${f}: ${l.trim()}`);
    }
  }
});
