// MEND: an autonomous repair loop for this site, run as separate GitHub Actions jobs
// (.github/workflows/mend.yml). Deterministic: no language model, no paid API.
//
//   detect   fetch the live site, run the detectors                      -> mend/detect.json
//   task     open (or reuse) a GitHub issue with the evidence             -> mend/task.json
//   repair   apply the matching typed repair to a clean checkout of main  -> mend/repair.json + repair.patch
//   verify   in a fresh job with no write access: apply the patch, lint, type-check, unit tests, production
//            build WITHOUT the site variable (the condition that caused the defect), serve it, re-run the
//            detectors                                                    -> mend/verify.json
//   propose  evaluate the policy; only if every rule holds, push agent/mend-* and open a draft PR with the
//            evidence (or, when Actions may not open PRs, publish the PR text and a compare link)
//
// Usage: node scripts/agents/mend/run.mjs <stage> [--key value ...]
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { absoluteUrlFindings, REPAIRS, planRepair, evaluate } from "./core.mjs";

const [stage, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i += 2) args[rest[i].replace(/^--/, "")] = rest[i + 1];
const OUT = args.out ?? "mend";
fs.mkdirSync(OUT, { recursive: true });
const read = (f) => JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"));
const write = (f, v) => fs.writeFileSync(path.join(OUT, f), typeof v === "string" ? v : JSON.stringify(v, null, 2));
const SITE = args.site ?? "https://lohithkovuri.store";
const PAGES = (args.pages ?? "/").split(",");
const REPO = args.repo ?? process.env.GITHUB_REPOSITORY;
const sh = (cmd, argv, opts = {}) => execFileSync(cmd, argv, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });

async function scan(base, expectedOrigin) {
  const findings = [];
  for (const p of PAGES) {
    const res = await fetch(base + p, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "portfolio-mend/1 (+https://github.com/" + REPO + ")" } });
    if (!res.ok) throw new Error(`${base}${p} answered ${res.status}`);
    findings.push(...absoluteUrlFindings(await res.text(), expectedOrigin, p));
  }
  return findings;
}

const stages = {
  async detect() {
    const findings = await scan(SITE, SITE);
    write("detect.json", { site: SITE, pages: PAGES, at: new Date().toISOString(), findings });
    console.log(`${findings.length} finding(s)`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `found=${findings.length > 0}\n`);
  },

  async task() {
    const { findings, site, at } = read("detect.json");
    const origins = [...new Set(findings.map((f) => new URL(f.value).origin))];
    const title = `[mend] Published URLs point at ${origins.join(", ")} instead of ${site}`;
    const body = [
      `MEND found ${findings.length} absolute URL(s) on ${site} that point at another origin (checked ${at}).`,
      "",
      "| Page | Where | Value | Expected origin |",
      "|---|---|---|---|",
      ...findings.map((f) => `| \`${f.page}\` | ${f.where} | \`${f.value}\` | ${f.expected} |`),
      "",
      "Impact: link previews and canonical URLs send people and search engines to an address that does not exist.",
      "",
      `Next: MEND applies the typed repair \`${REPAIRS[0].id}\` in isolation, verifies it in a separate job and proposes a pull request only if every check passes.`,
      process.env.RUN_URL ? `\nRun: ${process.env.RUN_URL}` : "",
    ].join("\n");
    sh("gh", ["label", "create", "mend", "-R", REPO, "--color", "0e8a16", "--description", "Autonomous repair loop (MEND)", "--force"]);
    const open = JSON.parse(sh("gh", ["issue", "list", "-R", REPO, "--label", "mend", "--state", "open", "--search", `"${title}" in:title`, "--json", "number,url,title"]));
    const existing = open.find((i) => i.title === title);
    let task;
    if (existing) {
      sh("gh", ["issue", "comment", String(existing.number), "-R", REPO, "--body", `Still present on ${at}.\n\n${body}`]);
      task = { number: existing.number, url: existing.url, reused: true };
    } else {
      const url = sh("gh", ["issue", "create", "-R", REPO, "--title", title, "--label", "mend", "--body", body]).trim();
      task = { number: Number(url.split("/").pop()), url, reused: false };
    }
    write("task.json", task);
    console.log(task.url);
  },

  async repair() {
    const target = args.target ?? ".";
    const { findings, site } = read("detect.json");
    const repair = REPAIRS.find((r) => findings.some((f) => f.detector === r.detector));
    const files = sh("git", ["ls-files"], { cwd: target })
      .split("\n")
      .filter((p) => repair?.allowedFiles.test(p))
      .map((p) => ({ path: p, text: fs.readFileSync(path.join(target, p), "utf8") }));
    const edits = repair ? planRepair(repair, files, site) : [];
    for (const e of edits) fs.writeFileSync(path.join(target, e.path), e.after);
    write("repair.patch", edits.length ? sh("git", ["diff"], { cwd: target }) : "");
    write("repair.json", { repair: repair?.id ?? null, risk: repair?.risk, summary: repair?.summary, files: edits.map((e) => e.path), edits });
    console.log(`${repair?.id ?? "no repair"}: ${edits.length} file(s)`);
  },

  async verify() {
    const target = args.target ?? ".";
    const port = Number(args.port ?? 3200);
    const checks = {};
    const logs = {};
    const run = (name, cmd, argv, env = {}) => {
      try {
        logs[name] = sh(cmd, argv, { cwd: target, env: { ...process.env, ...env }, maxBuffer: 64 << 20 }).slice(-3000);
        checks[name] = true;
      } catch (e) {
        logs[name] = String(e.stdout ?? "").slice(-2000) + String(e.stderr ?? "").slice(-2000);
        checks[name] = false;
      }
    };
    // The same condition that produced the defect in production: no NEXT_PUBLIC_SITE_URL.
    const env = { NEXT_PUBLIC_SITE_URL: "", NEXT_TELEMETRY_DISABLED: "1" };
    run("lint", "npx", ["next", "lint"], env);
    run("typecheck", "npx", ["tsc", "--noEmit"], env);
    run("agent unit tests", "node", ["--test", ...fs.readdirSync(path.join(target, "scripts/agents/tests")).filter((f) => f.endsWith(".test.mjs")).map((f) => `scripts/agents/tests/${f}`)], env);
    run("production build", "npx", ["next", "build"], env);
    let after = null;
    if (checks["production build"]) {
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
        checks["detectors clean on the repaired build"] = after.length === 0;
      } catch (e) {
        checks["detectors clean on the repaired build"] = false;
        logs.serve = String(e);
      } finally {
        try {
          process.kill(-server.pid);
        } catch {}
      }
    }
    write("verify.json", { checks, after: after ?? [], logs });
    console.log(JSON.stringify(checks, null, 2));
  },

  async propose() {
    const target = args.target ?? ".";
    const detect = read("detect.json");
    const repairOut = read("repair.json");
    const verify = read("verify.json");
    const task = read("task.json");
    const repair = REPAIRS.find((r) => r.id === repairOut.repair);
    const verdict = repair
      ? evaluate({ repair, before: detect.findings, after: verify.after, checks: verify.checks, edits: repairOut.edits })
      : { propose: false, reasons: ["no typed repair matches this defect"], changedLines: 0 };
    const runUrl = process.env.RUN_URL ?? "";
    const evidence = [
      "## Evidence",
      "",
      `**Detected** on ${detect.site} at ${detect.at} (${detect.findings.length} finding(s)):`,
      "",
      "| Page | Where | Value |",
      "|---|---|---|",
      ...detect.findings.map((f) => `| \`${f.page}\` | ${f.where} | \`${f.value}\` |`),
      "",
      `**Repair** \`${repairOut.repair}\` (risk: ${repairOut.risk}): ${repairOut.summary ?? ""}`,
      `Files: ${repairOut.files.map((f) => `\`${f}\``).join(", ") || "none"} · ${verdict.changedLines} changed line(s)`,
      "",
      "**Independent verification** (separate job, read-only token, patch applied to a clean checkout of `main`, built without `NEXT_PUBLIC_SITE_URL` like production):",
      "",
      "| Check | Result |",
      "|---|---|",
      ...Object.entries(verify.checks).map(([k, ok]) => `| ${k} | ${ok ? "pass" : "**fail**"} |`),
      `| findings after the repair | ${verify.after.length} |`,
      "",
      `**Evaluation:** ${verdict.propose ? "every policy rule holds, so this is proposed for review" : "not proposed: " + verdict.reasons.join("; ")}.`,
      runUrl ? `\nRun with logs and artifacts: ${runUrl}` : "",
    ].join("\n");
    write("evaluation.json", verdict);

    if (!verdict.propose) {
      sh("gh", ["issue", "comment", String(task.number), "-R", REPO, "--body", `MEND did not propose a change.\n\n${evidence}`]);
      console.log("not proposed:", verdict.reasons.join("; "));
      return;
    }
    const branch = `agent/mend-${repairOut.repair}-${detect.at.slice(0, 10)}`;
    if (!branch.startsWith("agent/")) throw new Error(`refusing to push to ${branch}`); // never main
    sh("git", ["switch", "-c", branch], { cwd: target });
    sh("git", ["apply", "--index", path.resolve(OUT, "repair.patch")], { cwd: target });
    sh("git", ["-c", "user.name=portfolio-agents[bot]", "-c", "user.email=portfolio-agents@users.noreply.github.com", "commit", "-q", "-m", `fix: ${repair.summary}\n\nMEND repair ${repair.id} for #${task.number}. Verified in a separate job before this push.`], { cwd: target });
    sh("git", ["push", "--force", "origin", `HEAD:refs/heads/${branch}`], { cwd: target });

    const title = `fix(mend): published URLs use ${detect.site} in production builds`;
    const body = [
      `Closes #${task.number}.`,
      "",
      `Prepared autonomously by MEND (deterministic detector and typed repair, no language model). ${repair.summary}`,
      "",
      evidence,
      "",
      "Draft: a human reviews and merges. MEND never merges or deploys.",
    ].join("\n");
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
    sh("gh", ["issue", "comment", String(task.number), "-R", REPO, "--body", `MEND verified a repair and pushed \`${branch}\`.\n\n${pr ? `Draft PR: ${pr}` : `Pull request text is in the run artifact \`mend\` (pr.md). Open it: ${compare}`}\n\n${evidence}`]);
    console.log(pr ?? compare);
  },
};

if (!stages[stage]) {
  console.error(`unknown stage ${stage}; one of ${Object.keys(stages).join(", ")}`);
  process.exit(2);
}
await stages[stage]();
