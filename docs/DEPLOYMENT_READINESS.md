# Deployment readiness (v2)

**Status: ready for a private preview; not deployed, not pushed.** Everything is on the local branch
`feat/cinematic-portfolio-v2`. Nothing has been pushed, merged or deployed.

## Before merge

1. Push the branch and open a PR → GitHub Actions runs security checks; Vercel builds a **preview** URL.
2. Review the preview on a real phone and desktop: `/`, `/recruiter`, `/developer`, `/visitor`, `/explorer`,
   `/?careerfair=true`, `/?intro=replay`.
3. Run Lighthouse on the preview (`/recruiter` target 95+). Not measured locally (see QA_REPORT.md).
4. Re-capture the PRISM "Design A" reference after merge, or PRISM reports drift on `/` every week:
   `agents/prism/reference/design-a-1440x900.png` must be regenerated from the new homepage.
5. Decide whether to keep `CONTENT_BRIEF.md` (stale) or update it.

## Environment

No new environment variables. `OPENAI_API_KEY` remains optional (server only); without it Ask Lohith
answers from local search. The GitHub API is called unauthenticated from the server, cached for an hour,
with a static fallback when rate-limited.

## Compatibility

- Career-fair QR (`/?careerfair=true`) → 307 to `/recruiter?careerfair=true` (next.config.js); analytics
  events `qr_landing_view` and `careerfair_mode_view` still fire.
- Old anchors (`/#projects`, `/#ai-team` …) land on `/` with the selector; `/#ai-team` links inside the
  site now point to `/explorer#ai-team`.
- `/event`, `/agent-hq`, `/agents`, `/resources`, `/playground/*`, `/projects/*` are unchanged in URL.

## Rollback

The redesign is one branch; `main` is untouched.

- **Before merge:** close the PR; nothing to undo.
- **After merge (Vercel):** Deployments → previous production deployment → *Promote to Production*
  (instant, no rebuild).
- **In git:** `git revert -m 1 <merge-commit>` on `main` and push; Vercel redeploys the old site.
- Visitors' saved choice (`lk.experience.v1`) is ignored by the old site; no cleanup needed.
