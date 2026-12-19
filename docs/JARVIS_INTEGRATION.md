# Future JARVIS integration

**Status: not connected.** Nothing on the public site talks to JARVIS. The `/explorer` orchestration
traces are hand-written illustrations and say so.

## Principles

1. JARVIS proposes; humans approve; only the normal deployment pipeline publishes.
2. Least privilege: JARVIS gets a fine-grained GitHub token scoped to this repo with `contents:write`
   on `jarvis/*` branches and `pull_requests:write` only. No Vercel token, no production secrets.
3. Credentials stay in JARVIS's own environment or GitHub Actions secrets, never in this app.
4. Every action is recorded (PR body + an append-only log on the `agent-data` branch, like SCRIBE).
5. Public visitors can never trigger maintenance operations.

## Workflow

```
JARVIS detects a verified project update (repo release, new tests, README change)
  → prepares a change on branch jarvis/<date>-<topic> (data/*.ts only)
  → opens a PR with evidence links
  → sentinel-checks.yml: lint, tsc, unit + e2e tests, build
  → Vercel preview deployment
  → human review and merge  → normal production deploy
```

## Interfaces (to implement when JARVIS is ready)

| Capability | Interface | Reuses |
|---|---|---|
| Repository monitoring | read GitHub API (public repos) | `lib/github.ts`, SYNC agent |
| Content synchronisation | PR editing `data/projects.ts`, `data/caseStudies.ts` | `data/achievements.ts` build-time assertions catch drift |
| Project discovery | list repos + README parse → proposal only | SCOUT pattern |
| Test result sync | read latest Actions run per repo | `getLatestCi()` |
| Broken-link detection | already done | SENTINEL `checkCuratedLinks` |
| Resume consistency | compare PDF text to `data/*.ts` | new script; fail on mismatch |
| Performance / accessibility | already done | PULSE |
| Visual regression | already done | PRISM `prism-compare.mjs` |
| Content proposals / PR prep | issue → branch → PR | PRISM implement workflow pattern |
| Deployment recommendation | PR comment only | — |

A JARVIS change must pass the same protected-path rules as PRISM (`.github/`, `agents/`, `package*.json`,
`.env*`, `vercel.json`, `next.config.*` are rejected).
