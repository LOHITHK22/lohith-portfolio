// MEND publication safety (Phase 5.1). Everything between "verified" and "a draft PR exists" goes through here:
//   - the emergency stop is read fresh at every checkpoint, and an unreadable state counts as stopped;
//   - the repair, its verification and its publication are bound to one immutable base commit, one patch
//     (sha256), one resulting Git tree and one task digest; any mismatch means the verification is stale;
//   - branches are unique per repair, task and execution and are pushed without force: an existing branch is
//     reused only when it is this execution's own identical commit (an interrupted run resuming), never overwritten.
// Pure functions plus a git runner, so the unit tests run them against real temporary repositories.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

export const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

/** Where the stop is checked, in pipeline order. */
export const CHECKPOINTS = ["before-detection", "after-planning", "verification-start", "verification-end", "before-publication-checks", "before-branch-push", "before-pr-create"];

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** agent/mend-<repair>-<task hash>-<execution>: unique per repair, task and execution. */
export function branchName({ repair, taskId, executionId }) {
  const task = String(taskId).match(/([0-9a-f]{10})$/)?.[1];
  if (!repair || !task || !executionId) throw new Error(`cannot name a repair branch from ${JSON.stringify({ repair, taskId, executionId })}`);
  return `agent/mend-${slug(repair)}-${task}-${slug(executionId)}`;
}

/** What the task was when it was verified: its id, defect, repair and the exact defect instances. */
export const taskDigest = (t) => sha256(JSON.stringify({ id: t?.id ?? null, defect: t?.defect ?? null, repair: t?.proposedChange?.repair ?? null, evidence: (t?.evidence ?? []).map((e) => `${e.detector}|${e.page}|${e.where}|${e.value}`).sort() }));

/**
 * The stop state now. Sources, any of which stops: the policy file and the start-time environment (a GitHub
 * repository variable is fixed when the job starts), and the live control (read fresh on every call). A live
 * control that cannot be read or parsed is treated as stopped: fail closed.
 */
export function readStop({ policyStopped = false, env = {}, control, now = Date.now() }) {
  if (policyStopped) return { stopped: true, reason: "emergency stop is on (agents/config.json)" };
  if (String(env.AUTONOMY_EMERGENCY_STOP ?? "").toLowerCase() === "true") return { stopped: true, reason: "emergency stop is on (AUTONOMY_EMERGENCY_STOP at job start)" };
  let state;
  try {
    state = control();
  } catch (e) {
    return { stopped: true, reason: `emergency-stop state unavailable (${String(e.message ?? e).slice(0, 120)}): fail closed` };
  }
  if (!state || typeof state.emergencyStop !== "boolean") return { stopped: true, reason: "emergency-stop state unreadable (no boolean emergencyStop): fail closed" };
  if (state.emergencyStop) return { stopped: true, reason: `emergency stop is on (live control${state.reason ? `: ${state.reason}` : ""})` };
  // The approved pilot window. Compared with the clock at this checkpoint, not the run's start, so a delayed
  // workflow or a manual rerun after the end is refused; continuing needs the owner to change the control.
  if (state.pilotEndsAt !== undefined) {
    const end = Date.parse(state.pilotEndsAt);
    if (!Number.isFinite(end)) return { stopped: true, reason: "pilotEndsAt unreadable: fail closed" };
    if (now >= end) return { stopped: true, reason: `pilot ended ${state.pilotEndsAt}: repair publication suspended until the owner approves continuing` };
  }
  return { stopped: false, reason: null };
}

/** Live control from a file (fixtures, tests). Read on every call; a missing file throws (so: stopped). */
export const fileControl = (file) => () => JSON.parse(fs.readFileSync(file, "utf8"));

/**
 * Live control from control/autonomy.json on the agent-data branch, fetched over git on every call (no API
 * cache, no token needed for a public repository). A blobless clone keeps each fetch small.
 */
export function gitControl(url, { dir = path.join(os.tmpdir(), `mend-control-${sha256(url).slice(0, 8)}`), branch = "agent-data", file = "control/autonomy.json" } = {}) {
  return () => {
    const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 30_000 });
    if (!fs.existsSync(path.join(dir, "HEAD"))) git("clone", "-q", "--bare", "--depth", "1", "--filter=blob:none", "--single-branch", "--branch", branch, url, dir);
    else git("-C", dir, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", `+refs/heads/${branch}:refs/heads/${branch}`);
    return JSON.parse(git("-C", dir, "show", `refs/heads/${branch}:${file}`));
  };
}

/** A git runner bound to a directory; throws with stderr on failure. */
export const gitIn = (cwd, env = {}) => (...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } }).trim();

const remoteSha = (git, remote, ref) => git("ls-remote", remote, ref).split(/\s+/)[0] || null;

/** Tree of `base` with `patch` applied, computed in a throwaway index (the working tree is not touched). */
export function treeWithPatch(git, { base, patchFile, indexFile }) {
  const env = { GIT_INDEX_FILE: indexFile };
  const g = (...a) => execFileSync("git", a, { cwd: git("rev-parse", "--show-toplevel"), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ...env } }).trim();
  g("read-tree", base);
  g("apply", "--cached", patchFile);
  return g("write-tree");
}

const TRAILER = "MEND-Execution";
/** The branch tip is this execution's own repair: same tree, on the verified base, with its execution trailer. */
function ownCommit(git, sha, { tree, base, executionId }) {
  try {
    return git("rev-parse", `${sha}^{tree}`) === tree && git("rev-parse", `${sha}^`) === base && git("log", "-1", "--format=%B", sha).includes(`${TRAILER}: ${executionId}`);
  } catch {
    return false;
  }
}

/**
 * Publish one verified repair. Returns { published, stage, reasons, branch, commit, reused, pr }.
 *  git          runner in a clone whose `remote` is the repository (gitIn)
 *  verified     { base, patchSha, tree, taskSha } recorded by the verify job
 *  stop(name)   fresh stop state at a checkpoint ({ stopped, reason })
 *  competing()  fresh list of other open PRs / branches that already address this defect (strings)
 *  findPr(b) / createPr(b)   the existing draft PR for branch b, or create one (may throw: permissions)
 */
/**
 * The branch a run repairs against. No argument: main. A demonstration names an isolated demo/* branch; anything
 * else, main included, is refused, so a demonstration can never target main.
 */
export function resolveBaseBranch(arg) {
  if (arg === undefined || arg === null || arg === "") return "main";
  if (typeof arg !== "string" || !/^demo\/[A-Za-z0-9._-]+$/.test(arg) || arg.includes("..") || arg.endsWith(".lock")) {
    throw new Error(`a demonstration branch must be demo/<name>, not ${JSON.stringify(arg)}`);
  }
  return arg;
}

/** Online publication only with the restricted App tokens; never a fallback to a broader workflow token. */
export function appAuth(env) {
  if (env.MEND_PUBLISH_AUTH === "app" && env.PR_GH_TOKEN) return { ok: true };
  return { ok: false, reason: "restricted GitHub App tokens unavailable: nothing pushed, no fallback to GITHUB_TOKEN" };
}

export function publish({ git, remote = "origin", baseBranch = "main", auth = { ok: true }, base, patch, patchFile, verified, task, repair, executionId, at, message, stop, competing = () => [], findPr = () => null, createPr = () => null }) {
  const result = (o) => ({ published: false, branch: null, commit: null, reused: false, pr: null, reasons: [], ...o });
  let s = stop("before-publication-checks");
  if (s.stopped) return result({ stage: "before-publication-checks", stopped: true, reasons: [s.reason] });
  if (!auth?.ok) return result({ stage: "auth", reasons: [auth?.reason ?? "publication credentials unavailable"] });

  const reasons = [];
  if (!verified?.base || verified.base !== base) reasons.push(`verification is bound to ${verified?.base ?? "no commit"}, the planned base is ${base}`);
  const main = remoteSha(git, remote, `refs/heads/${baseBranch}`);
  if (main !== base) reasons.push(`${baseBranch} moved from ${base} to ${main ?? "nothing"}: the verification is stale, fresh verification required`);
  const head = git("rev-parse", "HEAD");
  if (head !== base) reasons.push(`the proposal checkout is at ${head}, not the verified base ${base}`);
  if (!patch || sha256(patch) !== verified?.patchSha) reasons.push("the patch differs from the independently verified patch");
  if (taskDigest(task) !== verified?.taskSha) reasons.push("the task changed since it was verified");
  const others = competing();
  if (others.length) reasons.push(`a newer repair already addresses this defect: ${others.join(", ")}`);
  if (reasons.length) return result({ stage: "publication-checks", stale: reasons.some((r) => r.includes("stale") || r.includes("verified base")), reasons });

  const tree = treeWithPatch(git, { base, patchFile, indexFile: path.join(os.tmpdir(), `mend-index-${process.pid}-${Date.now()}`) });
  if (tree !== verified.tree) return result({ stage: "publication-checks", reasons: [`the resulting tree ${tree} is not the verified tree ${verified.tree}`] });

  const branch = branchName({ repair, taskId: task.id, executionId });
  if (!/^agent\/mend-/.test(branch)) throw new Error(`refusing to publish to ${branch}`); // never main
  // Fixed identity and dates: a resumed execution recreates the very same commit.
  const who = { GIT_AUTHOR_NAME: "portfolio-agents[bot]", GIT_AUTHOR_EMAIL: "portfolio-agents@users.noreply.github.com", GIT_AUTHOR_DATE: at, GIT_COMMITTER_NAME: "portfolio-agents[bot]", GIT_COMMITTER_EMAIL: "portfolio-agents@users.noreply.github.com", GIT_COMMITTER_DATE: at };
  const commit = execFileSync("git", ["commit-tree", tree, "-p", base, "-m", `${message}\n\n${TRAILER}: ${executionId}\nMEND-Task: ${task.id}\nMEND-Base: ${base}`], { cwd: git("rev-parse", "--show-toplevel"), encoding: "utf8", env: { ...process.env, ...who } }).trim();

  const inspect = () => {
    const tip = remoteSha(git, remote, `refs/heads/${branch}`);
    if (!tip) return { exists: false };
    git("fetch", "-q", remote, `refs/heads/${branch}`);
    return { exists: true, tip, own: ownCommit(git, tip, { tree, base, executionId }) };
  };
  let found = inspect();
  let reused = false;
  if (found.exists) {
    if (!found.own) return result({ stage: "branch", branch, reasons: [`${branch} already exists at ${found.tip} with other work; it is never overwritten`] });
    reused = true; // an interrupted run of this execution already pushed it
  } else {
    s = stop("before-branch-push");
    if (s.stopped) return result({ stage: "before-branch-push", stopped: true, branch, reasons: [s.reason] });
    try {
      git("push", remote, `${commit}:refs/heads/${branch}`); // never --force
    } catch (e) {
      found = inspect(); // lost a race: accept only our own identical commit
      if (!found.exists || !found.own) return result({ stage: "branch", branch, reasons: [`push of ${branch} was rejected and the branch is not this execution's work: ${String(e.stderr ?? e.message).trim().slice(0, 160)}`] });
      reused = true;
    }
  }

  s = stop("before-pr-create");
  if (s.stopped) return result({ stage: "before-pr-create", stopped: true, branch, commit: found.tip ?? commit, reused, reasons: [s.reason, `${branch} was pushed; no pull request was opened`] });
  let pr = findPr(branch);
  const out = { published: true, stage: "done", branch, commit: found.tip ?? commit, reused, reasons: [] };
  if (!pr)
    try {
      pr = createPr(branch);
    } catch (e) {
      return { ...out, pr: null, reasons: [`draft PR not created: ${String(e.stderr ?? e.message).trim().slice(0, 200)}`] };
    }
  return { ...out, pr };
}

/**
 * The open PRs and repair branches that count for a run against `baseBranch`. Production runs (main) ignore
 * demonstration work: PRs into demo/* and the branches demonstrations pushed (from the ECHO ledger), so a
 * demonstration never blocks, duplicates or uses up a production repair limit. Demonstration runs ignore
 * production work the same way. An unlisted PR list stays null (fail closed).
 */
export function scopeWork({ prs, branches = [], history, baseBranch = "main" }) {
  const base = (p) => p.baseRefName ?? "main";
  const otherHeads = new Set((prs ?? []).filter((p) => base(p) !== baseBranch).map((p) => p.headRefName));
  const kind = baseBranch === "main" ? "demonstration" : "operational"; // the other kind of work
  const otherBranches = new Set((history?.entries ?? []).filter((e) => (e.kind ?? "operational") === kind && e.branch).map((e) => e.branch));
  return {
    prs: prs ? prs.filter((p) => base(p) === baseBranch) : null,
    branches: branches.filter((b) => !otherHeads.has(b) && !otherBranches.has(b)),
  };
}
