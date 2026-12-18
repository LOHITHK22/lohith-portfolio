# JARVIS ↔ portfolio agents: integration design

Status: **design only.** Nothing here is implemented. No code connects to the JARVIS repository or to running JARVIS services, and none should until this design is approved.

## Goal

JARVIS should be able to **see** what the portfolio agents are doing, **ask** for bounded work, and **approve** what a human has already allowed. The portfolio's own safety rules (no merge, no deploy, no main pushes, $0 model use by default) must still hold if JARVIS is wrong, compromised or offline.

JARVIS supervises; it does not execute. Every action still runs in this repository's GitHub Actions, under the same workflows, permissions and verification as today.

## Boundaries

| JARVIS may | JARVIS may not |
|---|---|
| Read status, history, findings and evidence | Push code, merge, deploy, or change repository settings, secrets or branch protection |
| Request a run of an existing workflow with typed inputs | Run arbitrary commands or choose new workflows |
| Request a typed MEND repair that exists in `REPAIRS` | Supply code, patches or prompts that get executed |
| Record a human approval it received | Approve on its own; approvals always trace to a person |
| Trigger the emergency stop | Lift the emergency stop (a human does that in GitHub) |

## 1. Read-only status retrieval

The portfolio already publishes everything needed, read-only, on the `agent-data` branch:

| Source | Content |
|---|---|
| `activity.json` | ASTRA runs: per-agent status, summary, findings, errors, run URL |
| `improvements/history.json` | ECHO ledger: tasks, decisions, repair, checks, before/after, outcome, cost |
| `prism/index.json` | PRISM recommendations and their approval/PR state |
| GitHub Actions API | Schedule state (latest scheduled run conclusion), run logs, artifacts |

JARVIS reads these over HTTPS with a fine-grained token that has **read-only** access to this one repository (`contents: read`, `actions: read`, `metadata: read`). This step needs no new endpoint and no write access, so it is the right first step.

## 2. Typed task contracts

Requests are JSON documents validated against a versioned schema before anything runs. Free text is never executed.

```jsonc
// portfolio.task.v1
{
  "contract": "portfolio.task.v1",
  "id": "jarvis-2027-01-04-0007",          // idempotency key (see §9)
  "kind": "run-monitoring" | "run-candidate-check" | "request-repair" | "record-approval",
  "inputs": {                                // exactly the inputs the target workflow already declares
    "only": ["sentinel", "pulse", "nova"],   // run-monitoring
    "candidate_ref": "feat/…",               // run-candidate-check (branch must exist; never main for writes)
    "repair": "crawl-basics",                // request-repair: must be an id in REPAIRS
    "approval": { "target": "pr#123", "by": "github-login", "evidence": "url" } // record-approval
  },
  "budget": { "maxUsd": 0, "maxMinutes": 30 },
  "requestedBy": "jarvis",
  "requestedAt": "2027-01-04T09:00:00Z",
  "expiresAt": "2027-01-04T10:00:00Z"
}
```

- Each `kind` maps to **one** existing workflow (`portfolio-agents.yml`, `candidate-pipeline.yml`, `mend.yml`) and to that workflow's declared `workflow_dispatch` inputs. Unknown kinds or inputs are rejected.
- `request-repair` can only name a repair class that exists in `scripts/agents/mend/core.mjs`. ATLAS still decides: verify-only, defer, skip or propose. JARVIS's request is a hint, not an override.
- The response is a typed result (`portfolio.result.v1`): run URL, ECHO entry id, outcome, reasons, cost. It is the same data ECHO records.

## 3. Signed, authenticated requests

- **Transport:** JARVIS never calls a portfolio server. It sends a `repository_dispatch` event (`event_type: jarvis-task`) using a GitHub App installed **only on this repository**, with the single permission `contents: read` plus the dispatch capability (Actions → `workflow_dispatch` on the allowed workflows).
- **Signature:** the task document is signed with an Ed25519 key held by JARVIS. The public key is committed in `agents/jarvis.pub`. A new `jarvis-intake.yml` job verifies the signature, the schema, `expiresAt` and the idempotency key before dispatching anything. An invalid signature means the job does nothing and records the rejection.
- **Rotation:** replace `agents/jarvis.pub` through a reviewed PR; the old key stops working at merge.

## 4. Agent capability registration

`agents/capabilities.json` is generated from the code (not hand-written) and lists, per agent:

```jsonc
{ "agent": "MEND", "version": "git-sha", "triggers": ["workflow_dispatch", "push"],
  "actions": ["detect", "repair:site-url-production-fallback", "repair:external-link-noopener", "repair:crawl-basics"],
  "writes": ["agent/mend-* branches", "issues (label mend)", "agent-data/improvements/history.json"],
  "llm": "none", "maxCostUsd": 0 }
```

JARVIS plans only with capabilities listed there. A CI test fails if the file drifts from `REPAIRS`, the ATLAS catalog or the workflow permissions.

## 5. Execution evidence

Every task ends with an ECHO entry. JARVIS treats a task as done **only** when it can read that entry and the run URL resolves to a completed run. A request that produced no entry is reported as "no evidence", never as success. Screenshots, traces and recordings stay in the run's artifacts; JARVIS links to them and does not copy them.

## 6. Approval requirements

| Action | Approval |
|---|---|
| Read status | none |
| Monitoring or candidate dry run | none (read-only, $0) |
| MEND draft PR | none to *open* a draft; it is still only a proposal |
| Mark a draft PR ready, merge, deploy | **a human in GitHub.** JARVIS can remind, never do. |
| Implement a PRISM recommendation | the existing `prism:approved` label, applied by a person |
| Any paid model call | an explicit, per-period budget approved by the owner (see §7) |

`record-approval` only *records* an approval a person already gave somewhere else (for example a signed message). It cannot replace the GitHub label or review.

## 7. Budget controls

- Default budget is **$0**: no task may cause a paid model call. PRISM refinement stays off unless `ANTHROPIC_API_KEY` exists **and** the task's `budget.maxUsd > 0` **and** the monthly cap in `agents/config.json` has room.
- Actions minutes: each task declares `maxMinutes`, enforced as the job `timeout-minutes`. Intake also enforces at most N JARVIS tasks per day (start with 4).
- ECHO records actual cost per run. Intake refuses new paid work once the month's recorded spend reaches the cap.

## 8. Independent verification

JARVIS's view is never the verifier. Verification stays inside the portfolio:
- MEND's verify job runs on a separate runner with a read-only token.
- The before/after comparison and policy rules in `core.mjs` decide whether a repair is proposed.
- The candidate pipeline and the `/agents` browser tests run in their own workflows.

JARVIS reads the results; it cannot mark a check as passed.

## 9. Duplicate execution prevention

- **Idempotency:** intake keeps the last 500 task ids in `agent-data/jarvis/seen.json`. A repeated id returns the earlier result.
- **Concurrency:** workflows keep their `concurrency` groups (`mend`, `portfolio-agents`), so two requests cannot run the same pipeline at once.
- **Semantic duplicates:** ATLAS already refuses work that an open PR proposes (verify-only) or touches (defer), and skips a repair rejected twice. These rules apply to JARVIS requests unchanged.

## 10. Draft PR workflow

1. JARVIS sends `request-repair` (or monitoring finds the defect).
2. MEND detects, ATLAS decides, the repair is applied on a clean checkout of `main`, and verification runs separately.
3. If every rule holds, MEND pushes `agent/mend-*` and opens a **draft** PR (needs the permission described in `docs/AGENT_AUDIT.md`).
4. JARVIS reports the draft PR to the owner with the ECHO evidence.
5. The owner reviews, marks it ready, and merges. Branch protection on `main` requires that review.

## 11. Rollback strategy

- Repairs land only through PRs, so rollback is `git revert` of the merge commit, which is a normal reviewed PR.
- MEND records `before`/`after` and the exact patch in each run's artifacts, so a revert can be checked against the same detectors.
- If a merged repair causes a regression, monitoring (SENTINEL, PULSE, NOVA) reports it and ATLAS escalates it as P0/P1. JARVIS can **request** the revert PR; a human merges it.
- Production rollback (Vercel "promote previous deployment") stays a human action.

## 12. Emergency stop

- **Stop switch:** the repository variable `AGENTS_HALT=true`. Every agent workflow checks it in its first `if:`, so scheduled, pushed and dispatched runs all skip. JARVIS's intake checks it too.
- **Who can set it:** JARVIS can set it through a narrowly scoped token (`variables: write` on this repository only) as its *one* write capability. Only a human clears it.
- **Hard stop:** disable the workflows in GitHub (Actions → Disable workflow) or uninstall the JARVIS GitHub App. Both act immediately and need no code change.
- **Kill in flight:** `gh run cancel` on the running workflow; MEND's propose step is the only one that writes, and it runs last.

## Rollout order (each step separately approved)

1. Read-only status (§1). No portfolio change needed.
2. Capability file + its drift test (§4).
3. Emergency stop variable checks in every workflow (§12).
4. Signed intake for `run-monitoring` and `run-candidate-check` only (§2, §3, §9).
5. `request-repair` (§10), after MEND's draft-PR permission is approved.
6. Budgets above $0 (§7), only if paid refinement is ever wanted.
