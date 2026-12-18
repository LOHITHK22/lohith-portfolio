// MEND: the autonomous improvement pipeline for this site, run as separate GitHub Actions jobs
// (.github/workflows/mend.yml). Deterministic: no language model, no paid API.
//
//   detect   1-2  fetch the live site, run every detector, keep the evidence         -> mend/detect.json
//            3-5  ATLAS: structured tasks, priority, owner agent, decision; select at
//                 most one repairable task (open PRs and the ECHO ledger are inputs)  -> mend/plan.json
//   task          open (or reuse) an issue for a task MEND will propose, and for P0/P1
//                 tasks no typed repair can fix (escalation to a human)            -> mend/task.json
//   repair   6    apply the selected typed repair to a clean checkout of main      -> mend/repair.json + .patch
//   verify   7    a fresh job with no write access: apply the patch, lint, type-check, unit tests, production
//                 build WITHOUT the site variable, serve it, re-run every detector; transient failures (build,
//                 serve) are retried once                                           -> mend/verify.json
//   propose  8-11 compare before/after, evaluate the policy, reject or push agent/mend-* and open a draft PR
//                 (or publish the PR text and a compare link when Actions may not open PRs)
//   record   12   ECHO: append the run to improvements/history.json on the agent-data branch
//
// Usage: node scripts/agents/mend/run.mjs <stage> [--key value ...]
// Controlled testing (.github/workflows/mend-fixtures.yml): --base <url> scans a local build while still expecting
// --site as the published origin; --prs <file> and --history <file> replace the open-PR list and the ECHO ledger;
// --offline true opens no issue, pushes nothing and publishes nothing.
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { absoluteUrlFindings, linkRelFindings, headingFindings, crawlFindings, REPAIRS, planRepair, evaluate } from "./core.mjs";
import { plan as atlasPlan } from "../atlas.mjs";
import { ledgerEntry, appendEntry, rejectedAttempts } from "../echo.mjs";

const [stage, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, "")] = rest[i + 1];
const OUT = args.out ?? "mend";
fs.mkdirSync(OUT, { recursive: true });
const has = (f) => fs.existsSync(path.join(OUT, f));
const read = (f) => JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"));
const readOpt = (f) => (has(f) ? read(f) : null);
const write = (f, v) => fs.writeFileSync(path.join(OUT, f), typeof v === "string" ? v : JSON.stringify(v, null, 2));
const SITE = args.site ?? "https://lohithkovuri.store";
const BASE = args.base ?? SITE;
const OFFLINE = args.offline === "true";
const PAGES = (args.pages ?? "/,/recruiter,/event,/projects/pipelinemedic-ai").split(",");
const REPO = args.repo ?? process.env.GITHUB_REPOSITORY;
const DATA_BRANCH = "agent-data";
const HISTORY_FILE = "improvements/history.json";
const MAX_ATTEMPTS = 2; // per repair and task across runs (ECHO ledger), and per transient check within a run
const sh = (cmd, argv, opts = {}) => execFileSync(cmd, argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
const UA = { "user-agent": "portfolio-mend/2 (+https://github.com/" + REPO + ")" };

async function scan(base, expectedOrigin) {
  const findings = [];
  for (const p of PAGES) {
    const res = await fetch(base + p, { signal: AbortSignal.timeout(15_000), headers: UA });
    if (!res.ok) {
      // A page that does not load is a confirmed failure with no typed repair: ATLAS escalates it to a human.
      findings.push({ detector: "sentinel-failure", page: p, where: "status", value: `HTTP ${res.status}` });
      continue;
    }
    const html = await res.text();
    findings.push(...absoluteUrlFindings(html, expectedOrigin, p), ...linkRelFindings(html, p), ...headingFindings(html, p));
  }
  const statuses = {};
  for (const p of ["/robots.txt", "/sitemap.xml"]) statuses[p] = (await fetch(base + p, { signal: AbortSignal.timeout(15_000), headers: UA })).status;
  findings.push(...crawlFindings(statuses));
  return findings;
}

async function loadHistory() {
  if (args.history) return JSON.parse(fs.readFileSync(args.history, "utf8"));
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${DATA_BRANCH}/${HISTORY_FILE}`, { signal: AbortSignal.timeout(15_000) });
    return res.ok ? await res.json() : { entries: [] };
  } catch {
    return { entries: [] };
  }
}

function openPrs() {
  if (args.prs) return JSON.parse(fs.readFileSync(args.prs, "utf8"));
  try {
    return JSON.parse(sh("gh", ["pr", "list", "-R", REPO, "--state", "open", "--limit", "50", "--json", "number,headRefName,files,title"])).map((p) => ({
      number: p.number, headRefName: p.headRefName, title: p.title, files: (p.files ?? []).map((f) => f.path),
    }));
  } catch (e) {
    console.log("could not list open PRs:", String(e.stderr ?? e).trim().slice(0, 200));
    return null;
  }
}

const out = (k, v) => process.env.GITHUB_OUTPUT && fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);

const stages = {
  async detect() {
    const findings = await scan(BASE, SITE);
    const at = new Date().toISOString();
    write("detect.json", { site: SITE, pages: PAGES, at, findings });
    const prs = openPrs();
    const history = await loadHistory();
    const p = atlasPlan(findings, {
      openPrs: prs ?? [],
      attempts: (id, repair) => rejectedAttempts(history, id, repair),
      maxAttempts: MAX_ATTEMPTS,
      touchesOf: (id) => REPAIRS.find((r) => r.id === id)?.touches ?? null,
    });
    // Without the list of open PRs ATLAS cannot rule out duplicate or competing work: verify, never propose.
    if (!prs) for (const t of p.tasks) if (t.decision.action === "propose") t.decision = { action: "verify-only", reason: "open PRs could not be listed; verify only" };
    write("plan.json", { ...p, openPrs: (prs ?? []).map(({ number, headRefName, files }) => ({ number, headRefName, files })) });
    for (const t of p.tasks) console.log(`${t.tier} ${t.id} (${t.findings.length}) -> ${t.owner}: ${t.decision.action}: ${t.decision.reason}`);
    out("found", Boolean(p.selected));
    out("escalate", p.tasks.some((t) => t.decision.action === "escalate"));
  },

  async task() {
    const { site, at } = read("detect.json");
    const p = read("plan.json");
    if (!OFFLINE) sh("gh", ["label", "create", "mend", "-R", REPO, "--color", "0e8a16", "--description", "Autonomous improvement pipeline (MEND)", "--force"]);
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
      if (OFFLINE) return { number: null, url: null, offline: true, wouldOpen: title, body };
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
    const all = sh("git", ["ls-files"], { cwd: target }).split("\n").filter(Boolean);
    const files = all.filter((f) => repair?.allowedFiles.test(f)).map((f) => ({ path: f, text: fs.readFileSync(path.join(target, f), "utf8") }));
    const edits = repair && findings.some((f) => f.detector === repair.detector) ? planRepair(repair, files, site, all) : [];
    for (const e of edits) fs.writeFileSync(path.join(target, e.path), e.after);
    const created = edits.filter((e) => e.created).map((e) => e.path);
    if (created.length) sh("git", ["add", "--intent-to-add", ...created], { cwd: target });
    write("repair.patch", edits.length ? sh("git", ["diff"], { cwd: target }) : "");
    write("repair.json", { repair: repair?.id ?? null, risk: repair?.risk, summary: repair?.summary, files: edits.map((e) => e.path), edits });
    console.log(`${repair?.id ?? "no repair"}: ${edits.length} file(s)`);
  },

  async verify() {
    const target = args.target ?? ".";
    const port = Number(args.port ?? 3200);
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
    write("verify.json", { checks, attempts, after: after ?? [], logs });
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
      ? evaluate({ repair, before: detect.findings, after: verify.after, checks: verify.checks, edits: repairOut.edits, openPrs: p.openPrs })
      : { propose: false, reasons: ["no typed repair matches this defect"], changedLines: 0, comparison: null };
    if (selected?.decision.action === "verify-only") {
      verdict.reasons.push(`verify-only: ${selected.decision.reason}`);
      verdict.propose = false;
    }
    const runUrl = process.env.RUN_URL ?? "";
    const cmp = verdict.comparison;
    const evidence = [
      "## Evidence",
      "",
      `**Detected** on ${detect.site} at ${detect.at}: ${detect.findings.length} finding(s) across ${new Set(detect.findings.map((f) => f.detector)).size} detector(s).`,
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
      "**Independent verification** (separate job, read-only token, patch applied to a clean checkout of `main`, built without `NEXT_PUBLIC_SITE_URL` like production):",
      "",
      "| Check | Result | Attempts |",
      "|---|---|---|",
      ...Object.entries(verify.checks).map(([k, ok]) => `| ${k} | ${ok ? "pass" : "**fail**"} | ${verify.attempts?.[k] ?? 1} |`),
      "",
      cmp ? `**Before → after:** resolved ${cmp.resolved.length} (${cmp.resolved.join(", ") || "none"}); remaining ${cmp.remaining.length}; new findings ${cmp.regressions.length}${cmp.regressions.length ? ` (${cmp.regressions.join(", ")})` : ""}.` : "",
      "",
      `**Evaluation:** ${verdict.propose ? "every policy rule holds, so this is proposed for review" : "not proposed: " + verdict.reasons.join("; ")}.`,
      runUrl ? `\nRun with logs and artifacts: ${runUrl}` : "",
    ].join("\n");
    write("evaluation.json", verdict);
    write("evidence.md", evidence);

    if (!verdict.propose) {
      if (task.number && !OFFLINE) sh("gh", ["issue", "comment", String(task.number), "-R", REPO, "--body", `MEND did not propose a change.\n\n${evidence}`]);
      console.log("not proposed:", verdict.reasons.join("; "));
      return;
    }
    const branch = `agent/mend-${repairOut.repair}-${detect.at.slice(0, 10)}`;
    if (!branch.startsWith("agent/")) throw new Error(`refusing to push to ${branch}`); // never main
    if (OFFLINE) {
      write("pr.md", [`Prepared by MEND (offline run: nothing pushed). ${repair.summary}`, "", evidence].join("\n"));
      write("proposal.json", { branch: null, pr: null, offline: true, wouldPush: branch });
      console.log(`offline: would push ${branch} and open a draft PR`);
      return;
    }
    sh("git", ["switch", "-c", branch], { cwd: target });
    sh("git", ["apply", "--index", path.resolve(OUT, "repair.patch")], { cwd: target });
    sh("git", ["-c", "user.name=portfolio-agents[bot]", "-c", "user.email=portfolio-agents@users.noreply.github.com", "commit", "-q", "-m", `fix: ${repair.summary}\n\nMEND repair ${repair.id} for #${task.number}. Verified in a separate job before this push.`], { cwd: target });
    sh("git", ["push", "--force", "origin", `HEAD:refs/heads/${branch}`], { cwd: target });

    const title = `fix(mend): ${selected.title.toLowerCase()} (${repair.id})`;
    const body = [`Closes #${task.number}.`, "", `Prepared autonomously by MEND (deterministic detector and typed repair, no language model). ${repair.summary}`, "", evidence, "", "Draft: a human reviews and merges. MEND never merges or deploys."].join("\n");
    write("pr.md", body);
    const compare = `https://github.com/${REPO}/compare/main...${branch}?expand=1`;
    let pr;
    try {
      pr = sh("gh", ["pr", "create", "-R", REPO, "--draft", "--base", "main", "--head", branch, "--title", title, "--body-file", path.join(OUT, "pr.md")]).trim();
    } catch (e) {
      pr = null;
      console.log("Actions may not open pull requests in this repository (Settings → Actions → General).", String(e.stderr ?? "").trim());
    }
    write("proposal.json", { branch, title, pr, compare });
    sh("gh", ["issue", "comment", String(task.number), "-R", REPO, "--body", `MEND verified a repair and pushed \`${branch}\`.\n\n${pr ? `Draft PR: ${pr}` : `Pull request text is in the run artifact (pr.md). Open it: ${compare}`}\n\n${evidence}`]);
    console.log(pr ?? compare);
  },

  async record() {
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
    });
    write("ledger-entry.json", entry);
    if (args.publish !== "true" || OFFLINE) return console.log(JSON.stringify(entry, null, 2)); // offline runs never publish
    const file = path.join(dataDir, HISTORY_FILE);
    const history = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { entries: [] };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(appendEntry(history, entry), null, 2));
    sh("git", ["add", HISTORY_FILE], { cwd: dataDir });
    sh("git", ["-c", "user.name=portfolio-agents[bot]", "-c", "user.email=portfolio-agents@users.noreply.github.com", "commit", "-q", "-m", `MEND run ${entry.id}: ${entry.outcome}`], { cwd: dataDir });
    sh("git", ["push", "origin", `HEAD:refs/heads/${DATA_BRANCH}`], { cwd: dataDir }); // the data branch only, by construction
    console.log(`recorded ${entry.id}: ${entry.outcome}`);
  },
};

if (!stages[stage]) {
  console.error(`unknown stage ${stage}; one of ${Object.keys(stages).join(", ")}`);
  process.exit(2);
}
await stages[stage]();
