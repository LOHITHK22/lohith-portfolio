// Test-only stand-in for the agent-data branch and the GitHub Actions API, so /agents can be built and checked in
// states production may not be in right now. Never used by the site itself: the page reads these URLs only when
// AGENT_DATA_URL / AGENT_GITHUB_API point here (CI job "agents page", see .github/workflows/agents-page.yml).
//   node tests/fixtures/agents/server.mjs <empty|error|enabled> [port]
import http from "node:http";

const scenario = process.argv[2] ?? "empty";
const port = Number(process.argv[3] ?? 4545);
const RUN = (id) => `https://github.com/LOHITHK22/lohith-portfolio/actions/runs/${id}`;
// Eleven demonstrations, shuffled, four sharing one start time (the newest by finish time is gh-3011): the page
// must list the latest five newest first and count none of them as production work.
const DEMO_AT = { 1: "2026-12-10", 2: "2026-12-11", 3: "2026-12-12", 4: "2026-12-13", 5: "2026-12-14", 6: "2026-12-15", 7: "2026-12-16", 8: "2026-12-18", 9: "2026-12-18", 10: "2026-12-18", 11: "2026-12-18" };
const demo = (n) => ({
  id: `gh-${3000 + n}-1`, at: `${DEMO_AT[n]}T23:30:00.000Z`, finishedAt: n === 11 ? "2026-12-18T23:40:00.000Z" : `${DEMO_AT[n]}T23:34:00.000Z`, trigger: "workflow_dispatch", kind: "demonstration", runUrl: RUN(3000 + n),
  discovered: [{ id: "absolute-url-host", title: "Published URLs point at the wrong origin", owner: "MEND", tier: "P1", findings: 19, action: "propose", reason: "fixture" }],
  selected: { id: "absolute-url-host", repair: "site-url-production-fallback", action: "propose" }, issue: null,
  implementation: { repair: "site-url-production-fallback", files: ["lib/site.ts"], changedLines: 1 },
  verification: { checks: { lint: true }, attempts: {}, findingsAfter: 0 }, verifier: { pass: true, reasons: [], files: ["lib/site.ts"], changedLines: 1, commit: "5d1b3c4" },
  comparison: { resolved: ["absolute-url-host|/|og:url"], remaining: [], regressions: [] }, outcome: "proposed", reasons: [],
  pr: `https://github.com/LOHITHK22/lohith-portfolio/pull/${3100 + n}`, branch: `agent/mend-site-url-production-fallback-1c59850f1f-gh-${3000 + n}-1`, costUsd: 0, errors: [],
});
const DEMOS = [1, 7, 3, 10, 8, 2, 9, 5, 4, 6, 11].map(demo);
const pull = (number, head, base) => ({ number, html_url: `https://github.com/LOHITHK22/lohith-portfolio/pull/${number}`, draft: true, title: `fixture ${head}`, created_at: "2026-12-16T10:50:00Z", head: { ref: head }, base: { ref: base } });
const agent = (name, status, at, extra = {}) => ({ agent: name, status, summary: `${name} ${status} (fixture)`, startedAt: at, finishedAt: at, findings: [], errors: [], ...extra });

const ENABLED = {
  "/data/activity.json": {
    updatedAt: "2026-12-16T09:31:00.000Z",
    runs: [
      {
        id: "gh-1002-1", startedAt: "2026-12-16T09:23:00.000Z", finishedAt: "2026-12-16T09:31:00.000Z", trigger: "schedule", runUrl: RUN(1002), commit: "abc1234", mode: "review", dryRun: false, status: "failure", pr: null,
        agents: [
          agent("SCOUT", "success", "2026-12-16T09:24:00.000Z"),
          agent("SYNC", "success", "2026-12-16T09:24:30.000Z"),
          agent("SENTINEL", "failure", "2026-12-16T09:25:00.000Z", { errors: ["/recruiter returned HTTP 500"], findings: [{ title: "[sentinel] /recruiter returned HTTP 500" }] }),
          agent("PULSE", "success", "2026-12-16T09:27:00.000Z"),
          agent("NOVA", "success", "2026-12-16T09:28:00.000Z"),
          agent("FORGE", "skipped", "2026-12-16T09:28:30.000Z"),
          agent("PRISM", "skipped", "2026-12-16T09:28:40.000Z"),
          agent("ASTRA", "failure", "2026-12-16T09:31:00.000Z"),
          agent("SCRIBE", "success", "2026-12-16T09:31:00.000Z"),
        ],
      },
      {
        id: "gh-1001-1", startedAt: "2026-12-15T09:23:00.000Z", finishedAt: "2026-12-15T09:30:00.000Z", trigger: "schedule", runUrl: RUN(1001), commit: "abc1233", mode: "review", dryRun: false, status: "success", pr: null,
        agents: ["SCOUT", "SYNC", "SENTINEL", "PULSE", "FORGE", "PRISM", "ASTRA", "SCRIBE"].map((n) => agent(n, "success", "2026-12-15T09:29:00.000Z")),
      },
    ],
  },
  "/data/control/autonomy.json": { emergencyStop: false },
  "/data/improvements/tasks.json": {
    schema: "portfolio.tasks/v1",
    updatedAt: "2026-12-16T10:50:00.000Z",
    tasks: [
      {
        // Produced only by demonstrations (execution ids gh-3001-1, gh-3002-1): never an open production task.
        id: "T-absolute-url-host-1c59850f1f", defect: "absolute-url-host", detector: "absolute-url-host", source: "MEND", priority: "P1", disposition: "proposed",
        createdAt: "2026-12-10T23:30:00.000Z", updatedAt: "2026-12-11T23:34:00.000Z", retries: 0,
        evidence: [{ page: "/", where: "og:url", value: "http://localhost:3000/" }],
        proposedChange: { repair: "site-url-production-fallback", summary: "fixture" },
        stages: [
          { stage: "detect", status: "done", at: "2026-12-10T23:30:00.000Z", executionId: "gh-3001-1" },
          { stage: "propose", status: "pr-opened", at: "2026-12-11T23:34:00.000Z", executionId: "gh-3002-1" },
        ],
      },
      {
        id: "T-external-link-noopener-0a1b2c3d4e", defect: "external-link-noopener", detector: "external-link-noopener", source: "MEND", priority: "P3", disposition: "rejected",
        createdAt: "2026-12-16T10:41:00.000Z", updatedAt: "2026-12-16T10:50:00.000Z", retries: 0,
        evidence: [{ page: "/", where: "https://github.com/x", value: "<a target=\"_blank\">" }],
        proposedChange: { repair: "external-link-noopener", summary: "fixture" },
        stages: [
          { stage: "detect", status: "done", at: "2026-12-16T10:41:00.000Z" },
          { stage: "plan", status: "done", at: "2026-12-16T10:41:00.000Z" },
          { stage: "repair", status: "done", at: "2026-12-16T10:43:00.000Z" },
          { stage: "verify", status: "failed", at: "2026-12-16T10:49:00.000Z" },
          { stage: "record", status: "done", at: "2026-12-16T10:50:00.000Z" },
        ],
      },
    ],
  },
  "/data/improvements/history.json": {
    updatedAt: "2026-12-16T10:50:00.000Z",
    prStates: { "https://github.com/LOHITHK22/lohith-portfolio/pull/9001": "OPEN" },
    entries: [
      {
        id: "gh-2002-1", at: "2026-12-16T10:41:00.000Z", trigger: "workflow_dispatch", runUrl: RUN(2002),
        discovered: [{ id: "external-link-noopener", title: "New-tab links without rel", owner: "MEND", tier: "P2", findings: 2, action: "propose", reason: "typed repair available" }],
        selected: { id: "external-link-noopener", repair: "external-link-noopener", action: "propose" }, issue: null,
        implementation: { repair: "external-link-noopener", files: ["components/Footer.tsx"], changedLines: 2 },
        verification: { checks: { lint: true, typecheck: true, "production build": false }, attempts: { lint: 1, typecheck: 1, "production build": 2 }, findingsAfter: null },
        comparison: null, outcome: "rejected", reasons: ["verification check failed: production build"], pr: null, branch: null, costUsd: 0, errors: [],
      },
      {
        id: "gh-2001-1", at: "2026-12-15T10:41:00.000Z", trigger: "workflow_dispatch", runUrl: RUN(2001),
        discovered: [{ id: "crawl-basics", title: "robots.txt / sitemap.xml missing", owner: "MEND", tier: "P2", findings: 2, action: "propose", reason: "typed repair available" }],
        selected: { id: "crawl-basics", repair: "crawl-basics", action: "propose" }, issue: null,
        implementation: { repair: "crawl-basics", files: ["app/robots.ts", "app/sitemap.ts"], changedLines: 31 },
        verification: { checks: { lint: true, typecheck: true, "production build": true, "serve and re-run detectors": true }, attempts: {}, findingsAfter: 0 },
        comparison: { resolved: ["crawl-basics|/robots.txt|status", "crawl-basics|/sitemap.xml|status"], remaining: [], regressions: [] },
        outcome: "proposed", reasons: [], pr: "https://github.com/LOHITHK22/lohith-portfolio/pull/9001", branch: "agent/mend-crawl-basics-2026-12-15", costUsd: 0, errors: [],
      },
      ...DEMOS,
    ],
  },
  "/api/repos/LOHITHK22/lohith-portfolio/pulls": [
    pull(9001, "agent/mend-crawl-basics-2026-12-15", "main"),
    pull(3111, "agent/mend-site-url-production-fallback-1c59850f1f-gh-3011-1", "demo/mend-site-url"),
    pull(9100, "feat/human-change", "main"),
  ],
  "/api/repos/LOHITHK22/lohith-portfolio/actions/workflows/portfolio-agents.yml/runs": {
    workflow_runs: [
      { created_at: "2026-12-16T09:23:00Z", conclusion: "failure", html_url: RUN(1002) },
      { created_at: "2026-12-15T09:23:00Z", conclusion: "success", html_url: RUN(1001) },
      { created_at: "2026-12-14T09:23:00Z", conclusion: "skipped", html_url: RUN(1000) },
    ],
  },
  "/api/repos/LOHITHK22/lohith-portfolio/actions/workflows/mend.yml/runs": {
    workflow_runs: [{ created_at: "2026-12-15T10:41:00Z", conclusion: "skipped", html_url: RUN(2000) }],
  },
};

const EMPTY = { "/api/repos/LOHITHK22/lohith-portfolio/pulls": [] };

http
  .createServer((req, res) => {
    const path = req.url.split("?")[0];
    if (scenario === "error") {
      res.writeHead(path.startsWith("/api/") ? 403 : 500).end("fixture error");
      return;
    }
    const body = scenario === "enabled" ? ENABLED[path] : EMPTY[path];
    if (!body) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
  })
  .listen(port, "127.0.0.1", () => console.log(`agents fixture "${scenario}" on :${port}`));
