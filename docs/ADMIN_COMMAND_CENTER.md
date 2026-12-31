# Owner command center (`/admin/agents`)

A private operations page for the maintenance agents. It is part of this Next.js app, but it **does not exist**
(every `/admin` route returns 404) until the five server variables below are set. Nothing on the public site links to it, and `robots.txt` excludes it.

## What it shows and does

| Area | Source |
|---|---|
| Agent health, latest result, last failure, average duration | the same run records as `/agents` (agent-data) |
| Emergency stop, schedules, repair PRs awaiting review | agent-data `control/autonomy.json`, GitHub Actions |
| Pending approvals with before/after diffs | open `agent/*` pull requests (first four diffs inline) |
| Open issues, each with a close action | GitHub Issues |
| Failed workflow runs (30 days), usage, cost | GitHub Actions runs API; Actions is $0 on a public repository |
| Execution history, newest first | ASTRA run records and the ECHO ledger |
| Audit history | agent-data `control/audit.json` (appended on every action) |

The actions are:
- turn the emergency stop on or release it;
- run one monitoring agent (SCOUT, SYNC, SENTINEL, PULSE, NOVA, FORGE or PRISM);
- run MEND once;
- close an issue with a comment.

There is deliberately **no** merge, approve, deploy, branch-protection, variable or secret action. Those stay on GitHub, where the rulesets apply.

## Security model

- **Sign-in:** GitHub, through a dedicated GitHub App created only for this purpose. Its user token can do only what *both* the App and the owner may do (least privilege). The callback checks the OAuth `state` (constant-time comparison), and that the GitHub user's numeric id **and** login match `ADMIN_GITHUB_ID` / `ADMIN_GITHUB_LOGIN`.
- **Session:** an 8-hour cookie (`__Host-`, `HttpOnly`, `Secure`, `SameSite=Lax`), sealed with AES-256-GCM under `ADMIN_SESSION_SECRET`. The browser holds only ciphertext. Any change to it, an expired session or a changed owner in configuration is refused. The GitHub token never reaches client code: the page renders on the server, and the forms post to a route handler.
- **Every action is authorised on the server:**
  - the admin routes are configured;
  - the request comes from the signed-in owner;
  - the `Origin` header is this site;
  - a CSRF token bound to the session is present;
  - the exact confirmation phrase was typed (for example `RELEASE STOP`, `RUN nova`, `CLOSE #29`).

  Actions run as the owner's GitHub account, so GitHub's own history shows them, and each is appended to `control/audit.json`.
- **No MEND credentials:** the MEND App key never leaves the `mend-propose` environment, and this page cannot read it.

Tests:
- `scripts/agents/tests/admin-session.test.mjs`: sealing, tampering, expiry, owner checks, CSRF, origin, confirmation.
- `tests/e2e/admin.spec.ts`: 404 without configuration, no public links, robots.
- `tests/e2e/admin-configured.spec.ts`: a server with test-only settings. It covers:
  - redirect to sign-in;
  - the GitHub authorize URL and state cookie;
  - a missing code, a forged state and a code GitHub refuses;
  - expired, forged, re-keyed and non-owner sessions;
  - a valid session that renders without exposing its token;
  - actions refused without a session, from another origin, without the CSRF token or without the exact phrase.

## Setup (owner, about 10 minutes, $0)

1. GitHub → Settings → Developer settings → GitHub Apps → **New GitHub App**:
   - name: for example `lohith-portfolio-admin`;
   - homepage: `https://lohithkovuri.store`;
   - callback URLs (add both):
     - `https://lohithkovuri.store/admin/callback` (production);
     - `https://lohith-portfolio-git-feat-phase56-ad-322013-lohithk22s-projects.vercel.app/admin/callback` (the protected preview of PR #38, behind Vercel's login);
   - leave **Request user authorization (OAuth) during installation** and **Enable Device Flow** unticked;
   - tick **Expire user authorization tokens**;
   - webhook: off;
   - repository permissions: **Contents: Read and write**, **Actions: Read and write**, **Issues: Read and write**, **Pull requests: Read-only**;
   - where can it be installed: **Only on this account**.
2. Install it on **only** `lohith-portfolio`.
3. Generate a client secret. Add these in Vercel → Project → Settings → Environment Variables, **Production** only (add them to Preview too if you want to try it on a protected preview first):
   - `ADMIN_GITHUB_CLIENT_ID`;
   - `ADMIN_GITHUB_CLIENT_SECRET`;
   - `ADMIN_SESSION_SECRET` (`openssl rand -base64 48`);
   - `ADMIN_GITHUB_LOGIN` = `LOHITHK22`;
   - `ADMIN_GITHUB_ID` = your numeric id (`gh api user --jq .id`).
4. **Verify on the protected preview before merging #38.** In Vercel, add the five variables to **Preview** and limit them to the branch `feat/phase56-admin-command-center`. Then redeploy that branch (push any commit, or use Vercel → Deployments → Redeploy).
5. Open the preview URL above while signed in to Vercel. Then:
   - visit `/admin/agents`: you are sent to GitHub, then back, signed in;
   - check that a private window, or another GitHub account, is refused;
   - check that **Sign out** works;
   - run one harmless action: `RUN scout`.
6. After #38 is merged, add the same variables to **Production**. Use a new `ADMIN_SESSION_SECRET` there; it is fine for preview and production to differ. Redeploy and sign in at `https://lohithkovuri.store/admin/login`.

`main`'s ruleset still blocks any direct write to `main`, even with this App's Contents permission. Only `agent-data` and branches can be written.

## Rollback

Remove `ADMIN_GITHUB_CLIENT_ID` in Vercel and redeploy: every admin route is 404 again. Revoke the App's user authorizations, or delete the App, to invalidate any issued token.
