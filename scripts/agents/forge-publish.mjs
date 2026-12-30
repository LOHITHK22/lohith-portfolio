#!/usr/bin/env node
// FORGE publication. ASTRA's FORGE step only *prepares* a resource-library change (.forge/proposal.json); this
// script turns it into one draft pull request, in its own jobs of portfolio-agents.yml:
//   publish  (forge-publish job: environment mend-propose, runs from main only, no npm install, GitHub App
//            tokens: one can only push the branch, one can only open the PR)
//   record   (forge-record job: GITHUB_TOKEN contents write for agent-data, issues write for escalation)
//
//   node scripts/agents/forge-publish.mjs publish --proposal P --target DIR --out RESULT
//   node scripts/agents/forge-publish.mjs record --result RESULT --data-dir DIR
//
// GitHub Actions' own token is not allowed to open pull requests in this repository (that setting stays off),
// which is why FORGE used to push a branch every day and then record "PR creation blocked".
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { normalizeUrl } from "./lib.mjs";
import { readStop, gitControl, gitIn } from "./mend/publish.mjs";

export const BRANCH_PREFIX = "agent/resources-";
export const FILE = "data/agents/resources.json";
export const MAX_ADDITIONS = 10;
export const PR_ATTEMPTS = 3;
const CATEGORIES = ["llms", "agents", "mcp", "rag", "evaluation", "data-engineering"];
const str = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;

/** The proposal comes from a job that installed dependencies: only well-formed data passes. */
export function validateProposal(p) {
  if (!p || typeof p !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.date))) throw new Error("proposal: missing or malformed date");
  if (!Array.isArray(p.additions) || !Array.isArray(p.removals)) throw new Error("proposal: additions and removals must be arrays");
  if (p.additions.length > MAX_ADDITIONS) throw new Error(`proposal: ${p.additions.length} additions exceeds ${MAX_ADDITIONS}`);
  const additions = p.additions.map((a, i) => {
    let url;
    try { url = new URL(a.url); } catch { throw new Error(`proposal: addition ${i} has no valid url`); }
    if (url.protocol !== "https:") throw new Error(`proposal: addition ${i} is not https`);
    if (!str(a.id, 600) || !str(a.title, 300) || !str(a.source, 200) || !CATEGORIES.includes(a.category) || Number.isNaN(Date.parse(a.published))) throw new Error(`proposal: addition ${i} is malformed`);
    const { id, title, source, category, kind, published, summary, addedAt, addedBy } = a;
    return { id, title, url: url.toString(), source, category, kind: String(kind ?? "article").slice(0, 40), published, summary: String(summary ?? "").slice(0, 600), addedAt: String(addedAt ?? ""), addedBy: String(addedBy ?? "").slice(0, 200) };
  });
  const removals = p.removals.map((r, i) => {
    if (!str(r.id, 600)) throw new Error(`proposal: removal ${i} has no id`);
    return { id: r.id, title: String(r.title ?? "").slice(0, 300), url: String(r.url ?? ""), reason: String(r.reason ?? "").slice(0, 200) };
  });
  return { date: p.date, additions, removals, runUrl: typeof p.runUrl === "string" ? p.runUrl : null };
}

/**
 * What to publish, from main's library and GitHub's current state. Pure: no network, no git.
 * Order: emergency stop → one open FORGE PR at a time → duplicates → nothing left → branch reuse.
 */
export function planPublication({ proposal, mainItems, openPrs, branches, stop }) {
  if (stop.stopped) return { action: "held", reason: stop.reason };
  const open = openPrs.find((p) => p.head.startsWith(BRANCH_PREFIX));
  if (open) return { action: "exists", number: open.number, url: open.url, reason: `FORGE pull request #${open.number} is still open; one at a time` };
  const known = new Set(mainItems.flatMap((i) => [normalizeUrl(i.url), i.id]));
  const additions = [], duplicates = [];
  for (const a of proposal.additions) {
    const k = normalizeUrl(a.url);
    if (known.has(k) || known.has(a.id)) duplicates.push({ title: a.title, url: a.url });
    else { additions.push(a); known.add(k).add(a.id); }
  }
  const removeIds = new Set(proposal.removals.map((r) => r.id).filter((id) => mainItems.some((i) => i.id === id)));
  const removals = proposal.removals.filter((r) => removeIds.has(r.id));
  if (!additions.length && !removals.length) return { action: "no-change", duplicates, reason: duplicates.length ? `all ${duplicates.length} proposed resource(s) are already in the library` : "nothing to publish" };
  const items = [...additions, ...mainItems.filter((i) => !removeIds.has(i.id))];
  const content = JSON.stringify({ updatedAt: `${proposal.date}T00:00:00.000Z`, items }, null, 2) + "\n";
  // The branch name carries the content hash: a re-run with the same change finds its own branch instead of
  // force-pushing, and a different change never overwrites an existing branch.
  const branch = `${BRANCH_PREFIX}${proposal.date}-${crypto.createHash("sha256").update(content).digest("hex").slice(0, 8)}`;
  return { action: branches.includes(branch) ? "reuse-branch" : "create", branch, content, additions, removals, duplicates };
}

/** Retries only what can succeed later (network errors, 5xx). 4xx (403 included) fails at once. */
export async function withRetries(fn, { attempts = PR_ATTEMPTS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    try {
      return { value: await fn(i), attempts: i };
    } catch (e) {
      last = e;
      if (e.status && e.status < 500) break;
      if (i < attempts) await sleep(2000 * i);
    }
  }
  last.attempts ??= attempts;
  throw last;
}

/** Drops additions whose link does not answer below 400 (HEAD, then GET). */
export async function checkLinks(additions, fetcher) {
  const ok = [], dead = [];
  for (const a of additions) {
    let status = null;
    for (const method of ["HEAD", "GET"]) {
      try {
        const res = await fetcher(a.url, { method, redirect: "follow", signal: AbortSignal.timeout(15_000) });
        status = res.status;
        await res.body?.cancel?.();
        if (status < 400) break;
      } catch (e) {
        status = `network error: ${e.cause?.code ?? e.message}`;
      }
    }
    (typeof status === "number" && status < 400 ? ok : dead).push({ ...a, linkStatus: status });
  }
  return { ok, dead };
}

export function prBody(plan, runUrl) {
  return [
    "Proposed by FORGE from SCOUT's findings. **Merging this PR is the approval step**: nothing appears on /resources until then.",
    "",
    plan.additions.length ? "### Added" : "",
    ...plan.additions.map((a) => `- [${a.title}](${a.url}) · ${a.source} · ${a.published.slice(0, 10)} · \`${a.category}\` · link HTTP ${a.linkStatus}`),
    plan.removals.length ? "\n### Removed (link confirmed dead)" : "",
    ...plan.removals.map((r) => `- ${r.title}: ${r.url} (${r.reason})`),
    plan.duplicates.length ? `\n${plan.duplicates.length} proposed resource(s) were already in the library and are left out.` : "",
    plan.deadLinks?.length ? `${plan.deadLinks.length} proposed resource(s) did not answer and are left out: ${plan.deadLinks.map((d) => `${d.url} (${d.linkStatus})`).join(", ")}` : "",
    "",
    `Only \`${FILE}\` changes. Run: ${runUrl ?? "local"}`,
  ].filter((l) => l !== "").join("\n");
}

const json = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const args = (argv) => Object.fromEntries(argv.map((a, i) => (a.startsWith("--") ? [a.slice(2), argv[i + 1]] : null)).filter(Boolean));

async function gh(token, pathname, { method = "GET", body } = {}) {
  const res = await fetch(`https://api.github.com${pathname}`, { method, headers: { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(`GitHub ${method} ${pathname} → ${res.status}${data?.message ? `: ${data.message}` : ""}`), { status: res.status });
  return data;
}

async function publish(a) {
  const repo = process.env.GITHUB_REPOSITORY ?? "LOHITHK22/lohith-portfolio";
  const readToken = process.env.GH_TOKEN, prToken = process.env.PR_GH_TOKEN;
  const result = { at: new Date().toISOString(), runUrl: null, action: "failed", stage: "validate" };
  const done = (extra) => { Object.assign(result, extra); fs.writeFileSync(a.out, JSON.stringify(result, null, 2)); return result; };
  try {
    const proposal = validateProposal(json(a.proposal));
    result.runUrl = proposal.runUrl;
    result.stage = "plan";
    if (!prToken || !fs.existsSync(path.join(a.target, ".git"))) return done({ action: "failed", error: "GitHub App tokens are not available (environment mend-propose, main only): publication refused" });
    const stop = readStop({ env: process.env, control: gitControl(`https://github.com/${repo}.git`) });
    const mainItems = json(path.join(a.target, FILE)).items ?? [];
    const pulls = await gh(readToken, `/repos/${repo}/pulls?state=open&per_page=100`);
    const openPrs = pulls.map((p) => ({ number: p.number, head: p.head.ref, url: p.html_url }));
    const git = gitIn(a.target);
    const branches = git("ls-remote", "--heads", "origin", `${BRANCH_PREFIX}*`).split("\n").filter(Boolean).map((l) => l.split("refs/heads/")[1]);
    const { ok, dead } = await checkLinks(proposal.additions, fetch);
    const plan = planPublication({ proposal: { ...proposal, additions: ok }, mainItems, openPrs, branches, stop });
    plan.deadLinks = dead;
    if (!["create", "reuse-branch"].includes(plan.action)) return done({ action: plan.action, reason: plan.reason, pr: plan.number ? { number: plan.number, url: plan.url } : null, duplicates: plan.duplicates ?? [], deadLinks: dead });
    if (!plan.branch.startsWith(BRANCH_PREFIX)) throw new Error(`refusing to push ${plan.branch}`);
    result.branch = plan.branch;
    if (plan.action === "create") {
      result.stage = "branch";
      fs.writeFileSync(path.join(a.target, FILE), plan.content);
      git("switch", "-q", "-c", plan.branch);
      git("add", FILE);
      const changed = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
      if (changed.join() !== FILE) throw new Error(`unexpected files staged: ${changed.join(", ")}`);
      git("-c", "user.name=lohith-portfolio-engineering[bot]", "-c", "user.email=lohith-portfolio-engineering[bot]@users.noreply.github.com", "commit", "-q", "-m", `Resource library: +${plan.additions.length} / -${plan.removals.length} (FORGE proposal)`);
      git("push", "-q", "origin", `HEAD:refs/heads/${plan.branch}`); // never --force: an existing name means the same content
    }
    result.stage = "pr";
    const title = `Resource library update ${proposal.date} (FORGE proposal)`;
    const { value: pr, attempts } = await withRetries(() => gh(prToken, `/repos/${repo}/pulls`, { method: "POST", body: { head: plan.branch, base: "main", title, body: prBody(plan, proposal.runUrl), draft: true } }));
    return done({ action: "created", stage: "done", reusedBranch: plan.action === "reuse-branch", pr: { number: pr.number, url: pr.html_url }, attempts, additions: plan.additions.length, removals: plan.removals.length, duplicates: plan.duplicates, deadLinks: dead });
  } catch (e) {
    return done({ action: "failed", error: String(e.message ?? e).slice(0, 500), attempts: e.attempts ?? null });
  }
}

/** The FORGE line of this run's record, rewritten from the publication result (or its absence). */
export function applyResult(run, result) {
  const forge = run?.agents?.find((x) => x.agent === "FORGE");
  if (!forge) return null;
  const r = result ?? { action: "failed", stage: "unknown", error: "the publication job did not report a result" };
  const base = forge.summary.replace(/ Publication: .*$/, "");
  const line = {
    created: () => `Publication: draft PR #${r.pr.number} opened${r.reusedBranch ? " from the existing branch" : ""}${r.attempts > 1 ? ` after ${r.attempts} attempts` : ""}.`,
    exists: () => `Publication: not opened, ${r.reason}.`,
    held: () => `Publication: held, ${r.reason}.`,
    "no-change": () => `Publication: nothing opened, ${r.reason}.`,
    failed: () => `Publication: FAILED at ${r.stage}${r.branch ? ` (branch ${r.branch} pushed, no PR)` : ""}: ${r.error}`,
  }[r.action]?.() ?? `Publication: unknown result ${r.action}.`;
  forge.summary = `${base} ${line}`;
  forge.findings = (forge.findings ?? []).filter((f) => !/^(Proposal branch ready|Pull request #|Publication failed)/.test(f.title));
  if (r.action === "created" || r.action === "exists") forge.findings.unshift({ title: `Pull request #${r.pr.number}`, url: r.pr.url, detail: "draft; the owner reviews and merges to publish" });
  if (r.action === "failed") {
    forge.status = "failure";
    forge.errors = [...(forge.errors ?? []), `publication: ${r.error}`];
    forge.findings.unshift({ title: "Publication failed", url: run.runUrl, detail: r.error });
    run.status = "failure";
  }
  run.pr = r.pr ? { action: r.action, number: r.pr.number, url: r.pr.url } : { action: r.action, reason: r.reason ?? r.error };
  return forge;
}

async function record(a) {
  const result = fs.existsSync(a.result) ? json(a.result) : null;
  const file = path.join(a["data-dir"], "activity.json");
  const activity = json(file);
  const id = `gh-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? 1}`;
  const run = activity.runs.find((r) => r.id === id);
  if (!applyResult(run, result)) throw new Error(`run ${id} has no FORGE entry on agent-data`);
  fs.writeFileSync(file, JSON.stringify(activity, null, 2) + "\n");
  const git = gitIn(a["data-dir"]);
  git("add", "activity.json");
  git("-c", "user.name=portfolio-agents[bot]", "-c", "user.email=portfolio-agents@users.noreply.github.com", "commit", "-q", "-m", `FORGE publication for ${id}: ${result?.action ?? "no result"}`);
  git("push", "-q", "origin", "HEAD:refs/heads/agent-data");
  const failed = !result || result.action === "failed";
  console.log(run.agents.find((x) => x.agent === "FORGE").summary);
  if (failed && process.env.GH_TOKEN) {
    const repo = process.env.GITHUB_REPOSITORY;
    const title = "[forge] Resource publication failed";
    const body = `FORGE prepared a resource-library change but could not publish it.\n\n- Run: ${run.runUrl}\n- Stage: ${result?.stage ?? "unknown"}\n- Error: ${result?.error ?? "the publication job did not report a result"}\n${result?.branch ? `- Branch already pushed: \`${result.branch}\` (the next run reuses it; nothing is force-pushed)\n` : ""}\nNo automatic retry beyond ${PR_ATTEMPTS} attempts for server errors. Close this issue once publication works again.`;
    const open = await gh(process.env.GH_TOKEN, `/repos/${repo}/issues?state=open&labels=forge&per_page=50`);
    const existing = open.find((i) => i.title === title && !i.pull_request);
    if (existing) await gh(process.env.GH_TOKEN, `/repos/${repo}/issues/${existing.number}/comments`, { method: "POST", body: { body } });
    else await gh(process.env.GH_TOKEN, `/repos/${repo}/issues`, { method: "POST", body: { title, body, labels: ["forge"] } });
  }
  if (failed) {
    console.log(`::error::FORGE publication failed: ${result?.error ?? "no result"}`);
    process.exitCode = 1;
  }
}

if (process.argv[1]?.endsWith("forge-publish.mjs")) {
  const [cmd, ...rest] = process.argv.slice(2);
  const a = args(rest);
  (cmd === "publish" ? publish(a).then((r) => { console.log(JSON.stringify(r, null, 2)); if (r.action === "failed") process.exitCode = 1; }) : cmd === "record" ? record(a) : Promise.reject(new Error("usage: publish|record"))).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
