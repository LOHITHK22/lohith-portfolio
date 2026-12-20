# Autonomy security and permissions

## Current repository configuration (read 2026-12-19, not changed)

| Setting | Value | Consequence |
|---|---|---|
| Branch protection on `main` | **none**; no rulesets | Anyone with write access, and any workflow token with `contents: write`, could push to `main`. The agents refuse to, in code: every push names a new `agent/mend-…` branch, `agent/*` or `agent-data`. That is a code guarantee, not a platform one. |
| Default workflow token permissions | `read` | Good: each job asks for what it needs. |
| Actions may create or approve PRs | **off** (`can_approve_pull_request_reviews: false`) | `GITHUB_TOKEN` cannot open pull requests. FORGE branches wait as "open PR manually", and MEND's propose stage falls back to publishing the PR text and a compare link. **This blocks automatic draft PRs.** |
| Allowed actions | all; SHA pinning not required | The only third-party action (`anthropics/claude-code-action`) is pinned to commit `bbf0250c…`. Others are first-party `actions/*` at major tags. |
| Merge methods | merge, squash and rebase allowed | Unchanged. |
| Repository secrets | `CLAUDE_CODE_OAUTH_TOKEN` only | No `ANTHROPIC_API_KEY`. The token is used only by `prism-implement.yml`, after the owner adds a label. |
| Variables | `AGENTS_SCHEDULE_ENABLED=true`, `MEND_SCHEDULE_ENABLED=false` | Daily monitoring is on; scheduled repairs are off. `AUTONOMY_EMERGENCY_STOP` and `IMPROVEMENT_SCHEDULE_ENABLED` are unset. |
| Live emergency-stop control | `control/autonomy.json` on `agent-data`: **does not exist yet** | MEND treats a missing control as stopped. Until it is created (activation roadmap, gate G4), MEND detects and records but prepares and publishes nothing. |

## How the pipeline separates privileges (mend.yml)

| Job | Runs untrusted code? | Token | Credentials in checkout |
|---|---|---|---|
| detect | no (fetches the live site; records main's SHA) | contents/PR/issues **read** | none (`persist-credentials: false`) |
| task | no | issues **write** | none |
| repair | no (fixed transforms only) | contents read | none |
| verify | **yes**: builds and serves the patched tree (`npm ci`, `next build`, Playwright) | contents read; no secrets referenced | none |
| propose | no (re-checks, then `git commit-tree` and a non-forced push of the verified tree) | contents write (code allows only a new `agent/mend-<repair>-<task>-<execution>` branch), PR write, issues write | yes, this job only |
| record | no | contents write (pushes `agent-data` only) | yes, this job only |

**Why the patched code cannot reach a credential:**
- No secret is referenced in the verify job, and it holds no git credentials. The `mend-fixtures.yml` step "Secrets stay out of reach" asserts this in every scenario.
- The patch cannot touch `package.json`, lockfiles, workflows or env files. The policy's protected paths block those, and the verifier rejects them independently.

**Repair branches and production:**
- Vercel deploys production only from `main`.
- An `agent/mend-*` push creates at most a protected Preview deployment.

## Publication safety (Phase 5.1, `scripts/agents/mend/publish.mjs`)

1. **One base commit.**
   - `detect` reads the SHA of `main` once and passes it on as a job output.
   - `repair`, `verify` and `propose` check out exactly that SHA, never the moving `main`.
2. **Bound evidence.** `verify` records:
   - the commit it ran on;
   - the sha256 of the exact patch;
   - the Git tree it built: base plus patch, read from the working tree into a throwaway index;
   - a digest of the task: id, defect, repair and every evidence instance.
3. **Checked before publication.** Each of these must hold, or nothing is pushed:
   - the remote `main` still equals the base;
   - the proposal checkout is at the base;
   - the patch hash matches;
   - applying the patch to the base produces the verified tree;
   - the task digest matches;
   - a fresh listing of open PRs and branches shows no other repair for the same defect.

   If `main` moved, the reason reads "the verification is stale, fresh verification required". The next run re-detects and re-verifies from the new base; old results are never reused.
4. **No force push.**
   - Branches are `agent/mend-<repair>-<task hash>-<execution id>`, which is unique per repair, task and run.
   - The commit is built with `git commit-tree` from the verified tree, with a fixed identity and dates, so a resumed run recreates the identical commit.
   - If the branch already exists, it is reused only when its tip is this execution's own commit: same tree, the verified base as parent, and a `MEND-Execution` trailer. Otherwise publication stops and the branch is left untouched.
   - A push that loses a race is re-inspected with the same rule.
   - **Not changed in this phase:** the FORGE resources branch (`astra.mjs`) and the label-triggered PRISM-implement workflow still use `--force` on their own branch names. Both are outside MEND.

## Emergency stop: what is read when

| Source | When it is read | Can it stop a job that is already running? |
|---|---|---|
| Repository variable `AUTONOMY_EMERGENCY_STOP` | `${{ vars.… }}` is expanded into the job's environment when the job starts. Reading `process.env` again returns the same value. | **No.** It can stop jobs that start after the change. I did not test whether a job that starts later in the *same* run sees the new value, because that needs a variable change. It is treated as a start-time snapshot only. |
| `agents/config.json` `autonomy.emergencyStop` | from the checkout at job start | No (and changing it needs a commit to `main`). |
| **Live control:** `control/autonomy.json` on `agent-data`, `{"emergencyStop": true\|false, "reason": "…"}` | **fresh at every checkpoint**, over `git fetch` (blobless; no API cache; no token needed for this public repository) | **Yes.** |

**Checkpoints:**
1. before detection;
2. after planning (start of `repair`);
3. start of `verify`;
4. end of `verify`;
5. before the publication checks;
6. before the branch push;
7. before the draft PR.

The first checkpoint that sees a stop writes `stop.json`. Every later stage refuses to continue, and ECHO records the run as `blocked`. An unreadable, missing or malformed control counts as stopped: fail closed.

**Why not read the variable live:**
- `GITHUB_TOKEN` has no permission for repository variables, so the REST endpoint cannot be called from a workflow.
- Reading it live would need a GitHub App with **Variables: read**. That permission is not requested.
- The control file needs nothing beyond what the jobs already have.

**To stop:** on GitHub, switch to branch `agent-data`, open `control/autonomy.json`, edit it, and set `"emergencyStop": true`. A running MEND job stops at its next checkpoint, which is at most one stage away. Setting the variable as well stops new jobs before they start.

**Demonstrated:** see `docs/AGENT_EXECUTION_EVIDENCE.md`. The CI fixtures cover stops before detection, after planning, during verification, before publication, and an unavailable state. The unit tests cover stops before the publication checks, before the branch push and before the draft PR.

## A. Main branch ruleset (prepared; apply only after approval)

**Goals:**
- Pull requests are required.
- Checks must pass.
- No force pushes and no deletion.
- No direct pushes, not even from you.
- Agents get no bypass.
- You can still merge your own PRs: GitHub never lets an author approve their own PR, so a plain 1-approval rule would block you permanently. Instead, the Repository admin role (you) may bypass **only when merging a pull request**, and never by pushing directly.
- An agent PR needs one approval. No agent can give it: authors cannot approve their own PRs, and the "Actions may approve PRs" setting stays off.

**UI:** Settings → Rules → Rulesets → New ruleset → New branch ruleset.

| Field | Value |
|---|---|
| Name | `main protection` |
| Enforcement | Active |
| Bypass list | **Repository admin**, mode **"For pull requests only"**. Nothing else: no apps, no `github-actions`, no deploy keys. |
| Target branches | Include default branch |
| Restrict deletions | on |
| Block force pushes | on |
| Require a pull request before merging | on. Required approvals: **1**. Dismiss stale approvals on new commits: on. Require approval of the most recent reviewable push: on. Allowed merge methods: merge, squash. |
| Require status checks to pass | on. **`security`** (source GitHub Actions) and **`Vercel`** (source Vercel). "Require branches to be up to date": off. |

**Why only these two checks:**
- They are the only ones that run on *every* PR to `main`.
- `security` runs the secret scan, the security tests, a production build and a browser-output check.
- `test` (agent unit tests) and the Agents-page suite are path-filtered. `v2 verification` skips its jobs except for one head branch. A required check that never reports would block every unrelated PR.
- If you want e2e on every PR, first change `v2-verification.yml` to run on all PRs to `main` (about 15 Actions minutes per PR, free on a public repository). Then add its job `Lint, types, unit tests, build, full e2e` to this list.

**Same ruleset as an API call.** You would run this, or approve me running it:

```sh
gh api -X POST repos/LOHITHK22/lohith-portfolio/rulesets --input - <<'JSON'
{
  "name": "main protection",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [ { "actor_type": "RepositoryRole", "actor_id": 5, "bypass_mode": "pull_request" } ],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "pull_request", "parameters": {
        "required_approving_review_count": 1, "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": false, "require_last_push_approval": true,
        "required_review_thread_resolution": false, "allowed_merge_methods": ["merge", "squash"] } },
    { "type": "required_status_checks", "parameters": {
        "strict_required_status_checks_policy": false, "do_not_enforce_on_create": false,
        "required_status_checks": [ { "context": "security", "integration_id": 15368 }, { "context": "Vercel", "integration_id": 8329 } ] } }
  ]
}
JSON
```

The IDs are read from this repository's checks on PR #25:
- `actor_id` 5 is the built-in Repository admin role.
- `15368` is GitHub Actions; the `security` check run comes from it.
- `8329` is Vercel; the `Vercel` commit status comes from it.

**After applying it:**
- No workflow pushes to `main` (checked: the agents push only to `agent-data` and `agent/*`), so nothing breaks.
- To merge your own PR, choose "Merge without waiting for requirements (bypass rules)". It is offered to admins and is logged.
- `docs/AGENTS.md` still suggests the older "Settings → Branches" rule and the Actions PR setting. This section supersedes both.

**Rollback:** Settings → Rules → `main protection` → Delete, or set Enforcement to Disabled.

## B. Repository-scoped GitHub App (prepared; create and install only after approval)

**Why an App, not the Actions setting:**
- Ticking "Allow GitHub Actions to create and approve pull requests" also lets any workflow token *approve* PRs. That would undo the approval rule above.
- PRs opened by `GITHUB_TOKEN` do not trigger other workflows, so agent PRs would get no CI. PRs opened by an App do.

**Minimum permissions, per purpose:**

| Purpose | Permission | Who holds it |
|---|---|---|
| Read repository metadata | Metadata: **read** (mandatory for every App) | App |
| Publish an isolated repair branch | Contents: **read and write** | App token minted with `permission-contents: write` only, in the branch step |
| Create the draft PR | Pull requests: **read and write** | App token minted with `permission-pull-requests: write` plus `permission-contents: read`, in the PR step |
| Record execution evidence (agent-data commits, issue comments) | — | **Not the App:** the existing `GITHUB_TOKEN` (`contents: write` in `record`, `issues: write` in `task`/`propose`) |

**Not granted:**
- Administration.
- **Workflows.** Without it, a Contents token cannot change `.github/workflows/*`.
- Actions, Secrets, Variables, Environments, Deployments.
- Checks, Commit statuses.
- Organization or account permissions.

There is no merge authority beyond what Contents write implies. The ruleset's required approval blocks an App merge into `main`.

**Separating branch writing from PR creation:**
- An installation token can be narrowed below the App's permissions when it is minted.
- So one App serves two short-lived tokens (1 hour, this repository only):
  - **branch step:** cannot open PRs;
  - **PR step:** cannot push.
- Two separate Apps would be stricter still. That only adds value if the two private keys are stored separately, so one App is the practical choice.

**Setup steps (you):**
1. github.com → Settings → Developer settings → GitHub Apps → New GitHub App.
   - Name: `lohith-portfolio-mend`.
   - Homepage URL: the repository URL.
   - Webhook: **untick Active**.
   - Repository permissions: Contents **Read and write**, Pull requests **Read and write**, Metadata **Read-only** (automatic). Everything else: No access.
   - Where can this App be installed: **Only on this account**.
2. Create the App. Note its **App ID**. Generate a **private key** (a `.pem` download).
3. Install App → Only select repositories → `lohith-portfolio`.
4. Repository → Settings → Secrets and variables → Actions:
   - variable `MEND_APP_ID` = the App ID;
   - secret `MEND_APP_PRIVATE_KEY` = the `.pem` contents.

   Then delete the downloaded file.
5. Approve a follow-up PR that changes `mend.yml`'s propose job:
   - split it into a branch step and a PR step;
   - each step uses `actions/create-github-app-token` (pinned to a commit SHA) with the narrowed permissions above;
   - `GH_TOKEN` is used only in the PR step.

   It is prepared after the App exists, because it cannot be tested before.

**Rollback:** uninstall the App, or suspend it from its installation page. Delete `MEND_APP_PRIVATE_KEY`. MEND then falls back to publishing the PR text and a compare link.

## Optional
- A ruleset on `agent/**` that allows creation only by the App and the owner.
- After the first-party actions are pinned too, turn on "Require actions to be pinned to a full-length commit SHA".
- Secret scanning push protection: free for public repositories; see Settings → Code security.

## Secrets and logs
- No agent prints tokens.
- `gh` reads `GH_TOKEN` from the environment.
- The verifier rejects any patch that adds something shaped like a credential: OpenAI/Anthropic `sk-`, GitHub `ghp_`/`github_pat_`, AWS `AKIA`, private keys, Slack, Google API keys.
- `security-checks.yml` scans the diff on every PR to `main`.

## Remaining security limitations
1. `main` is unprotected until the ruleset above is applied. This is the largest gap.
2. First-party actions (`actions/checkout@v4` and others) are pinned to major tags, not SHAs.
3. The verify job runs `npm ci` lifecycle scripts from the locked dependency tree of the base commit, so a compromised dependency already on `main` would run there. That job holds no credentials.
4. Anyone with write access to `agent-data` can clear the live stop. The agents' own writes to that branch never touch `control/`.
5. FORGE's resources branch and PRISM-implement still force-push their own branch names (see Publication safety).
6. `/api/ask` (OpenAI, visitor-triggered) is outside the agents and was not changed. Its spend is capped only by its own rate limits.
