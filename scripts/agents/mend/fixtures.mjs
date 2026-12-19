// Controlled repair testing for MEND (CI only: .github/workflows/mend-fixtures.yml). Each scenario takes a
// throwaway checkout of main, adds known harmless defects (committed locally, never pushed), supplies the
// open-PR list and ECHO history the scenario needs, and states the outcome MEND must reach.
//   node fixtures.mjs setup <scenario> <target> <outDir>    prepare the checkout and the inputs
//   node fixtures.mjs check <scenario> <outDir>             compare what MEND did with the expectation
// main already has two real defects: the localhost fallback in app/layout.tsx and no robots/sitemap.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const LAYOUT_PR = { number: 9101, headRefName: "fixture/other-layout-work", files: ["app/layout.tsx"] };
const CRAWL_PR = { number: 9102, headRefName: "fixture/other-crawl-work", files: ["app/robots.ts", "app/sitemap.ts"] };
const rejected = (n) => ({ id: `fixture-${n}`, at: "2026-12-01T00:00:00Z", trigger: "fixture", selected: { id: "absolute-url-host", repair: "site-url-production-fallback", action: "propose" }, implementation: { repair: "site-url-production-fallback", files: ["app/layout.tsx"], changedLines: 1 }, outcome: "rejected", reasons: ["fixture: earlier rejection"], errors: [] });
const PAGES = "/,/recruiter,/event,/projects/pipelinemedic-ai";

// Strip rel from the hero's new-tab links: a defect the external-link-noopener repair must restore.
const stripRel = (t) => {
  const f = path.join(t, "components/Hero.tsx");
  const src = fs.readFileSync(f, "utf8");
  const out = src.replaceAll('target="_blank" rel="noopener noreferrer"', 'target="_blank"');
  if (out === src) throw new Error("fixture: no hero link to strip rel from");
  fs.writeFileSync(f, out);
};

export const SCENARIOS = {
  "site-url": {
    about: "Wrong-origin URLs (real defect on main): detect, P1 task, propose, verify, before/after.",
    prs: [], history: { entries: [] },
    expect: { selected: "absolute-url-host", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["app/layout.tsx"] },
  },
  noopener: {
    about: "New-tab links without rel (injected): the other two tasks are deferred to open PRs, so ATLAS picks this one.",
    inject: stripRel, prs: [LAYOUT_PR, CRAWL_PR], history: { entries: [] },
    expect: { selected: "external-link-noopener", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["components/Hero.tsx"], decisions: { "absolute-url-host": "defer", "crawl-basics": "defer" } },
  },
  "crawl-basics": {
    about: "robots.txt and sitemap.xml missing (real defect on main): the repair creates both files.",
    prs: [LAYOUT_PR], history: { entries: [] },
    expect: { selected: "crawl-basics", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["app/robots.ts", "app/sitemap.ts"], decisions: { "absolute-url-host": "defer" } },
  },
  duplicate: {
    about: "An open agent PR already proposes the repair: verify it, open nothing new.",
    prs: [{ number: 22, headRefName: "agent/mend-site-url-production-fallback-2026-12-17", files: ["app/layout.tsx"] }], history: { entries: [] },
    expect: { selected: "absolute-url-host", action: "verify-only", outcome: "verified-not-proposed", resolved: true, noProposal: true },
  },
  "retry-bound": {
    about: "The same repair was rejected twice before: skip it, move to the next task.",
    prs: [], history: { entries: [rejected(1), rejected(2)] },
    expect: { selected: "crawl-basics", action: "propose", outcome: "approved-not-pushed", decisions: { "absolute-url-host": "skip" } },
  },
  escalation: {
    about: "A page that does not load (P0, no typed repair) and a heading defect with no repair: escalate and report; nothing is repaired.",
    prs: [LAYOUT_PR, CRAWL_PR], history: { entries: [] }, pages: `${PAGES},/fixture-missing-page`,
    expect: { selected: null, outcome: "nothing-to-repair", decisions: { "sentinel-failure": "escalate", "heading-structure": "report" }, escalated: ["sentinel-failure"] },
  },
  regression: {
    about: "A valid repair on a tree whose test suite fails: verification fails, the repair is rejected with the reason recorded.",
    inject: (t) => {
      stripRel(t);
      // A failing test in the tree's own suite: the build still works, but verification must reject the repair.
      fs.writeFileSync(path.join(t, "scripts/agents/tests/fixture-regression.test.mjs"), 'import test from "node:test";\nimport assert from "node:assert/strict";\ntest("fixture: an existing check that fails", () => assert.equal(1, 2));\n');
    },
    prs: [LAYOUT_PR, CRAWL_PR], history: { entries: [] },
    expect: { selected: "external-link-noopener", action: "propose", outcome: "rejected", reasonMatch: "verification check failed: agent unit tests" },
  },
};

const [cmd, name, a, b] = process.argv[1]?.endsWith("fixtures.mjs") ? process.argv.slice(2) : [];
const sc = SCENARIOS[name];
if (!cmd) {
  // imported (unit tests): no CLI
} else if (!sc) {
  console.error(`unknown scenario ${name}: ${Object.keys(SCENARIOS).join(", ")}`);
  process.exit(2);
} else if (cmd === "setup") {
  const [target, out] = [a, b];
  fs.mkdirSync(out, { recursive: true });
  if (sc.inject) {
    sc.inject(target);
    const git = (...x) => execFileSync("git", ["-C", target, "-c", "user.name=fixture", "-c", "user.email=fixture@localhost", ...x], { stdio: "inherit" });
    git("add", "-A");
    git("commit", "-q", "-m", `fixture: ${name}`); // local only: the checkout has no push credentials
  }
  fs.writeFileSync(path.join(out, "fixture-prs.json"), JSON.stringify(sc.prs, null, 2));
  fs.writeFileSync(path.join(out, "fixture-history.json"), JSON.stringify(sc.history, null, 2));
  fs.writeFileSync(path.join(out, "pages.txt"), sc.pages ?? PAGES);
  fs.writeFileSync(path.join(out, "scenario.json"), JSON.stringify({ name, about: sc.about, expect: sc.expect }, null, 2));
  console.log(`${name}: ${sc.about}`);
} else if (cmd === "check") {
  const out = a;
  const read = (f) => (fs.existsSync(path.join(out, f)) ? JSON.parse(fs.readFileSync(path.join(out, f), "utf8")) : null);
  const plan = read("plan.json"), entry = read("ledger-entry.json"), task = read("task.json"), repair = read("repair.json"), proposal = read("proposal.json"), evaln = read("evaluation.json");
  const e = sc.expect;
  const fails = [];
  const must = (ok, msg) => ok || fails.push(msg);
  must(plan, "no plan.json (detect did not finish)");
  must(entry, "no ledger-entry.json (ECHO did not record)");
  if (plan && entry) {
    const sel = plan.tasks.find((t) => t.id === plan.selected);
    must((plan.selected ?? null) === e.selected, `selected ${plan.selected} (expected ${e.selected})`);
    if (e.action) must(sel?.decision.action === e.action, `decision ${sel?.decision.action} (expected ${e.action})`);
    for (const [id, act] of Object.entries(e.decisions ?? {})) must(plan.tasks.find((t) => t.id === id)?.decision.action === act, `${id}: ${plan.tasks.find((t) => t.id === id)?.decision.action} (expected ${act})`);
    for (let i = 1; i < plan.tasks.length; i++) must(plan.tasks[i - 1].priority >= plan.tasks[i].priority, "tasks are not in priority order");
    must(entry.outcome === e.outcome, `outcome ${entry.outcome} (expected ${e.outcome})`);
    must(entry.costUsd === 0, "cost is not 0");
    if (e.repairFiles) must(JSON.stringify([...(repair?.files ?? [])].sort()) === JSON.stringify([...e.repairFiles].sort()), `repair touched ${repair?.files} (expected ${e.repairFiles})`);
    if (e.resolved) must(evaln?.comparison?.resolved.length > 0 && evaln.comparison.remaining.length === 0 && evaln.comparison.regressions.length === 0, `before/after: ${JSON.stringify(evaln?.comparison)}`);
    if (e.noProposal) must(!proposal, "a proposal was written although the work is already in an open PR");
    if (e.outcome === "approved-not-pushed") must(proposal?.offline && proposal.wouldPush?.startsWith("agent/mend-"), "no offline proposal for an agent/mend-* branch");
    if (e.reasonMatch) must(entry.reasons.some((r) => r.includes(e.reasonMatch)), `reasons ${JSON.stringify(entry.reasons)} lack "${e.reasonMatch}"`);
    for (const id of e.escalated ?? []) must(task?.escalations?.some((x) => x.id === id && x.wouldOpen), `${id} was not escalated`);
    // ECHO: every stage that ran is in the entry.
    must(entry.discovered.length === plan.tasks.length, "ledger lacks discovered tasks");
    if (repair) must(entry.implementation?.repair === repair.repair, "ledger lacks the implementation");
    if (read("verify.json")) must(entry.verification && Object.keys(entry.verification.checks).length > 0, "ledger lacks verification checks");
    if (evaln?.comparison) must(entry.comparison, "ledger lacks the before/after comparison");
  }
  const report = { scenario: name, about: sc.about, pass: fails.length === 0, failures: fails, outcome: entry?.outcome, selected: plan?.selected, tasks: plan?.tasks.map((t) => `${t.tier} ${t.id} -> ${t.owner}: ${t.decision.action}`), reasons: entry?.reasons, comparison: evaln?.comparison ?? null, checks: entry?.verification?.checks ?? null };
  fs.writeFileSync(path.join(out, "fixture-result.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (fails.length) process.exit(1);
}
