import test from "node:test";
import assert from "node:assert/strict";
import { linkRelFindings, headingFindings, crawlFindings, addNoopener, staticRoutes, REPAIRS, planRepair, evaluate, compareFindings } from "../mend/core.mjs";
import { buildTasks, decide, plan, tierOf } from "../atlas.mjs";
import { ledgerEntry, appendEntry, rejectedAttempts } from "../echo.mjs";
import { evaluateNova } from "../nova.mjs";
import { compareMeasurements, pulseFindings } from "../pulse.mjs";

const SITE = "https://lohithkovuri.store";
const F = (detector, page = "/", where = "x", value = "v", extra = {}) => ({ detector, page, where, value, ...extra });

test("detectors: new-tab links without rel, h1 count, robots/sitemap status", () => {
  assert.equal(linkRelFindings('<a href="https://x" target="_blank">x</a><a target="_blank" rel="noreferrer">y</a>').length, 1);
  assert.deepEqual(headingFindings("<h1>a</h1>"), []);
  assert.equal(headingFindings("<div></div>")[0].value, "0 h1 element(s) in the server HTML");
  assert.deepEqual(crawlFindings({ "/robots.txt": 200, "/sitemap.xml": 404 }).map((f) => f.page), ["/sitemap.xml"]);
});

test("noopener repair: adds rel only where missing, survives arrow functions, is idempotent", () => {
  const src = '<a href="x" onClick={() => go(">")}\n  target="_blank">X</a><a target="_blank" rel="me">Y</a><abbr title="z">z</abbr>';
  const once = addNoopener(src);
  assert.match(once, /target="_blank" rel="noopener noreferrer">X/);
  assert.match(once, /rel="me">Y/);
  assert.equal(addNoopener(once), once);
  const repair = REPAIRS.find((r) => r.id === "external-link-noopener");
  assert.deepEqual(planRepair(repair, [{ path: "lib/x.tsx", text: src }], SITE), []); // outside allowed files
});

test("crawl-basics repair: creates robots and a static-route sitemap, never overwrites", () => {
  assert.deepEqual(staticRoutes(["app/page.tsx", "app/event/page.tsx", "app/projects/[id]/page.tsx", "app/api/x/route.ts"]), ["/", "/event"]);
  const repair = REPAIRS.find((r) => r.id === "crawl-basics");
  const edits = planRepair(repair, [], SITE, ["app/page.tsx", "app/robots.ts"]);
  assert.deepEqual(edits.map((e) => e.path), ["app/sitemap.ts"]);
  assert.ok(edits[0].created);
});

test("before/after: resolved, remaining and new findings are told apart", () => {
  const before = [F("absolute-url-host", "/", "og:url"), F("crawl-basics", "/robots.txt")];
  const after = [F("crawl-basics", "/robots.txt"), F("heading-structure", "/x", "h1")];
  assert.deepEqual(compareFindings(before, after, "absolute-url-host"), { resolved: ["absolute-url-host|/|og:url"], remaining: [], regressions: ["heading-structure|/x|h1"] });
  const repair = REPAIRS[0];
  const v = evaluate({ repair, before, after, checks: { build: true }, edits: [{ path: "app/layout.tsx", before: "a", after: "b" }] });
  assert.equal(v.propose, false); // a new finding in the repaired build rejects the change
  assert.match(v.reasons.join(), /new finding/);
  const v2 = evaluate({ repair, before, after: [F("crawl-basics", "/robots.txt")], checks: { build: true }, edits: [{ path: "app/layout.tsx", before: "a", after: "b" }], openPrs: [{ number: 20, files: ["app/layout.tsx"] }] });
  assert.match(v2.reasons.join(), /open PR #20 already changes app\/layout.tsx/);
});

test("ATLAS: one task per detector, priority tiers, owner routing", () => {
  const tasks = buildTasks([F("absolute-url-host"), F("absolute-url-host", "/a"), F("nova-typography"), F("sentinel-failure")]);
  const by = Object.fromEntries(tasks.map((t) => [t.id, t]));
  assert.equal(by["absolute-url-host"].findings.length, 2);
  assert.equal(by["sentinel-failure"].tier, "P0");
  assert.equal(by["nova-typography"].owner, "NOVA");
  assert.equal(tierOf(44), "P3");
});

test("ATLAS decisions: escalate/report, bounded retry, verify-only, defer, propose", () => {
  const [url] = buildTasks([F("absolute-url-host")]);
  const [crawl] = buildTasks([F("crawl-basics")]);
  const [sent] = buildTasks([F("sentinel-failure")]);
  const [typo] = buildTasks([F("nova-typography")]);
  assert.equal(decide(sent).action, "escalate");
  assert.equal(decide(typo).action, "escalate"); // unsupported defects go to a human (Phase 5.5)
  assert.equal(decide(buildTasks([F("improvement")])[0]).action, "report"); // P4 enhancements are only recorded
  assert.equal(decide(url, { allowedRepairs: ["crawl-basics"] }).action, "escalate");
  assert.equal(decide(url, { rejectedAttempts: 2 }).action, "skip");
  assert.equal(decide(url, { openPrs: [{ number: 22, headRefName: "agent/mend-site-url-production-fallback-2026-12-17", files: ["app/layout.tsx"] }] }).action, "verify-only");
  assert.equal(decide(crawl, { openPrs: [{ number: 20, headRefName: "feat/x", files: ["app/robots.ts"] }], touches: ["app/robots.ts", "app/sitemap.ts"] }).action, "defer");
  assert.equal(decide(url).action, "propose");
  const p = plan([F("crawl-basics"), F("absolute-url-host")], { openPrs: [], touchesOf: () => null });
  assert.equal(p.selected, "absolute-url-host"); // highest priority repairable task, one per run
});

test("ECHO: ledger outcomes and bounded-retry counting", () => {
  const planned = plan([F("absolute-url-host")]);
  const rejected = ledgerEntry({ runId: "r1", at: "t", trigger: "push", plan: planned, repair: { repair: "site-url-production-fallback", files: [] }, evaluation: { propose: false, reasons: ["verification check failed: build"], changedLines: 1 } });
  assert.equal(rejected.outcome, "rejected");
  const h = appendEntry(appendEntry({ entries: [] }, rejected), { ...rejected, id: "r2" });
  assert.equal(rejectedAttempts(h, "absolute-url-host", "site-url-production-fallback"), 2);
  assert.equal(ledgerEntry({ runId: "r3", at: "t", trigger: "push", plan: { tasks: [], selected: null } }).outcome, "nothing-to-repair");
  assert.equal(ledgerEntry({ runId: "r4", at: "t", trigger: "push", plan: { tasks: [], selected: null }, stop: { checkpoint: "before-detection", reason: "on", at: "t" } }).outcome, "blocked");
  const vo = plan([F("absolute-url-host")], { openPrs: [{ number: 22, headRefName: "agent/mend-site-url-production-fallback-x" }] });
  const e = ledgerEntry({ runId: "r4", at: "t", trigger: "push", plan: vo, repair: { repair: "site-url-production-fallback", files: [] }, evaluation: { propose: false, reasons: ["open PR #22 already changes app/layout.tsx", "verify-only: x"], changedLines: 1 } });
  assert.equal(e.outcome, "verified-not-proposed");
  assert.equal(e.costUsd, 0);
});

test("NOVA: upscaled video, low contrast, phone crop, overflow and heading consistency", () => {
  const m = (o) => ({ overflowX: 0, text: [], videos: [], animation: { longFrames: 0, over100: 0, worstMs: 0 }, ...o });
  const f = evaluateNova([
    { page: "/", viewport: "1920x1080@1x", m: m({ videos: [{ src: "/v.mp4", intrinsic: [1600, 900], upscale: 1.2, shownFraction: 1, sharpness: 100, shimmer: 1 }] }) },
    { page: "/", viewport: "390x844@3x", m: m({ overflowX: 12, videos: [{ src: "/m.mp4", intrinsic: [608, 1080], upscale: 2.34, shownFraction: 0.9, sharpness: 20, shimmer: 9 }], text: [{ tag: "h1", text: "Hi", px: 12, weight: 400, family: "A", contrast: 2, clippedX: true, clippedText: false }] }) },
    { page: "/b", viewport: "1440x900@1x", m: m({ text: [{ tag: "h1", text: "B", px: 40, weight: 700, family: "B", contrast: 12 }, { tag: "h1", text: "C", px: 40, weight: 700, family: "C", contrast: 12 }] }) },
  ]);
  const kinds = f.map((x) => x.detector);
  assert.ok(!f.some((x) => x.where === "1920x1080@1x" && x.detector === "nova-video-clarity")); // 1.2x is within the limit
  for (const k of ["nova-video-clarity", "nova-video-shimmer", "nova-typography", "nova-mobile-crop", "nova-layout", "nova-consistency"]) assert.ok(kinds.includes(k), k);
});

test("PULSE: video startup, stalls and byte regressions", () => {
  assert.equal(pulseFindings([{ page: "/", videoFirstFrame: 3100, mediaKB: 900, stalls: 4 }]).length, 2);
  const r = compareMeasurements([{ page: "/", videoFirstFrame: 2000, jsKB: 400, mediaKB: 500, stalls: 5, a11y: [] }], [{ page: "/", videoFirstFrame: 1000, jsKB: 300, mediaKB: 500, stalls: 1, a11y: [] }], { regressionPercent: 25, regressionMinMs: 300 });
  assert.deepEqual(r.map((x) => x.metric).sort(), ["jsKB", "stalls", "videoFirstFrame"]);
});

import { evaluateIntro, INTRO_EXPECT } from "../nova-intro.mjs";

test("NOVA intro: a healthy film passes; each defect is reported and routed by ATLAS", () => {
  const good = {
    media: { src: "/video/intro-v3/b-1080-av1-crf30.webm", duration: 5.33, width: 1920, height: 1080 }, mode: "video", errors: [], firstFrameMs: 900, posterAtPlay: true,
    beats: { kovuri: 3.02, roles: 3.41 }, presentedFrames: 300, quality: { dropped: 0, total: 302 }, stalls: 0, worstFrameGapMs: 40,
    longFrames: { over50: 1, over100: 0, worstMs: 60 }, transition: { endedToSelectorMs: 300, maxBlankGapMs: 0 }, occlusion: { subjectInFront: true, sides: 0.6, centre: 0.05 },
  };
  const reduced = { mediaRequests: 0, introShown: false, selectorVisible: true };
  assert.deepEqual(evaluateIntro([{ viewport: "desktop-1920", m: good, reduced }]), []);
  // The portrait film (Phase 4.8) is an expected mobile size.
  assert.deepEqual(evaluateIntro([{ viewport: "mobile-390", m: { ...good, media: { src: "/video/intro-v3/b-portrait-av1-crf30.webm", duration: 5.33, width: 1080, height: 1920 } }, reduced }]), []);
  const bad = { ...good, media: { ...good.media, width: 1280, height: 720 }, posterAtPlay: false, beats: { kovuri: 4.1, roles: 3.4 }, stalls: 9,
    occlusion: { subjectInFront: false }, transition: { endedToSelectorMs: 300, maxBlankGapMs: 400 } };
  const f = evaluateIntro([{ viewport: "desktop-1920", m: bad, reduced: { mediaRequests: 2, introShown: false, selectorVisible: true } }]);
  for (const d of ["nova-intro-playback", "nova-intro-poster", "nova-intro-timing", "nova-animation", "nova-intro-layering", "nova-intro-transition", "nova-intro-reduced-motion"]) assert.ok(f.some((x) => x.detector === d), d);
  const notPlayed = evaluateIntro([{ viewport: "mobile-390", m: { ...good, media: null, mode: "still" }, reduced }]);
  assert.equal(notPlayed[0].detector, "nova-intro-playback");
  const tasks = buildTasks(f);
  assert.equal(tasks.find((t) => t.id === "nova-intro-layering").tier, "P1");
  assert.equal(decide(tasks.find((t) => t.id === "nova-intro-layering")).action, "escalate"); // no typed repair: a human decides
  assert.equal(INTRO_EXPECT.beats.kovuri, 3.0);
});

import { SCENARIOS } from "../mend/fixtures.mjs";

test("MEND fixtures: ATLAS reaches each scenario's expected decision from its open PRs, branches and history", () => {
  // What each served fixture build shows (main is healthy; these are the injected defects). Scenarios decided
  // later in the pipeline (emergency stop, missing history, verification failures) are covered by the CI run.
  const url = F("absolute-url-host", "/", "og:url"), crawl = F("crawl-basics", "/robots.txt", "status"), rel = F("external-link-noopener", "/projects/pipelinemedic-ai", "a");
  const shown = {
    "site-url": [url], noopener: [url, rel], "crawl-basics": [crawl], duplicate: [url], "fixed-on-branch": [url], "retry-bound": [url, rel],
    "internal-link": [F("broken-internal-link", "/recruiter", "/Recruiter", "HTTP 404", { expected: "/recruiter" })],
    "internal-link-ambiguous": [F("broken-internal-link", "/recruiter", "/fixture-no-such-page", "HTTP 404", { ambiguous: "no listed route matches" })],
    "sitemap-dead": [F("sitemap-invalid-entry", "/sitemap.xml", "/fixture-retired-page", "HTTP 404")],
    "decorative-alt": [F("decorative-image-alt", "/recruiter", "/favicon.ico", "<img>")], "missing-alt-unknown": [F("image-missing-alt", "/recruiter", "/favicon.ico", "<img>")],
    escalation: [F("sentinel-failure", "/fixture-missing-page", "status", "HTTP 404")], regression: [rel],
    "stale-commit": [url], "empty-evidence": [url], "unauthorized-file": [url],
    // Phase 5.1: ATLAS selects the repair; the stop and the publication checks act later (CI fixtures, publish tests).
    ...Object.fromEntries(["stop-after-planning", "stop-during-verification", "stop-before-publication", "stop-unavailable", "publish-local", "branch-collision", "main-moved"].map((n) => [n, [url]])),
  };
  for (const [name, sc] of Object.entries(SCENARIOS)) {
    if (!shown[name]) continue;
    const p = plan(shown[name], {
      openPrs: sc.prs,
      branches: sc.branches ?? [],
      attempts: (id, repair) => rejectedAttempts(sc.history === "missing" ? { entries: [] } : sc.history, id, repair),
      maxAttempts: 2,
      touchesOf: (id) => REPAIRS.find((r) => r.id === id)?.touches ?? null,
    });
    assert.equal(p.selected, sc.expect.selected, `${name}: selected`);
    if (sc.expect.action) assert.equal(p.tasks.find((t) => t.id === p.selected).decision.action, sc.expect.action, `${name}: action`);
    for (const [id, act] of Object.entries(sc.expect.decisions ?? {})) assert.equal(p.tasks.find((t) => t.id === id).decision.action, act, `${name}: ${id}`);
  }
});

import { absoluteUrlFindings } from "../mend/core.mjs";
import { hostAllowed } from "../lib.mjs";

test("wrong-origin detector checks the page's own entity, not nested authors (candidate false positive)", () => {
  const project = `<script type="application/ld+json">{"@type":"SoftwareSourceCode","name":"x","author":{"@type":"Person","url":"https://github.com/LOHITHK22"}}</script>`;
  assert.deepEqual(absoluteUrlFindings(project, SITE, "/projects/x"), []);
  const home = `<script type="application/ld+json">{"@type":"Person","url":"http://localhost:3000","image":{"@type":"ImageObject","url":"http://localhost:3000/p.webp"},"sameAs":["https://github.com/x"]}</script>`;
  assert.deepEqual(absoluteUrlFindings(home, SITE).map((f) => f.where), ["json-ld url", "json-ld image"]);
  const graph = `<script type="application/ld+json">{"@graph":[{"@type":"WebSite","url":"http://localhost:3000"}]}</script>`;
  assert.equal(absoluteUrlFindings(graph, SITE).length, 1);
});

test("allowlist: an exact candidate origin is allowed, nothing else over http", () => {
  const hosts = ["lohithkovuri.store", "http://localhost:3200"];
  assert.ok(hostAllowed("http://localhost:3200/event", hosts));
  assert.ok(!hostAllowed("http://localhost:3201/", hosts));
  assert.ok(!hostAllowed("http://lohithkovuri.store/", hosts));
  assert.ok(hostAllowed("https://lohithkovuri.store/", hosts));
});
