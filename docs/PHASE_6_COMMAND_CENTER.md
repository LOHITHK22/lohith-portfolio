# Phase 6.0 proposal: private AI Operations Command Center

**Architecture only. Nothing here is implemented, and JARVIS is not connected.** The public `/agents` dashboard
stays read-only and public. Every privileged control lives in a separate application that only the owner can
reach.

## Goals

An owner-only console at `admin.lohithkovuri.store` that gives one place, on a phone first, to:

- see every agent and every execution;
- start runs by hand;
- approve or reject repair PRs after reading the diff;
- work the emergency stop;
- watch cost;
- get notified.

Later, it is the one point where JARVIS can *ask* for things.

**Non-goals for 6.0:** automatic merges, automatic deploys, any new paid API, and any change to the public site's
privileges.

## Separation from the public site

| | Public site (`lohithkovuri.store`) | Command Center (`admin.lohithkovuri.store`) |
|---|---|---|
| Deployment | the existing Vercel project | a **separate** Vercel project and repository directory (`admin/`), with its own environment variables |
| Code | no privileged code, no tokens; reads public JSON and GitHub's public API | server-only privileged handlers; no privileged code is ever bundled for the browser |
| Cookies | none for authentication | host-only, `__Host-` prefixed, `Secure`, `HttpOnly`, `SameSite=Strict`, never shared with the apex domain |
| Indexing | indexed | `noindex`; robots disallow; not linked from the public site |

## Authentication: owner only

1. **Sign-in:** GitHub OAuth through Auth.js, accepted only when the GitHub numeric user id equals the owner's
   (an allowlist of exactly one, checked on the server at every request, not only at sign-in).
2. **Second factor:** a WebAuthn passkey registered by the owner (phone biometrics). Sign-in fails without it.
3. **Sessions:** 12 hours at most; refreshing them needs the passkey again; signing out on one device signs out
   everywhere (server-side session list).
4. **Step-up for privileged actions:** releasing the stop, approving a PR or starting a run asks for the passkey
   again if the last check is older than 5 minutes. A confirmation names the action and its target, for example
   "Release the emergency stop for MEND?".
5. **Abuse controls:** per-IP and per-session rate limits, a lockout after repeated failures, and an alert to the
   owner on any failed sign-in.

## Authorization: act as the owner, not as a bot

Approvals and merges must stay *human* for the rulesets to mean anything. So the Command Center uses the
**owner's own GitHub user token** (OAuth user-to-server, minimum scopes), held encrypted on the server only for
the length of the session. A review it submits is the owner's review, and the rulesets apply unchanged. It holds
no long-lived credentials and never gets the MEND App key.

| Action | GitHub call (as the owner) | Guard |
|---|---|---|
| Start monitoring or MEND | `workflow_dispatch` on `portfolio-agents.yml` / `mend.yml` (`main` only) | step-up; refused while a run of the same group is active |
| Approve a repair PR | submit an `APPROVE` review; the merge stays a separate, explicit tap | step-up; diff must have been opened; PR must be a draft from `agent/mend-*` into `main` with all checks green |
| Reject a repair PR | close it with a reason (ECHO counts it as a human rejection) | confirmation |
| Emergency stop on | write `control/autonomy.json` on `agent-data` | no step-up: stopping must always be one tap |
| Emergency stop off | the same file, with a reason | step-up and confirmation naming the agent |

Every privileged action is appended to an audit log (`control/audit.jsonl` on `agent-data`, committed as the
owner): who, what, target, when, request id and result. The log is shown in the console.

## Screens (mobile first, then desktop)

1. **Overview:** stop state with a one-tap stop; the last and next monitoring and maintenance runs; open repair
   PRs; safety suspensions; spending this month.
2. **Agents:** each agent's status, last success and failure, and a **Run now** button (step-up).
3. **Execution timeline:** every run (monitoring, MEND, demonstrations and tests as separate filters), with the
   stages, checkpoints, evidence and a link to the Actions run.
4. **Repair queue:** each draft repair PR with its evidence summary, a diff viewer (split or unified, syntax
   highlighted, for the patch from the GitHub API), verification checks, and approve or reject.
5. **Analytics:** findings per week, repairs attempted, verified, accepted and rejected, false-positive rate,
   time to review, and run durations, all counted from the ECHO ledger.
6. **Cost:** model spending (MEND $0, PRISM's actual cost), Actions minutes (from GitHub's billing API) and
   Vercel usage, each against a budget that alerts at 0 for model spending.
7. **Notifications:** what notifies, and how.

## Notifications

- **Triggers:** a safety suspension, a new repair PR, a failed scheduled run, a cost above $0, a sign-in from a
  new device.
- **Channels:** GitHub's own email first (safety issues and failed runs already create it). Web push (VAPID)
  from the installed console comes second. No third-party messaging service in 6.0.

## Data

No new database in 6.0. The console reads `agent-data` (ledger, tasks, control, activity) and the GitHub API, on
the server, with short caching. Sessions and passkey credentials need durable storage; a small encrypted
key-value store (Vercel KV or Upstash free tier) is enough. Choosing it is a decision for the owner.

## Future JARVIS integration contract (not connected in 6.0)

This builds on `docs/JARVIS_PORTFOLIO_CONTRACT.md`. The fixed rule is that **JARVIS can request; only the owner
approves.**

- **Read:** an authenticated, read-only status endpoint (`GET /api/jarvis/status`) returns the overview data.
  The token is scoped to reading, can be revoked, and expires.
- **Request:** JARVIS submits a task in the existing `portfolio.task/v1` shape
  (`agents/contracts/task.v1.schema.json`). It lands in the console's queue as a *request*, never as an action.
- **Not allowed:** JARVIS cannot release the stop, approve, merge, deploy, dispatch privileged runs or change
  limits. Every one of those stays a passkey-confirmed tap by the owner.
- **Audit:** every JARVIS call goes in the same audit log, marked as from JARVIS.

## Security checklist for implementation

- Strict CSP (no inline script, no third-party origins), `frame-ancestors 'none'` and HSTS.
- CSRF: `SameSite=Strict` plus an Origin check on every mutating request, and an idempotency key per action.
- Validate every input on the server; never pass user text into shell commands or Git refs unvalidated.
- Secrets only in the Command Center project's server environment; secret scanning stays on.
- A threat model is reviewed before 6.0 ships (stolen session, stolen phone, malicious PR content shown in the
  diff viewer, which must render as text only, and a compromised JARVIS token).

## Delivery plan (each step a reviewed PR)

| Step | Contents | Privileges |
|---|---|---|
| 6.0a | separate project, owner sign-in with a passkey, read-only overview, timeline and repair queue with diffs | none (read) |
| 6.0b | emergency stop on and off, run dispatch, approve and reject, audit log | owner token, step-up |
| 6.0c | notifications (web push), cost page | read |
| 6.0d | the JARVIS read-only status endpoint, behind a revocable token | read |
| later | JARVIS task requests into the queue | request only |
