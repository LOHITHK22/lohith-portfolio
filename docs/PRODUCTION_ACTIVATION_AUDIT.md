# Production activation audit (Phase 5.5, 2026-12-22)

Every row below was checked against GitHub's live settings, live data or a test that ran. Workflow success
labels alone were not accepted as evidence. Raw API output is in the owner's evidence folder
(`intro-v3-review/phase55/audit/`). **Result: no blocking gap. Four items are only partly verifiable from here;
they are listed with what the owner can confirm.**

| # | Control | Evidence | Result |
|---|---|---|---|
| 1 | Main branch protection | Ruleset 30023458 "main: mandatory protection", active on the default branch, **no bypass actors**: blocks deletion and non-fast-forward pushes, requires a PR, and requires the `security` and `Vercel` checks. No classic protection exists (API: "Branch not protected"); the rulesets replace it. | Verified |
| 2 | Mandatory security checks | Ruleset 30023458 requires `security` (integration 15368, GitHub Actions) and `Vercel` (integration 8329). Nobody can bypass it, the admin included. Secret scanning and push protection are on, with 0 open alerts. | Verified |
| 3 | Human review | Ruleset 30023460 "main: human review": 1 approval, stale approvals dismissed, approval of the last push required. Only the admin role can bypass, and only through a PR (bypass mode `pull_request`). | Verified |
| 4 | MEND cannot merge its own PR | The App is not a bypass actor in either ruleset, and a PR's author cannot approve it. Actions may not approve PRs (`can_approve_pull_request_reviews: false`), and the default workflow token is read-only. MEND's code and workflow contain no merge, auto-merge or admin call (test "MEND cannot merge or deploy"). | Verified |
| 5 | No repair branch deploys to production | All 9 Production deployments on record are commits on `main` (checked one by one with `git merge-base --is-ancestor`). PR #31's head (`2b44f5f`) has one deployment: `Preview`, `production_environment: false`. Vercel's production branch is `main`, and `main` only changes through a PR. | Verified |
| 6 | GitHub App installation scope | The App opened PR #31, so the installation can write to this repository. Each token request names `repositories: lohith-portfolio` and asks for exactly one permission set, so each token covers this repository only, whatever the installation allows. A user token cannot list the App's installations (403). | Partly verified: the owner should confirm in Settings → Applications that the installation is limited to this repository. |
| 7 | Environment secret isolation | `MEND_APP_PRIVATE_KEY` is an environment secret, and `MEND_APP_CLIENT_ID` an environment variable, of `mend-propose`. The environment's deployment policy is custom branches, `main` only. The only repository secret is `CLAUDE_CODE_OAUTH_TOKEN`, and MEND uses none. Only the propose job names the environment (workflow test). | Verified. Note: `can_admins_bypass: true` lets the admin bypass the environment's branch policy; the admin is the owner. |
| 8 | Split installation tokens | `app-branch`: contents write only. `app-pr`: pull requests write and contents read. Both are pinned to a commit SHA, and both run only when the run is from `main`. There is no `GITHUB_TOKEN` fallback (workflow tests; demonstration run log). | Verified |
| 9 | Emergency-stop behaviour | The live control is `{"emergencyStop": true}`. MEND reads it fresh at 7 checkpoints, and the demonstration's artifacts show all 7. A missing, corrupt, non-boolean or unreachable control file reads as stopped (run locally on 2026-12-22, output in `audit/stop-states.txt`; unit test "the stop is read live, every time, and an unavailable state fails closed"). | Verified |
| 10 | Missing, corrupt or unavailable control prevents repair and publication | The repair stage stops at `after-planning`; propose and `publish()` re-check before the publication checks, the push and the PR; `stop.json` from any checkpoint blocks publication. New in 5.5: an unconfirmable stop state is also a safety condition that turns the stop on and files an issue. | Verified |
| 11 | Immutable commit verification | The repair, verification and publication are bound to one base commit, one patch hash, one Git tree and one task digest. A changed base, patch or tree refuses publication (publish tests with real temporary repositories). | Verified |
| 12 | Duplicate prevention | ATLAS treats a task as verify-only when an open PR already proposes its repair, and defers it for a parked branch or an overlapping open PR. `publish()` re-lists competing PRs and branches just before pushing. New: demonstration work is excluded from production duplicate checks (`scopeWork`). | Verified (tests and fixtures) |
| 13 | Retry limits | 2 attempts per task (`maxAttemptsPerTask`); a repair rejected twice is skipped (fixture "rejected twice"); transient checks are retried once. New: 2 consecutive verification failures for one task suspend publication. | Verified |
| 14 | Concurrent execution | `concurrency: { group: mend, cancel-in-progress: false }`: one MEND run at a time, a newer queued run replaces an older queued one, and a running repair is never cancelled. `maxConcurrentRepairs: 1`. | Verified (workflow test and queue simulation) |
| 15 | Repair category restrictions | Six typed repairs, `SUPPORTED_REPAIRS`, and config may only narrow the list. The gate refuses any other repair; ATLAS escalates unsupported and ambiguous defects. Protected paths now cover all of `data/` and `public/` plus workflows, dependencies, secrets, server endpoints and the rules themselves. | Verified |
| 16 | Execution history integrity | ECHO entries are built only from stage outputs, are de-duplicated by run id and are appended on `agent-data` by the record job only. History that cannot be loaded blocks publication, and from 5.5 also suspends it. A detection that fails is now recorded as `failed` instead of leaving no entry. | Verified, with a limitation: `agent-data` has no ruleset, so anyone with write access could rewrite it. Git history keeps every commit. Recommendation below. |
| 17 | Model cost restrictions | MEND has no model calls and no model API key in any MEND job. `maxUsdPerRun` is clamped to 0 in code, and each ledger entry's `costUsd` is 0. New: any request to a model-API host is refused, recorded and suspends publication. PRISM's optional model use needs `ANTHROPIC_API_KEY`, which does not exist, so it costs $0. | Verified |

## Scheduled runs, failures, cancellations and stop restoration

- **Monitoring (`portfolio-agents.yml`, daily 09:23 UTC, `AGENTS_SCHEDULE_ENABLED=true`).** The scheduled runs on
  2026-12-20 (run 50642981404) and 2026-12-21 (run 50878192069) both **failed**. The cause is the same in both:
  the SENTINEL job's browser test `/agents (real)` expected MEND's last success to be a demonstration entry
  (04:14 UTC), while the page correctly showed the last operational run (04:06 UTC). This was a defect in the
  test, not in the site and not in monitoring: ASTRA and every agent ran successfully both days. The fix
  (`7285beb`) reached `main` with PR #26 at 2026-12-21 23:03 UTC, after both runs. The next scheduled run is the
  first one on the fixed test.
- **GitHub's schedule delays.** Scheduled runs started between 5 h 52 min and 9 h 51 min after their cron time
  (monitoring 15:19 and 19:14 instead of 09:23; MEND 19:57 instead of 10:41). The dashboard says GitHub often
  starts scheduled runs late.
- **MEND schedule (`mend.yml`, Mondays 10:41 UTC, `MEND_SCHEDULE_ENABLED=false`).** The only scheduled run so far
  (2026-12-21, run 50886012420) was skipped as intended.
- **Failed MEND runs.** 50583190980 (`demo_branch=main`) and 50583198853 (`demo/does-not-exist`) were the
  deliberate fail-closed tests. Both failed at detection, as designed, and `restore-stop` succeeded in both.
- **Cancelled runs.** None in the last 40 runs of either workflow.
- **Emergency-stop restoration.** It succeeded in all 3 demonstration-mode runs, and it was independently
  verified after the demonstration.

## Recommendations (none applied: they would change branch protection or settings)

1. Add a ruleset on `agent-data` that blocks deletion and non-fast-forward pushes, so the ledger and the stop
   file can only move forward.
2. Confirm that the App installation is limited to this repository (row 6).
3. Optionally turn off "allow administrators to bypass" on `mend-propose` (row 7).
4. After the pilot, consider a CODEOWNERS rule for `scripts/agents/**` and `agents/config.json`, so changes to
   the rules always need the owner's review.
