# Autonomy activation roadmap

**Status 2026-12-22 (Phase 5.5):** App configured; the controlled demonstration succeeded on 2026-12-21
(draft PR #31 into `demo/mend-site-url`, kept open, never merged; case study in
[MEND_DEMONSTRATION_CASE_STUDY.md](MEND_DEMONSTRATION_CASE_STUDY.md)). The seven-day scheduled pilot, its limits, the
automatic safety response and the **activation checkpoint** are in [MAINTENANCE_PILOT.md](MAINTENANCE_PILOT.md); the
audit is [PRODUCTION_ACTIVATION_AUDIT.md](PRODUCTION_ACTIVATION_AUDIT.md). Settings unchanged:
`AGENTS_SCHEDULE_ENABLED=true`, `MEND_SCHEDULE_ENABLED=false`, emergency stop **on**. Activation waits for the
owner's explicit approval.

**Status 2026-12-20 (Phase 5.2):** steps 1–4 done (PR #24 and #25 merged, production verified, two rulesets on
`main`, control file created with the stop **on**). Next: step 5 (create and install the App: owner), then the
demonstration below, then turn the stop off for a single owner-run repair.

## Controlled demonstration (isolated, never production)
- Test branch `demo/mend-site-url`: `main` plus one harmless known defect (`lib/site.ts` falls back to localhost).
- Run: Actions → MEND → Run workflow → branch `main` (or the branch carrying this workflow) → `demo_branch` = `demo/mend-site-url`.
- MEND builds and serves the demo branch inside the detect job (never the live site), binds every later job to
  its commit, opens **no issue**, pushes `agent/mend-site-url-production-fallback-…`, and opens a draft PR whose
  base is `demo/mend-site-url`, never `main`. ECHO records it as kind `demonstration`; `/agents` lists it apart
  from production repairs.
- With the stop on (verified 2026-12-20, run 50579596355): 19 findings detected, MEND blocked at
  `before-detection`, no branch, no PR. The ledger said `nothing-to-repair` (a stop before detection selects
  nothing); ECHO now records such runs as `blocked`.
- Needs the App (key in the `mend-propose` environment) and the stop off for that one run. The run's `restore-stop`
  job turns it back on afterwards, even if the run fails or is cancelled.
- Cleanup: close the draft PR, delete its branch and `demo/mend-site-url`.


Every gate marked **APPROVAL** changes repository settings, production or a shared branch, so it needs the
owner's explicit yes for that gate alone. Approving one gate does not approve the next.
Nothing below has been done yet, except where stated.

| # | Step | Who | Gate | Reversible by |
|---|---|---|---|---|
| 1 | Merge PR #24 | owner | **APPROVAL** (merge to production) | revert the merge commit through a PR |
| 2 | Verify production | Claude or owner | none (read-only) | — |
| 3 | Branch ruleset on `main` | owner, or Claude with approval | **APPROVAL** (repository setting) | delete or disable the ruleset |
| 4 | Create the live stop control (off) | Claude with approval | **APPROVAL** (shared branch `agent-data`) | delete the file (MEND then fails closed) |
| 5 | Create and install the restricted GitHub App, then the propose-job PR | owner (App, secret); Claude (PR) | **APPROVAL** (App install, secret, workflow change) | uninstall the App, delete the secret |
| 6 | One manually triggered repair | Claude with approval | **APPROVAL** (run that can push an `agent/mend-*` branch) | delete the branch, close the PR |
| 7 | A real draft PR | follows from 6 | included in 6 | close the PR |
| 8 | Emergency-stop drill | Claude with approval | **APPROVAL** (edits the control file) | set the control back to off |
| 9 | Enable scheduled MEND repairs | owner | **APPROVAL** (`MEND_SCHEDULE_ENABLED=true`) | set it to `false` |
| 10 | Monitor the first seven days | Claude, daily read-only | none | stop at any time with the control file |

## 1. Merge PR #24
- Review in particular:
  - `scripts/agents/policy.mjs`: limits, protected paths;
  - `scripts/agents/verifier.mjs`: required checks;
  - `scripts/agents/mend/publish.mjs`: publication safety;
  - `scripts/agents/mend/core.mjs`: repair classes and their browser tests.
- Every CI check on the final commit must be green; see `docs/AGENT_EXECUTION_EVIDENCE.md`.
- Merge with a merge commit. Vercel redeploys production.
- Nothing becomes active by merging:
  - the MEND schedule stays off (`MEND_SCHEDULE_ENABLED=false`);
  - the live control does not exist, so MEND fails closed even on a manual run.

## 2. Verify production
```sh
gh workflow run production-verify.yml -f part=all
gh workflow run production-verify.yml -f part=agents
```
**Expected:**
- both succeed;
- `/agents` shows the engineering activity with "Emergency stop: Not set: repairs fail closed".

## 3. Branch ruleset on `main`
Apply section A of `docs/AUTONOMY_SECURITY.md`, through the UI or the exact `gh api` call there. Then check:
- `gh api repos/LOHITHK22/lohith-portfolio/rulesets` lists `main protection`;
- a test push to `main` is rejected;
- a PR shows "Merge without waiting for requirements (bypass rules)" for you only.

## 4. Live stop control (off)
Create `control/autonomy.json` on `agent-data` containing:
```json
{ "emergencyStop": false, "reason": "activation 2026-12" }
```
This is the switch MEND reads at every checkpoint. Without the file, nothing is repaired or published.

## 5. Restricted GitHub App
- Section B of `docs/AUTONOMY_SECURITY.md`:
  - permissions: Contents read/write, Pull requests read/write, Metadata read;
  - no Workflows and no Administration;
  - installed on this repository only.
- Then approve the follow-up PR that mints two narrowed tokens in the propose job.
- Until this step, a successful repair pushes its branch and posts a compare link instead of a PR.

## 6–7. One manual repair and a real draft PR
- Production is healthy, so a manual MEND run will most likely find nothing (`nothing-to-repair`). **No defect is ever injected into production.**
- The real draft PR is therefore demonstrated in one of two ways:
  - **(a)** wait for a real defect that a supported class covers. The weekly analysis currently lists none.
  - **(b)** a controlled repair on a non-production branch: run MEND against a preview deployment of a test branch that carries one harmless injected defect (the `site-url` fixture).
- Option (b) needs a workflow input to point `--base` at the preview URL, so approving it means approving that small change too.

**Expected:**
- branch `agent/mend-site-url-production-fallback-<task>-<run>`, pushed without force;
- a draft PR opened by the App, with the evidence in its body;
- CI running on the PR;
- the ECHO ledger entry `proposed`.

## 8. Emergency-stop drill
1. Start `gh workflow run mend.yml`.
2. While `verify` runs, set `"emergencyStop": true` in `control/autonomy.json`.
3. Confirm:
   - the run ends `blocked`, with `stop.json` naming `verification-end`;
   - no branch and no PR were created.
4. Set it back to `false`.
5. Optionally repeat with the control file deleted; the expected reason is "unavailable … fail closed".

## 9. Enable scheduled repairs
**Only after 1–8 have passed:** set `MEND_SCHEDULE_ENABLED=true`. The first scheduled run is Monday 10:41 UTC; GitHub may start it late.

## 10. First seven days
Check once a day, read-only:
- **The MEND run's ledger entry:** outcome and reasons.
- **`improvements/tasks.json`:** no task stuck `in-progress` for more than a day.
- **Open agent PRs:** at most 3.
- **The daily monitoring run:** green.

**Stop immediately** (control file `true`) if any of these happens:
- a proposal touches a file outside its class;
- a branch is overwritten;
- the same defect is proposed twice;
- a run publishes after a stop;
- anything appears on `main` without a reviewed PR.

## Optional switches
- [ ] Weekly improvement analysis: `IMPROVEMENT_SCHEDULE_ENABLED=true` (read-only; artifact only).
- [ ] Pin first-party actions to SHAs and turn on "require SHA pinning".
- [ ] Run v2 e2e on every PR to `main`, then make it a required check.
- [ ] Remove the parked branch `agent/mend-site-url-production-fallback-2026-12-17` (from closed PR #22). While it exists, ATLAS defers new `site-url` repairs to it ("a branch already carries the repair"). Deleting it deletes repair history, so it is the owner's call.

## Proposed schedule (within free GitHub Actions minutes for a public repository)

| Cadence | Work | Workflow | State |
|---|---|---|---|
| Daily | Site health, links, accessibility basics, performance, agent execution health | `portfolio-agents.yml` (SENTINEL, PULSE, NOVA, SCRIBE…) | **on** |
| Weekly (Mon) | Visual regression and design recommendations | PRISM inside `portfolio-agents.yml` | on |
| Weekly (Mon) | Improvement backlog, GitHub project freshness | `weekly-improvement.yml` | off until `IMPROVEMENT_SCHEDULE_ENABLED=true` |
| Weekly (Mon) | Supported maintenance repairs | `mend.yml` | off until step 9 |
| Monthly | Architecture review, technical debt, maintenance effectiveness (ECHO `summarize`) | not implemented (planned) | — |

## Expected monthly operating cost

| Item | Cost |
|---|---|
| GitHub Actions | $0 (public repository; a MEND run with verification takes about 10–15 runner minutes) |
| Model calls by agents | $0 (no API key; budget fixed at 0) |
| GitHub App | $0 |
| PRISM-implement (Claude Code, only on the owner's label) | covered by the owner's Claude subscription token; no per-call billing visible from here |
| Vercel hosting | Hobby plan; not visible from here |
