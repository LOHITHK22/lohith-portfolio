# Autonomous portfolio engineering: audit and plan

Branch `feat/autonomous-engineering` (from `main`), kept separate from the cinematic redesign (PR #20).
Nothing here enables paid API usage, merges, or deploys.

## 1. Audit (as of 2026-12-17)

### What exists

| Piece | What it does | Runs automatically? |
|---|---|---|
| `portfolio-agents.yml` (ASTRA → SCOUT, SYNC, SENTINEL, PULSE, FORGE, PRISM, SCRIBE) | Checks pages, links, CI results, performance; files issues; FORGE opens resource PRs; PRISM writes implementation prompts | **No.** The daily schedule is gated on the repository variable `AGENTS_SCHEDULE_ENABLED`, which is not set: every scheduled run since November shows `skipped`. The last real runs were manual dispatches on 2026-11-01. |
| `sentinel-checks.yml` | Lint, types, agent unit tests, build, e2e (reusable) | Only as part of the agents workflow, so also not on a schedule. |
| `prism-implement.yml` | Runs Claude Code on a PRISM issue after the owner adds `prism:approved` | No: needs an `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` secret (paid) and a human label. Two PRISM issues were implemented this way in October/November. |
| `security-checks.yml`, `agents-tests.yml` | Secret scan, agent unit tests | Yes, on every push and PR. |
| `agent-data` branch, `/agents` page | Run records, shown on the site | Updated only when the agents run. |

### What is missing for a real autonomous loop

1. **Nothing closes the loop without a person or a paid model.** SENTINEL and PRISM detect and describe
   problems; only FORGE changes files, and only for curated resource data. No agent fixes code.
2. **No independent verification of a change.** Agent output is trusted by the job that produced it.
3. **No evaluation gate.** Nothing decides, by rule, whether a change is good enough to propose.
4. **Repository settings block the last step.** Actions may not open pull requests here
   (`can_approve_pull_request_reviews: false`), so a fully automatic PR needs the owner to tick
   "Allow GitHub Actions to create and approve pull requests". Until then the loop publishes the PR text and
   a compare link, and a person opens it.
5. **Schedules are off** (see above). That is a choice for the owner, not something an agent should change.

## 2. First end-to-end autonomous improvement: MEND

MEND (`scripts/agents/mend/`, `.github/workflows/mend.yml`) runs the full loop on one real defect class,
deterministically and at $0:

| Stage | Job and permissions | Output |
|---|---|---|
| Detect | `detect`, read-only | Fetches the live site; `absoluteUrlFindings` flags og:url / og:image / canonical / JSON-LD URLs on the wrong origin |
| Task | `task`, `issues: write` | Opens (or reuses) an issue labelled `mend` with the evidence table |
| Repair | `repair`, read-only | Applies the typed repair `site-url-production-fallback` to a clean checkout of `main`; emits a patch |
| Verify | `verify`, read-only, fresh runner | Applies only the patch to a clean `main`; lint, type-check, agent unit tests, production build **without** `NEXT_PUBLIC_SITE_URL` (the production condition), serves it and re-runs the detector |
| Evaluate | `propose` | Policy (`evaluate` in `core.mjs`): defect seen before, gone after, every check passed, edits only in allowed files, ≤ 20 changed lines, risk `low`. Any failure → comment on the issue, nothing pushed |
| Propose | `propose`, `contents: write` (agent/* only, enforced in code), `issues`/`pull-requests: write` | Pushes `agent/mend-…`, opens a draft PR with the evidence, or publishes the PR text + compare link when Actions may not open PRs |

**The defect it found is real.** On 2026-12-17 `https://lohithkovuri.store/` publishes
`<meta property="og:url" content="http://localhost:3000">` and an `og:image` on `http://localhost:3000`:
`NEXT_PUBLIC_SITE_URL` is not set in the production environment and `app/layout.tsx` falls back to localhost.
Link previews and canonical URLs therefore point at an address that does not exist.

Unit tests: `scripts/agents/tests/mend.test.mjs` (detector, repair idempotence and file allowlist, every
policy rule). They run in the existing `Agent unit tests` workflow.

## 3. Plan (next steps, in order)

1. **Owner decisions** (not automated): enable `MEND_SCHEDULE_ENABLED` and/or `AGENTS_SCHEDULE_ENABLED`;
   optionally allow Actions to open PRs; protect `main` with required reviews so "agents never merge" is
   enforced by GitHub as well as by code.
2. **Connect detection to repair.** Let SENTINEL/PULSE/PRISM findings carry a `detector` id, so MEND can
   pick up confirmed findings instead of running its own detector only.
3. **More typed repairs, each with its own detector, allowlist and line budget**, in order of value:
   missing `width`/`height` on images (CLS), images without `alt` in data files, dead external links in
   `data/*.ts` (FORGE already detects them), metadata/sitemap drift between routes and `app/sitemap.ts`.
4. **Medium-risk repairs** (anything touching components or styles) stop at the evaluation gate with
   `risk: medium` and wait for an owner label before a PR is opened, like PRISM today.
5. **Model-written repairs** only after an approved budget and backend exist: the model would propose a
   patch, and the same verify/evaluate jobs would decide. Not enabled.
6. **Record every run** on `agent-data` (SCRIBE) so `/agents` shows MEND's real history, including runs
   that proposed nothing.

## 4. Guarantees

- No language model, no paid API, no secrets other than `GITHUB_TOKEN`.
- Pushes only to `agent/mend-*` (checked before every push); never `main`; never merges; never deploys.
- A PR is proposed only after a separate job verified the exact patch; otherwise the reasons go on the issue.
- Everything it reports comes from its own run's artifacts (`mend-*`), linked from the issue and PR.
