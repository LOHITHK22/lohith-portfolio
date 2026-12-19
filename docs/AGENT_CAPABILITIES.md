# Agent capabilities (audit, Phase 5.0)

Discovered from `scripts/agents/`, `agents/config.json`, `.github/workflows/`, `data/maintenanceAgents.ts` and
the execution history on the `agent-data` branch and in GitHub Actions (checked 2026-12-19). Nothing here is
inferred from names: every "trigger", "permission" and "last run" was read from a workflow file or a run.

**Classification key**:
1. Deterministic automation.
2. Rule-based decision system.
3. LLM-assisted agent.
4. Autonomous engineering agent.
5. Monitoring-only agent.
6. Planned or incomplete capability.

None of these programs reasons with a language model during normal operation. Two can call one: PRISM's
optional refinement, which needs an `ANTHROPIC_API_KEY` that is not configured, and the label-triggered
PRISM-implement workflow.

## Summary

| Agent | Class | Trigger | Writes | Model | Last success | Last failure |
|---|---|---|---|---|---|---|
| ASTRA | 2 orchestrator | daily cron `23 9 * * *` (gated by `AGENTS_SCHEDULE_ENABLED`), manual | agent-data via SCRIBE | none | 2026-12-19 15:04 UTC, [run 50502534306](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50502534306) | 2026-11-01, run 41260481410 |
| SCOUT | 1 | inside ASTRA, daily | none (staged data) | none | 2026-12-19 (same run) | none recorded |
| SYNC | 5 | inside ASTRA, daily | none | none | 2026-12-19 | none recorded |
| SENTINEL | 5 (+ issue on confirmed failure) | inside ASTRA, daily; `sentinel-checks.yml` (reusable) | issues | none | 2026-12-19 | none recorded |
| PULSE | 5 | inside ASTRA, daily | none | none | 2026-12-19 | none recorded |
| NOVA | 5 | inside ASTRA, daily (on main since 2026-12-19) | none | none | 2026-12-19 (3 findings) | none recorded |
| FORGE | 1 (proposes a branch) | inside ASTRA, daily | `agent/resources-*` branch; PR blocked by repository setting | none | 2026-12-19 | none recorded |
| PRISM | 2 (3 if a key were set) | inside ASTRA, Mondays | issues, evidence on agent-data | optional Claude refinement, capped at $0.75/run and $3/month; no key configured, so $0 | 2026-10-31, run 41180154285 | none recorded |
| PRISM-implement | 3 | owner adds `prism:approved` label | `claude/prism-issue-N` branch + PR | Claude Code via `CLAUDE_CODE_OAUTH_TOKEN` (subscription) | 2026-11-05, run 41954894716 (PRs #4, #5 merged by the owner) | none recorded |
| SCRIBE | 1 | inside ASTRA | agent-data `activity.json` | none | 2026-12-19 | none recorded |
| ATLAS | 2 | inside ASTRA (report) and MEND detect | none | none | 2026-12-19 | none recorded |
| MEND | 4 (demonstrated in fixtures; schedule off) | manual; cron `41 10 * * 1` gated by `MEND_SCHEDULE_ENABLED=false` | issues, `agent/mend-*` branches, draft PR, agent-data ledger | none | 2026-12-18 01:11 UTC, run 50198935632 (verified-not-proposed) | none recorded |
| Independent verifier (new) | 2 | MEND propose stage | none | none | CI fixtures (see evidence doc) | — |
| ECHO | 1 (records) + 2 (lessons) | MEND record stage | agent-data `improvements/history.json`, `tasks.json` | none | 2026-12-18 (3 ledger entries) | none recorded |
| Weekly improvement analysis (new) | 2 | manual; Monday cron gated by `IMPROVEMENT_SCHEDULE_ENABLED` (unset = off) | none (artifact) | none | local run 2026-12-19 (6 recommendations); CI run in evidence doc | — |
| Monthly architecture / tech-debt review | 6 planned | not implemented | — | — | — | — |

## Per agent

Each entry lists purpose, files, inputs, outputs, dependencies, tools, GitHub permissions, decision logic,
limitations, autonomous actions and actions that need approval.

### ASTRA (orchestrator)
- **Purpose:** runs the other agents in order, enforces the outbound request budget (120 per run), and writes one run record.
- **Files:** `scripts/agents/astra.mjs`, `lib.mjs`, `github.mjs`; workflow `portfolio-agents.yml`.
- **Inputs:** `agents/config.json`, `dry_run` / `only` / `force` inputs.
- **Outputs:** run record (artifact `agent-run-record`, agent-data `activity.json`).
- **Dependencies:** Node 20, Playwright with the runner's Chrome.
- **Tools:** `fetch`, `gh`, git.
- **Permissions:** contents write (agent-data and `agent/*` branches only, enforced in code), issues write, pull-requests write.
- **Decision logic:** a fixed order, skip rules (PRISM only on Mondays; skip if a scheduled run already succeeded today), and dry run blocks all writes.
- **Limitations:** GitHub starts the cron late (observed 6–7 h).
- **Autonomous:** runs checks and publishes run records.
- **Needs approval:** anything merged to main.

### SCOUT, SYNC, SENTINEL, PULSE, NOVA
**SCOUT** reads 12 configured sources and stages new resources.
- **Files:** `scout.mjs`.
- **Decision logic:** host allow-list and category rules.

**SYNC** reads recent commits and CI of 5 public repositories.
- **Files:** `sync.mjs`.
- **Output:** notable commits.

**SENTINEL** checks pages, links, build and tests.
- **Files:** `sentinel.mjs`, `sentinel-checks.yml`.
- **Output:** opens an issue only on a confirmed failure.

**PULSE** measures synthetic performance on a GitHub runner: TTFB, FCP, LCP, CLS, JS bytes and first video frame.
- **Files:** `pulse.mjs`.
- **Output:** flags regressions.
- **Limitation:** no field (real-visitor) data. INP is not measured because there are no real interactions. Vercel Analytics is installed but not read.

**NOVA** watches the intro film and the visual quality of the pages: video rendition, frame drops, long animation frames, text size, layering, transition, reduced motion and overflow.
- **Files:** `nova.mjs`, `nova-intro.mjs`.
- **Open findings (2026-12-19):**
  - Phone roles line 13.1 px.
  - `/recruiter` "Professional impact" label 12.8 px.
  - Phone-film edge shimmer 14.3 (max 6).
- **How the open findings were routed:** reported P2/P3 by ATLAS; no typed repair, so nothing is repaired automatically.

**Shared by all five:**
- **Permissions:** read-only. SENTINEL can additionally write issues.
- **Model use:** none.
- **Autonomous:** observe and report.
- **Needs approval:** any fix.

### FORGE
- **Purpose:** turns SCOUT's staged resources into a resource-library change.
- **Files:** `forge.mjs`.
- **Output:** an `agent/resources-*` branch.
- **Limitation:** "Allow GitHub Actions to create pull requests" is off, so the PR is never opened (recorded as "open PR manually"). Branches `agent/resources-2026-10-31` and `agent/resources-2026-12-18` are waiting.
- **Needs approval:** opening and merging the PR.

### PRISM and PRISM-implement
**PRISM** produces weekly design and quality recommendations.
- **Inputs:** screenshots compared with the approved reference, a layout audit, a code scan.
- **Files:** `prism.mjs`, `prism-compare.mjs`, `imagediff.mjs`, `browser.mjs`.
- **Decision logic:** fixed rules with tiers; an optional Claude refinement only when a key exists.
- **Reference:** the approved reference is the old teal hero. The production candidate from 2026-12-19 is awaiting the owner's approval and is **not** replaced.

**PRISM-implement** (`prism-implement.yml`) runs Claude Code only after the owner labels an issue `prism:approved`.
- **Track record:** delivered PRs #4 and #5 (merged by the owner).
- **Action:** `anthropics/claude-code-action` is now pinned to commit `bbf0250c`.

### ATLAS (coordinator)
- **Purpose:** normalises findings into tasks, ranks them and decides what happens to each.
- **Files:** `atlas.mjs`.
- **Decision logic (v5):**
  - P0–P4 from severity + instance count + page spread.
  - Findings that are unverified or ambiguous are never repaired.
  - Duplicates are counted once.
  - Open issues are referenced rather than duplicated.
  - Open PRs → verify-only or defer.
  - A parked `agent/mend-*` branch → defer.
  - ECHO lessons:
    - a human-closed PR → skip;
    - a defect that returns after merge → escalate;
    - a finding reported in 3 or more runs → escalate.
  - At most one task is selected per run.
- **Permissions:** none of its own.

### MEND (repair engine)
- **Purpose:** detect → typed repair → independent verification → evaluation → draft PR.
- **Files:** `mend/core.mjs`, `mend/run.mjs`, `mend/fixtures.mjs`; workflows `mend.yml` and `mend-fixtures.yml`.
- **Repair classes:** six, listed in `docs/REPAIR_POLICY.md`.
- **Permissions, per job:**
  - detect: contents/PR/issues read;
  - task: issues write;
  - repair and verify: contents read, no credentials;
  - propose: contents write (only to `agent/*`), issues write, PR write;
  - record: contents write (agent-data only).
- **Autonomous (levels 0–3):** observe, recommend, prepare and verify a patch, push an `agent/mend-*` branch, open a draft PR.
- **Needs approval:** merge and deploy, always. Scheduled runs need `MEND_SCHEDULE_ENABLED=true`, which is off.
- **Limitation:** draft PR creation is blocked by the repository setting (see `docs/AUTONOMY_SECURITY.md`).

### ECHO (execution history)
- **Purpose:** one ledger entry per pipeline run, plus a durable task store.
- **Files:** `echo.mjs`, `tasks.mjs`.
- **Records:** findings, attempts, verifier verdicts, gate decisions, outcomes, duplicates, durations, cost and human PR decisions.
- **Lessons:** explicit rules applied by ATLAS. ECHO cannot change policy, permissions or verification rules (protected paths).
- **What it is not:** this is stored history, not model training.

### Weekly improvement analysis
- **Purpose:** an evidence-backed backlog even when nothing is broken.
- **Rules cover:** linked repository health (README, description, archived, changed since the case study), meta descriptions, NOVA small text, PULSE budgets.
- **Files:** `improve.mjs`, `weekly-improvement.yml`.
- **Permissions:** read-only.
- **Writes:** nothing. It never edits content or claims.
