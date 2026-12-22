# Case study: MEND repairs a published-URL defect end to end

**This was a controlled demonstration.** MEND ran once, on 2026-12-21, against an isolated test branch
(`demo/mend-site-url`) that contained one known, harmless defect. The repair logic is deterministic: a typed
repair written in code, with no language model and no paid API. Nothing reached production. The draft PR it
opened (#31) targets the test branch and will never be merged.

| | |
|---|---|
| Run | [Actions run 50925613573](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/50925613573) (workflow_dispatch on `main`, `demo_branch=demo/mend-site-url`) |
| Draft PR | [#31](https://github.com/LOHITHK22/lohith-portfolio/pull/31), opened by `lohith-portfolio-engineering[bot]`, base `demo/mend-site-url`, kept open for review |
| Tested commit | `demo/mend-site-url` at `5d1b3c491322ead46e95552b14af4bd7e577e175` |
| Repair commit | `2b44f5f` on `agent/mend-site-url-production-fallback-1c59850f1f-gh-50925613573-1` |
| ECHO record | `gh-50925613573-1`, kind `demonstration`, outcome `proposed` |
| Wall-clock duration | 241 s (detect 52 s, task 9 s, repair 9 s, verify 76 s, propose 19 s, record 14 s, restore-stop 4 s) |
| Actual cost | $0. 8 GitHub-hosted job-minutes, free on a public repository; no model calls |

## 1. The original defect

`lib/site.ts` decides which origin the site writes into its published metadata (canonical links, `og:url`,
`og:image`, JSON-LD). The test branch reverts it to an older version:

```ts
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
```

That is a real bug this site once had in production. When `NEXT_PUBLIC_SITE_URL` was not set on Vercel, every
page told search engines and link previews that it lived at `http://localhost:3000`. Nothing looks broken in a
browser, so people don't notice it, but crawlers and link previews do.

## 2. Detection

The detect job cloned the test branch, built it **without** `NEXT_PUBLIC_SITE_URL` (the same condition as the
original incident), served it inside the job on port 3300 and ran every MEND detector against it while expecting
the published origin `https://lohithkovuri.store`. The `absolute-url-host` detector found **19 instances on 4
pages** (`/`, `/recruiter`, `/event`, `/projects/pipelinemedic-ai`): `og:url`, `og:image`, canonical, JSON-LD
`url` and `image`. Each finding records its page, where on the page, and the value it saw.

## 3. Root cause

All 19 instances have a single source: the fallback in `SITE_URL`. A production build that does not set the
variable falls back to the development origin. The finding's evidence (one origin, every metadata field) is what
lets the typed repair target that one line instead of patching 19 places.

## 4. Task prioritisation

ATLAS turned the findings into one task: `absolute-url-host`, severity high, 19 instances on 4 pages, so priority
P1 (score 83) and owner MEND. There was no open PR, parked branch or rejected attempt for it, and its repair
`site-url-production-fallback` is one of the six supported repair categories. Decision: **propose**. All seven
emergency-stop checkpoints read the live stop as released (the owner had released it for this one run).

## 5. Generated repair

The repair job checked out exactly the planned base commit and applied the typed repair. It produced 1 file and
1 changed line:

```diff
-  process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
+  process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://lohithkovuri.store" : "http://localhost:3000");
```

This is the same fix that is on `main`. The repair can only touch the files its definition allows
(`lib/site.ts`, `app/**`), and never a protected path.

## 6. Independent verification

The verification ran in a separate job with a read-only token. It applied the patch to a clean checkout of
`demo/mend-site-url` at `5d1b3c4` and built it without `NEXT_PUBLIC_SITE_URL`. All 8 required checks passed:
lint, type check, agent unit tests, security scan, production build, browser smoke test (4 pages at phone and
desktop width), the repository's own browser regression tests for this area, and serving the build to re-run
every detector.

Before and after: **19 resolved, 0 remaining, 0 new.** The independent verifier, which has its own rules and is
a separate module from the repair, confirmed the result. It checked that the verified commit was the planned
base, that the patch was the one built, and that it stayed within its files and line limits.

## 7. GitHub App publication

The propose job is the only job that can read the GitHub App's private key, through the `mend-propose`
environment, which only accepts runs from `main`. It minted two short-lived installation tokens: one could only
push the repair branch (contents: write), the other could only open the draft PR (pull requests: write). Before
pushing, it checked again that the base, the patch hash, the Git tree and the task digest all still matched what
was verified. It pushed a new, unique branch without force and opened draft PR #31 into `demo/mend-site-url`.
`GITHUB_TOKEN` stayed read-only, and there is no fallback to it.

## 8. Emergency-stop restoration

The owner released the stop (`control/autonomy.json` on `agent-data`, commit `4ff5fbb`) for this one run. The
workflow's `restore-stop` job, which runs whatever happens (success, failure or cancellation), set it back on
4 s after the record job. The stop was then checked independently through the GitHub API and through MEND's own
stop reader: `emergencyStop: true`.

## 9. Limitations

- It was one controlled run against a defect that was known in advance. It shows the pipeline works end to end.
  It does not show how often MEND finds real defects in production, or how many false positives it produces.
- The repair is deterministic and narrow: six typed repairs for six defect types. Anything else is escalated to
  a human. MEND writes no free-form code.
- The PR text originally said the patch was verified on "a clean checkout of `main`". It was the demo branch.
  The template is fixed in Phase 5.5, and the sentence in PR #31 was corrected and marked as a correction.
- The video in the evidence package is a walkthrough recorded after the run, not a live screen capture. The run
  itself is evidenced by its logs and artifacts.
- The test branch has no branch protection. The App could technically write to it, but production (`main`) is
  covered by both rulesets.

## Evidence (kept, never deleted)

The owner's machine holds the evidence package (`intro-v3-review/phase53/package/` and
`mend-demonstration-2026-12-21.zip`): the Actions log, every stage's artifacts, the generated patch, the draft PR
and its diff, the verification results, the before-and-after findings, the ECHO record, six screenshots and the
walkthrough video. The run's own artifacts stay on GitHub for its retention period.

## Demonstrations never count as production work (verified in Phase 5.5)

- **Duplicate detection:** production runs ignore PRs whose base is not `main`, and branches that a
  demonstration pushed (taken from the ECHO ledger). Without this, PR #31 would have turned a real production
  `absolute-url-host` finding into "verify-only, no PR", and its branch would have deferred the task
  (`scopeWork`, tested in `scripts/agents/tests/pilot.test.mjs` with PR #31's real branch name).
- **Limits:** the daily proposal count, the open repair PR count, cooldowns and repeated-failure counting each
  look only at runs of the same kind (production or demonstration).
- **Statistics:** the `/agents` production metrics and the task list leave out demonstration runs and
  demonstration-only tasks. New demonstrations write their tasks to `improvements/tasks-demonstration.json`, not
  the production task store.

## Cleanup instructions (only when the owner decides; nothing here has been run)

1. Read the PR and the evidence. Keep the evidence package. Deleting the branches does not delete the run, its
   logs or its artifacts.
2. Close PR #31 **without merging**: `gh pr close 31 --comment "Demonstration reviewed; closed without merging."`
3. Delete the repair branch:
   `git push origin --delete agent/mend-site-url-production-fallback-1c59850f1f-gh-50925613573-1`
4. Delete the test branch, which carries the deliberate defect:
   `git push origin --delete demo/mend-site-url`
5. Keep the ECHO ledger entry. It is history, and the dashboard lists it under Demonstrations.

Never merge PR #31 or `demo/mend-site-url` into anything.
