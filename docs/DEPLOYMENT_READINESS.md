# Deployment readiness (v2)

**Status: not production-ready yet; verified preview stage.** Branch `feat/cinematic-portfolio-v2` is pushed
with draft PR #20. Nothing is merged or deployed to production.

- Vercel builds a **preview** for the branch. Preview URLs answer `302` to the Vercel login page (Vercel
  Authentication), checked for `/`, `/recruiter`, `/api/ask` and `/sitemap.xml`. Production deployments in
  the repo's history come only from `main`.
- No workflow deploys anything. `v2-verification.yml` runs only for this branch (or by hand), with
  `contents: read`, no secrets and the paid assistant mocked in tests and screenshots.

### Blocking before "production-ready"

1. ~~A fully green CI run~~ (latest: run 49698844164, 273 passed, 0 failed, 2 skipped; Lighthouse a11y 100).
2. Mobile LCP above 2.5 s in lab tests on every page (2.6–4.0 s; `/` and `/explorer` worst). Observed
   paint is 0.1–0.4 s; see QA_REPORT.md.
3. A manual screen-reader and real-phone pass.
4. Owner review of the preview and of the PRISM candidate reference.

## Before merge

1. ~~Push the branch and open a PR~~ (done: PR #20, draft).
2. Review the preview on a real phone and desktop: `/`, `/recruiter`, `/developer`, `/visitor`, `/explorer`,
   `/?careerfair=true`, `/?intro=replay`.
3. Lighthouse runs in CI against a production build (QA_REPORT.md): `/recruiter` 95 mobile / 100 desktop.
4. PRISM reference: a candidate captured exactly as PRISM captures (`reducedMotion`, 1440×900, after
   network idle) is in the CI `screenshots` artifact as `prism-reference-candidate-design-a-1440x900.png`.
   After approval, copy it over `agents/prism/reference/design-a-1440x900.png` in the same PR; until then
   PRISM would report drift on `/` weekly.
5. SENTINEL's homepage checks were updated on this branch for the new homepage (they take effect on merge).
6. ~~Decide whether to keep `CONTENT_BRIEF.md`~~ (rewritten from the data files in phase 3).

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
