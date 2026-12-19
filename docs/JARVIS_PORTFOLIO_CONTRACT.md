# JARVIS ↔ portfolio engineering contract (design; not connected)

The portfolio's engineering loop runs on its own, on GitHub Actions. This contract describes how a future
supervisor (JARVIS) could observe and direct it **without** new privileges and without the portfolio
depending on JARVIS.
- Nothing here is wired up.
- The JARVIS repository and services were not touched.
- No cloud resource was started.

The machine-readable parts are generated from the enforcing code and checked by a unit test:
- `agents/contracts/task.v1.schema.json`: JSON Schema of `portfolio.task/v1`. The reference validator is `validateTask()` in `scripts/agents/tasks.mjs`.
- `agents/contracts/capabilities.json`: levels, limits, stages, required verification checks, repair classes and interface status.

## Interfaces

| Need | Interface | Status | Auth |
|---|---|---|---|
| Capability discovery | `agents/contracts/capabilities.json` on `main` | available | none (public) |
| Read-only status | `agent-data/activity.json`, `improvements/history.json`, `improvements/tasks.json` (raw.githubusercontent.com) | available | none (public data branch) |
| Execution evidence | GitHub Actions run artifacts `mend-1-detect` … `mend-6-record`; run URLs in every ledger entry | available | public repository |
| Typed task submission | `repository_dispatch` event `portfolio.task.v1` with a task conforming to the schema | **designed, not implemented** | GitHub App installation token for this repository with **actions: write** only |
| Approval | Human review of the draft PR | available | GitHub account of the owner |
| Independent evaluation | `scripts/agents/verifier.mjs` in a separate job | available | — |
| Budget limits | `maxUsdPerRun: 0` (cannot be raised by configuration) | available | — |
| Emergency cancellation | Variable `AUTONOMY_EMERGENCY_STOP=true`, or `autonomy.emergencyStop` in `agents/config.json`; re-checked before publication | available | owner (repository settings) |
| Duplicate prevention | Task id = detector + hash of its defect instances; open PRs, parked branches, issues and ECHO lessons are checked | available | — |

## Rules for submitted tasks (when implemented)
1. The task must validate against the schema, and `cost` must be 0.
2. It may only name an existing typed repair (`proposedChange.repair`). It cannot supply code, files or verification rules.
3. The portfolio **re-detects** the defect itself before any repair. A task whose evidence cannot be reproduced is recorded as `unverified` and dropped.
4. All policy gates apply unchanged, including limits, cooldown, protected paths and the emergency stop. A supervisor gets no extra level: merge and deploy stay human-only.
5. The result is reported back only through the public ledger and task store. The portfolio never calls JARVIS.

## Versioning
- Additive fields keep `v1`.
- A breaking change becomes `portfolio.task/v2`, with a new schema file next to the old one. The validator accepts exactly the schemas it names.
