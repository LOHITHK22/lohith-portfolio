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

## 5. Review after the first run (2026-12-17)

### What is autonomous today, and where a person still acts

| Step | Autonomous? | Evidence / manual part |
|---|---|---|
| Detect a defect on the live site | Yes, when the workflow runs | Run 49946639737, job `detect` |
| Start a run | **No** | Runs on push to this branch or by hand; the weekly schedule needs `MEND_SCHEDULE_ENABLED=true` (unset) |
| Create the task (issue) | Yes | Issue #21, opened by `github-actions[bot]` |
| Repair in isolation | Yes | Typed repair on a clean checkout of `main`, emitted as a patch |
| Independent verification | Yes | Separate runner, read-only token, 5/5 checks, 0 findings after |
| Evaluate | Yes | Policy in `core.mjs`; it can refuse, and then only comments on the issue |
| Push the branch | Yes | `agent/mend-site-url-production-fallback-2026-12-17`, pushed by the bot |
| Open the draft PR | **No** | Actions may not create PRs here; Claude Code opened #22 from MEND's own `pr.md` |
| Review and merge | **No, by design** | Owner only |

### Overlap between #20 and #22

Both fix the same defect, and they conflict on exactly one line (`app/layout.tsx`, the `siteUrl` fallback;
checked with `git merge-tree`). #20 replaces that line with `SITE_URL` from `lib/site.ts` (also used by
robots and sitemap); #22 changes it in place.

- If #22 merges first (a one-line production fix that does not wait for the redesign), #20 gets a trivial
  conflict: keep #20's `const siteUrl = SITE_URL;`.
- If #20 merges first, #22 is redundant and should be closed; MEND's next run then finds nothing and stays quiet.

Neither is merged automatically.

### Least-privilege proposal for automatic draft PRs (needs the owner's approval; nothing changed yet)

The repository setting "Allow GitHub Actions to create and approve pull requests" is broader than needed:
it applies to every workflow and also allows approving. Instead:

1. Create a GitHub App owned by the account, installed on **this repository only**, with
   `Pull requests: write` and `Contents: write` (no admin, no workflows, no secrets, no approvals).
2. Store its app id and private key as secrets usable only by a GitHub **environment** `mend-propose`,
   with deployment branches limited to `feat/autonomous-engineering`/`main` and, optionally, a required
   reviewer, so every proposal waits for one click.
3. In `mend.yml`, only the `propose` job uses `environment: mend-propose` and mints a 1-hour token with
   `actions/create-github-app-token`; every other job keeps the read-only `GITHUB_TOKEN`.
4. `run.mjs` already refuses any branch outside `agent/`, opens PRs as drafts only, and never merges.
5. Branch protection on `main` (required review, no bypass for apps) keeps "agents never merge" enforced
   by GitHub as well as by code.

Fallback with no new privilege: keep today's behaviour (the PR text and a compare link on the issue).

### Next genuine, unseeded defect

`https://lohithkovuri.store/robots.txt` and `/sitemap.xml` both answer **404** (checked 2026-12-17):
`main` has no `app/robots.ts` or `app/sitemap.ts`, so search engines get no sitemap and no crawl rules.
#20 adds both, so the right MEND change is a detector, not a competing repair:

- Detector `crawl-basics`: robots.txt and sitemap.xml answer 200, the sitemap lists only URLs that answer
  200 on the expected origin, and robots.txt names that sitemap.
- Until #20 merges, it reports the finding on an issue and links #20 instead of proposing a repair
  (the policy already refuses when a repair would duplicate an open PR's files: to be added as a rule).
- After #20 merges, it becomes a regression check.

Checked and clean on the same day: the 13 internal links and images on `/`, `/recruiter`, `/developer`
and `/projects` all answer 200. The `/_vercel/insights/script.js` 404 seen in CI Lighthouse happens only
off Vercel and is not a production defect.
