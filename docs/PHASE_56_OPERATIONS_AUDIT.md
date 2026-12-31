# Phase 5.6 operations audit (2026-12-30)

All figures come from GitHub (workflow runs, rulesets, PRs, issues, branches) and from `agent-data` (`activity.json`, `improvements/history.json`, `control/autonomy.json`), read on 2026-12-30. Workflow success labels were not taken at face value: each agent's own result in each run record was checked.

## Repository state

- **`main`:** `4f00262` (PR #26). Production deployments: 9 of 9 from `main`. The production check runs after each merge.
- **Open PRs:**
  - #31: demonstration, never to be merged; base `demo/mend-site-url`.
  - #32: Phase 5.5.
  - #36: consolidated resources.
  - #37: this phase.
  - #38: owner command center.
- **Rulesets** (unchanged):
  - 30023458: PR required, checks `security` and `Vercel`, no deletion or force-push, no bypass;
  - 30023460: one approval, stale reviews dismissed, approval of the last push; admin may bypass in pull-request mode only.
- **Actions settings:** default workflow token read-only; Actions may not create or approve PRs. Secret scanning and push protection are on, with 0 open alerts.
- **Live control:** `emergencyStop: true` (restored automatically after the demonstration). Variables: `AGENTS_SCHEDULE_ENABLED=true`, `MEND_SCHEDULE_ENABLED=false`. `IMPROVEMENT_SCHEDULE_ENABLED` is unset (weekly analysis off).
- **Agent branches:**
  - 14 × `agent/resources-*`: FORGE's failed publications, consolidated in #36 and archived as a git bundle, not deleted;
  - `agent/mend-site-url-production-fallback-…` (PR #31).

## Workflows that reported success while an internal operation failed

| Workflow | What happened | Status |
|---|---|---|
| Portfolio agents (FORGE step) | 13 of 13 runs recorded FORGE **success** while every PR creation returned HTTP 403 (`GitHub Actions is not permitted to create or approve pull requests`). A new branch was force-pushed each day | Fixed in #37: publication runs in its own job with GitHub App tokens. A failure is recorded as a failure, escalated to an issue, and fails the workflow |
| PRISM implement | 95 runs "skipped" | By design: it runs only after the owner adds the approval label |
| Weekly improvement analysis | Scheduled runs skipped | By design: `IMPROVEMENT_SCHEDULE_ENABLED` is not set |
| MEND (schedule) | 12-21 and 12-28 skipped | By design: `MEND_SCHEDULE_ENABLED=false` |

The three failed scheduled monitoring runs (12-20, 12-21, 12-25) were real failures, reported as failures. Causes are on issue #27.

## Agents (registry: `data/maintenanceAgents.ts`)

The 30-day record holds 13 monitoring runs (12-18 to 12-30) and 3 MEND ledger entries (all manual: one production "nothing to repair" and two demonstrations).

| Agent | Implementation | Trigger | Last success | Last failure | Status |
|---|---|---|---|---|---|
| ASTRA | `astra.mjs`, orchestrates the run | daily schedule 09:23 UTC (GitHub starts it 6–10 h late) | 2026-12-30 | 2026-12-25 (SENTINEL e2e) | **Fully operational** (monitoring) |
| SCOUT | `scout.mjs`, allowlisted feeds | in ASTRA's run | 2026-12-30 (13/13) | none | **Fully operational** |
| SYNC | `sync.mjs`, GitHub projects | in ASTRA's run | 2026-12-30 (3 success, 10 no change) | none | **Fully operational** |
| SENTINEL | `sentinel.mjs` + CI checks | in ASTRA's run | 2026-12-30 | 2026-12-25 (strict-mode locator, #27) | **Fully operational**; fix in #37 |
| PULSE | `pulse.mjs`, load timings | in ASTRA's run | 2026-12-30 (13/13) | none | **Fully operational** |
| NOVA | `nova.mjs`, visual quality | in ASTRA's run | 2026-12-30 (12/12) | none | **Fully operational**: 2 genuine findings (#34, fixed in #37), 1 detector false positive (#35) |
| PRISM | `prism.mjs`, rule-based prompts (no API key, $0) | Mondays in ASTRA's run | 2026-12-28 | none | **Monitoring and recommendation**; its implement workflow is **manual only** (approval label) |
| FORGE | `forge.mjs` + `forge-publish.mjs` | in ASTRA's run | preparation 2026-12-30 | publication failed every run (403) | **Blocked** until #37 is merged, then operational |
| ATLAS | `atlas.mjs`, prioritises and routes | in ASTRA's run and MEND detect | 2026-12-30 | none | **Fully operational** |
| SCRIBE | `scribe.mjs`, run record | in ASTRA's run | 2026-12-30 | none | **Fully operational** |
| MEND | `mend/run.mjs`, typed repairs, independent verifier | weekly schedule (off) or manual | 2026-12-21 (demonstration, draft PR #31) | 2026-12-20 (pre-release test runs) | **Disabled**: schedule off and stop on, awaiting activation |
| ECHO | `echo.mjs`, ledger | each MEND run | 2026-12-21 | none | **Operational** (records every MEND run) |

**Hand-offs between agents** are typed findings, then ATLAS tasks, then owners:
- SENTINEL, NOVA and PULSE findings go to ATLAS, which decides propose, verify, defer, escalate, report or skip.
- MEND acts only on ATLAS tasks that have a typed repair.
- Everything else is reported (P4) or escalated as an issue with PRISM's actionable prompt.
- ECHO records every MEND outcome, and FORGE packages SCOUT's resources.

Ownership of findings is therefore single:
- the detector reports a finding;
- ATLAS owns prioritisation;
- MEND owns repairs it can type;
- the owner owns everything escalated.

Duplicate work is prevented in three places:
- ATLAS checks open PRs, branches and history;
- MEND's gate and cooldown;
- FORGE allows one open PR at a time.

## Cost and free allowance (30 days)

592 workflow runs, about 3,089 wall-clock minutes. The repository is **public**, so standard GitHub-hosted runners are free with no minute limit. Model spend is $0: MEND makes no model calls, and PRISM has no API key. The pilot adds at most one MEND run a week (about 1 minute with nothing to repair, about 8 with a repair) and a 1-minute report job per day.
