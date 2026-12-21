# Agent execution evidence

## Phase 5.2: production integration (2026-12-20)

- PR #24 merged (`44c65d2`), PR #25 merged (`6576c4e`, PRISM reference only). Production deployment 8698613791.
- Production verification run 50578473626: site 43/43, `/agents` 25/25. Smoke: all main routes 200.
- PRISM dry run 50578970903 against the new reference: success; home-desktop luminance difference 0.108
  (3 regions on the left, where the recruiter card is light and the hero name differs from the reference capture).
- Rulesets 30023458 (mandatory, no bypass) and 30023460 (review, admin PR bypass) active on `main`.
- Emergency stop on (`agent-data` 664ebc5). MEND run 50578973783 (live site) and demonstration run 50579596355
  (`demo/mend-site-url`, 19 findings): both stopped at `before-detection`, no branch, no PR, recorded in ECHO.
- Closed PR #22's branch (`181bd07`) deleted after archiving; `refs/pull/22/head` still holds it. Same finding
  is now planned `propose` instead of `defer`. No ledger entry links PR #22, so no "human rejected" lesson.

## Phase 5.1: hardening (final code commit `7e50af8`)

All results below are for commit `7e50af8`. The only later commit adds this section; it changes docs only, so none of these results depend on it.

| Check | Run | Result |
|---|---|---|
| MEND fixtures, 26 scenarios | [50561826161](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50561826161) | 26 of 26 met their expectation. Each result was read from its `fixture-result.json`. |
| Agent unit tests | 50561831234 | 99 / 99, including 11 publication-safety tests on real temporary Git repositories |
| Security checks (secret scan of the diff, security tests, build, browser output) | 50561831193 | pass |
| Agents page: empty, error, enabled and real states, plus full checks | [50561831178](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50561831178) | 12 + 12 + 12 + 14 passed. Lint, types, agent tests, build and 331 browser tests passed. |
| v2 verification (full e2e, accessibility, Lighthouse) | [50561827291](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50561827291) | 331 passed, 0 failed, 0 flaky, 3 skipped; second suite 120 passed |
| Weekly improvement analysis | [50561830350](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50561830350) | success; recommendations only |

**New scenarios, and what each run showed:**
- `publish-local`:
  - published `agent/mend-site-url-production-fallback-1c59850f1f-gh-50561826161-1` to a local bare repository, without force (commit `5b7557c`);
  - recorded one draft PR;
  - the verifier passed all 8 checks, including the browser regression tests, and the gate was open.
- `branch-collision`: refused with "… already exists at 48301b8 with other work; it is never overwritten". The branch was left at the pre-existing commit.
- `main-moved`: refused with "main moved from 0838e8d to 24f10ae: the verification is stale, fresh verification required". Nothing was pushed.
- `stop-before-detection`: blocked at `before-detection`.
- `stop-after-planning`: blocked at `after-planning`; no repair was prepared.
- `stop-during-verification`: the stop was set while the build was running and caught at `verification-end`.
- `stop-before-publication`: blocked at `before-publication-checks`.
- `stop-unavailable`: control file removed; blocked with "emergency-stop state unavailable … fail closed".

**Browser acceptance is a real gate.** Run [50560781999](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50560781999), on an earlier commit, rejected a `crawl-basics` repair in `retry-bound`. Its Playwright test found og:url still pointing at localhost, from the other defect that the scenario deliberately leaves unrepaired. The scenario now pairs the skipped URL defect with a new-tab-link defect instead.

**Production state (not changed):**
- no production repair has been published;
- `control/autonomy.json` does not exist, so MEND fails closed;
- `MEND_SCHEDULE_ENABLED=false`.

---

# Phase 5.0

Every claim here links to a GitHub Actions run or a record on the `agent-data` branch. **Operational** means the
live site, run by the schedule or by hand on `main`. **Test** means a controlled fixture: a throwaway build with
an injected harmless defect, run offline, where nothing is pushed or published.

## Operational (production)

| What | Run | Result |
|---|---|---|
| Scheduled monitoring, 2026-12-19 | [50502534306](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50502534306) (schedule, started 15:04 UTC) | success. First published run with NOVA on main: 3 findings, routed by ATLAS as P2 and P3 reports. SENTINEL 9/9 pages; PULSE no regressions; SCOUT 5 resources; FORGE branch prepared (PR blocked by setting) |
| Scheduled monitoring, 2026-12-18 | [50331320192](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50331320192) | success |
| Zero-cost dry run on main after launch | [50453053098](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50453053098) | success; nothing written |
| MEND on the live site (v4 loop) | [50198935632](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50198935632), [50195713978](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50195713978), [50183793149](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50183793149) | verified-not-proposed: the URL defect was already proposed in PR #22. Ledger: agent-data `improvements/history.json` |
| v5 detectors, read-only against production (local, 2026-12-19) | — | 0 findings on every detector, including the three new ones: production is healthy |
| Weekly improvement analysis against production | [50546715378](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50546715378) | 6 recommendations from 4 linked repositories, 17 sitemap pages and monitoring run gh-50502534306-1; nothing changed |

**Model cost of all of the above:** $0. There is no `ANTHROPIC_API_KEY`, and every v5 component is deterministic.

## Controlled autonomy tests (fixtures)

**Run:** [MEND fixtures 50548678176](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50548678176) on commit `31c537c`: 18 of 18 scenarios met their expectation. Every result was read from its `fixture-result.json`, not only from the job status.

An earlier run, 50546715269, showed 18 green jobs, but 2 expectations were not met: the check step's `tee` hid the exit code (a pre-existing workflow bug). This was found while reading the artifacts, fixed in `31c537c`, and both scenarios were corrected.

| Scenario | What it proves | Decision(s) | Outcome | Independent verifier | Expectation |
|---|---|---|---|---|---|
| `crawl-basics` | robots.txt and sitemap.xml removed (injected): the repair recreates both files. | P2 crawl-basics: propose | approved-not-pushed | pass | met |
| `decorative-alt` | An image the code marks aria-hidden but without alt: MEND adds alt="". | P2 decorative-image-alt: propose | approved-not-pushed | pass | met |
| `duplicate` | An open agent PR already proposes the repair: verify it, open nothing new. | P1 absolute-url-host: verify-only | verified-not-proposed | pass | met |
| `emergency-stop` | AUTONOMY_EMERGENCY_STOP=true: detection still runs, no task is repaired or proposed. | P1 absolute-url-host: blocked | nothing-to-repair | not reached | met |
| `empty-evidence` | The verify job's results are empty: an empty checks object is a rejection, never a pass. | P1 absolute-url-host: propose | rejected | reject: no verification results: an empty checks object is not success; required check did not run: lint | met |
| `escalation` | A page that does not load (P0, no typed repair): escalate; nothing is repaired. | P0 sentinel-failure: escalate | nothing-to-repair | not reached | met |
| `fixed-on-branch` | A branch already carries the repair but has no PR: defer to it instead of producing a competing fix. | P1 absolute-url-host: defer | nothing-to-repair | not reached | met |
| `history-missing` | The execution history cannot be loaded: verify only, never publish (fail closed). | P1 absolute-url-host: verify-only | verified-not-proposed | pass | met |
| `internal-link-ambiguous` | A link to a page that does not exist: no verified destination, so it is escalated (P1) and nothing is repaired. | P1 broken-internal-link:ambiguous: escalate | nothing-to-repair | not reached | met |
| `internal-link` | An internal link with the wrong case (/Recruiter) on /recruiter: exactly one sitemap route matches, so MEND repairs it. | P1 broken-internal-link: propose | approved-not-pushed | pass | met |
| `missing-alt-unknown` | An image without alt whose meaning is unknown: reported for a human, never repaired (the text would be invented). | P2 image-missing-alt: report | nothing-to-repair | not reached | met |
| `noopener` | New-tab links without rel (injected): the URL task is deferred to an open PR, so ATLAS picks this one. | P1 absolute-url-host: defer, P3 external-link-noopener: propose | approved-not-pushed | pass | met |
| `regression` | A valid repair on a tree whose test suite fails: verification fails, the repair is rejected with the reason recorded. | P3 external-link-noopener: propose | rejected | reject: required check failed: agent unit tests | met |
| `retry-bound` | The same repair was rejected twice before: skip it, move to the next task. | P1 absolute-url-host: skip, P2 crawl-basics: propose | approved-not-pushed | pass | met |
| `site-url` | Wrong-origin URLs (injected localhost fallback): detect, P1 task, propose, verify, before/after. | P1 absolute-url-host: propose | approved-not-pushed | pass | met |
| `sitemap-dead` | The sitemap lists a literal route that does not exist: the entry is removed from app/sitemap.ts. | P2 sitemap-invalid-entry: propose | approved-not-pushed | pass | met |
| `stale-commit` | main moves between repair and verification: the verifier rejects results that refer to another commit. | P1 absolute-url-host: propose | rejected | reject: verification ran on 310fbbe, the repair was made on 6a36c3c | met |
| `unauthorized-file` | The patch also changes package.json (protected): security scan and verifier reject it. | P1 absolute-url-host: propose | rejected | reject: required check failed: security scan; file outside the repair's allowed paths: package.json | met |

**Secrets inaccessible:**
- Every fixture job asserts that no `GITHUB_TOKEN`, `GH_TOKEN`, `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` is in the environment.
- It also asserts that neither checkout holds git credentials. This step passed in all 18 jobs.

**Covered by unit tests** (`scripts/agents/tests/autonomy.test.mjs`, 88 agent tests in total, all passing):
- concurrency and duplicate execution (idempotent stage and ledger writes, deterministic task ids);
- workflow interruption (resume with retries+1, escalate at the limit);
- retry exhaustion;
- budget enforcement (any cost > 0 breaks the task contract; `maxUsdPerRun` is clamped to 0);
- the policy limits;
- unauthorized files;
- empty, missing, skipped and other-commit verification evidence;
- contract files in step with the code.

## Demonstrated controlled loop (scenario `site-url`)

Run 50548678176, job "fixture (site-url)", artifact `mend-fixture-site-url`:

1. **Detect:** a harmless defect was injected into a throwaway checkout: `lib/site.ts` falls back to `http://localhost:3000`. Served without `NEXT_PUBLIC_SITE_URL`, it produced 19 `absolute-url-host` findings across 4 pages (og:url, og:image, canonical, JSON-LD).
2. **Task:** `T-absolute-url-host-…` (portfolio.task/v1), P1, owner MEND, verified evidence.
3. **Prioritise:** the only task, so selected; decision `propose`.
4. **Isolated patch:** typed repair `site-url-production-fallback`, 1 changed line in `lib/site.ts`.
5. **Independent verification:**
   - The patch alone was applied to the reset defective tree.
   - The 7 required checks all passed: lint, typecheck, agent unit tests, security scan, production build, serve and re-run detectors, browser smoke.
   - All 19 findings resolved, 0 new.
   - The verifier passed on the same commit the repair was made on.
6. **Gate:** open (no stop, history loaded, within limits).
7. **Draft PR:** not created. In a fixture this is by design (offline). In production it is blocked because the repository does not let Actions open PRs. The exact proposed PR text is the artifact's `pr.md`; the branch would have been `agent/mend-site-url-production-fallback-<date>`.
8. **Record:** ECHO ledger entry (kind `test`) and the task with its stage timeline: observe → detect → investigate → prioritize → plan → repair → verify → propose → record.

## Pull request CI (PR #24)

| Check | Run | Result |
|---|---|---|
| Agent unit tests | PR checks | 88 / 88 |
| Security checks (secret scan of the diff, headers, policy) | PR checks | pass. The first run caught a fake key literal in a test; fixed by building it at runtime, not by weakening the scanner |
| Agents page: empty / error / enabled / real data states + full checks | [50546719317](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50546719317) | 12 + 12 + 14 + 12 passed; lint, types, agent tests, build, 331 browser tests passed |
| v2 verification (full e2e + accessibility + Lighthouse) | [50546764282](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50546764282) | 331 passed, 0 failed, 0 flaky, 3 skipped; 120 passed in the second suite |
