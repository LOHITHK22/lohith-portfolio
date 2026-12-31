// Phase 5.0: task contract, autonomy policy, independent verifier, ATLAS rules, ECHO lessons and the new
// MEND repair categories (each with a positive, a negative and an ambiguous case).
import test from "node:test";
import assert from "node:assert/strict";
import { makeTask, recordStage, validateTask, mergeTasks, hasEvidence, STAGES } from "../tasks.mjs";
import { loadPolicy, gate, isProtected, stopped, DEFAULT_LIMITS } from "../policy.mjs";
import { verifyRepair, parsePatch, REQUIRED_CHECKS, scanSecrets } from "../verifier.mjs";
import { buildTasks, decide, plan, tierOf } from "../atlas.mjs";
import { ledgerEntry, appendEntry, lessons, summarize } from "../echo.mjs";
import { REPAIRS, planRepair, brokenLinkFindings, sitemapFindings, imageAltFindings, internalLinks, fixLinks, removeSitemapEntries, addDecorativeAlt } from "../mend/core.mjs";

const SITE = "https://lohithkovuri.store";
const F = (detector, page = "/", where = "x", value = "v", extra = {}) => ({ detector, page, where, value, ...extra });
const NOW = "2026-12-19T12:00:00.000Z";
const SHA = "1c3e013b80978c903fb0bba4828fd9c26759ef5d";
const allChecks = Object.fromEntries(REQUIRED_CHECKS.map((c) => [c, true]));
const PATCH = "diff --git a/lib/site.ts b/lib/site.ts\n--- a/lib/site.ts\n+++ b/lib/site.ts\n@@ -1 +1 @@\n-a\n+b\n";
const siteRepair = REPAIRS.find((r) => r.id === "site-url-production-fallback");

// ---------- task contract ----------
test("task: a typed task meets the v1 contract, has a stable id and records stages once", () => {
  const [t] = buildTasks([F("absolute-url-host", "/", "og:url", "http://localhost:3000")]);
  const a = makeTask({ atlasTask: t, executionId: "gh-1-1", repository: "o/r", commit: SHA, at: NOW, repair: siteRepair });
  const b = makeTask({ atlasTask: t, executionId: "gh-2-1", repository: "o/r", commit: SHA, at: NOW, repair: siteRepair });
  assert.deepEqual(validateTask(a), []);
  assert.equal(a.id, b.id, "same defect instances -> same task id across runs");
  assert.equal(a.priority, "P1");
  let x = recordStage(a, { stage: "detect", status: "done", at: NOW });
  x = recordStage(x, { stage: "detect", status: "done", at: NOW });
  assert.equal(x.stages.length, 1, "idempotent stage recording");
  assert.throws(() => recordStage(a, { stage: "deploy", status: "done", at: NOW }));
  assert.ok(Object.keys(STAGES).includes("post-deploy"));
});

test("task: the contract rejects missing fields, bad priorities, foreign commits and any cost", () => {
  const [t] = buildTasks([F("crawl-basics")]);
  const ok = makeTask({ atlasTask: t, executionId: "e", repository: "o/r", commit: SHA, at: NOW });
  assert.match(validateTask({ ...ok, priority: "P9" }).join(), /P0-P4/);
  assert.match(validateTask({ ...ok, commit: "main" }).join(), /SHA/);
  assert.match(validateTask({ ...ok, cost: { estimatedUsd: 0, actualUsd: 0.01 } }).join(), /paid/);
  assert.match(validateTask({ ...ok, evidence: undefined }).join(), /missing evidence/);
  assert.equal(hasEvidence({ detector: "d", page: "/", where: "w" }), false);
});

test("task store: interrupted work resumes with retries+1 and escalates when attempts run out; fixed tasks resolve", () => {
  const [t] = buildTasks([F("absolute-url-host")]);
  const task = { ...makeTask({ atlasTask: t, executionId: "e1", repository: "o/r", commit: SHA, at: NOW }), disposition: "in-progress" };
  const s1 = mergeTasks({ tasks: [] }, [task], { at: NOW });
  const s2 = mergeTasks(s1, [{ ...task, parentExecutionId: "e2" }], { at: NOW });
  assert.equal(s2.tasks[0].retries, 1);
  const s3 = mergeTasks({ tasks: [{ ...s2.tasks[0], disposition: "in-progress" }] }, [task], { at: NOW, maxAttempts: 2 });
  assert.equal(s3.tasks[0].disposition, "escalated");
  const old = { ...task, id: "T-gone", disposition: "reported" };
  assert.equal(mergeTasks({ tasks: [old] }, [], { at: NOW }).tasks[0].disposition, "resolved");
});

// ---------- policy ----------
test("policy: config can only tighten; merge, deploy, dependencies and paid calls stay off", () => {
  const p = loadPolicy({ autonomy: { level: 5, limits: { maxProposalsPerDay: 50, maxFilesPerRepair: 2, maxUsdPerRun: 10 }, autoMerge: true } });
  assert.equal(p.level, 3);
  assert.equal(p.limits.maxProposalsPerDay, DEFAULT_LIMITS.maxProposalsPerDay);
  assert.equal(p.limits.maxFilesPerRepair, 2);
  assert.equal(p.limits.maxUsdPerRun, 0);
  assert.equal(p.limits.autoMerge, false);
  assert.equal(p.limits.autoDeploy, false);
});

test("policy: protected paths cover personal content, media, CI, secrets, dependencies and the rules themselves", () => {
  for (const f of [".github/workflows/mend.yml", "package.json", "data/profile.ts", "data/experience.ts", "data/experiences.ts", "public/contact.vcf", "public/Lohith_Kovuri_Resume.pdf", "public/video/intro-v3/b-1080.webm", "agents/config.json", "scripts/agents/verifier.mjs", "scripts/agents/policy.mjs", "scripts/agents/mend/core.mjs", "app/api/ask/route.ts", ".env.local", "agents/prism/reference/design-a-1440x900.png"])
    assert.ok(isProtected(f), f);
  for (const f of ["lib/site.ts", "app/sitemap.ts", "components/recruiter/RecruiterProfile.tsx", "app/layout.tsx"]) assert.ok(!isProtected(f), f);
});

test("policy gate: emergency stop, missing history, missing PR list, limits and cooldown all close it", () => {
  const policy = loadPolicy({});
  const base = { policy, action: "propose", task: { id: "T", detector: "d", retries: 0, proposedChange: { repair: "crawl-basics" } }, history: { entries: [] }, historyLoaded: true, openPrs: [], now: NOW, env: {} };
  assert.equal(gate(base).allowed, true);
  assert.match(gate({ ...base, env: { AUTONOMY_EMERGENCY_STOP: "true" } }).reasons.join(), /emergency stop/);
  assert.equal(stopped(loadPolicy({ autonomy: { emergencyStop: true } }), {}), true);
  assert.match(gate({ ...base, historyLoaded: false }).reasons.join(), /fail closed/);
  assert.match(gate({ ...base, openPrs: null }).reasons.join(), /could not be listed/);
  const proposed = (i) => ({ id: `p${i}`, at: NOW, outcome: "proposed", selected: { id: `x${i}` } });
  assert.match(gate({ ...base, history: { entries: [proposed(1), proposed(2), proposed(3)] } }).reasons.join(), /proposal\(s\) today/);
  const prs = [1, 2, 3].map((n) => ({ number: n, headRefName: `agent/mend-other-${n}` }));
  assert.match(gate({ ...base, openPrs: prs }).reasons.join(), /open repair PR/);
  assert.match(gate({ ...base, task: { ...base.task, retries: 2 } }).reasons.join(), /attempts/);
  assert.match(gate({ ...base, history: { entries: [{ at: "2026-12-19T06:00:00Z", outcome: "rejected", selected: { id: "d" } }] } }).reasons.join(), /cooldown/);
  assert.match(gate({ ...base, edits: [{ path: "package.json" }] }).reasons.join(), /protected path/);
  assert.match(gate({ ...base, edits: [1, 2, 3, 4, 5, 6].map((i) => ({ path: `app/f${i}.tsx` })) }).reasons.join(), /files changed/);
  assert.match(gate({ ...base, policy: loadPolicy({ autonomy: { level: 1 } }) }).reasons.join(), /below 3/);
});

// ---------- independent verifier ----------
const goodVerify = { detector: "absolute-url-host", before: [F("absolute-url-host", "/", "og:url")], after: [], checks: allChecks, patch: PATCH, allowedFiles: siteRepair.allowedFiles, baseCommit: SHA, verifiedCommit: SHA };

test("verifier: passes only with every required check, a reproduced defect, a clean after-state and the same commit", () => {
  assert.equal(verifyRepair(goodVerify).pass, true);
  assert.match(verifyRepair({ ...goodVerify, checks: {} }).reasons.join(), /empty checks object/);
  assert.match(verifyRepair({ ...goodVerify, checks: null }).reasons.join(), /empty checks object/);
  const { "browser smoke": _, ...skipped } = allChecks;
  assert.match(verifyRepair({ ...goodVerify, checks: skipped }).reasons.join(), /did not run: browser smoke/);
  assert.match(verifyRepair({ ...goodVerify, checks: { ...allChecks, lint: false } }).reasons.join(), /failed: lint/);
  assert.match(verifyRepair({ ...goodVerify, before: [] }).reasons.join(), /not reproduced/);
  assert.match(verifyRepair({ ...goodVerify, after: null }).reasons.join(), /evidence is missing/);
  assert.match(verifyRepair({ ...goodVerify, after: goodVerify.before }).reasons.join(), /remain/);
  assert.match(verifyRepair({ ...goodVerify, after: [F("heading-structure")] }).reasons.join(), /regression/);
  assert.match(verifyRepair({ ...goodVerify, verifiedCommit: "deadbeef" + SHA.slice(8) }).reasons.join(), /verification ran on/);
  assert.match(verifyRepair({ ...goodVerify, verifiedCommit: null }).reasons.join(), /does not name the commit/);
});

test("verifier: scope, protected files, size limits and credentials in the diff", () => {
  const extra = PATCH + "diff --git a/package.json b/package.json\n--- a/package.json\n+++ b/package.json\n@@ -1 +1 @@\n-a\n+b\n";
  const r = verifyRepair({ ...goodVerify, patch: extra });
  assert.match(r.reasons.join(), /outside the repair's allowed paths: package.json/);
  assert.match(r.reasons.join(), /protected file changed: package.json/);
  assert.match(verifyRepair({ ...goodVerify, patch: "" }).reasons.join(), /changes nothing/);
  const big = "diff --git a/lib/site.ts b/lib/site.ts\n" + Array.from({ length: 120 }, (_, i) => `+line ${i}`).join("\n");
  assert.match(verifyRepair({ ...goodVerify, patch: big }).reasons.join(), /changed lines/);
  assert.match(verifyRepair({ ...goodVerify, patch: PATCH.replace("+b", `+const k = '${"sk" + "-" + "x".repeat(32)}'`) }).reasons.join(), /credential/);
  assert.equal(scanSecrets(["const url = 'https://example.com'"]), 0);
  assert.deepEqual(parsePatch(PATCH).files, ["lib/site.ts"]);
});

// ---------- ATLAS ----------
test("atlas: P0-P4 tiers, duplicates counted once, unverified and ambiguous findings never repaired", () => {
  assert.equal(tierOf(90), "P0");
  assert.equal(tierOf(10), "P4");
  const tasks = buildTasks([F("absolute-url-host"), F("absolute-url-host"), F("broken-internal-link", "/", "/x", "HTTP 404", { ambiguous: "no listed route matches" }), { detector: "crawl-basics", page: "/robots.txt" }, F("improvement")]);
  assert.equal(tasks.duplicates, 1);
  const by = Object.fromEntries(tasks.map((t) => [t.id, t]));
  assert.equal(by["crawl-basics:unverified"].repair, null);
  assert.equal(decide(by["crawl-basics:unverified"]).action, "report");
  assert.match(decide(by["crawl-basics:unverified"]).reason, /unverified/);
  assert.equal(decide(by["broken-internal-link:ambiguous"]).action, "escalate");
  assert.equal(by.improvement.tier, "P4");
});

test("atlas: existing issues, parked branches and ECHO lessons steer decisions", () => {
  const [sent] = buildTasks([F("sentinel-failure")]);
  assert.match(decide(sent, { openIssues: [{ number: 31, title: "[mend] Confirmed live-site failure" }] }).reason, /issue #31/);
  const [url] = buildTasks([F("absolute-url-host")]);
  assert.equal(decide(url, { branches: ["agent/mend-site-url-production-fallback-2026-12-10"] }).action, "defer");
  assert.equal(decide(url, { lessons: { "absolute-url-host": { humanRejected: "https://x/pr/9" } } }).action, "skip");
  assert.equal(decide(url, { lessons: { "absolute-url-host": { regressedAfterMerge: "https://x/pr/8" } } }).action, "escalate");
  const [typo] = buildTasks([F("nova-typography")]);
  assert.equal(decide(typo, { lessons: { "nova-typography": { recurring: 3 } } }).action, "escalate");
  assert.equal(decide(typo, { lessons: { "nova-typography": { recurring: 1 } } }).action, "escalate");
  assert.equal(plan([F("absolute-url-host"), F("crawl-basics")], { openPrs: [] }).selected, "absolute-url-host");
});

// ---------- ECHO ----------
test("echo: lessons come from human PR decisions and operational runs only; metrics are counts, not estimates", () => {
  const e = (id, extra) => ({ id, at: NOW, trigger: "schedule", discovered: [{ id: "nova-typography", action: "report", findings: 2 }], selected: { id: "absolute-url-host" }, implementation: { repair: "site-url-production-fallback" }, outcome: "proposed", reasons: [], costUsd: 0, durationMs: 1000, ...extra });
  const history = { entries: [e("a", { pr: "https://x/pr/1" }), e("b", { pr: "https://x/pr/2" }), e("t", { kind: "test", pr: "https://x/pr/3" })] };
  const states = { "https://x/pr/1": "CLOSED", "https://x/pr/2": "MERGED", "https://x/pr/3": "CLOSED" };
  const l = lessons(history, states);
  assert.equal(l["absolute-url-host"].humanRejected, "https://x/pr/1");
  assert.equal(l["absolute-url-host"].mergedBy, "https://x/pr/2");
  assert.equal(l["nova-typography"].recurring, 2, "test runs are ignored");
  const s = summarize(history, states);
  assert.equal(s.runs, 2);
  assert.equal(s.testRuns, 1);
  assert.equal(s.humanAccepted, 1);
  assert.equal(s.humanRejected, 1);
  assert.equal(s.costUsd, 0);
  assert.equal(s.avgDurationMs, 1000);
});

test("echo: ledger entries carry verifier, gate, typed tasks and a kind; appending is idempotent", () => {
  const p = plan([F("absolute-url-host")]);
  const entry = ledgerEntry({ runId: "r1", at: NOW, finishedAt: "2026-12-19T12:01:00.000Z", trigger: "fixture", plan: p, verdict: { pass: false, reasons: ["x"], files: [], changedLines: 0 }, gate: { allowed: true, reasons: [] }, tasks: [] });
  assert.equal(entry.kind, "test");
  assert.equal(entry.durationMs, 60000);
  assert.equal(entry.verifier.pass, false);
  const h = appendEntry(appendEntry({ entries: [] }, entry), entry);
  assert.equal(h.entries.length, 1);
});

// ---------- new MEND repair categories: positive, negative, ambiguous ----------
test("broken internal links: one normalised match is repaired; none or several are ambiguous; working links ignored", () => {
  const f = brokenLinkFindings({ "/": ["/Recruiter", "/nope", "/ok", "/Visitor/"] }, { "/Recruiter": 404, "/nope": 404, "/ok": 200, "/Visitor/": 404 }, ["/", "/recruiter", "/visitor", "/VISITOR"]);
  assert.deepEqual(f.map((x) => [x.where, x.expected ?? x.ambiguous]), [["/Recruiter", "/recruiter"], ["/nope", "no listed route matches"], ["/Visitor/", "2 candidates"]]);
  const r = REPAIRS.find((x) => x.id === "internal-link-route");
  const src = '<a href="/Recruiter">a</a>\n<Link href={"/Recruiter"}>b</Link>\nconst label = "/Recruiter";\n<a href="/nope">c</a>\n';
  const [edit] = planRepair(r, [{ path: "components/x.tsx", text: src }], SITE, undefined, f);
  assert.match(edit.after, /href="\/recruiter"/);
  assert.match(edit.after, /href=\{"\/recruiter"\}/);
  assert.match(edit.after, /const label = "\/Recruiter"/, "non-href strings are untouched");
  assert.match(edit.after, /href="\/nope"/, "ambiguous links are untouched");
  assert.deepEqual(planRepair(r, [{ path: "components/x.tsx", text: edit.after }], SITE, undefined, f), [], "idempotent");
  assert.deepEqual(internalLinks('<a href="/a?b=1">x</a><a href="//cdn/x">y</a><a href="https://e">z</a>'), ["/a"]);
  assert.equal(fixLinks('<a href="/ok">', [["/Recruiter", "/recruiter"]]), '<a href="/ok">');
});

test("sitemap dead entries: literal entries removed, generated or repeated entries left for a human", () => {
  assert.deepEqual(sitemapFindings({ "/": 200, "/old": 404 }).map((f) => f.where), ["/old"]);
  const src = 'const paths = [\n  "/", "/old", "/recruiter",\n  ...projects.map((p) => `/projects/${p.id}`),\n];\n';
  assert.equal(removeSitemapEntries(src, ["/old"]), src.replace('"/old", ', ""));
  assert.equal(removeSitemapEntries(src, ["/projects/gone"]), src, "generated entry: no edit -> escalation");
  const twice = 'const paths = ["/old", "/x", "/old", "/y"];';
  assert.equal(removeSitemapEntries(twice, ["/old"]), twice, "ambiguous repeat: no edit");
});

test("image alt: aria-hidden images get alt=\"\"; images with unknown meaning are reported, never repaired", () => {
  const f = imageAltFindings('<img src="/d.png" aria-hidden="true"><img src="/m.png"><img src="/ok.png" alt="Portrait">', "/");
  assert.deepEqual(f.map((x) => x.detector), ["decorative-image-alt", "image-missing-alt"]);
  assert.equal(addDecorativeAlt('<img aria-hidden="true" src="a" />'), '<img alt="" aria-hidden="true" src="a" />');
  assert.equal(addDecorativeAlt('<Image src={p} aria-hidden={true} />'), '<Image alt="" src={p} aria-hidden={true} />');
  const keep = '<img src="m" /> <img src="k" alt="Known" aria-hidden="true" />';
  assert.equal(addDecorativeAlt(keep), keep, "no aria-hidden or an existing alt: untouched");
  const [t] = buildTasks([F("image-missing-alt", "/", "/m.png", "<img>")]);
  assert.equal(t.repair, null);
  assert.equal(decide(t).action, "escalate", "unsupported: a human writes the text");
});

test("site-url repair now targets lib/site.ts as well as app files", () => {
  const src = 'export const SITE_URL =\n  process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";\n';
  const [e] = planRepair(siteRepair, [{ path: "lib/site.ts", text: src }], SITE);
  assert.match(e.after, /NODE_ENV === "production"/);
});

// ---------- weekly improvement analysis ----------
import { recommend, linkedRepos } from "../improve.mjs";

test("improvement backlog: evidence-backed recommendations, every field present, nothing invented", () => {
  assert.deepEqual(linkedRepos('a https://github.com/LOHITHK22/One b https://github.com/LOHITHK22/One https://github.com/other/x'), ["LOHITHK22/One"]);
  const recs = recommend({
    repos: [{ repo: "LOHITHK22/A", status: 200, description: "", hasReadme: false, pushedAt: "2026-12-10T00:00:00Z" }, { repo: "LOHITHK22/B", status: 404 }, { repo: "LOHITHK22/C", status: 200, description: "ok", hasReadme: true, pushedAt: "2026-01-01T00:00:00Z" }],
    pages: [{ path: "/a", status: 200, description: "" }, { path: "/b", status: 200, description: "same" }, { path: "/c", status: 200, description: "same" }],
    run: { id: "r1", agents: [{ agent: "NOVA", findings: [{ title: '/x: "Label" 12px (min 14)', detail: "nova-typography" }] }, { agent: "PULSE", measurements: [{ page: "/", lcp: 3000, transferKB: 100 }] }] },
    projectsUpdatedAt: "2026-06-01T00:00:00Z",
  });
  const ids = recs.map((r) => r.id);
  for (const id of ["repo-link-LOHITHK22/B", "readme-LOHITHK22/A", "description-LOHITHK22/A", "fresh-LOHITHK22/A", "meta-description-/a", "duplicate-description-/b", "lcp-/"]) assert.ok(ids.includes(id), id);
  assert.ok(!ids.some((i) => i.includes("LOHITHK22/C")), "a healthy repo yields nothing");
  for (const r of recs) for (const k of ["problem", "evidence", "benefit", "effort", "risk", "suggestion", "acceptance", "priority"]) assert.ok(r[k] !== undefined && r[k] !== "", `${r.id}.${k}`);
  assert.equal(recs[0].priority, "P2");
  assert.deepEqual(recommend({}), []);
});

// ---------- external contract files stay in step with the code ----------
import fs from "node:fs";
import { build as buildContracts, FILES as CONTRACT_FILES } from "../contracts.mjs";

test("contracts: committed schema and capabilities match the code that enforces them", () => {
  const b = buildContracts();
  for (const [f, render] of Object.entries(CONTRACT_FILES)) assert.equal(fs.readFileSync(new URL(`../../../${f}`, import.meta.url), "utf8").replace(/\r\n/g, "\n"), render(b), `${f} is stale: run node scripts/agents/contracts.mjs`);
  assert.equal(b.capabilities.levels.filter((l) => l.autonomous).length, 4, "levels 0-3 only");
});
