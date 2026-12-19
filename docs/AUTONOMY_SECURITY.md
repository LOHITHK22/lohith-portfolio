# Autonomy security and permissions

## Current repository configuration (read 2026-12-19, not changed)

| Setting | Value | Consequence |
|---|---|---|
| Branch protection on `main` | **none** (API: "Branch not protected"); no rulesets | Anyone with write access, and any workflow token with `contents: write`, could push to `main`. The agents refuse to, in code: every push names `agent/*` or `agent-data` explicitly. That is a code guarantee, not a platform one. |
| Default workflow token permissions | `read` | Good: each job asks for what it needs. |
| Actions may create or approve PRs | **off** (`can_approve_pull_request_reviews: false`) | `GITHUB_TOKEN` cannot open pull requests. FORGE branches wait as "open PR manually", and MEND's propose stage falls back to publishing the PR text and a compare link. **This blocks automatic draft PRs.** |
| Allowed actions | all; SHA pinning not required | The only third-party action (`anthropics/claude-code-action`) is now pinned to commit `bbf0250c…`. Others are first-party `actions/*` at major tags. |
| Repository secrets | `CLAUDE_CODE_OAUTH_TOKEN` only | No `ANTHROPIC_API_KEY`, so PRISM's model refinement cannot run. The token is used only by `prism-implement.yml`, after the owner adds a label. |
| Variables | `AGENTS_SCHEDULE_ENABLED=true`, `MEND_SCHEDULE_ENABLED=false` | Daily monitoring is on; scheduled repairs are off. `AUTONOMY_EMERGENCY_STOP` and `IMPROVEMENT_SCHEDULE_ENABLED` are unset: the emergency stop is not engaged, and the weekly analysis is off. |

## How the pipeline separates privileges (mend.yml)

| Job | Runs untrusted code? | Token | Credentials in checkout |
|---|---|---|---|
| detect | no (fetches the live site) | contents/PR/issues **read** | none (`persist-credentials: false`) |
| task | no | issues **write** | none |
| repair | no (fixed transforms only) | contents read | none |
| verify | **yes**: builds and serves the patched tree (`npm ci`, `next build`) | contents read; no secrets referenced | none |
| propose | no (git apply / commit / push of the verified patch) | contents write (code refuses any branch but `agent/*`), PR write, issues write | yes, this job only |
| record | no | contents write (pushes `agent-data` only) | yes, this job only |

**Why the patched code cannot reach a credential:**
- No secret is referenced in the verify job, and it holds no git credentials. The `mend-fixtures.yml` step "Secrets stay out of reach" asserts this in CI.
- The patch cannot touch `package.json`, lockfiles, workflows or env files. The policy's protected paths block those, and the verifier rejects them independently.

**Repair branches and production:**
- Vercel deploys production only from `main`.
- An `agent/mend-*` push creates at most a protected Preview deployment.

## Least-privilege target configuration (needs the owner; not applied)

### 1. Allow draft PRs from the pipeline: two options

**Option A (smallest change):** Settings → Actions → General → Workflow permissions → tick **"Allow GitHub Actions to create and approve pull requests"**.
- Simple.
- But every workflow with `pull-requests: write` could then also *approve* PRs.
- Pair it with branch protection that requires an approving review from a code owner. A bot approval does not satisfy CODEOWNERS.

**Option B (recommended): a repository-scoped GitHub App** used only by the propose job.
1. Create a GitHub App, e.g. "portfolio-mend", owned by the account, *not* public:
   - Webhook: off.
   - Repository permissions:
     - **Metadata: read** (mandatory);
     - **Contents: read and write** (push `agent/mend-*` only);
     - **Pull requests: read and write**;
     - **Issues: read and write** (only if the App should also file MEND issues; otherwise leave them to `GITHUB_TOKEN`).
   - No administration, workflows, secrets, actions or organisation permissions.
2. Install it on **only** `LOHITHK22/lohith-portfolio`.
3. Store the App ID as the variable `MEND_APP_ID` and the private key as the secret `MEND_APP_PRIVATE_KEY` (the owner does this).
4. In `mend.yml`'s propose job only, mint a short-lived installation token (1 hour) with `actions/create-github-app-token`. Pin that action to a SHA, and limit the token to `repositories: lohith-portfolio` with `permission-contents: write` and `permission-pull-requests: write`. Pass it as `GH_TOKEN` and to the push remote. Masking keeps it out of logs.
5. Keep `GITHUB_TOKEN` read-only everywhere else.

### 2. Protect main (recommended before enabling MEND scheduling)
Create a branch ruleset for `main`. Settings → Rules → New branch ruleset, target `main`:
- Restrict deletions.
- Block force pushes.
- **Require a pull request before merging**, with 1 approval. Dismiss stale approvals. Require approval of the most recent push.
- **Require status checks to pass:**
  - `Agent unit tests`;
  - `Security checks`;
  - the v2 verification e2e job;
  - `Agents page`, for changes there.
- Bypass list: the repository owner only. **Do not** add the GitHub App or `github-actions`.

With this in place, no token the agents hold can change production, even if the code guard were wrong.

### 3. Optional
- A ruleset on `agent/**` that allows creation only by the App and the owner.
- Turn on "Require actions to be pinned to a full-length commit SHA" after the first-party actions are pinned too.
- Enable secret scanning push protection. It is free for public repositories; check Settings → Code security.

## Secrets and logs
- No agent prints tokens.
- `gh` reads `GH_TOKEN` from the environment.
- The verifier rejects any patch that adds something shaped like a credential (OpenAI/Anthropic `sk-`, GitHub `ghp_`/`github_pat_`, AWS `AKIA`, private keys, Slack, Google API keys).
- `security-checks.yml` scans the repository on PRs to main.

## Remaining security limitations
1. `main` is unprotected until the owner applies the ruleset above. This is the largest gap.
2. First-party actions (`actions/checkout@v4` and others) are pinned to major tags, not SHAs.
3. The verify job runs the patched tree's build with `npm ci` lifecycle scripts from the locked dependency tree of `main`. A compromised dependency already on `main` would run there. It holds no credentials.
4. `/api/ask` (OpenAI, visitor-triggered) is outside the agents and was not changed. Its spend is capped by its own rate limits only.
