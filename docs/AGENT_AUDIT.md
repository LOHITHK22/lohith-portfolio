# Agent capability audit (2026-12-17)

Every row below comes from the code on `feat/autonomous-engineering` and from GitHub Actions history. Nothing here claims activity that a run record does not show.

## Is scheduled maintenance active? (state on 2026-12-17; see the Phase 4.4 update below)

| Workflow | Schedule | Gate | State on 2026-12-17 |
|---|---|---|---|
| `portfolio-agents.yml` (ASTRA and its agents) | daily cron | repository variable `AGENTS_SCHEDULE_ENABLED == 'true'` | **Variable not set.** 47 scheduled runs were skipped. Last real run: manual dispatch on 2026-11-01 (run 41268625244). |
| `mend.yml` (improvement pipeline) | daily cron | `MEND_SCHEDULE_ENABLED == 'true'` | **Variable not set.** It has run only on pushes to its own files (first: 49946639737). |
| `prism-implement.yml` | on `prism:approved` label | label + approval | Last run 2026-11-05 (41954894716). The 4 PRISM issues are closed. |

The agents are **not** running continuously. They run when dispatched by hand or when their own code changes. `/agents` now reads this from GitHub's API and says so on the page.

## Per-agent audit

Status legend: **Ran** = a recorded run exists; **New** = added on this branch, not yet run on a schedule.

| Agent | File | Tools it uses | Permissions (job) | Last successful execution | Input → output | Decides on its own | LLM | Limitations |
|---|---|---|---|---|---|---|---|---|
| ASTRA | `scripts/agents/astra.mjs` | Node, git, GitHub REST | `contents: write` (agent-data branch only), `issues: write`, `pull-requests: write` (FORGE) | 2026-11-01 (41268625244) | config + previous runs → run record `activity.json` | order, skip/only, dry run | No | Runs only when the workflow runs (see above). |
| SCOUT | `scout.mjs` | GitHub/RSS fetch | read | 2026-10-31 (41180154285) | curated feeds → candidate resources | ranking, de-duplication | No | Network-dependent; curated sources only. |
| SYNC | `sync.mjs` | GitHub REST | read | 2026-11-01 | your public repos → project facts drift | what changed | No | Public repos only; never reads private ones. |
| SENTINEL | `sentinel.mjs` + `browser.mjs` | Playwright (Chrome), link checker | read | 2026-10-31 | live site → smoke checks, a11y audit, broken links | pass/fail per check | No | Checks production only; can't see previews behind protection. |
| PULSE | `pulse.mjs` + `browser.mjs` | Playwright, Performance APIs | read | 2026-10-31 | live site → TTFB/FCP/LCP/CLS, transfer; **now also** first video frame, video KB, JS KB, requests, heap, frame stalls | regression vs previous run, absolute video/stall limits | No | 3 samples from one GitHub runner region; not real-user data. |
| NOVA | `nova.mjs` + `browser.mjs` | Playwright, canvas frame sampling, LoAF | read | **New**: dry-run dispatch 50183808543 | live site in motion → video upscale/crop/sharpness/shimmer, key-text size/contrast, phone crops, overflow, long frames, h1 consistency | threshold findings | No | Canvas sampling needs same-origin video; contrast over video/images is reported as unknown, not guessed. |
| FORGE | `forge.mjs` | git, GitHub REST | `contents: write`, `pull-requests: write` | 2026-10-31 | SCOUT candidates → resources PR (`agent/resources-*`) | what to include | No | Only data files; dead resource links are now routed by ATLAS. |
| PRISM | `prism.mjs` | Playwright screenshots, image diff, optional Claude | `issues: write` | 2026-10-31; 4 issues, 2 labelled approved; the implement workflow last ran 2026-11-05 | screenshots + PULSE + **NOVA** findings → prioritised improvement prompts as issues | priority, drift vs reference | **Optional**, only with `ANTHROPIC_API_KEY` (not set → $0, rule-based) | Never replaces the production reference image; implementation needs a human label. |
| SCRIBE | inside `astra.mjs` | git | `contents: write` (agent-data) | 2026-11-01 | run results → `activity.json`, history | none | No | Record keeper only. |
| ATLAS | `atlas.mjs` | pure Node | (inside MEND detect: `pull-requests: read`) | **New**: runs in MEND 50183793149 and in ASTRA | findings → tasks with priority P0–P3, owner, decision | propose / verify-only / defer / escalate / report / skip (≤ 2 rejected attempts) | No | Only routes to repairs that exist; everything else is reported or escalated. |
| MEND | `mend/run.mjs`, `mend/core.mjs` | Node, `next build`, `gh` | detect `contents: read`+`pull-requests: read`; repair/verify read; propose `contents: read`, `issues: write`, `pull-requests: read` plus two App tokens (environment `mend-propose`, main only); record `contents: write` | push run 49946639737 (proposed the SITE_URL fix → #22) | ATLAS-selected task → typed repair on clean main → independent verify (lint, types, tests, build, detectors) → before/after → draft PR | reject on any failed check, remaining finding, new finding, open-PR overlap, size limit | No | Three typed repairs only (SITE_URL fallback, new-tab `rel`, robots/sitemap). Since Phase 5.3 only the GitHub App's tokens push the `agent/mend-*` branch and open the draft PR; without the App, publication is refused and ECHO records `blocked`. |
| ECHO | `echo.mjs` | pure Node, git | `contents: write` (agent-data only) | **New**: record job in 50183793149 | every pipeline stage → `improvements/history.json` | outcome classification | No | Records what stages wrote; cannot vouch for runs that never started. |

### Presentation characters
NOVA, ATLAS and ECHO were narrated characters on the homepage. Each now also has a real executable counterpart: NOVA = visual QA, ATLAS = task planner, ECHO = execution ledger. The homepage narration is unchanged and still labelled as presentation.

## The pipeline (implemented)

1. **Detect**: MEND detectors on production pages, plus SENTINEL/PULSE/NOVA findings inside ASTRA.
2. **Evidence**: each finding carries page, location and measured value.
3. **Structured task**: ATLAS groups by detector into one task.
4. **Prioritise**: severity + count + pages → P0–P3.
5. **Assign**: catalog owner (MEND, SENTINEL, PULSE, NOVA, FORGE).
6. **Isolated implementation**: repair job on a clean checkout of `main`, no write token.
7. **Independent verification**: a separate read-only job rebuilds and re-runs every check.
8. **Before/after**: `compareFindings` → resolved / remaining / new.
9. **Reject failures**: any failed check, remaining or new finding, or touched file in an open PR.
10. **Bounded retry**: transient build/serve retried once; a repair rejected twice is skipped.
11. **Draft PR**: only when every rule holds.
12. **Record history**: ECHO writes one entry per run, including "nothing to repair" and rejections.

Unit tests: `scripts/agents/tests/pipeline.test.mjs` (9 new tests; 66/66 pass locally).

## Activation proposal (needs your approval; nothing below is changed)

| Step | Why | Cost |
|---|---|---|
| Set repository variable `AGENTS_SCHEDULE_ENABLED=true` | turns on the daily ASTRA run | free (Actions minutes on a public repo) |
| Set `MEND_SCHEDULE_ENABLED=true` | daily detect → repair → verify → record | free |
| **Either** enable *Settings → Actions → Allow GitHub Actions to create and approve pull requests* **or** install a GitHub App limited to this repository with `contents: write` + `pull-requests: write`, used only by MEND's `propose` job in a protected `mend-propose` environment | lets MEND open the draft PR itself | free |
| Protect `main` (require PR + the CI check) | guarantees no agent, token or person can push or merge into production without review | free |
| Keep `ANTHROPIC_API_KEY` unset | PRISM stays rule-based at $0; adding a key is a separate decision with a monthly cap already in `agents/config.json` | $0 unless you add a key |

Not changed by me: repository-wide permissions, workflow default token permissions, secrets, branch protection, billing.

## Execution evidence from this branch (2026-12-17)

**MEND pipeline, run 50183793149 (push).** Every job succeeded: detect, task, repair, verify, propose and record. The ledger entry `gh-50183793149-1` is published on `agent-data/improvements/history.json`.
- ATLAS found 3 tasks:
  - P1 wrong-origin URLs (9 findings), MEND: **verify-only**, because #22 already proposes this repair.
  - P2 robots/sitemap, MEND: **defer**, because #20 changes `app/robots.ts` and `app/sitemap.ts`.
  - P2 `/recruiter` server HTML has no h1, SENTINEL: **report**.
- The repair (1 line, `app/layout.tsx`) was applied to clean `main` and verified in a separate job: lint ✓, types ✓, agent unit tests ✓, production build ✓, serve + detectors ✓.
- Before/after: **9 resolved, 0 remaining, 0 new**.
- Outcome: `verified-not-proposed`. No duplicate PR was opened, because #22 already proposes this repair. Cost: $0.

**ASTRA dry run, run 50183808543 (manual dispatch, `only=sentinel,pulse,nova,prism`).** Every job succeeded; nothing was published (dry run). The record is in artifact `agent-run-record`.
- SENTINEL: 9/9 live pages, 2/2 links.
- PULSE:
  - `/`: LCP 476 ms, JS 243 KB.
  - `/recruiter`: LCP 908 ms, JS 150 KB.
  - `/event`: LCP 348 ms, JS 181 KB.
  - 0 regressions.
- NOVA: 6 screens checked in motion. **No playing video found**, because production `main` does not have the film yet, so no video metrics were produced. It found 2 issues: 3 frames over 100 ms on `/` at 1440 and 1920 (worst 147 ms).
- ATLAS: 1 task, P3 long animation frames → NOVA (report).
- PRISM: rule-based, $0, 3 prompts including "Shorten long animation frames during load", which comes from NOVA's finding.

NOVA's video checks (upscale, sharpness, shimmer, first frame) have unit tests but have not yet measured a real film. The film exists only on the protected preview of #20, which the agents cannot open.


## Phase 4.4 verification (2026-12-18)

### Scheduled monitoring: enabled; MEND schedule kept off

On 2026-12-18 00:50 UTC, after main's dry run 50193493979 passed, the repository variables were set to `AGENTS_SCHEDULE_ENABLED=true` and `MEND_SCHEDULE_ENABLED=false`. No other setting was changed.

| Question | Answer (from main's `portfolio-agents.yml` and `astra.mjs`, which the schedule runs) |
|---|---|
| Frequency | Daily at 09:23 UTC. Changing it needs a commit to main, so it was left as is. |
| Minutes | Dry run: CI job 13.6 min + agents 1.5 min ≈ 15 min/day ≈ 460 min/month. |
| Storage | Run artifacts (Playwright report on failure), default 90-day retention. |
| Cost | **$0.** Standard runners on a public repository are free. `ANTHROPIC_API_KEY` is not set, so PRISM stays rule-based and reports `costUsd: 0`. |
| Token permissions | `contents: write`, `issues: write`, `pull-requests: write`, the same as before. Nothing was added. |
| Commits | To `agent-data` (data only), plus `agent/resources-<date>` when SCOUT stages new resources. That branch changes only `data/agents/resources.json`. `assertPushable` refuses any other branch, and never main. |
| Issues | SENTINEL (on failure), FORGE, and PRISM (weekly, Mondays, at most 3). |
| PRs | FORGE tries; repository settings block it, so it records the branch link. |
| Can it trigger MEND? | No. Events made with `GITHUB_TOKEN` do not start other workflows, and `mend.yml` is not on main, so its own schedule cannot run at all yet. |
| Can it deploy production? | No. Nothing it writes reaches main. Vercel does build **preview** deployments of `agent-data` and `agent/*` pushes; the `agent-data` preview fails because that branch has no app. Production is unaffected. |
| Paid model calls | None while `ANTHROPIC_API_KEY` is unset. |

To stop it: set `AGENTS_SCHEDULE_ENABLED` to anything other than `true`, or disable the workflow in the Actions tab.

### Branch protection and the minimum for MEND draft PRs

`main` is **not protected** (the API returns 404). Default workflow token permissions are `read`, and Actions may not approve PRs. Nothing was changed.

The recommended minimum, applied by you:
1. Protect `main`: require a PR, one approving review, and the `SENTINEL · build and tests` and `security` checks. Block force pushes and deletion.
2. For MEND to open draft PRs, choose **one**:
   - (a) Enable *Allow GitHub Actions to create and approve pull requests*. Simple, but repository-wide.
   - (b) Better: a GitHub App installed on this repository only, with `contents: write`, `pull-requests: write`, `issues: write` and `metadata: read`. Its key is stored as an environment secret in a `mend-propose` environment that only `mend.yml`'s propose job uses, with a deployment branch rule for `feat/autonomous-engineering` and main.

   With protection on, neither option can merge.

### Per-agent verification

| | ATLAS | ECHO | NOVA | PULSE | PRISM | MEND |
|---|---|---|---|---|---|---|
| Purpose | Turn findings into ranked tasks with an owner and an action | Record every pipeline stage | Visual QA in motion, plus the real intro | Measure real load performance | Write improvement prompts | Typed repairs → draft PR |
| Trigger | Inside MEND detect and ASTRA | MEND record job | ASTRA; `nova-intro.mjs` in the candidate pipeline | ASTRA | ASTRA (prompts weekly) | push / dispatch (schedule off) |
| Input | Detector findings, open PRs, history | Stage JSON files | Running site | Running site | Screens + PULSE/NOVA findings | Site HTML, ATLAS plan |
| Output | `plan.json` (P0–P3, owner, action, reason) | `improvements/history.json` | Findings, screenshots, traces, recordings, `measurements.json` | Metrics, regression findings | Issues/prompts | Patch, before/after, draft PR or escalation |
| Tools | Node | Node, git | Playwright, canvas | Playwright, Performance APIs | Playwright, image diff | Node, `next build`, `gh` |
| Permissions | read | `contents: write` (agent-data) | read | read | `issues: write` | see main table |
| Decision logic | Catalog severity + deferral (PR overlap), verify-only (PR proposes it), skip after 2 rejections | Outcome classification | Fixed thresholds (`INTRO_EXPECT`) | Regression vs previous run + absolute limits | Priority from evidence | Reject on any failed check, remaining/new finding, overlap, size |
| LLM / actual cost | none / $0 | none / $0 | none / $0 | none / $0 | optional; key unset → $0 recorded | none / $0 |
| Last success | 50198935596 | 50198935632 | 50198935596 | 50193493979 (main), 50198935596 | 50193493979, 50198935596 | 50198935632; fixtures 50198935521 |
| Last failure | none recorded | none recorded | 50195713946 (harness: Playwright ffmpeg missing; fixed) | none recorded | none of its own (see note) | fixture `regression` rejects as designed |
| Can do autonomously | Rank, defer, skip | Write history | Report | Report | Write prompts/issues | 3 typed repairs up to a pushed branch / draft PR |
| Cannot | Repair | Vouch for runs that never started | Change footage or code | Real-user (field) data | Implement without the `prism:approved` label | Anything outside `REPAIRS`, merge, push main |
| Escalates when | P0 (`sentinel-failure`) → SENTINEL issue | — | Intro thresholds broken → ATLAS task | Regression → task | — | No typed repair, rejected verification, live failure |

### Controlled pipeline against the candidate build (`feat/cinematic-portfolio-v2` 9c4fbca)

Workflow `candidate-pipeline.yml` built the candidate on a runner (localhost:3200) and ran NOVA's intro inspection, then ASTRA (SENTINEL, PULSE, NOVA, PRISM; dry run, no git), then MEND detect + ECHO.

- **NOVA** played the real film. The table below is from runs 50197212062 and 50198935596.

  | Measure | Desktop 1920 | Desktop 1440 | Mobile 390 (4x CPU) |
  |---|---|---|---|
  | Video | webm 1600x900 | webm 1600x900 | webm 608x1080 |
  | Duration | 10.07 s | 10.07 s | 10.07 s |
  | First frame | 880 / 2130 ms | 331 / 424 ms | 805 / 856 ms |
  | Dropped frames | 7–8 / 302 | 3–5 / 302 | 1–8 / 302 |
  | KOVURI beat | 3.01 s | 3.01 s | 3.02–3.03 s |
  | Roles beat | 3.40 s | 3.41–3.43 s | 3.42–3.43 s |
  | Poster visible | yes | yes | yes |
  | Subject in front of LOHITH | yes | yes | yes |
  | Selector after end | 27 ms | 25 ms | ~30 ms |
  | Blank gap | 0 ms | 0 ms | 0 ms |
  | Reduced motion | no video request, selector shown | same | same |

  The second run reported 5 `nova-animation` findings (P3, report only): drops of 2.6% and up to 7 long frames over 100 ms on a GPU-less runner. These are runner measurements, not device measurements.
- **ECHO** recorded detect, task, and record for both runs (`nothing-to-repair` after the fix). Every fixture scenario checks stage completeness.
- **ATLAS** ranked P0 `sentinel-failure` above P2/P3 NOVA reports, and marked the SITE_URL task `verify-only` because PR #22 already proposes it.
- **PULSE** measured the candidate: LCP 120–272 ms, first video frame 233–282 ms (483 KB), JS 170–195 KB.

**False positives the run exposed, both fixed in 6177d15:**
1. SENTINEL refused every candidate page because the allowlist was https-only. The exact candidate origin is now allowed.
2. MEND flagged a project page's nested author GitHub URL as a wrong-origin URL. It now checks only the page's own entities. Tests were added for both.

**Real mismatch, not fixed (by design):** SENTINEL's homepage contract still expects production's "Launch AI Experience" text and the AI-team overlay. The v2 homepage replaces both, so SENTINEL fails `/` on the candidate. PRISM then wrote "Fix: / is failing" prompts from that evidence. PRISM's output is faithful to its inputs, so it is only as good as SENTINEL's contract. That contract must be updated in the same PR that ships v2 to main.

### MEND controlled repairs (`mend-fixtures.yml`, 7 scenarios, runs 50195713979 and 50198935521: 7/7 pass)

Each scenario runs on a clean checkout of main with defects injected **only in the runner's working copy**. Nothing is pushed, there are no issues or PRs (`--offline`), and history is a temporary file.

| Scenario | Shows | Result |
|---|---|---|
| site-url | detection → P1 task → repair → 5/5 checks → before/after 9 resolved / 0 new | `approved-not-pushed`, would push `agent/mend-site-url-…` |
| noopener | other tasks deferred by fake open PRs; P3 repair adds `rel` to 3 links | approved, 3 resolved |
| crawl-basics | creates robots/sitemap | approved, 2 resolved |
| duplicate | open PR #22 head matches → no second PR | `verified-not-proposed` |
| retry-bound | 2 earlier rejections → SITE_URL skipped, next task taken | approved (crawl) |
| escalation | a 404 page → P0 `sentinel-failure` escalated, no repair | `nothing-to-repair`, would open "[mend] Confirmed live-site failure" |
| regression | repair is fine but a failing test is present → verification rejects | `rejected`: "verification check failed: agent unit tests" |

Not demonstrated: a real draft PR (blocked by repository settings), and a retry loop *within* one run (MEND makes one attempt per run by design; the bound is across runs).
