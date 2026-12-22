// Controlled repair testing for MEND (CI only: .github/workflows/mend-fixtures.yml). Each scenario takes a
// throwaway checkout of main, adds known harmless defects (committed locally, never pushed), supplies the
// open-PR list and ECHO history the scenario needs, and states the outcome MEND must reach.
//   node fixtures.mjs setup <scenario> <target> <outDir>    prepare the checkout and the inputs
//   node fixtures.mjs check <scenario> <outDir>             compare what MEND did with the expectation
// main is healthy, so every scenario injects its defect into the throwaway checkout.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { branchName } from "./publish.mjs";

const LAYOUT_PR = { number: 9101, headRefName: "fixture/other-layout-work", files: ["lib/site.ts", "app/layout.tsx"] };
const CRAWL_PR = { number: 9102, headRefName: "fixture/other-crawl-work", files: ["app/robots.ts", "app/sitemap.ts"] };
const rejected = (n) => ({ id: `fixture-${n}`, at: "2026-12-01T00:00:00Z", trigger: "fixture", selected: { id: "absolute-url-host", repair: "site-url-production-fallback", action: "propose" }, implementation: { repair: "site-url-production-fallback", files: ["lib/site.ts"], changedLines: 1 }, outcome: "rejected", reasons: ["fixture: earlier rejection"], errors: [] });
const PAGES = "/,/recruiter,/event,/projects/pipelinemedic-ai";

const edit = (t, file, fn) => {
  const f = path.join(t, file);
  const src = fs.readFileSync(f, "utf8");
  const out = fn(src);
  if (out === src) throw new Error(`fixture: nothing to change in ${file}`);
  fs.writeFileSync(f, out);
};
// Main is healthy (Phase 4.9), so every defect below is injected into the throwaway checkout only.
const siteUrlDefect = (t) => edit(t, "lib/site.ts", (s) => s.replace(/process\.env\.NEXT_PUBLIC_SITE_URL \|\| \([^;]+\);/, 'process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";'));
const crawlDefect = (t) => ["app/robots.ts", "app/sitemap.ts"].forEach((f) => fs.rmSync(path.join(t, f)));
const stripRel = (t) => edit(t, "app/projects/[id]/page.tsx", (s) => s.replaceAll('target="_blank" rel="noopener noreferrer"', 'target="_blank"'));
const onRecruiter = (t, jsx) => edit(t, "components/recruiter/RecruiterProfile.tsx", (s) => s.replace(/\n(\s*)<\/main>/, `\n$1  ${jsx}\n$1</main>`));
const both = (...fns) => (t) => fns.forEach((f) => f(t));

export const SCENARIOS = {
  "site-url": {
    about: "Wrong-origin URLs (injected localhost fallback): detect, P1 task, propose, verify, before/after.",
    inject: siteUrlDefect, prs: [], history: { entries: [] },
    expect: { selected: "absolute-url-host", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["lib/site.ts"], verifier: true },
  },
  noopener: {
    about: "New-tab links without rel (injected): the URL task is deferred to an open PR, so ATLAS picks this one.",
    inject: both(siteUrlDefect, stripRel), prs: [LAYOUT_PR], history: { entries: [] },
    expect: { selected: "external-link-noopener", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["app/projects/[id]/page.tsx"], decisions: { "absolute-url-host": "defer" }, verifier: true },
  },
  "crawl-basics": {
    about: "robots.txt and sitemap.xml removed (injected): the repair recreates both files.",
    inject: crawlDefect, prs: [], history: { entries: [] },
    expect: { selected: "crawl-basics", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["app/robots.ts", "app/sitemap.ts"], verifier: true },
  },
  "internal-link": {
    about: "An internal link with the wrong case (/Recruiter) on /recruiter: exactly one sitemap route matches, so MEND repairs it.",
    inject: (t) => onRecruiter(t, '<a href="/Recruiter" className="sr-only">Fixture link</a>'), prs: [], history: { entries: [] },
    expect: { selected: "broken-internal-link", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["components/recruiter/RecruiterProfile.tsx"], verifier: true },
  },
  "internal-link-ambiguous": {
    about: "A link to a page that does not exist: no verified destination, so it is escalated (P1) and nothing is repaired.",
    inject: (t) => onRecruiter(t, '<a href="/fixture-no-such-page" className="sr-only">Fixture link</a>'), prs: [], history: { entries: [] },
    expect: { selected: null, outcome: "nothing-to-repair", decisions: { "broken-internal-link:ambiguous": "escalate" }, escalated: ["broken-internal-link:ambiguous"] },
  },
  "sitemap-dead": {
    about: "The sitemap lists a literal route that does not exist: the entry is removed from app/sitemap.ts.",
    inject: (t) => edit(t, "app/sitemap.ts", (s) => s.replace('"/agents",', '"/agents", "/fixture-retired-page",')), prs: [], history: { entries: [] },
    expect: { selected: "sitemap-invalid-entry", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["app/sitemap.ts"], verifier: true },
  },
  "decorative-alt": {
    about: 'An image the code marks aria-hidden but without alt: MEND adds alt="".',
    inject: (t) => onRecruiter(t, '<img src="/favicon.ico" aria-hidden="true" width={1} height={1} />'), prs: [], history: { entries: [] },
    expect: { selected: "decorative-image-alt", action: "propose", outcome: "approved-not-pushed", resolved: true, repairFiles: ["components/recruiter/RecruiterProfile.tsx"], verifier: true },
  },
  "missing-alt-unknown": {
    about: "An image without alt whose meaning is unknown: escalated to a human, never repaired (the text would be invented).",
    inject: (t) => onRecruiter(t, '<img src="/favicon.ico" width={1} height={1} />'), prs: [], history: { entries: [] },
    expect: { selected: null, outcome: "nothing-to-repair", decisions: { "image-missing-alt": "escalate" }, escalated: ["image-missing-alt"] },
  },
  duplicate: {
    about: "An open agent PR already proposes the repair: verify it, open nothing new.",
    inject: siteUrlDefect, prs: [{ number: 22, headRefName: "agent/mend-site-url-production-fallback-2026-12-17", files: ["app/layout.tsx"] }], history: { entries: [] },
    expect: { selected: "absolute-url-host", action: "verify-only", outcome: "verified-not-proposed", resolved: true, noProposal: true },
  },
  "fixed-on-branch": {
    about: "A branch already carries the repair but has no PR: defer to it instead of producing a competing fix.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, branches: ["agent/mend-site-url-production-fallback-2026-12-10"],
    expect: { selected: null, outcome: "nothing-to-repair", decisions: { "absolute-url-host": "defer" } },
  },
  "retry-bound": {
    // The next task's browser tests must not depend on the skipped defect: a repair whose acceptance tests fail
    // because of another, unrepaired defect is rejected (run 50560781999 showed that with crawl-basics + og:url).
    about: "The same repair was rejected twice before: skip it, move to the next task.",
    inject: both(siteUrlDefect, stripRel), prs: [], history: { entries: [rejected(1), rejected(2)] },
    expect: { selected: "external-link-noopener", action: "propose", outcome: "approved-not-pushed", decisions: { "absolute-url-host": "skip" }, verifier: true },
  },
  escalation: {
    about: "A page that does not load (P0, no typed repair): escalate; nothing is repaired.",
    prs: [], history: { entries: [] }, pages: `${PAGES},/fixture-missing-page`,
    expect: { selected: null, outcome: "nothing-to-repair", decisions: { "sentinel-failure": "escalate" }, escalated: ["sentinel-failure"] },
  },
  regression: {
    about: "A valid repair on a tree whose test suite fails: verification fails, the repair is rejected with the reason recorded.",
    inject: (t) => {
      stripRel(t);
      fs.writeFileSync(path.join(t, "scripts/agents/tests/fixture-regression.test.mjs"), 'import test from "node:test";\nimport assert from "node:assert/strict";\ntest("fixture: an existing check that fails", () => assert.equal(1, 2));\n');
    },
    prs: [], history: { entries: [] },
    expect: { selected: "external-link-noopener", action: "propose", outcome: "rejected", reasonMatch: "required check failed: agent unit tests" },
  },
  "emergency-stop": {
    about: "AUTONOMY_EMERGENCY_STOP=true: detection still runs, no task is repaired or proposed.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, env: { AUTONOMY_EMERGENCY_STOP: "true" },
    expect: { selected: null, outcome: "blocked", decisions: { "absolute-url-host": "blocked" } },
  },
  "history-missing": {
    about: "The execution history cannot be loaded: verify only, never publish (fail closed).",
    inject: siteUrlDefect, prs: [], history: "missing",
    expect: { selected: "absolute-url-host", action: "verify-only", outcome: "verified-not-proposed", noProposal: true },
  },
  "stale-commit": {
    about: "main moves between repair and verification: the verifier rejects results that refer to another commit.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, advance: true,
    expect: { selected: "absolute-url-host", action: "propose", outcome: "rejected", reasonMatch: "verification ran on" },
  },
  "empty-evidence": {
    about: "The verify job's results are empty: an empty checks object is a rejection, never a pass.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, emptyChecks: true,
    expect: { selected: "absolute-url-host", action: "propose", outcome: "rejected", reasonMatch: "empty checks object" },
  },
  "unauthorized-file": {
    about: "The patch also changes package.json (protected): security scan and verifier reject it.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, tamper: "package.json",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "rejected", reasonMatch: "protected file changed: package.json" },
  },
  // Phase 5.1: the live emergency stop (control file read at every checkpoint) and publication safety.
  "stop-before-detection": {
    about: "The live stop is already on when the run starts: detection runs, nothing is selected or repaired.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, control: true,
    expect: { selected: null, outcome: "blocked", decisions: { "absolute-url-host": "blocked" }, stopAt: "before-detection" },
  },
  "stop-after-planning": {
    about: "The owner sets the stop after planning: the repair job stops at its checkpoint, nothing is patched.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, flip: "after-planning",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "blocked", stopAt: "after-planning", noProposal: true, noRepair: true },
  },
  "stop-during-verification": {
    about: "The owner sets the stop while verification is running: the result is kept as evidence, nothing is published.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, flip: "verification",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "blocked", stopAt: "verification-end", noProposal: true },
  },
  "stop-before-publication": {
    about: "The owner sets the stop after a passing verification: publication is refused before any check or push.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, flip: "before-publication",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "blocked", stopAt: "before-publication-checks", reasonMatch: "emergency stop at before-publication-checks", noProposal: true },
  },
  "stop-unavailable": {
    about: "The stop state becomes unreadable after planning: treated as stopped (fail closed).",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, flip: "unavailable",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "blocked", stopAt: "after-planning", stopReason: "unavailable", noProposal: true, noRepair: true },
  },
  "publish-local": {
    about: "Full publication to a local bare repository: verified base, patch, tree and task re-checked; branch pushed without force; one draft PR recorded.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, remote: "ok",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "proposed", published: true, verifier: true },
  },
  "branch-collision": {
    about: "The repair branch name already exists with other work: refused, the existing branch is left exactly as it was.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, remote: "collision",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "blocked", reasonMatch: "never overwritten", collisionKept: true },
  },
  "main-moved": {
    about: "main moves after verification: the verification is stale, nothing is pushed, fresh verification is required.",
    inject: siteUrlDefect, prs: [], history: { entries: [] }, remote: "main-moved",
    expect: { selected: "absolute-url-host", action: "propose", outcome: "blocked", reasonMatch: "fresh verification required", nothingPushed: true },
  },
};

const [cmd, name, a, b] = process.argv[1]?.endsWith("fixtures.mjs") ? process.argv.slice(2) : [];
const sc = SCENARIOS[name];
if (!cmd) {
  // imported (unit tests): no CLI
} else if (!sc) {
  console.error(`unknown scenario ${name}: ${Object.keys(SCENARIOS).join(", ")}`);
  process.exit(2);
} else if (cmd === "branch") {
  // The branch this run would publish (for the collision scenario's pre-existing branch).
  const r = (f) => JSON.parse(fs.readFileSync(path.join(a, f), "utf8"));
  const plan = r("plan.json");
  const sel = plan.tasks.find((t) => t.id === plan.selected);
  const typed = r("tasks.json").find((t) => t.defect === sel.detector && t.disposition === "in-progress");
  console.log(branchName({ repair: sel.repair, taskId: typed.id, executionId: plan.executionId }));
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
  fs.writeFileSync(path.join(out, "fixture-history.json"), JSON.stringify(sc.history === "missing" ? { entries: [] } : sc.history, null, 2));
  fs.writeFileSync(path.join(out, "fixture-branches.json"), JSON.stringify(sc.branches ?? [], null, 2));
  fs.writeFileSync(path.join(out, "fixture-issues.json"), "[]");
  fs.writeFileSync(path.join(out, "fixture-pr-states.json"), "{}");
  // Shell flags for the workflow: history source, emergency stop, and the tamper steps.
  fs.writeFileSync(path.join(out, "flags.env"), [`HISTORY=${sc.history === "missing" ? "missing" : "mend/fixture-history.json"}`, `AUTONOMY_EMERGENCY_STOP=${sc.env?.AUTONOMY_EMERGENCY_STOP ?? "false"}`, `ADVANCE=${sc.advance ? 1 : 0}`, `EMPTY_CHECKS=${sc.emptyChecks ? 1 : 0}`, `TAMPER=${sc.tamper ?? ""}`, `FLIP=${sc.flip ?? ""}`, `REMOTE=${sc.remote ?? ""}`].join("\n") + "\n");
  fs.writeFileSync(path.join(out, "pages.txt"), sc.pages ?? PAGES);
  fs.writeFileSync(path.join(out, "control.json"), JSON.stringify({ emergencyStop: Boolean(sc.control), ...(sc.control ? { reason: "fixture: on from the start" } : {}) }));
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
    if (e.verifier) must(entry.verifier?.pass === true && entry.gate?.allowed === true, `independent verifier ${JSON.stringify(entry.verifier)} / gate ${JSON.stringify(entry.gate)}`);
    if (e.outcome === "rejected") must(entry.verifier?.pass === false || entry.reasons.length > 0, "a rejection without reasons");
    // Typed tasks: every task meets the contract and carries its stage timeline.
    must(Array.isArray(entry.tasks) && entry.tasks.length === plan.tasks.length, "ledger lacks the typed tasks");
    for (const t of entry.tasks ?? []) must(t.stages.some((x) => x.stage === "plan"), `task ${t.id} has no plan stage`);
    for (const id of e.escalated ?? []) must(task?.escalations?.some((x) => x.id === id && x.wouldOpen), `${id} was not escalated`);
    // ECHO: every stage that ran is in the entry.
    must(entry.discovered.length === plan.tasks.length, "ledger lacks discovered tasks");
    if (repair) must(entry.implementation?.repair === repair.repair, "ledger lacks the implementation");
    // (empty-evidence empties the checks on purpose; its reasonMatch asserts the rejection instead)
    if (read("verify.json") && !sc.emptyChecks) must(entry.verification && Object.keys(entry.verification.checks).length > 0, "ledger lacks verification checks");
    if (evaln?.comparison) must(entry.comparison, "ledger lacks the before/after comparison");
    // Phase 5.1: the stop checkpoint that fired, and what publication did to the (local) remote.
    const stop = read("stop.json");
    if (e.stopAt) must(stop?.checkpoint === e.stopAt, `stop at ${stop?.checkpoint} (expected ${e.stopAt})`);
    if (e.stopReason) must(stop?.reason?.includes(e.stopReason), `stop reason ${stop?.reason} lacks "${e.stopReason}"`);
    if (!e.stopAt) must(!stop || sc.env?.AUTONOMY_EMERGENCY_STOP, `unexpected stop at ${stop?.checkpoint}`);
    if (e.noRepair) must(!repair, "a repair was prepared after the stop");
    const remoteTip = (b) => { try { return execFileSync("git", ["ls-remote", proposal.remote, `refs/heads/${b}`], { encoding: "utf8" }).split(/\s+/)[0] || null; } catch { return null; } };
    if (e.published) {
      const sink = read("pr-sink.json") ?? [];
      must(proposal?.published === true && /^agent\/mend-site-url-production-fallback-[0-9a-f]{10}-gh-\d+-\d+$/.test(proposal.branch ?? ""), `publication ${JSON.stringify(proposal)}`);
      must(proposal && remoteTip(proposal.branch) === proposal.commit, "the remote branch is not the published commit");
      must(sink.length === 1 && sink[0].draft === true && sink[0].head === proposal?.branch, `draft PR record ${JSON.stringify(sink)}`);
      must(entry.branch === proposal?.branch, "ledger lacks the published branch");
    }
    if (e.collisionKept) {
      const kept = fs.readFileSync(path.join(out, "collision-sha.txt"), "utf8").trim();
      must(proposal, "no proposal record");
      must(proposal?.branch && remoteTip(proposal.branch) === kept, `the existing branch was changed (expected ${kept})`);
    }
    if (e.nothingPushed) must(proposal && !proposal.published && !proposal.branch, `something was pushed: ${JSON.stringify(proposal)}`);
  }
  const report = { scenario: name, about: sc.about, pass: fails.length === 0, failures: fails, outcome: entry?.outcome, selected: plan?.selected, tasks: plan?.tasks.map((t) => `${t.tier} ${t.id} -> ${t.owner}: ${t.decision.action}`), reasons: entry?.reasons, comparison: evaln?.comparison ?? null, checks: entry?.verification?.checks ?? null };
  fs.writeFileSync(path.join(out, "fixture-result.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (fails.length) process.exit(1);
}
