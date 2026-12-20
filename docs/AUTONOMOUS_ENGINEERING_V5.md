# Autonomous portfolio engineering, v5 (Phase 5.0)

v5 builds on the existing agents. The v4 audit is in `docs/AUTONOMOUS_ENGINEERING.md`. Changes in v5:
- typed tasks;
- a controlled-autonomy policy;
- an independent verifier;
- an upgraded ATLAS and ECHO;
- three new repair classes;
- a weekly improvement analysis;
- an engineering view on `/agents`;
- contracts for future supervision.

Related documents:
- Agent audit: `docs/AGENT_CAPABILITIES.md`.
- Repair classes: `docs/REPAIR_POLICY.md`.
- Permissions: `docs/AUTONOMY_SECURITY.md`.
- Evidence: `docs/AGENT_EXECUTION_EVIDENCE.md`.

## What is autonomous today, and what is not

| Capability | Status | Evidence |
|---|---|---|
| Daily observation (site health, links, performance, visual quality) | **running on schedule** | scheduled runs 2026-12-18 and 2026-12-19 on agent-data |
| Detect → task → prioritise → isolated patch → independent verification → PR text → record | **demonstrated in controlled tests** | `mend-fixtures.yml`: 18 scenarios, see evidence doc |
| Draft PR creation by the pipeline | **blocked** by the repository setting (Actions may not create PRs) | FORGE "open PR manually"; MEND falls back to the PR text and compare link |
| Scheduled repairs | **off** (`MEND_SCHEDULE_ENABLED=false`) | `docs/AUTONOMY_ACTIVATION_CHECKLIST.md` B |
| Merge, deploy | **human only**, permanently (levels 4 and 5) | `policy.mjs` clamps the level to 3 |

The system is not "fully autonomous". It observes on its own, and it can prepare and verify bounded repairs on
its own. Production changes always pass through a human.

## Architecture

```mermaid
flowchart LR
  subgraph daily["portfolio-agents.yml (daily, ASTRA)"]
    SCOUT --> FORGE
    SYNC
    SENTINEL
    PULSE
    NOVA
    PRISM["PRISM (Mondays)"]
    SCRIBE
  end
  daily -->|findings| ATLAS_R["ATLAS (report)"]
  SCRIBE -->|activity.json| DATA[("agent-data branch")]

  subgraph mend["mend.yml (manual; schedule off)"]
    D["detect<br/>(read-only)"] --> A["ATLAS plan<br/>P0–P4, decisions,<br/>ECHO lessons"]
    A --> G1{"policy gate<br/>stop · limits · history"}
    G1 -->|selected task| R["repair<br/>(typed transform,<br/>no credentials)"]
    R -->|patch only| V["verify<br/>(fresh runner, read-only)<br/>lint · types · tests · security ·<br/>build · re-detect · browser"]
    V --> IV["independent verifier<br/>required checks · commit · scope"]
    IV --> G2{"gate again<br/>(emergency stop)"}
    G2 -->|pass| P["propose<br/>agent/mend-* + draft PR"]
    P --> H(["human review<br/>merge / close"])
    G1 -->|escalate| I["issue for a human"]
    A & R & V & P --> E["ECHO record<br/>ledger + tasks.json"]
  end
  E --> DATA
  DATA --> DASH["/agents dashboard"]
  DATA -->|history, lessons| A
  H -->|merged → production| D
  WEEK["weekly-improvement.yml<br/>(read-only backlog)"] -.-> DASH
```

## The loop, stage by stage

Every stage has a defined input, output and failure state (`STAGES` in `scripts/agents/tasks.mjs`). Each is
recorded on the task.

| Stage | Input | Output | Failure state |
|---|---|---|---|
| observe | live site, repository | HTML, HTTP statuses | site unreachable → `sentinel-failure` (P0, escalate) |
| detect | observations | findings `{detector, page, where, value}` | detector error → run recorded with errors |
| investigate | findings | typed task (evidence, expected, actual) | incomplete evidence → `unverified`, never repaired |
| prioritize | task | P0–P4 and score | unknown detector → reported only |
| plan | tasks, open PRs/issues/branches, ECHO history, policy | one decision per task; at most one selected | history or PR list unavailable → verify-only, no publication |
| repair | selected task, clean `main` | patch within allowed files | no edit → rejected |
| verify | patch only, fresh runner | 8 required checks (incl. browser regression tests), findings after, verified commit, patch hash, tree, task digest | anything missing, failed or on another commit → rejected |
| propose | verdict + gate | `agent/mend-*` branch and draft PR, or the PR text | gate closed → `blocked`, reason recorded |
| approval | draft PR | human merge or close | closed unmerged → ECHO lesson: not proposed again |
| post-deploy | merged change live | next MEND run re-detects on production | defect back → escalated (`regressedAfterMerge`) |
| record | everything above | ledger entry + durable task state | publish fails → run fails visibly |

**Resilience:**
- **Duplicate and concurrent execution:**
  - The workflow concurrency group `mend` allows one run at a time.
  - Task ids are deterministic: the same defect instances always get the same id.
  - Stage recording and ledger appends are idempotent.
  - Open PRs, parked branches and issues are checked before any work.
- **Interruption:** a task left `in-progress` is resumed by the next run with `retries + 1`, and escalated when attempts run out (`mergeTasks`).

## ATLAS priorities

- **Score:** severity base (critical 90, high 70, medium 50, low 30, info 10) + up to 10 for repeated instances + up to 5 for page spread.
- **Tiers:** P0 ≥ 85, P1 ≥ 65, P2 ≥ 45, P3 ≥ 25, P4 otherwise.
- **Order of decisions:**
  1. unverified → report;
  2. ambiguous → escalate (P0/P1) or report;
  3. human-closed PR → skip;
  4. regressed after merge → escalate;
  5. recurring 3+ runs without a repair → escalate;
  6. no typed repair → escalate (P0/P1) or report, referencing an existing issue;
  7. rejected twice → skip;
  8. open PR proposes it → verify-only;
  9. parked branch → defer;
  10. open PR touches the files → defer;
  11. otherwise → propose.

## Independent verification

`scripts/agents/verifier.mjs` decides. MEND's own evaluation also has to pass.

**The verifier requires all eight checks** to be present and true:
- lint;
- typecheck;
- agent unit tests;
- security scan;
- production build;
- serve and re-run detectors;
- browser smoke;
- browser regression tests (5.1): the repository's own Playwright tests for what the repair changes, in Chrome, against the repaired build.

**It also requires:**
- the defect reproduced before the repair, and gone after it;
- no new finding;
- the verified commit equals the repair's base commit;
- every changed file inside the repair's allowed paths and outside the protected paths;
- at most 5 files and 100 lines;
- no credential-shaped text.

**It fails closed.** An empty or missing checks object, missing after-evidence, or a missing commit is a rejection. The repair engine cannot edit the verifier or its own acceptance criteria: those files are protected paths, and the verifier re-checks protected paths in the diff.

**Publication is bound to what was verified (5.1, `mend/publish.mjs`).** Nothing is pushed unless all of these still match what `verify` recorded:
- `main`'s SHA;
- the checkout;
- the patch hash;
- the resulting tree;
- the task digest.

A fresh check must also find no competing PR or branch. Branches are unique per repair, task and execution, and are never force-pushed. See `docs/AUTONOMY_SECURITY.md`.

## ECHO

**What a ledger entry records:**
- findings and decisions;
- implementation, verification checks, verifier verdict and gate;
- outcome and reasons;
- duplicates, duration and cost;
- kind: `operational`, `test` or `demonstration`.

`tasks.json` holds each task's stage timeline and disposition. Human decisions on agent PRs (merged, closed or open) are read from GitHub each run and stored as `prStates`.

**Lessons** (`lessons()`) are explicit rules derived from operational runs only, and ATLAS applies them:
- do not repeat a repair a human rejected;
- escalate a fix that did not hold;
- escalate recurring findings.

`summarize()` reports maintenance effectiveness:
- attempted, verified, rejected, blocked and escalated repairs;
- human-accepted and human-rejected repairs (the latter counted as false positives);
- duplicates and verification failures;
- average duration and cost;
- per-repair reliability.

This is stored history. It is not model training.

## NOVA, PULSE, PRISM
- **NOVA (unchanged in v5):** monitors playback, frames, long animation frames, text size, layering, transition, reduced motion and overflow on main. The `/` and `/recruiter` small-text findings and the phone-film shimmer are open. They are reported, not repaired, because no typed repair exists for CSS sizing.
- **PULSE:** measurements are synthetic (GitHub runner). No real-visitor data is read, so INP is not reported.
- **PRISM:** keeps the approved reference. The production candidate waits for the owner's approval. Nothing replaces it automatically: the reference path is protected.

## Weekly improvement analysis
`scripts/agents/improve.mjs` recommends; it never edits. Its rules cover:
- linked public repositories: missing README or description, archived, changed since the case study;
- missing or duplicate meta descriptions on sitemap pages;
- NOVA small text;
- PULSE budgets.

Each recommendation has evidence, benefit, effort, risk, a suggestion and acceptance criteria. The first run against production produced 6 recommendations; see the evidence doc.

## Dashboard
`/agents` gains an **Engineering activity** section:
- the counts listed in Part 15, read from the ledger and the task store;
- rates show `n/a` until there is data;
- test and demonstration runs are excluded and counted separately;
- a per-task stage timeline;
- honest empty and error states, tested for empty, error and populated data.

## Emergency stop
**The live switch** is `control/autonomy.json` on the `agent-data` branch. Set `"emergencyStop": true` there.
- MEND reads it fresh at seven checkpoints, from before detection to just before the draft PR, so a run already in progress stops at its next checkpoint.
- A missing or unreadable control counts as stopped.

**Start-time switches:** the repository variable `AUTONOMY_EMERGENCY_STOP=true` and `agents/config.json` `autonomy.emergencyStop` also stop MEND. Both are read when a job starts, so they cannot stop a job that is already running.

**Effect:**
- detection still runs;
- nothing is repaired or published;
- ECHO records the run as `blocked`, with the checkpoint that stopped it.

To stop all agents, also set `AGENTS_SCHEDULE_ENABLED=false`.

## Rollback
- **Code:** revert PR #24's merge commit through a PR (`git revert -m 1 <merge>`).
- **Data:** the agent-data files are append-only JSON. To reset the task store, delete `improvements/tasks.json` on agent-data; the next MEND run rebuilds it.
- **Production:** Vercel Instant Rollback to the previous production deployment.
