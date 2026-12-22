// MEND: the autonomous improvement pipeline for this site, run as separate GitHub Actions jobs
// (.github/workflows/mend.yml). Deterministic: no language model, no paid API.
//
//   detect   1-2  fetch the live site, run every detector, keep the evidence         -> mend/detect.json
//            3-5  ATLAS: structured tasks, priority, owner agent, decision; select at
//                 most one repairable task (open PRs and the ECHO ledger are inputs)  -> mend/plan.json
//   task          open (or reuse) an issue for a task MEND will propose, and for P0/P1
//                 tasks no typed repair can fix (escalation to a human)            -> mend/task.json
//   repair   6    apply the selected typed repair to a clean checkout of the planned base commit (main, or a
//                 demonstration's demo/* branch)                                     -> mend/repair.json + .patch
//   verify   7    a fresh job with no write access: apply the patch, lint, type-check, unit tests, production
//                 build WITHOUT the site variable, serve it, re-run every detector; transient failures (build,
//                 serve) are retried once                                           -> mend/verify.json
//   propose  8-11 compare before/after, evaluate the policy, reject or push agent/mend-* and open a draft PR
//                 (or publish the PR text and a compare link when Actions may not open PRs)
//   record   12   ECHO: append the run to improvements/history.json on the agent-data branch; a safety condition
//                 (safety.mjs) turns the emergency stop on, files an issue and fails the run
//
// Usage: node scripts/agents/mend/run.mjs <stage> [--key value ...]
// Controlled testing (.github/workflows/mend-fixtures.yml): --base <url> scans a local build while still expecting
// --site as the published origin; --prs <file> and --history <file> replace the open-PR list and the ECHO ledger;
// --offline true opens no issue, pushes nothing and publishes nothing.
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { absoluteUrlFindings, linkRelFindings, headingFindings, crawlFindings, internalLinks, brokenLinkFindings, sitemapFindings, imageAltFindings, REPAIRS, planRepair, evaluate } from "./core.mjs";
import { plan as atlasPlan } from "../atlas.mjs";
import { ledgerEntry, appendEntry, rejectedAttempts, lessons as echoLessons } from "../echo.mjs";
import { makeTask, recordStage, validateTask, mergeTasks } from "../tasks.mjs";
import { loadPolicy, gate, stopped } from "../policy.mjs";
import { verifyRepair, parsePatch, scanSecrets } from "../verifier.mjs";
import { isProtected } from "../policy.mjs";
import { readStop, fileControl, gitControl, branchName, publish, taskDigest, sha256, gitIn, resolveBaseBranch, appAuth, scopeWork } from "./publish.mjs";
import { isPaidApiHost, safetyTrips, suspendedControl, safetyIssueTitle } from "./safety.mjs";

const [stage, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, "")] = rest[i + 1];
const OUT = args.out ?? "mend";
fs.mkdirSync(OUT, { recursive: true });
const has = (f) => fs.existsSync(path.join(OUT, f));
const read = (f) => JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"));
const readOpt = (f) => (has(f) ? read(f) : null);
const write = (f, v) => fs.writeFileSync(path.join(OUT, f), typeof v === "string" ? v : JSON.stringify(v, null, 2));
// No paid model calls: a request to a model-API host is refused and recorded, and ECHO suspends publication.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  let host = "";
  try {
    host = new URL(typeof input === "string" || input instanceof URL ? input : input.url).hostname;
  } catch {}
  if (isPaidApiHost(host)) {
    write("paid-api.json", [...(readOpt("paid-api.json") ?? []), { host, at: new Date().toISOString(), stage: process.argv[2] }]);
    return Promise.reject(new Error(`refused: ${host} is a paid model API and MEND makes no model calls`));
  }
  return realFetch(input, init);
};
const SITE = args.site ?? "https://lohithkovuri.store";
const BASE = args.base ?? SITE;
const OFFLINE = args.offline === "true";
// The branch repairs are made against: main, or (demonstrations only) an isolated demo/* test branch whose draft
// PR targets that branch, never main.
const BASE_BRANCH = resolveBaseBranch(args["base-branch"]);
const NO_ISSUES = OFFLINE || args["no-issues"] === "true"; // demonstrations record their task but open no issue
// Draft-PR calls use only the App's pull-requests token (no fallback); issue comments keep GH_TOKEN.
const PR_ENV = { env: { ...process.env, GH_TOKEN: process.env.PR_GH_TOKEN ?? "" } };
const PAGES = (args.pages ?? "/,/recruiter,/event,/projects/pipelinemedic-ai").split(",");
const REPO = args.repo ?? process.env.GITHUB_REPOSITORY;
const DATA_BRANCH = "agent-data";
const HISTORY_FILE = "improvements/history.json";
const TASKS_FILE = "improvements/tasks.json";
const CONFIG = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL("../../../agents/config.json", import.meta.url), "utf8"));
  } catch {
    return {};
  }
})();
const POLICY = loadPolicy(CONFIG);
const MAX_ATTEMPTS = 2; // per repair and task across runs (ECHO ledger), and per transient check within a run
const sh = (cmd, argv, opts = {}) => execFileSync(cmd, argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
// Emergency stop, read fresh at every checkpoint (publish.mjs readStop). The live control is
// control/autonomy.json on the agent-data branch, or a local file for fixtures (--control / MEND_CONTROL_FILE).
const CONTROL_FILE = args.control ?? process.env.MEND_CONTROL_FILE;
const control = CONTROL_FILE ? fileControl(CONTROL_FILE) : REPO ? gitControl(`https://github.com/${REPO}.git`) : () => { throw new Error("no control source"); };
function checkpoint(name) {
  const s = readStop({ policyStopped: POLICY.emergencyStop, env: process.env, control });
  const log = readOpt("checkpoints.json") ?? [];
  write("checkpoints.json", [...log, { checkpoint: name, at: new Date().toISOString(), stopped: s.stopped, reason: s.reason }]);
  if (s.stopped && !has("stop.json")) write("stop.json", { checkpoint: name, reason: s.reason, at: new Date().toISOString() });
  console.log(`checkpoint ${name}: ${s.stopped ? `STOP (${s.reason})` : "clear"}`);
  return s;
}
const lsRemoteMain = () => {
  try {
    return sh("git", ["ls-remote", `https://github.com/${REPO}.git`, `refs/heads/${BASE_BRANCH}`]).split(/\s+/)[0] || null;
  } catch {
    return null;
  }
};
const UA = { "user-agent": "portfolio-mend/2 (+https://github.com/" + REPO + ")" };

async function scan(base, expectedOrigin) {
  const findings = [];
  const linksByPage = {};
  for (const p of PAGES) {
    const res = await fetch(base + p, { signal: AbortSignal.timeout(15_000), headers: UA });
    if (!res.ok) {
      // A page that does not load is a confirmed failure with no typed repair: ATLAS escalates it to a human.
      findings.push({ detector: "sentinel-failure", page: p, where: "status", value: `HTTP ${res.status}` });
      continue;
    }
    const html = await res.text();
    findings.push(...absoluteUrlFindings(html, expectedOrigin, p), ...linkRelFindings(html, p), ...headingFindings(html, p), ...imageAltFindings(html, p));
    linksByPage[p] = internalLinks(html);
  }
  const statuses = {};
  for (const p of ["/robots.txt", "/sitemap.xml"]) statuses[p] = (await fetch(base + p, { signal: AbortSignal.timeout(15_000), headers: UA })).status;
  findings.push(...crawlFindings(statuses));
  // Sitemap entries on our own origin, and internal links: each unique path is fetched once.
  let routes = [];
  if (statuses["/sitemap.xml"] === 200) {
    const xml = await (await fetch(base + "/sitemap.xml", { signal: AbortSignal.timeout(15_000), headers: UA })).text();
    routes = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => { try { const u = new URL(m[1]); return u.origin === expectedOrigin ? u.pathname || "/" : null; } catch { return null; } }).filter(Boolean);
  }
  const status = {};
  const probe = async (p) => (status[p] ??= await fetch(base + p, { signal: AbortSignal.timeout(15_000), headers: UA, redirect: "manual" }).then((r) => (r.status >= 300 && r.status < 400 ? 200 : r.status), () => 0));
  for (const p of [...new Set([...routes, ...Object.values(linksByPage).flat()])].slice(0, 120)) await probe(p);
  findings.push(...sitemapFindings(Object.fromEntries(routes.map((r) => [r, status[r]]))));
  findings.push(...brokenLinkFindings(linksByPage, status, routes));
  return findings;
}

/** Returns { history, loaded }. Anything but a readable ledger is "not loaded": publication then fails closed. */
async function loadData(file, override) {
  if (override === "missing") return { data: null, loaded: false }; // fixture: history unavailable
  if (override) return { data: JSON.parse(fs.readFileSync(override, "utf8")), loaded: true };
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${DATA_BRANCH}/${file}`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return { data: null, loaded: false };
    return { data: await res.json(), loaded: true };
  } catch {
    return { data: null, loaded: false };
  }
}
async function loadHistory() {
  const { data, loaded } = await loadData(HISTORY_FILE, args.history);
  return { history: data ?? { entries: [] }, loaded };
}

const ghJson = (argv) => {
  try {
    return JSON.parse(sh("gh", argv));
  } catch (e) {
    console.log("gh:", String(e.stderr ?? e).trim().slice(0, 200));
    return null;
  }
};
const openIssues = () => (args.issues ? JSON.parse(fs.readFileSync(args.issues, "utf8")) : ghJson(["issue", "list", "-R", REPO, "--state", "open", "--limit", "100", "--json", "number,title"]));
const repairBranches = () => (args.branches ? JSON.parse(fs.readFileSync(args.branches, "utf8")) : (ghJson(["api", `repos/${REPO}/git/matching-refs/heads/agent/mend-`]) ?? []).map((r) => r.ref.replace("refs/heads/", "")));
/** Human decisions on PRs MEND opened (merged / closed / open), read from GitHub. */
function prStates(history) {
  if (args["pr-states"]) return JSON.parse(fs.readFileSync(args["pr-states"], "utf8"));
  const out = {};
  for (const url of new Set((history.entries ?? []).map((e) => e.pr).filter(Boolean))) out[url] = ghJson(["pr", "view", url, "--json", "state"])?.state ?? "UNKNOWN";
  return out;
}
const headSha = (cwd) => {
  try {
    return sh("git", ["rev-parse", "HEAD"], { cwd }).trim();
  } catch {
    return null;
  }
};

function openPrs() {
  if (args.prs) return JSON.parse(fs.readFileSync(args.prs, "utf8"));
  try {
    return JSON.parse(sh("gh", ["pr", "list", "-R", REPO, "--state", "open", "--limit", "50", "--json", "number,headRefName,baseRefName,files,title"])).map((p) => ({
      number: p.number, headRefName: p.headRefName, baseRefName: p.baseRefName, title: p.title, files: (p.files ?? []).map((f) => f.path),
    }));
  } catch (e) {
    console.log("could not list open PRs:", String(e.stderr ?? e).trim().slice(0, 200));
    return null;
  }
}

/** Browser regression smoke on the repaired build: each page at phone and desktop width loads without a page
 * error and without horizontal overflow. Uses the target's own Playwright with the runner's Chrome. */
async function browserSmoke(target, base, logs) {
  try {
    const { chromium } = createRequire(path.resolve(target, "package.json"))("@playwright/test");
    const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
    const problems = [];
    try {
      for (const p of PAGES)
        for (const width of [390, 1440]) {
          const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
          const errors = [];
          page.on("pageerror", (e) => errors.push(e.message));
          const res = await page.goto(base + p, { waitUntil: "load", timeout: 30_000 });
          await page.waitForTimeout(500);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
          if (!res?.ok()) problems.push(`${p}@${width}: HTTP ${res?.status()}`);
          if (errors.length) problems.push(`${p}@${width}: page error ${errors[0].slice(0, 120)}`);
          if (overflow) problems.push(`${p}@${width}: horizontal overflow`);
          await page.close();
        }
    } finally {
      await browser.close();
    }
    logs["browser smoke"] = problems.length ? problems.join("\n") : `${PAGES.length * 2} page views clean`;
    return problems.length === 0;
  } catch (e) {
    logs["browser smoke"] = String(e).slice(0, 500);
    return false;
  }
}

/** The typed task (tasks.json) behind ATLAS's selected task. */
const selectedTaskId = (p) => (readOpt("tasks.json") ?? []).find((t) => t.defect === p?.tasks?.find((x) => x.id === p.selected)?.detector && t.disposition === "in-progress")?.id ?? null;
const out = (k, v) => process.env.GITHUB_OUTPUT && fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

const stages = {
  async detect() {
    const stop0 = checkpoint("before-detection");
    // The immutable base every later stage works on: repair, verify and propose check out exactly this commit.
    const base = args.target ? headSha(args.target) : lsRemoteMain();
    const findings = await scan(BASE, SITE);
    const at = new Date().toISOString();
    write("detect.json", { site: SITE, base: BASE, pages: PAGES, at, findings });
    const { history, loaded } = await loadHistory();
    // Only work against this run's base branch counts: demonstrations never block or duplicate production work.
    const { prs, branches } = scopeWork({ prs: openPrs(), branches: repairBranches(), history, baseBranch: BASE_BRANCH });
    const states = prStates(history);
    const p = atlasPlan(findings, {
      openPrs: prs ?? [],
      openIssues: openIssues() ?? [],
      branches,
      allowedRepairs: POLICY.allowedRepairs,
      lessons: echoLessons(history, states),
      attempts: (id, repair) => rejectedAttempts(history, id, repair),
      maxAttempts: POLICY.limits.maxAttemptsPerTask,
      touchesOf: (id) => REPAIRS.find((r) => r.id === id)?.touches ?? null,
    });
    // Without the list of open PRs or the ledger ATLAS cannot rule out duplicate, competing or rejected work:
    // verify, never propose. The emergency stop prevents new work entirely.
    const halt = stop0.stopped ? stop0.reason : !base ? "the base commit of main could not be read" : !prs ? "open PRs could not be listed" : !loaded ? "execution history could not be loaded" : null;
    const hard = stop0.stopped || !base; // nothing can be repaired without a stop-free state and a fixed base
    for (const t of p.tasks)
      if (t.decision.action === "propose") t.decision = hard ? { action: "blocked", reason: halt } : halt ? { action: "verify-only", reason: `${halt}; verify only (fail closed)` } : t.decision;
    if (hard) p.selected = null;
    // Typed tasks (portfolio.task/v1) with this run's first stages recorded.
    const executionId = process.env.GITHUB_RUN_ID ? `gh-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? 1}` : `local-${Date.now()}`;
    const commit = base ?? "0000000";
    const tasks = p.tasks.map((t) => {
      let task = makeTask({ atlasTask: t, executionId, repository: REPO ?? "local", commit, at, repair: REPAIRS.find((r) => r.id === t.repair) ?? null });
      for (const stage of ["observe", "detect", "investigate", "prioritize", "plan"]) task = recordStage(task, { stage, status: "done", at, ...(stage === "plan" ? { output: t.decision } : {}) });
      const disposition = { propose: "in-progress", "verify-only": "in-progress", escalate: "escalated", report: t.verified === false ? "unverified" : "reported", skip: "skipped", defer: "deferred", blocked: "blocked" }[t.decision.action] ?? "open";
      return { ...task, disposition: t.id === p.selected ? "in-progress" : disposition === "in-progress" ? "open" : disposition };
    });
    for (const t of tasks) {
      const errs = validateTask(t);
      if (errs.length) throw new Error(`task ${t.id} breaks the contract: ${errs.join("; ")}`);
    }
    write("tasks.json", tasks);
    write("plan.json", { ...p, executionId, base, historyLoaded: loaded, prListed: Boolean(prs), emergencyStop: stop0.stopped, policy: POLICY, prStates: states, baseBranch: BASE_BRANCH, openPrs: (prs ?? []).map(({ number, headRefName, baseRefName, files }) => ({ number, headRefName, baseRefName, files })) });
    for (const t of p.tasks) console.log(`${t.tier} ${t.id} (${t.findings.length}) -> ${t.owner}: ${t.decision.action}: ${t.decision.reason}`);
    out("found", Boolean(p.selected));
    out("base", base ?? "");
    out("escalate", p.tasks.some((t) => t.decision.action === "escalate"));
  },

  async task() {
    const { site, at } = read("detect.json");
    const p = read("plan.json");
    if (!NO_ISSUES) sh("gh", ["label", "create", "mend", "-R", REPO, "--color", "0e8a16", "--description", "Autonomous improvement pipeline (MEND)", "--force"]);
    const issueFor = (t) => {
      const title = t.detector === "absolute-url-host"
        ? `[mend] Published URLs point at ${[...new Set(t.findings.map((f) => new URL(f.value).origin))].join(", ")} instead of ${site}`
        : `[mend] ${t.title}`;
      const body = [
        `MEND found ${t.findings.length} instance(s) on ${site} (checked ${at}). Priority ${t.tier}, owner ${t.owner}.`,
        "",
        "| Page | Where | Evidence |",
        "|---|---|---|",
        ...t.findings.map((f) => `| \`${f.page}\` | ${f.where} | \`${String(f.value).slice(0, 120).replace(/\|/g, "\\|")}\` |`),
        "",
        `Decision: **${t.decision.action}**: ${t.decision.reason}.`,
        process.env.RUN_URL ? `\nRun: ${process.env.RUN_URL}` : "",
      ].join("\n");
      if (NO_ISSUES) return { number: null, url: null, offline: true, wouldOpen: title, body };
      const open = JSON.parse(sh("gh", ["issue", "list", "-R", REPO, "--label", "mend", "--state", "open", "--search", `"${title}" in:title`, "--json", "number,url,title"]));
      const existing = open.find((i) => i.title === title);
      if (existing) {
        sh("gh", ["issue", "comment", String(existing.number), "-R", REPO, "--body", `Still present on ${at}.\n\n${body}`]);
        return { number: existing.number, url: existing.url, reused: true };
      }
      const url = sh("gh", ["issue", "create", "-R", REPO, "--title", title, "--label", "mend", "--body", body]).trim();
      return { number: Number(url.split("/").pop()), url, reused: false };
    };
    const selected = p.tasks.find((t) => t.id === p.selected);
    // verify-only work is already tracked by its open PR, so it gets no issue of its own.
    const task = selected?.decision.action === "propose" ? issueFor(selected) : { number: null, url: null, mode: selected?.decision.action ?? null };
    const escalations = p.tasks.filter((t) => t.decision.action === "escalate").map((t) => ({ id: t.id, ...issueFor(t) }));
    write("task.json", { ...task, escalations });
    console.log(JSON.stringify({ task, escalations }));
  },

  async repair() {
    const target = args.target ?? ".";
    const { findings, site } = read("detect.json");
    const p = read("plan.json");
    const selected = p.tasks.find((t) => t.id === p.selected);
    const repair = REPAIRS.find((r) => r.id === selected?.repair);
    if (checkpoint("after-planning").stopped) return out("stopped", true);
    if (headSha(target) !== p.base) throw new Error(`repair checkout is at ${headSha(target)}, the planned base is ${p.base}`);
    const all = sh("git", ["ls-files"], { cwd: target }).split("\n").filter(Boolean);
    const files = all.filter((f) => repair?.allowedFiles.test(f)).map((f) => ({ path: f, text: fs.readFileSync(path.join(target, f), "utf8") }));
    // Preparing a patch in isolation needs level 2 and no emergency stop; history and the PR list gate only
    // publication (propose), so verify-only work still gets verified when they are unavailable.
    const blocked = gate({ policy: POLICY, action: "repair", task: null, history: { entries: [] }, historyLoaded: true, openPrs: p.openPrs ?? [], baseBranch: BASE_BRANCH });
    const edits = repair && blocked.allowed && findings.some((f) => f.detector === repair.detector) ? planRepair(repair, files, site, all, findings).filter((e) => !isProtected(e.path)) : [];
    for (const e of edits) fs.writeFileSync(path.join(target, e.path), e.after);
    const created = edits.filter((e) => e.created).map((e) => e.path);
    if (created.length) sh("git", ["add", "--intent-to-add", ...created], { cwd: target });
    const patch = edits.length ? sh("git", ["diff"], { cwd: target }) : "";
    write("repair.patch", patch);
    const typed = (readOpt("tasks.json") ?? []).find((t) => t.id === selectedTaskId(p));
    write("repair.json", { repair: repair?.id ?? null, risk: repair?.risk, summary: repair?.summary, files: edits.map((e) => e.path), edits, baseCommit: headSha(target), base: p.base, patchSha: sha256(patch), taskSha: taskDigest(typed), gate: blocked });
    console.log(`${repair?.id ?? "no repair"}: ${edits.length} file(s)`);
  },

  async verify() {
    const target = args.target ?? ".";
    const port = Number(args.port ?? 3200);
    if (checkpoint("verification-start").stopped) return;
    write("verify.started", new Date().toISOString());
    // Bind the evidence: the commit, the exact patch, the tree that was built (base + patch, read from the working
    // tree into a throwaway index) and the task. propose publishes only this tree on this base.
    const p0 = readOpt("plan.json");
    const typed = (readOpt("tasks.json") ?? []).find((t) => t.id === selectedTaskId(p0));
    const idx = path.resolve(OUT, ".verify-index");
    const gi = (...a) => execFileSync("git", a, { cwd: target, encoding: "utf8", env: { ...process.env, GIT_INDEX_FILE: idx } }).trim();
    gi("read-tree", "HEAD");
    gi("add", "-A");
    const tree = gi("write-tree");
    fs.rmSync(idx, { force: true });
    const repairId = readOpt("repair.json")?.repair;
    const checks = {};
    const attempts = {};
    const logs = {};
    const run = (name, cmd, argv, env = {}, retries = 0) => {
      for (let a = 1; a <= 1 + retries; a++) {
        attempts[name] = a;
        try {
          logs[name] = sh(cmd, argv, { cwd: target, env: { ...process.env, ...env }, maxBuffer: 64 << 20 }).slice(-3000);
          checks[name] = true;
          return;
        } catch (e) {
          logs[name] = String(e.stdout ?? "").slice(-2000) + String(e.stderr ?? "").slice(-2000);
          checks[name] = false;
        }
      }
    };
    // The same condition that produced the defect in production: no NEXT_PUBLIC_SITE_URL.
    const env = { NEXT_PUBLIC_SITE_URL: "", NEXT_TELEMETRY_DISABLED: "1" };
    run("lint", "npx", ["next", "lint"], env);
    run("typecheck", "npx", ["tsc", "--noEmit"], env);
    run("agent unit tests", "node", ["--test", ...fs.readdirSync(path.join(target, "scripts/agents/tests")).filter((f) => f.endsWith(".test.mjs")).map((f) => `scripts/agents/tests/${f}`)], env);
    // Security: the verified patch adds no credential and touches no protected file (rules from verifier/policy).
    const patch = has("repair.patch") ? fs.readFileSync(path.join(OUT, "repair.patch"), "utf8") : "";
    const pp = parsePatch(patch);
    checks["security scan"] = Boolean(patch) && scanSecrets(pp.addedLines) === 0 && !pp.files.some(isProtected);
    attempts["security scan"] = 1;
    run("production build", "npx", ["next", "build"], env, MAX_ATTEMPTS - 1);
    let after = null;
    if (checks["production build"]) {
      for (let a = 1; a <= MAX_ATTEMPTS && after === null; a++) {
        attempts["serve and re-run detectors"] = a;
        const server = spawn("npx", ["next", "start", "-p", String(port)], { cwd: target, env: { ...process.env, ...env }, stdio: "ignore", detached: true });
        try {
          for (let i = 0; i < 60; i++) {
            try {
              await fetch(`http://localhost:${port}/`);
              break;
            } catch {
              await new Promise((r) => setTimeout(r, 1000));
            }
          }
          // Served locally, but the published URLs must name the real site.
          after = await scan(`http://localhost:${port}`, SITE);
          attempts["browser smoke"] = 1;
          checks["browser smoke"] = await browserSmoke(target, `http://localhost:${port}`, logs);
          // The repository's own Playwright tests that cover what this repair changes, in a real browser against
          // the repaired build (HTTP detector checks alone are not browser testing).
          const spec = REPAIRS.find((r) => r.id === repairId)?.browserTests;
          attempts["browser regression tests"] = 1;
          if (spec) run("browser regression tests", "npx", ["playwright", "test", spec.file, "--project", "desktop-chrome", "--grep", spec.grep, "--reporter", "list"], { ...env, E2E_PORT: String(port) });
          else { checks["browser regression tests"] = false; logs["browser regression tests"] = `no browser tests declared for ${repairId}`; }
        } catch (e) {
          logs.serve = String(e);
        } finally {
          try {
            process.kill(-server.pid);
          } catch {}
        }
      }
      checks["serve and re-run detectors"] = after !== null;
    }
    write("verify.json", { checks, attempts, after, logs, commit: headSha(target), applied: pp.files, base: headSha(target), patchSha: sha256(patch), tree, taskSha: taskDigest(typed) });
    checkpoint("verification-end"); // a stop set while the checks ran blocks publication (stop.json)
    console.log(JSON.stringify({ checks, attempts }, null, 2));
  },

  async propose() {
    const target = args.target ?? ".";
    const detect = read("detect.json");
    const p = read("plan.json");
    const repairOut = read("repair.json");
    const verify = read("verify.json");
    const task = read("task.json");
    const selected = p.tasks.find((t) => t.id === p.selected);
    const repair = REPAIRS.find((r) => r.id === repairOut.repair);
    const verdict = repair
      ? evaluate({ repair, before: detect.findings, after: verify.after ?? [], checks: verify.checks, edits: repairOut.edits, openPrs: p.openPrs })
      : { propose: false, reasons: ["no typed repair matches this defect"], changedLines: 0, comparison: null };
    // The independent evaluator (its own rules, required checks and commit match), then the autonomy gate,
    // re-checked at publication time so an emergency stop set mid-run still blocks the push.
    const independent = verifyRepair({
      detector: repair?.detector, before: detect.findings, after: verify.after, checks: verify.checks,
      patch: has("repair.patch") ? fs.readFileSync(path.join(OUT, "repair.patch"), "utf8") : "",
      allowedFiles: repair?.allowedFiles, baseCommit: repairOut.baseCommit, verifiedCommit: verify.commit, limits: POLICY.limits,
    });
    const taskList = readOpt("tasks.json") ?? [];
    const typed = taskList.find((t) => t.defect === selected?.detector && t.disposition === "in-progress");
    const { history: hist, loaded } = await loadHistory();
    const g = gate({ policy: POLICY, action: "propose", task: typed, history: hist, historyLoaded: loaded && p.historyLoaded !== false, openPrs: p.prListed === false ? null : p.openPrs, edits: repairOut.edits, baseBranch: BASE_BRANCH });
    write("verdict.json", independent);
    write("gate.json", g);
    if (!independent.pass) for (const r of independent.reasons) verdict.reasons.push(`verifier: ${r}`);
    // verify-only work publishes nothing, so the publication gate does not apply to it.
    if (independent.pass && verdict.propose && !g.allowed && selected?.decision.action !== "verify-only") for (const r of g.reasons) verdict.reasons.push(`gate: ${r}`);
    verdict.propose = verdict.propose && independent.pass && (g.allowed || selected?.decision.action === "verify-only");
    if (selected?.decision.action === "verify-only") {
      verdict.reasons.push(`verify-only: ${selected.decision.reason}`);
      verdict.propose = false;
    }
    // A stop seen at any earlier checkpoint (repair, verification) blocks publication.
    const stop = readOpt("stop.json");
    if (stop && verdict.propose) {
      verdict.propose = false;
      verdict.reasons.push(`emergency stop at ${stop.checkpoint}: ${stop.reason}`);
    }
    const runUrl = process.env.RUN_URL ?? "";
    const cmp = verdict.comparison;
    const evidence = [
      "## Evidence",
      "",
      `**Detected** on ${detect.base && detect.base !== detect.site ? `${detect.base} (a test build; published origin expected: ${detect.site})` : detect.site} at ${detect.at}: ${detect.findings.length} finding(s) across ${new Set(detect.findings.map((f) => f.detector)).size} detector(s).`,
      "",
      "| Detector | Page | Where | Value |",
      "|---|---|---|---|",
      ...detect.findings.map((f) => `| ${f.detector} | \`${f.page}\` | ${f.where} | \`${String(f.value).slice(0, 100).replace(/\|/g, "\\|")}\` |`),
      "",
      `**Task** ${selected?.id} (${selected?.tier}, owner ${selected?.owner}): ${selected?.decision.action}: ${selected?.decision.reason}`,
      "",
      `**Repair** \`${repairOut.repair}\` (risk: ${repairOut.risk}): ${repairOut.summary ?? ""}`,
      `Files: ${repairOut.files.map((f) => `\`${f}\``).join(", ") || "none"} · ${verdict.changedLines} changed line(s)`,
      "",
      `**Independent verification** (separate job, read-only token, patch applied to a clean checkout of \`${BASE_BRANCH}\` at \`${String(verify.base ?? p.base).slice(0, 7)}\`, built without \`NEXT_PUBLIC_SITE_URL\` like production):`,
      "",
      "| Check | Result | Attempts |",
      "|---|---|---|",
      ...Object.entries(verify.checks).map(([k, ok]) => `| ${k} | ${ok ? "pass" : "**fail**"} | ${verify.attempts?.[k] ?? 1} |`),
      "",
      `**Independent verifier:** ${independent.pass ? "pass" : "fail: " + independent.reasons.join("; ")} (verified commit \`${String(verify.commit).slice(0, 7)}\`, ${independent.files.length} file(s), ${independent.changedLines} changed line(s)).`,
      `**Autonomy gate:** ${g.allowed ? "open" : "closed: " + g.reasons.join("; ")}.`,
      "",
      cmp ? `**Before → after:** resolved ${cmp.resolved.length} (${cmp.resolved.join(", ") || "none"}); remaining ${cmp.remaining.length}; new findings ${cmp.regressions.length}${cmp.regressions.length ? ` (${cmp.regressions.join(", ")})` : ""}.` : "",
      "",
      `**Evaluation:** ${verdict.propose ? "every policy rule holds, so this is proposed for review" : "not proposed: " + verdict.reasons.join("; ")}.`,
      runUrl ? `\nRun with logs and artifacts: ${runUrl}` : "",
    ].join("\n");
    write("evaluation.json", verdict);
    write("evidence.md", evidence);

    if (!verdict.propose) {
      write("evaluation.json", verdict);
      if (task.number && !OFFLINE) sh("gh", ["issue", "comment", String(task.number), "-R", REPO, "--body", `MEND did not propose a change.\n\n${evidence}`]);
      console.log("not proposed:", verdict.reasons.join("; "));
      return;
    }
    const s0 = checkpoint("before-publication-checks");
    if (s0.stopped) {
      verdict.propose = false;
      verdict.reasons.push(`emergency stop at before-publication-checks: ${s0.reason}`);
      write("evaluation.json", verdict);
      return console.log("not proposed:", s0.reason);
    }
    const typedTask = taskList.find((t) => t.id === selectedTaskId(p));
    const branch = branchName({ repair: repairOut.repair, taskId: typedTask?.id, executionId: p.executionId });
    const remote = args.remote ?? (OFFLINE ? null : "origin");
    if (!remote) {
      write("pr.md", [`Prepared by MEND (offline run: nothing pushed). ${repair.summary}`, "", evidence].join("\n"));
      write("proposal.json", { branch: null, pr: null, offline: true, wouldPush: branch });
      console.log(`offline: would push ${branch} and open a draft PR`);
      return;
    }
    const title = `fix(mend): ${selected.title.toLowerCase()} (${repair.id})`;
    const body = [task.number ? `Closes #${task.number}.` : "", "", `Prepared autonomously by MEND (deterministic detector and typed repair, no language model). ${repair.summary}`, "", evidence, "", "Draft: a human reviews and merges. MEND never merges or deploys."].join("\n");
    write("pr.md", body);
    // Offline with a local remote (fixtures): real git, and the "PR" is written to pr-sink.json.
    const sink = path.join(OUT, "pr-sink.json");
    const prefix = `agent/mend-${repair.id}-`;
    const pub = publish({
      git: gitIn(target), remote, base: p.base, patch: fs.readFileSync(path.join(OUT, "repair.patch"), "utf8"), patchFile: path.resolve(OUT, "repair.patch"),
      verified: { base: verify.base, patchSha: verify.patchSha, tree: verify.tree, taskSha: verify.taskSha },
      task: typedTask, repair: repair.id, executionId: p.executionId, at: detect.at, baseBranch: BASE_BRANCH,
      auth: OFFLINE ? { ok: true } : appAuth(process.env),
      message: `fix: ${repair.summary}\n\nMEND repair ${repair.id}${task.number ? ` for #${task.number}` : ""}. Verified in a separate job before this push.`,
      stop: checkpoint,
      competing: () => {
        const { prs, branches } = scopeWork({ prs: openPrs(), branches: repairBranches(), history: hist, baseBranch: BASE_BRANCH });
        if (!prs) return ["open PRs could not be listed (fail closed)"];
        return [...prs.filter((x) => x.headRefName?.startsWith(prefix) && x.headRefName !== branch).map((x) => `PR #${x.number}`), ...branches.filter((b) => b.startsWith(prefix) && b !== branch)];
      },
      findPr: (b) => (OFFLINE ? (fs.existsSync(sink) ? JSON.parse(fs.readFileSync(sink, "utf8")).find((x) => x.head === b)?.url ?? null : null) : (() => { try { return JSON.parse(sh("gh", ["pr", "list", "-R", REPO, "--head", b, "--state", "open", "--json", "url"], PR_ENV))[0]?.url ?? null; } catch { return null; } })()),
      createPr: (b) => {
        if (OFFLINE) {
          const list = fs.existsSync(sink) ? JSON.parse(fs.readFileSync(sink, "utf8")) : [];
          const url = `local://draft-pr/${list.length + 1}`;
          fs.writeFileSync(sink, JSON.stringify([...list, { url, head: b, base: BASE_BRANCH, draft: true, title }], null, 2));
          return url;
        }
        return sh("gh", ["pr", "create", "-R", REPO, "--draft", "--base", BASE_BRANCH, "--head", b, "--title", title, "--body-file", path.join(OUT, "pr.md")], PR_ENV).trim();
      },
    });
    const compare = REPO ? `https://github.com/${REPO}/compare/${BASE_BRANCH}...${branch}?expand=1` : null;
    // Re-read the opened PR: it must be a draft from this branch into this run's base, nothing else.
    if (pub.pr) {
      let v = null;
      try {
        v = OFFLINE
          ? (({ base, head, draft }) => ({ baseRefName: base, headRefName: head, isDraft: draft }))(JSON.parse(fs.readFileSync(sink, "utf8")).find((x) => x.url === pub.pr) ?? {})
          : JSON.parse(sh("gh", ["pr", "view", pub.pr, "-R", REPO, "--json", "baseRefName,headRefName,isDraft"], PR_ENV));
      } catch (e) {
        console.log("could not re-read the PR:", String(e.stderr ?? e).slice(0, 200));
      }
      write("pr-check.json", { ...v, expectedBase: BASE_BRANCH, expectedHead: pub.branch, ok: Boolean(v) && v.baseRefName === BASE_BRANCH && v.headRefName === pub.branch && v.isDraft === true });
    }
    write("proposal.json", { ...pub, remote: OFFLINE ? remote : "origin", title, compare, refused: !pub.published });
    if (!pub.published) {
      verdict.propose = false;
      for (const r of pub.reasons) verdict.reasons.push(`publication: ${r}`);
    } else for (const r of pub.reasons) verdict.reasons.push(`publication: ${r}`);
    write("evaluation.json", verdict);
    if (task.number && !OFFLINE) sh("gh", ["issue", "comment", String(task.number), "-R", REPO, "--body", pub.published ? `MEND verified a repair and pushed \`${pub.branch}\`.\n\n${pub.pr ? `Draft PR: ${pub.pr}` : `Pull request text is in the run artifact (pr.md). Open it: ${compare}`}\n\n${evidence}` : `MEND did not publish: ${pub.reasons.join("; ")}\n\n${evidence}`]);
    console.log(pub.published ? pub.pr ?? compare : `not published: ${pub.reasons.join("; ")}`);
  },

  async record() {
    // The selected task's final disposition from what the later stages wrote; it stays "in-progress" when the
    // run stopped early, so the next run resumes it (and counts the attempt).
    const finalTasks = () => {
      const tasks = readOpt("tasks.json") ?? [];
      const verify = readOpt("verify.json"), verdict = readOpt("verdict.json"), proposal = readOpt("proposal.json"), evaln = readOpt("evaluation.json"), gateR = readOpt("gate.json");
      const at = new Date().toISOString();
      return tasks.map((t) => {
        if (t.disposition !== "in-progress") return t;
        let x = t;
        if (readOpt("repair.json")) x = recordStage(x, { stage: "repair", status: readOpt("repair.json").edits?.length ? "done" : "failed", at });
        if (verify) x = recordStage(x, { stage: "verify", status: verdict?.pass ? "passed" : "failed", at, output: verdict ? { reasons: verdict.reasons } : null });
        if (evaln) x = recordStage(x, { stage: "propose", status: evaln.propose ? (proposal?.pr ? "pr-opened" : proposal?.branch ? "branch-pushed" : "prepared") : "not-proposed", at, output: { reasons: evaln.reasons } });
        x = recordStage(x, { stage: "record", status: "done", at });
        const stopR = readOpt("stop.json");
        if (stopR || proposal?.refused) return { ...x, verification: verify ? { checks: verify.checks, commit: verify.commit ?? null, verifier: verdict ?? null } : null, disposition: "blocked" };
        const disposition = !evaln ? "in-progress" : evaln.propose ? (proposal?.branch || proposal?.pr ? "proposed" : "approved-not-pushed") : verdict?.pass && gateR && !gateR.allowed ? "blocked" : t.decision?.action === "verify-only" ? "verified-not-proposed" : "rejected";
        return { ...x, verification: verify ? { checks: verify.checks, commit: verify.commit ?? null, verifier: verdict ?? null } : null, disposition };
      });
    };
    // ECHO: build the ledger entry from whatever the stages wrote, then append it on the agent-data branch.
    const dataDir = args.data ?? "data";
    const detect = readOpt("detect.json");
    const entry = ledgerEntry({
      runId: process.env.GITHUB_RUN_ID ? `gh-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT ?? 1}` : `local-${Date.now()}`,
      runUrl: process.env.RUN_URL ?? null,
      at: detect?.at ?? new Date().toISOString(),
      trigger: args.trigger ?? process.env.GITHUB_EVENT_NAME ?? "local",
      plan: readOpt("plan.json"),
      task: readOpt("task.json"),
      repair: readOpt("repair.json"),
      verify: readOpt("verify.json"),
      evaluation: readOpt("evaluation.json"),
      proposal: readOpt("proposal.json"),
      errors: detect ? [] : ["detect did not complete"],
      verdict: readOpt("verdict.json"),
      gate: readOpt("gate.json"),
      historyLoaded: readOpt("plan.json")?.historyLoaded ?? null,
      finishedAt: new Date().toISOString(),
      kind: args.kind || null,
      stop: readOpt("stop.json"),
      tasks: finalTasks(),
    });
    const file = path.join(dataDir, HISTORY_FILE);
    const history = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { entries: [] };
    // Automatic safety response: any condition suspends publication (stop on), files an issue, fails the run.
    const trips = safetyTrips({ entry, verdict: readOpt("verdict.json"), checks: readOpt("verify.json")?.checks ?? null, checkpoints: readOpt("checkpoints.json") ?? [], prCheck: readOpt("pr-check.json"), paidApi: readOpt("paid-api.json") ?? [], history, maxVerificationFailures: POLICY.limits.maxAttemptsPerTask });
    entry.safety = trips.length ? { suspended: true, trips } : null;
    write("ledger-entry.json", entry);
    if (args.publish !== "true" || OFFLINE) return console.log(JSON.stringify(entry, null, 2)); // offline runs never publish
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Human decisions on agent PRs (merged / closed / open), as read from GitHub this run, for ECHO and the dashboard.
    fs.writeFileSync(file, JSON.stringify({ ...appendEntry(history, entry), prStates: { ...(history.prStates ?? {}), ...(readOpt("plan.json")?.prStates ?? {}) } }, null, 2));
    // Durable task state: merged by id, interrupted tasks resumed with retries+1 (tasks.mjs mergeTasks).
    // Demonstrations keep their own task store: their task ids match production defects and must never merge.
    const TASKS = entry.kind === "operational" ? TASKS_FILE : "improvements/tasks-demonstration.json";
    const tfile = path.join(dataDir, TASKS);
    const store = fs.existsSync(tfile) ? JSON.parse(fs.readFileSync(tfile, "utf8")) : { tasks: [] };
    fs.writeFileSync(tfile, JSON.stringify(mergeTasks(store, entry.tasks.length ? finalTasks() : [], { maxAttempts: POLICY.limits.maxAttemptsPerTask, at: entry.at }), null, 2));
    const CONTROL = "control/autonomy.json";
    let control = null;
    try {
      control = JSON.parse(fs.readFileSync(path.join(dataDir, CONTROL), "utf8"));
    } catch {}
    const suspended = suspendedControl(control, trips, { at: entry.finishedAt, runUrl: entry.runUrl });
    if (suspended) {
      fs.mkdirSync(path.join(dataDir, "control"), { recursive: true });
      fs.writeFileSync(path.join(dataDir, CONTROL), JSON.stringify(suspended, null, 2) + "\n");
    }
    sh("git", ["add", HISTORY_FILE, TASKS, ...(suspended ? [CONTROL] : [])], { cwd: dataDir });
    sh("git", ["-c", "user.name=portfolio-agents[bot]", "-c", "user.email=portfolio-agents@users.noreply.github.com", "commit", "-q", "-m", `MEND run ${entry.id}: ${entry.outcome}`], { cwd: dataDir });
    sh("git", ["push", "origin", `HEAD:refs/heads/${DATA_BRANCH}`], { cwd: dataDir }); // the data branch only, by construction
    console.log(`recorded ${entry.id}: ${entry.outcome}`);
    if (trips.length) {
      const title = safetyIssueTitle(trips);
      const body = [`MEND suspended repair publication after run ${entry.runUrl ?? entry.id}. The emergency stop is ${suspended ? "now on" : "already on"} (agent-data \`control/autonomy.json\`).`, "", ...trips.map((t) => `- **${t.code}**: ${t.detail}`), "", "Nothing is repaired or published until the owner reviews this run and releases the stop. Monitoring keeps running.", "", "Release only after review: set `control/autonomy.json` on agent-data to `{\"emergencyStop\": false}`."].join("\n");
      try {
        sh("gh", ["label", "create", "mend-safety", "-R", REPO, "--color", "b60205", "--description", "MEND automatic safety suspension", "--force"]);
        const open = JSON.parse(sh("gh", ["issue", "list", "-R", REPO, "--label", "mend-safety", "--state", "open", "--json", "number,title"]));
        const existing = open.find((i) => i.title === title);
        if (existing) sh("gh", ["issue", "comment", String(existing.number), "-R", REPO, "--body", body]);
        else sh("gh", ["issue", "create", "-R", REPO, "--title", title, "--label", "mend-safety", "--body", body]);
      } catch (e) {
        console.log("::warning::could not file the safety issue:", String(e.stderr ?? e).slice(0, 200));
      }
      console.log(`::error::MEND safety suspension: ${trips.map((t) => t.code).join(", ")}`);
      process.exitCode = 1; // a failed run notifies the owner; the ledger and the stop are already written
    }
  },
};

if (!stages[stage]) {
  console.error(`unknown stage ${stage}; one of ${Object.keys(stages).join(", ")}`);
  process.exit(2);
}
await stages[stage]();
