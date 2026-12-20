# Autonomy security and permissions

## Current repository configuration (Phase 5.2, 2026-12-20)

| Setting | Value | Consequence |
|---|---|---|
| Branch protection on `main` | **two rulesets** (section A): A requires a PR, the `security` and `Vercel` checks, no force push, no deletion, with no bypass for anyone; B requires one approval, with the admin able to bypass only B, and only through a PR | Nothing, the agents included, can push to `main` or merge without both checks passing. |
| Default workflow token permissions | `read` | Good: each job asks for what it needs. |
| Actions may create or approve PRs | **off** (`can_approve_pull_request_reviews: false`) | `GITHUB_TOKEN` cannot open pull requests. FORGE branches wait as "open PR manually", and MEND's propose stage falls back to publishing the PR text and a compare link. **This blocks automatic draft PRs.** |
| Allowed actions | all; SHA pinning not required | The only third-party action (`anthropics/claude-code-action`) is pinned to commit `bbf0250c…`. Others are first-party `actions/*` at major tags. |
| Merge methods | merge, squash and rebase allowed | Unchanged. |
| Repository secrets | `CLAUDE_CODE_OAUTH_TOKEN` only | No `ANTHROPIC_API_KEY`. The token is used only by `prism-implement.yml`, after the owner adds a label. |
| Variables | `AGENTS_SCHEDULE_ENABLED=true`, `MEND_SCHEDULE_ENABLED=false` | Daily monitoring is on; scheduled repairs are off. `AUTONOMY_EMERGENCY_STOP` and `IMPROVEMENT_SCHEDULE_ENABLED` are unset. |
| Live emergency-stop control | `control/autonomy.json` on `agent-data` = `{"emergencyStop": true}` (commit 664ebc5) | MEND detects and records; it repairs, pushes and opens nothing. Kept on until the GitHub App exists and one demonstration has passed. |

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

## A. Rulesets on `main` (applied 2026-12-20)

Before: no rulesets and no branch protection.

| Ruleset | id | Rules | Bypass |
|---|---|---|---|
| `main: mandatory protection` | 30023458 | `pull_request` (0 approvals), `deletion`, `non_fast_forward`, `required_status_checks`: `security` (GitHub Actions, integration 15368) and `Vercel` (Vercel, integration 8329) | **none**: no admin, no App, no agent |
| `main: human review` | 30023460 | `pull_request`: 1 approval, dismiss stale approvals on push, approval of the most recent push required | Repository admin role, **pull_request mode only** (the owner can merge their own PR without a second reviewer, never push directly) |

Both target `~DEFAULT_BRANCH`. Rules from the two sets add up: every PR needs both checks, whoever merges it.

**Why only these two checks:** they ran on every PR to `main` since the security workflow was added (PRs #17–#25; #19 predates the workflow's first run on PRs). `test` (agent unit tests) and the Agents page checks are path-filtered, and the v2 verification jobs run on dispatch only, so requiring them would block every PR that does not touch their paths.

**The owner cannot be locked out:** no rule needs anyone but the owner. A failing `security` or `Vercel` check is fixed through a new commit; in an emergency the owner can disable either ruleset (Settings → Rules → Rulesets).

**Rollback:** `gh api -X DELETE repos/LOHITHK22/lohith-portfolio/rulesets/30023460` and `…/30023458`, or set enforcement to Disabled. JSON used to create them: `docs/rulesets/main-mandatory.json` and `docs/rulesets/main-review.json`.

## B. Repository-scoped GitHub App "Lohith Portfolio Engineering" (workflow ready; the owner creates and installs it)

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

**Setup steps (you; never paste the key into a chat):**
1. github.com → your avatar → Settings → Developer settings → GitHub Apps → **New GitHub App**.
   - GitHub App name: `Lohith Portfolio Engineering`.
   - Homepage URL: `https://github.com/LOHITHK22/lohith-portfolio`.
   - Webhook: **untick Active** (no URL, no secret).
   - Repository permissions: **Contents: Read and write**, **Pull requests: Read and write**, Metadata: Read-only (automatic). Leave every other repository, organization and account permission at **No access** (Issues stays off: `GITHUB_TOKEN` writes issue comments).
   - Where can this GitHub App be installed: **Only on this account**.
2. Create GitHub App. On its page note the **Client ID** (starts with `Iv`). Under Private keys → **Generate a private key**; a `.pem` file downloads.
3. Left menu → **Install App** → your account → **Only select repositories** → `lohith-portfolio` → Install.
4. Repository → **Settings → Environments → `mend-propose`** (already created; deployment branches: `main` only).
   Do **not** use Settings → Secrets and variables → Actions: a repository secret would be readable by every
   workflow, and this one must be readable by MEND's propose job only.
   - Environment secrets → **Add environment secret**: name `MEND_APP_PRIVATE_KEY`, value = the whole `.pem`
     contents (open it in a text editor, copy everything from `-----BEGIN` to `END … KEY-----`, paste).
   - Environment variables → **Add environment variable**: name `MEND_APP_CLIENT_ID`, value = the Client ID.

   Then delete the downloaded `.pem` file. Costs nothing.

**How the workflow uses it (`mend.yml`, propose job):**
- `environment: mend-propose`: GitHub hands the secret only to jobs of runs from `main` that name this
  environment. A run dispatched from any other branch fails at this job instead of reaching the key.
- Two installation tokens from `actions/create-github-app-token` (pinned `acaece7d`, v3.5.0): `contents: write`
  only, used by the checkout that pushes the repair branch; `pull-requests: write` + `contents: read`, passed only
  to `gh pr create`.
- `GITHUB_TOKEN` in that job is `contents: read`, `issues: write`, `pull-requests: read`: it can comment on the
  task issue, never push or open a PR.
- If the App is configured but a token cannot be minted, the job fails. If the App is not configured, MEND
  refuses publication (`appAuth`, stage `auth`) and ECHO records the run as blocked. Never a fallback.
- Demonstration code (`demo/*`) is built and run only in `detect` and `verify`: no secrets, read-only tokens,
  no persisted credentials. The workflow itself always comes from `main`.
- After a demonstration, the `restore-stop` job (`if: always()`) sets the emergency stop back on, also when the
  run failed or was cancelled. Enforced by `scripts/agents/tests/workflow-permissions.test.mjs`.

**Rollback:** uninstall the App, or suspend it from its installation page. Delete the `MEND_APP_PRIVATE_KEY` environment secret (or the whole `mend-propose` environment). MEND then refuses publication and records the run as blocked.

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
