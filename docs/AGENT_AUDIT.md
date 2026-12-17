# Agent capability audit (2026-12-17)

Every row below comes from the code on `feat/autonomous-engineering` and from GitHub Actions history. Nothing here claims activity that a run record does not show.

## Is scheduled maintenance active? No.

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
| MEND | `mend/run.mjs`, `mend/core.mjs` | Node, `next build`, `gh` | detect `contents: read`+`pull-requests: read`; repair/verify read; propose `contents: write`, `issues: write`, `pull-requests: write`; record `contents: write` | push run 49946639737 (proposed the SITE_URL fix → #22) | ATLAS-selected task → typed repair on clean main → independent verify (lint, types, tests, build, detectors) → before/after → draft PR | reject on any failed check, remaining finding, new finding, open-PR overlap, size limit | No | Three typed repairs only (SITE_URL fallback, new-tab `rel`, robots/sitemap). The `GITHUB_TOKEN` cannot create PRs while "Allow Actions to create PRs" is off; it then pushes the `agent/mend-*` branch, comments a compare link on the task issue, and ECHO records `proposed` with the branch but no PR. |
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
