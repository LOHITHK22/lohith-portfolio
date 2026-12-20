// MEND publication safety against real temporary Git repositories: no force push, branch collisions,
// concurrent publication, interrupted executions, exact-commit binding and the emergency stop at every
// publication checkpoint.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { publish, branchName, readStop, fileControl, gitIn, treeWithPatch, taskDigest, sha256, CHECKPOINTS, resolveBaseBranch, appAuth } from "../mend/publish.mjs";

const AT = "2026-12-19T10:00:00Z";
const TASK = { id: "T-absolute-url-host-0123456789", defect: "absolute-url-host", proposedChange: { repair: "site-url-production-fallback" }, evidence: [{ detector: "absolute-url-host", page: "/", where: "og:url", value: "http://localhost:3000/" }] };
const clear = () => ({ stopped: false, reason: null });

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mend-pub-"));
  const remote = path.join(dir, "remote.git");
  const work = path.join(dir, "work");
  const g0 = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  g0("init", "-q", "--bare", "--initial-branch=main", remote);
  g0("init", "-q", "--initial-branch=main", work);
  const raw = gitIn(work, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@localhost", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@localhost" });
  fs.writeFileSync(path.join(work, "site.ts"), 'export const SITE = "http://localhost:3000";\n');
  raw("add", "-A");
  raw("commit", "-q", "-m", "base");
  raw("remote", "add", "origin", remote);
  raw("push", "-q", "origin", "main");
  const base = raw("rev-parse", "HEAD");
  fs.writeFileSync(path.join(work, "site.ts"), 'export const SITE = "https://lohithkovuri.store";\n');
  const patch = raw("diff") + "\n";
  raw("checkout", "--", ".");
  const patchFile = path.join(dir, "repair.patch");
  fs.writeFileSync(patchFile, patch);
  const tree = treeWithPatch(raw, { base, patchFile, indexFile: path.join(dir, "idx") });
  // Every git call is recorded, so the tests can prove no forced update is ever attempted.
  const calls = [];
  const git = (...a) => (calls.push(a), raw(...a));
  const verified = { base, patchSha: sha256(patch), tree, taskSha: taskDigest(TASK) };
  const opts = (o = {}) => ({ git, base, patch, patchFile, verified, task: TASK, repair: "site-url-production-fallback", executionId: "gh-100-1", at: AT, message: "fix: test", stop: clear, ...o });
  const remoteRef = (ref) => g0("--git-dir", remote, "for-each-ref", "--format=%(objectname)", ref).trim() || null;
  return { dir, remote, work, raw, git, calls, base, patch, patchFile, tree, verified, opts, remoteRef };
}
const noForce = (calls) => assert.ok(!calls.some((a) => a.includes("--force") || a.includes("-f") || a.some((x) => /^\+/.test(x) || x.startsWith("--force"))), "a forced update was attempted");

test("branch names are unique per repair, task and execution", () => {
  const b = branchName({ repair: "site-url-production-fallback", taskId: TASK.id, executionId: "gh-100-1" });
  assert.equal(b, "agent/mend-site-url-production-fallback-0123456789-gh-100-1");
  assert.notEqual(b, branchName({ repair: "site-url-production-fallback", taskId: TASK.id, executionId: "gh-101-1" }));
  assert.notEqual(b, branchName({ repair: "site-url-production-fallback", taskId: "T-absolute-url-host-9999999999", executionId: "gh-100-1" }));
  assert.throws(() => branchName({ repair: "x", taskId: "no-hash", executionId: "e" }));
});

test("publishes the verified tree on the verified base, without force, and opens one draft PR", () => {
  const r = repo();
  const prs = [];
  const res = publish(r.opts({ createPr: (b) => (prs.push(b), "https://example.test/pr/1") }));
  assert.equal(res.published, true, res.reasons.join("; "));
  assert.equal(res.pr, "https://example.test/pr/1");
  assert.deepEqual(prs, [res.branch]);
  assert.equal(r.remoteRef(`refs/heads/${res.branch}`), res.commit);
  assert.equal(r.raw("rev-parse", `${res.commit}^{tree}`), r.tree);
  assert.equal(r.raw("rev-parse", `${res.commit}^`), r.base);
  assert.equal(r.remoteRef("refs/heads/main"), r.base, "main untouched");
  noForce(r.calls);
});

test("an interrupted execution resumes: the same commit is recognised, nothing is pushed twice, the PR is opened once", () => {
  const r = repo();
  // First attempt stops after the push, before the PR (the job was cancelled there).
  let n = 0;
  const first = publish(r.opts({ stop: (cp) => (cp === "before-pr-create" ? { stopped: true, reason: "interrupted" } : clear()) }));
  assert.equal(first.published, false);
  assert.equal(r.remoteRef(`refs/heads/${first.branch}`), first.commit);
  const second = publish(r.opts({ createPr: () => (n++, "https://example.test/pr/2") }));
  assert.equal(second.published, true);
  assert.equal(second.reused, true);
  assert.equal(second.commit, first.commit, "deterministic commit: same identity and dates");
  assert.equal(n, 1);
  // A third run finds the open PR and creates nothing.
  const third = publish(r.opts({ findPr: () => "https://example.test/pr/2", createPr: () => assert.fail("PR created twice") }));
  assert.equal(third.pr, "https://example.test/pr/2");
  noForce(r.calls);
});

test("a branch with the same name but other work is never overwritten", () => {
  const r = repo();
  const b = branchName({ repair: "site-url-production-fallback", taskId: TASK.id, executionId: "gh-100-1" });
  r.raw("commit", "-q", "--allow-empty", "-m", "someone else's work");
  r.raw("push", "-q", "origin", `HEAD:refs/heads/${b}`);
  const theirs = r.raw("rev-parse", "HEAD");
  r.raw("reset", "-q", "--hard", r.base);
  const res = publish(r.opts({ createPr: () => assert.fail("no PR for a collision") }));
  assert.equal(res.published, false);
  assert.match(res.reasons.join(), /already exists .* never overwritten/);
  assert.equal(r.remoteRef(`refs/heads/${b}`), theirs);
  noForce(r.calls);
});

test("concurrent publication: a branch created between the check and the push is detected, not overwritten", () => {
  const r = repo();
  const b = branchName({ repair: "site-url-production-fallback", taskId: TASK.id, executionId: "gh-100-1" });
  let theirs;
  const racing = (...a) => {
    if (a[0] === "push") {
      // Another worker wins the race with different content.
      const c = r.raw("commit-tree", `${r.base}^{tree}`, "-p", r.base, "-m", "racing worker");
      r.raw("push", "-q", "origin", `${c}:refs/heads/${b}`);
      theirs = c;
    }
    return r.git(...a);
  };
  const res = publish(r.opts({ git: racing }));
  assert.equal(res.published, false);
  assert.match(res.reasons.join(), /rejected and the branch is not this execution's work/);
  assert.equal(r.remoteRef(`refs/heads/${b}`), theirs);
  noForce(r.calls);
});

test("concurrent publication of the same execution converges on one branch and one commit", () => {
  const r = repo();
  let other;
  const twin = (...a) => {
    if (a[0] === "push" && !other) other = publish(r.opts()); // the twin worker pushes the identical commit first
    return r.git(...a);
  };
  const res = publish(r.opts({ git: twin, createPr: () => "https://example.test/pr/3" }));
  assert.equal(other.published, true);
  assert.equal(res.published, true);
  assert.equal(res.commit, other.commit); // pushing the identical commit is a no-op, never a rewrite
  assert.equal(r.remoteRef(`refs/heads/${res.branch}`), other.commit);
  noForce(r.calls);
});

test("two executions publish to two separate branches", () => {
  const r = repo();
  const a = publish(r.opts({ executionId: "gh-100-1" }));
  const b = publish(r.opts({ executionId: "gh-200-1" }));
  assert.equal(a.published && b.published, true);
  assert.notEqual(a.branch, b.branch);
});

test("stale verification: main moved after verification, nothing is published", () => {
  const r = repo();
  r.raw("commit", "-q", "--allow-empty", "-m", "main moved on");
  r.raw("push", "-q", "origin", "HEAD:refs/heads/main");
  r.raw("reset", "-q", "--hard", r.base);
  const res = publish(r.opts());
  assert.equal(res.published, false);
  assert.equal(res.stale, true);
  assert.match(res.reasons.join(), /main moved .* fresh verification required/);
  assert.ok(!r.calls.some((a) => a[0] === "push"));
});

test("publication refuses a checkout off the base, a changed patch, a different tree, a changed task, a newer repair", () => {
  const cases = [
    [(r) => (r.raw("commit", "-q", "--allow-empty", "-m", "local drift"), {}), /proposal checkout is at/],
    [(r) => ({ patch: r.patch.replace("lohithkovuri.store", "evil.example") }), /patch differs/],
    [(r) => ({ verified: { ...r.verified, tree: "0".repeat(40) } }), /resulting tree .* is not the verified tree/],
    [() => ({ task: { ...TASK, evidence: [] } }), /task changed/],
    [(r) => ({ verified: { ...r.verified, base: "1".repeat(40) } }), /verification is bound to/],
    [() => ({ competing: () => ["PR #77"] }), /newer repair already addresses this defect: PR #77/],
  ];
  for (const [prep, re] of cases) {
    const r = repo();
    const res = publish(r.opts(prep(r)));
    assert.equal(res.published, false, String(re));
    assert.match(res.reasons.join(), re);
    assert.ok(!r.calls.some((a) => a[0] === "push"), `pushed despite ${re}`);
  }
});

test("emergency stop at each publication checkpoint prevents what follows it", () => {
  for (const cp of ["before-publication-checks", "before-branch-push", "before-pr-create"]) {
    const r = repo();
    let created = false;
    const res = publish(r.opts({ stop: (c) => (c === cp ? { stopped: true, reason: "stop" } : clear()), createPr: () => ((created = true), "x") }));
    assert.equal(res.published, false, cp);
    assert.equal(res.stopped, true);
    assert.equal(res.stage, cp);
    assert.equal(created, false, `PR created after a stop at ${cp}`);
    const b = branchName({ repair: "site-url-production-fallback", taskId: TASK.id, executionId: "gh-100-1" });
    assert.equal(Boolean(r.remoteRef(`refs/heads/${b}`)), cp === "before-pr-create", `branch state after a stop at ${cp}`);
  }
  assert.deepEqual(CHECKPOINTS.slice(-3), ["before-publication-checks", "before-branch-push", "before-pr-create"]);
});

test("the stop is read live, every time, and an unavailable state fails closed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mend-stop-"));
  const f = path.join(dir, "autonomy.json");
  const control = fileControl(f);
  assert.equal(readStop({ control }).stopped, true, "missing control file");
  assert.match(readStop({ control }).reason, /unavailable/);
  fs.writeFileSync(f, '{"emergencyStop": false}');
  assert.equal(readStop({ control }).stopped, false);
  fs.writeFileSync(f, '{"emergencyStop": true, "reason": "owner drill"}'); // flipped while the run is going
  assert.match(readStop({ control }).reason, /live control: owner drill/);
  fs.writeFileSync(f, "{not json");
  assert.equal(readStop({ control }).stopped, true, "malformed");
  fs.writeFileSync(f, '{"emergencyStop": "no"}');
  assert.equal(readStop({ control }).stopped, true, "not a boolean");
  fs.writeFileSync(f, '{"emergencyStop": false}');
  assert.equal(readStop({ control, env: { AUTONOMY_EMERGENCY_STOP: "TRUE" } }).stopped, true, "start-time variable");
  assert.equal(readStop({ control, policyStopped: true }).stopped, true, "config file");
});

test("a demonstration publishes against its demo/* base branch and checks that branch, not main", () => {
  const r = repo();
  r.raw("push", "-q", "origin", `${r.base}:refs/heads/demo/site-url`);
  r.raw("commit", "-q", "--allow-empty", "-m", "main moved on (irrelevant to the demo)");
  r.raw("push", "-q", "origin", "HEAD:refs/heads/main");
  r.raw("reset", "-q", "--hard", r.base);
  const res = publish(r.opts({ baseBranch: "demo/site-url" }));
  assert.equal(res.published, true, res.reasons.join("; "));
  r.raw("push", "-q", "origin", `${r.raw("commit-tree", `${r.base}^{tree}`, "-p", r.base, "-m", "demo moved")}:refs/heads/demo/site-url`);
  const stale = publish(r.opts({ baseBranch: "demo/site-url", executionId: "gh-300-1" }));
  assert.match(stale.reasons.join(), /demo\/site-url moved .* fresh verification required/);
});

test("demonstration base branch fails closed: demo/<name> only, never main", () => {
  assert.equal(resolveBaseBranch(undefined), "main");
  assert.equal(resolveBaseBranch(""), "main");
  assert.equal(resolveBaseBranch("demo/mend-site-url"), "demo/mend-site-url");
  for (const bad of ["main", "refs/heads/main", "demo/", "demo/../main", "demo/a/b", "feature/x", "demo/x.lock", " demo/x"]) {
    assert.throws(() => resolveBaseBranch(bad), /demo\/<name>/, bad);
  }
});

test("online publication needs both restricted App tokens and never falls back to GITHUB_TOKEN", () => {
  assert.equal(appAuth({ MEND_PUBLISH_AUTH: "app", PR_GH_TOKEN: "x" }).ok, true);
  assert.equal(appAuth({ MEND_PUBLISH_AUTH: "none", PR_GH_TOKEN: "x" }).ok, false);
  assert.equal(appAuth({ MEND_PUBLISH_AUTH: "app" }).ok, false);
  assert.equal(appAuth({ GH_TOKEN: "workflow-token", GITHUB_TOKEN: "workflow-token" }).ok, false);
  const r = repo();
  let created = false;
  const res = publish(r.opts({ auth: appAuth({ GH_TOKEN: "workflow-token" }), createPr: () => { created = true; return "x"; } }));
  assert.equal(res.published, false);
  assert.equal(res.stage, "auth");
  assert.match(res.reasons.join(), /no fallback to GITHUB_TOKEN/);
  assert.equal(created, false);
  assert.equal(r.raw("ls-remote", "origin", "refs/heads/agent/*"), "", "nothing pushed");
});
