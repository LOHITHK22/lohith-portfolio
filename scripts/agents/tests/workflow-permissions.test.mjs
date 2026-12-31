// Publication permissions in mend.yml: who can push, who can open PRs, and who can read the App key.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import yaml from "js-yaml";

const wf = yaml.load(fs.readFileSync(new URL("../../../.github/workflows/mend.yml", import.meta.url), "utf8"));
const jobs = wf.jobs;
const text = (j) => JSON.stringify(jobs[j]);

test("the workflow-level token is read-only", () => {
  assert.deepEqual(wf.permissions, { contents: "read" });
});

test("only the propose job can read the App key, through the main-only mend-propose environment", () => {
  for (const j of Object.keys(jobs)) {
    if (j === "propose") continue;
    assert.doesNotMatch(text(j), /MEND_APP_PRIVATE_KEY|create-github-app-token/, j);
  }
  assert.equal(jobs.propose.environment, "mend-propose");
  for (const id of ["app-branch", "app-pr"]) {
    const s = jobs.propose.steps.find((x) => x.id === id);
    assert.match(s.if, /github\.ref == 'refs\/heads\/main'/, id);
    assert.match(s.uses, /^actions\/create-github-app-token@[0-9a-f]{40}$/, `${id} pinned to a commit`);
  }
  const branch = jobs.propose.steps.find((x) => x.id === "app-branch").with, pr = jobs.propose.steps.find((x) => x.id === "app-pr").with;
  assert.deepEqual(Object.keys(branch).filter((k) => k.startsWith("permission-")), ["permission-contents"]);
  assert.equal(branch["permission-contents"], "write");
  assert.deepEqual(Object.keys(pr).filter((k) => k.startsWith("permission-")).sort(), ["permission-contents", "permission-pull-requests"]);
  assert.equal(pr["permission-contents"], "read");
});

test("GITHUB_TOKEN cannot push or open PRs in propose, and there is no fallback to it", () => {
  assert.deepEqual(jobs.propose.permissions, { contents: "read", issues: "write", "pull-requests": "read" });
  assert.doesNotMatch(text("propose"), /\|\|\s*github\.token|\|\|\s*secrets\.GITHUB_TOKEN/);
  const checkouts = jobs.propose.steps.filter((s) => String(s.uses).startsWith("actions/checkout") && s.with?.path === "target");
  assert.equal(checkouts.length, 2);
  for (const c of checkouts) assert.ok(c.with.token === "${{ steps.app-branch.outputs.token }}" || c.with["persist-credentials"] === false, JSON.stringify(c.with));
  const run = jobs.propose.steps.find((s) => String(s.run).includes("run.mjs propose"));
  assert.equal(run.env.PR_GH_TOKEN, "${{ steps.app-pr.outputs.token }}");
  assert.match(run.env.MEND_PUBLISH_AUTH, /app-branch.*app-pr.*'app' \|\| 'none'/);
});

test("jobs that build or run demonstration code hold no write permission and keep no credentials", () => {
  for (const j of ["detect", "repair", "verify"]) {
    for (const [k, v] of Object.entries(jobs[j].permissions ?? {})) assert.notEqual(v, "write", `${j}.${k}`);
    for (const s of jobs[j].steps.filter((s) => String(s.uses).startsWith("actions/checkout"))) assert.equal(s.with?.["persist-credentials"], false, j);
  }
  assert.match(jobs.detect.steps.find((s) => String(s.name).startsWith("Demonstration")).run, /ls-remote --exit-code/);
});

test("a demonstration always turns the emergency stop back on, whatever the outcome", () => {
  const r = jobs["restore-stop"];
  assert.match(r.if, /always\(\)/);
  assert.match(r.if, /inputs\.demo_branch != ''/);
  assert.deepEqual(r.permissions, { contents: "write" });
  assert.ok(!r.steps.some((s) => String(s.uses).startsWith("actions/checkout")), "runs no checked-out code");
  assert.match(r.steps[0].run, /"emergencyStop": true/);
});

test("record: writes agent-data and the safety issue only, and records failed detections too", () => {
  assert.deepEqual(jobs.record.permissions, { contents: "write", issues: "write" });
  assert.equal(jobs.record.if, "always() && needs.detect.result != 'skipped'");
  assert.doesNotMatch(text("record"), /MEND_APP|create-github-app-token|pull-requests/);
  const dl = jobs.record.steps.find((s) => String(s.uses).startsWith("actions/download-artifact"));
  assert.equal(dl["continue-on-error"], true);
});
