# Autonomy activation checklist

Each step needs the owner. Nothing below has been done.

## A. Before merging PR #24
- [ ] Review the draft PR, especially:
  - `policy.mjs` (limits, protected paths);
  - `verifier.mjs` (required checks);
  - `mend/core.mjs` (the three new repair classes).
- [ ] Every CI check on the PR is green. Results are listed in `docs/AGENT_EXECUTION_EVIDENCE.md`.
- [ ] Merge with a merge commit; production then redeploys.
- [ ] Run `gh workflow run production-verify.yml -f part=all` and `-f part=agents` after the deploy.

## B. Requirements before enabling scheduled MEND repairs (`MEND_SCHEDULE_ENABLED=true`)
1. [ ] PR #24 merged and production verified (A).
2. [ ] **Branch ruleset on `main`** applied (docs/AUTONOMY_SECURITY.md §2). Without it the only guard against a push to main is the agents' own code.
3. [ ] **Draft PR permission decided**: GitHub App (recommended) or the Actions PR setting (docs/AUTONOMY_SECURITY.md §1). Until then MEND can still verify, but publishes the PR text instead of a PR.
4. [ ] One **manual MEND run on main** (`gh workflow run mend.yml`) completed. Expected outcome on the healthy site: `nothing-to-repair`. Check that the ledger entry shows `kind: operational` and that `improvements/tasks.json` exists on agent-data.
5. [ ] The **fixture suite** (`gh workflow run mend-fixtures.yml --ref main`) passes on main: 18 of 18.
6. [ ] **Emergency stop drill**:
   - set `AUTONOMY_EMERGENCY_STOP=true`;
   - run MEND by hand and confirm every task shows `blocked` and nothing is pushed;
   - unset the variable.
7. [ ] Decide what happens to PR #22 and issue #21: superseded by `lib/site.ts`, so closing both is proposed. While #22 is open, ATLAS treats the URL repair as under review: verify-only.
8. [ ] Then set `MEND_SCHEDULE_ENABLED=true`. The first scheduled run is Monday 10:41 UTC (GitHub may start it late).

## C. Optional switches
- [ ] Weekly improvement analysis: set `IMPROVEMENT_SCHEDULE_ENABLED=true` (read-only; artifact only).
- [ ] PRISM reference: approve the production candidate (Phase 4.9 report), then replace `agents/prism/reference/design-a-1440x900.png` through a PR.
- [ ] Pin first-party actions to SHAs and turn on "require SHA pinning".

## Proposed schedule (within free GitHub Actions minutes for a public repository)

| Cadence | Work | Workflow | State |
|---|---|---|---|
| Daily | Site health, links, accessibility basics, performance, agent execution health | `portfolio-agents.yml` (SENTINEL, PULSE, NOVA, SCRIBE…) | **on** |
| Weekly (Mon) | Visual regression and design recommendations | PRISM inside `portfolio-agents.yml` | on |
| Weekly (Mon) | Improvement backlog, GitHub project freshness | `weekly-improvement.yml` | off until `IMPROVEMENT_SCHEDULE_ENABLED=true` |
| Weekly (Mon) | Supported maintenance repairs | `mend.yml` | off until B is complete |
| Monthly | Architecture review, technical debt, maintenance effectiveness (ECHO `summarize`) | not implemented (planned) | — |

## Expected monthly operating cost

| Item | Cost |
|---|---|
| GitHub Actions | $0 (public repository) |
| Model calls by agents | $0 (no API key; budget fixed at 0) |
| PRISM-implement (Claude Code, only on the owner's label) | covered by the owner's Claude subscription token; no per-call billing visible from here |
| Vercel hosting | Hobby plan; not visible from here |
