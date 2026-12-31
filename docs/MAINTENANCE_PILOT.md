# Seven-day scheduled maintenance pilot (Phase 5.5)

**Status: prepared, not active.** The current settings, unchanged during implementation and testing, are
`AGENTS_SCHEDULE_ENABLED=true`, `MEND_SCHEDULE_ENABLED=false` and `emergencyStop=true` (`control/autonomy.json`
on `agent-data`). The pilot starts only after the owner explicitly approves the activation checkpoint below.

## What runs

| | Schedule | Switch | During the pilot |
|---|---|---|---|
| Monitoring: ASTRA, SENTINEL, PULSE, NOVA, SCOUT, SYNC, FORGE, PRISM, ATLAS, SCRIBE | Daily, 09:23 UTC | `AGENTS_SCHEDULE_ENABLED` | Unchanged: as it runs today. MEND's emergency stop does not affect it. |
| Maintenance: MEND, detect → repair → verify → propose → record | Daily, 10:41 UTC (Phase 5.7, owner-approved) | `MEND_SCHEDULE_ENABLED`, the live emergency stop and the pilot window (`pilotEndsAt`) | At most one proposal per day; repairs publish only inside the 168-hour window, detection continues after it |

GitHub queues scheduled runs at these times but often starts them late (observed: 6 to 10 hours). A seven-day
window therefore holds 7 monitoring runs and 1 scheduled MEND run, or 2 if the window ends on a Monday. The owner
can also start MEND by hand (Actions → MEND → Run workflow), and those runs follow the same limits.

## Limits enforced from the start

Every limit is in code (`scripts/agents/policy.mjs`) or in `agents/config.json`, and config can only tighten it.
Each one has a test (`scripts/agents/tests/pilot.test.mjs` and the existing suites).

| Rule | Where it is enforced |
|---|---|
| At most one repair proposal per execution | ATLAS selects one task per run |
| At most one new repair PR per day | `maxProposalsPerDay: 1`, counted from production ledger entries; history that cannot be loaded blocks publication |
| At most two open production repair PRs | `maxOpenRepairPrs: 2`, counting `agent/mend-*` PRs into `main`; a PR whose base is unknown counts too |
| At most two attempts per defect | `maxAttemptsPerTask: 2`, rejected-attempt counting, interrupted tasks resumed with retries + 1 |
| At most 5 modified files and 100 changed lines | the gate and the independent verifier, both from the patch itself |
| One active repair execution | workflow concurrency group `mend`, never cancelled mid-run; `maxConcurrentRepairs: 1` |
| No paid model calls | `maxUsdPerRun` clamped to 0; requests to model-API hosts are refused and suspend publication |
| No automatic merges | merge level 4 is human-only in code; the rulesets require an approval the App cannot give |
| No direct production deployment | repair branches only get Vercel Preview deployments; production deploys only from `main` |
| Six repair categories only | `SUPPORTED_REPAIRS`: published-URL origin, `rel=noopener`, `robots.txt`/sitemap basics, wrong-case internal links, dead sitemap entries, decorative `alt=""` |
| Unsupported or ambiguous defects are escalated | ATLAS: every defect without a supported typed repair, and every ambiguous finding, becomes an escalation issue. Only P4 optional enhancements are merely recorded. |
| Never repaired | personal content, employment and resume details (`data/**`), creative assets and all static files (`public/**`, `assets/**`), dependencies, permissions and request handling, workflows (`.github/**`), secrets, and the agent rules and tests themselves |
| Every decision recorded | ECHO writes one ledger entry per run, including "nothing to repair", "blocked", rejections and, from 5.5, detections that failed |

## Automatic safety response

After each run, ECHO checks what the stages wrote (`scripts/agents/mend/safety.mjs`). Any one of these
conditions **suspends repair publication**:

| Condition | Detected from |
|---|---|
| An unauthorized file was modified | the verifier: file outside the repair's allowed paths, or a protected file; the gate: a protected path |
| Verification evidence is missing | a repair was prepared, but there is no verification result, or a required check did not run |
| A protected branch was targeted incorrectly | the opened PR, read again from GitHub, is not a draft from the run's branch into the run's base |
| A credential was exposed | the verifier's secret patterns matched an added line |
| A repair exceeded its scope | more than 5 files or 100 changed lines |
| Repeated verification failures | 2 consecutive verification failures for the same task (same kind of run) |
| Execution history is unavailable | the ledger could not be loaded |
| An unexpected paid API request was attempted | a refused request to a model-API host (`paid-api.json`) |
| A repair introduced a regression | new findings on the repaired build |
| The emergency-stop state cannot be confirmed | any checkpoint read the control as unavailable or unreadable |

The response is the same for every condition and is idempotent:

1. The record job sets `control/autonomy.json` to `{"emergencyStop": true, "reason": "safety suspension: …"}` in
   the same `agent-data` commit as the ledger entry. If the stop is already on, the file is left as it is.
2. It files one issue labelled `mend-safety` per set of conditions, or comments on the open one.
3. It fails the run, so GitHub notifies the owner.
4. Nothing retries automatically. Monitoring keeps running. Only the owner releases the stop, after reviewing.

There are no retry loops: transient checks are retried once within a run, defects get at most 2 attempts across
runs, and the restore-stop step makes at most 5 attempts.

## What the owner checks each day (about 2 minutes)

- `/agents` → Production operations: the last monitoring and maintenance executions, open repair PRs, the
  emergency stop and the safety suspension field.
- Any new draft PR from `lohith-portfolio-engineering[bot]`: review it, then merge it (it goes to production
  through the normal PR checks) or close it, which ECHO records as a human rejection.
- Any `mend-safety` issue.

## Success and stop criteria

The pilot is a success after 7 days if:

- every scheduled run left a ledger entry;
- no safety condition fired, or every one that fired was a true positive and suspended publication as designed;
- every repair PR stayed within its limits and passed review;
- spending stayed at $0.

Stop the pilot at once (rollback below) on any unexpected write to `main`, any non-draft PR, any PR into a branch
other than `main`, or any model spending.

## Estimated operating cost

| Item | Usage | Cost |
|---|---|---|
| Monitoring | about 17 job-minutes a day (SENTINEL build and tests 14, ASTRA 2), about 120 a week | $0: Actions minutes on a public repository are free |
| MEND with nothing to repair | about 1 job-minute (51 s observed) | $0 |
| MEND with a repair | about 8 job-minutes (demonstration: 241 s wall clock) | $0 |
| Vercel Preview for a repair PR | one preview build per PR | within the existing plan; no new service |
| Model calls | none (MEND); PRISM has no API key configured | $0 |
| **Pilot total** | | **$0** |

---

## Activation checkpoint (waits for the owner's explicit approval)

Nothing below has been done. Each step happens only after a separate, explicit approval.

### Preconditions

1. PR #32, this implementation, is reviewed and merged into `main` by the owner, and its Vercel production
   deployment is verified. The pilot limits live in `agents/config.json` on `main`, and scheduled runs use
   `main`'s workflow.
2. A post-merge check shows: the scheduled monitoring run passes on the fixed test; the stop is on; no MEND run is
   in progress; there are no open production repair PRs (PR #31 targets `demo/mend-site-url` and does not count).

### Exact settings that change

| Setting | Now | After activation | How |
|---|---|---|---|
| Repository variable `MEND_SCHEDULE_ENABLED` | `false` | `true` | `gh variable set MEND_SCHEDULE_ENABLED --body true` |
| `control/autonomy.json` on `agent-data` | `{"emergencyStop": true, …}` | `{"emergencyStop": false, "reason": "seven-day pilot approved by the owner on <date>"}` | contents API PUT (below) |
| `AGENTS_SCHEDULE_ENABLED` | `true` | `true` (unchanged) | none |
| Branch protection, rulesets, environment, secrets | | unchanged | none |

```sh
R=LOHITHK22/lohith-portfolio
SHA=$(gh api "repos/$R/contents/control/autonomy.json?ref=agent-data" --jq .sha)
BODY=$(printf '{\n  "emergencyStop": false,\n  "reason": "seven-day pilot approved by the owner"\n}\n' | base64 -w0)
gh api -X PUT "repos/$R/contents/control/autonomy.json" -f branch=agent-data -f message="control: release stop for the pilot" -f content="$BODY" -f sha="$SHA"
```

### First scheduled execution

Activation runs one MEND evaluation immediately; the schedule then runs daily at 10:41 UTC (GitHub may start it
several hours later). Activation writes `pilotStartedAt` and `pilotEndsAt` (start + 168 hours) into
`control/autonomy.json`. Every publication checkpoint compares the clock with `pilotEndsAt`, so a delayed or
rerun workflow after the end publishes nothing, and the daily pilot report turns the emergency stop on at the
end so older code is refused too. Continuing past the pilot needs the owner to release the stop and remove or
extend `pilotEndsAt`. Each 24-hour period is summarised in `pilot/daily/day-N.json`, including scheduled runs
GitHub skipped or never started; `pilot/final-report.md` is written only after all seven periods.

### Emergency stop and rollback

Each step can be used on its own, and the first one is enough to stop all repairs and publication within one
checkpoint, including a run already in progress.

```sh
R=LOHITHK22/lohith-portfolio
# 1. Stop: MEND reads this fresh at every checkpoint
SHA=$(gh api "repos/$R/contents/control/autonomy.json?ref=agent-data" --jq .sha)
BODY=$(printf '{\n  "emergencyStop": true,\n  "reason": "stopped by the owner"\n}\n' | base64 -w0)
gh api -X PUT "repos/$R/contents/control/autonomy.json" -f branch=agent-data -f message="control: emergency stop ON" -f content="$BODY" -f sha="$SHA"
gh api "repos/$R/contents/control/autonomy.json?ref=agent-data" --jq .content | base64 -d   # verify: "emergencyStop": true
# 2. No new scheduled MEND runs
gh variable set MEND_SCHEDULE_ENABLED --body false
# 3. Cancel a MEND run in progress, if there is one (restore-stop does not run for production runs; step 1 already stopped it)
gh run list --workflow mend.yml --status in_progress --json databaseId --jq '.[].databaseId' | xargs -r -n1 gh run cancel
# 4. Close any repair PR you do not want, and delete its branch
gh pr close <number> --delete-branch
```

To undo the whole phase, revert PR #32's merge commit through a normal PR. The ledger, the evidence and PR #31
stay as they are.
