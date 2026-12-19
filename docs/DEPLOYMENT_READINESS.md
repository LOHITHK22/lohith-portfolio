# Deployment readiness (v2)

**Status: release candidate, awaiting owner approval. Not merged, not deployed.**

| | |
|---|---|
| Branch / PR | `feat/cinematic-portfolio-v2`, draft PR #20 |
| Verified commit | `62bc09a` (later commits on the branch change docs and the PRISM candidate file only) |
| CI | [run 49979379837](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49979379837): 280 passed · 0 failed · 0 flaky · 2 skipped; command menu 120/120 cold loads; Lighthouse a11y/SEO 100 (`QA_REPORT.md`) |
| Preview | `lohith-portfolio-6md5gbjdp-lohithk22s-projects.vercel.app` (Vercel Authentication: answers 302 to login for `/`, `/recruiter`, `/video/intro-mobile.webm`) |
| Production | `lohithkovuri.store`, still serving `main`. The PRISM reference is unchanged. |

No workflow deploys anything. `v2-verification.yml` has `contents: read`, no secrets, and the paid assistant
is mocked.

## Remaining blockers

1. **Manual acceptance** (`MANUAL_ACCEPTANCE.md`): iPhone Safari, VoiceOver, a large display, and the owner's
   review of the preview. None of these has been done yet.
2. **PRISM reference approval** (see below).
3. **Accepted exception, not a blocker:** simulated mobile LCP is 2.61–2.76 s against a 2.5 s target. The
   observed LCP is 79–122 ms. The typography stays as is (owner decision, Phase 4.2), pending real-device
   checks.

## PRISM candidate

- File: `agents/prism/reference/candidate/design-a-1440x900.png`. It is a copy of the CI capture from run
  49979379837 (artifact `screenshots`, `prism-reference-candidate-design-a-1440x900.png`), taken the way
  PRISM captures: 1440×900, reduced motion, after network idle.
- It shows the new home: the LOHITH band with the portrait, "Who's visiting today?" and the three portals.
- PRISM does not read this file. The live reference, `agents/prism/reference/design-a-1440x900.png`, is the
  old teal hero and is unchanged.
- **After approval**, in PR #20 before merging:
  ```sh
  git mv -f agents/prism/reference/candidate/design-a-1440x900.png agents/prism/reference/design-a-1440x900.png
  git commit -m "chore(prism): adopt the v2 home as the Design A reference"
  ```
- **If it is not approved before merge,** PRISM will report design drift on `/` every week until the
  reference is replaced. The drift is expected; it is not a regression.

## Merge strategy: squash merge

- The branch has 27 commits. One of them, `79d9767`, does not build on its own: it carries staged
  deletions whose replacements landed in `7f00377`. Every commit from `7f00377` on builds, and the tip is
  verified.
- **Recommendation:** merge PR #20 with GitHub's **Squash and merge**. `main` then gets one commit whose tree
  is exactly the verified tip, so the broken intermediate commit never reaches `main`, `git bisect` on `main`
  never lands on it, and a revert is a single commit.
- **Do not** rebase or force-push the shared branch. The branch keeps its full history for reference; the
  squash leaves it untouched.
- The repository allows squash merges (`allow_squash_merge: true`). Before merging, confirm that the PR's head
  is the SHA whose CI run is green.

## PR #22 (MEND) vs PR #20

- **PR #22** changes one line of `app/layout.tsx`: the production fallback for the site URL.
- **PR #20 already contains the same fix.** `lib/site.ts` exports
  `SITE_URL = NEXT_PUBLIC_SITE_URL || (production ? "https://lohithkovuri.store" : "http://localhost:3000")`.
  Layout, `robots.ts` and `sitemap.ts` all use it.
- The CI test "absolute URLs (og:url, canonical, sitemap, robots) never point at localhost in a production
  build" covers it.
- The two PRs conflict on that one line (checked with `git merge-tree`), so **only one should merge**.

To close #22 as superseded, **only after #20 is merged and the post-deployment checks below pass:**

```sh
gh pr close 22 --delete-branch --comment "Superseded by #20, which ships the same production SITE_URL \
fallback (lib/site.ts) used by layout, robots and sitemap. Verified on production after the #20 deploy: \
og:url and canonical point at https://lohithkovuri.store."
gh issue close 21 --comment "Fixed by #20 (verified on production)."
```

If #20 is delayed and the localhost previews must be fixed first, merge #22 alone. Then resolve the #20
conflict by keeping #20's `const siteUrl = SITE_URL;`.

## Production readiness checks

Branch behaviour is verified in CI against a production build (`next start`). "Production today" is
`lohithkovuri.store` (`main`), checked with single HTTP requests on 2026-12-17.

| Area | On the branch | Production today | After merge |
|---|---|---|---|
| Canonical URLs | per page via `alternates.canonical`, resolved against `metadataBase = SITE_URL`; CI asserts not localhost | point at localhost (#21) | `https://lohithkovuri.store/...` |
| Open Graph | `og:url` = `SITE_URL`; `og:image` from `app/opengraph-image.tsx`, absolute via `metadataBase` | `og:url` and `og:image` point at localhost | absolute on the real domain |
| Sitemap | `app/sitemap.ts`: 5 experiences, 6 project pages, playground, agent pages, `/resources`, `/event` | **404** | 200 |
| robots.txt | allow `/`, disallow `/api/`, sitemap link | **404** | 200 |
| Resume | `/Lohith_Kovuri_Resume.pdf` identical to `main`; CI checks the link and the 200 | 200, `application/pdf` | unchanged |
| Existing QR codes | `/event/qr-event.svg`, `qr-event-print.png` and `/event` identical to `main`. Career-fair QR `/?careerfair=true` now redirects (307) to `/recruiter?careerfair=true` (CI-tested, analytics events kept) | `/event` 200; `/?careerfair=true` 200 (old home) | QR targets keep working |
| Existing routes | `/`, `/recruiter`, `/event`, `/agent-hq`, `/agents`, `/resources`, `/playground/*` and 4 public `/projects/*` keep their URLs | all 200 | 200 |
| New routes | `/developer`, `/visitor`, `/explorer`, `/projects/jarvis`, `/projects/autotube-ai` | 404 (not on `main`) | 200 |
| Error handling | unknown project ids call `notFound()` and get a 404; other unknown paths get the default Next.js 404 (no custom page); `/api/ask` has body-size and rate limits | `/projects/does-not-exist` 404 | same |
| Environment variables | see below; none is required | n/a | no change needed |
| Video delivery | four static files in `public/video` (436 KB–1.1 MB). The source is set only when the intro plays; MP4 for Safari, WebM elsewhere | n/a | Vercel's static CDN; range requests confirmed on production for another static file (206, `Accept-Ranges: bytes`). Verify on the video after deploy. |
| Rollback | see below | | |

### Environment variables

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | no | Optional. If set, it must be exactly `https://lohithkovuri.store`, with no trailing slash. If unset, production builds use that value. Vercel *preview* builds are production builds, so previews also print the real domain in metadata; they stay private. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | no | Server-only. Without a key, Ask Lohith answers from labelled local search. Don't add one: that would turn on paid calls. |
| `AGENT_DATA_URL` | no | Defaults to the repo's `agent-data` branch on raw.githubusercontent.com. |

No new variables are needed for this release. The values currently set in Vercel were not checked from here;
the owner should confirm in Vercel → Settings → Environment Variables that `NEXT_PUBLIC_SITE_URL` is unset or
correct.

## Post-deployment verification (after the owner merges)

Run these against `https://lohithkovuri.store` within 15 minutes of the production deployment going live.

1. **Deployment.**
   - Vercel shows the production deployment for the squash commit as *Ready*.
   - Note the previous production deployment's ID for rollback.
2. **Routes:**
   ```sh
   for p in / /recruiter /developer /visitor /explorer /event /agent-hq /agents /resources \
     /playground/incident-commander /playground/sql-detective /projects/pipelinemedic-ai /projects/rag-sentinel \
     /projects/aws-streaming-platform /projects/retailbench /projects/jarvis /projects/autotube-ai \
     /Lohith_Kovuri_Resume.pdf /event/qr-event.svg /event/lohith-kovuri.vcf /robots.txt /sitemap.xml; do
     printf "%-40s %s\n" "$p" "$(curl -s -o /dev/null -w '%{http_code}' https://lohithkovuri.store$p)"; done
   ```
   Expect every path to return 200.
3. **Redirects and 404s.**
   - `curl -sI "https://lohithkovuri.store/?careerfair=true"` should return 307 with `location: /recruiter?careerfair=true`.
   - `/projects/does-not-exist` should return 404.
4. **Metadata:**
   ```sh
   curl -s https://lohithkovuri.store/recruiter | grep -oE '(og:url|og:image|canonical)[^>]*'; curl -s https://lohithkovuri.store/robots.txt
   ```
   Every URL should start with `https://lohithkovuri.store`, and none should contain `localhost`.
5. **Video.**
   - Request `curl -sI -H "Range: bytes=0-1" https://lohithkovuri.store/video/intro-mobile.mp4`; expect 206, `video/mp4` and `Accept-Ranges: bytes`. Repeat for the `.webm` (`video/webm`).
6. **Scan both QR codes with a phone.** The event QR should open `/event?source=ai-event`, and a printed
   career-fair QR (`/?careerfair=true`) should open `/recruiter?careerfair=true`.
7. **Manual spot check.**
   - On a phone and on a desktop, follow `MANUAL_ACCEPTANCE.md` §A (first visit), §I (resume) and §J (contact).
   - Open a private window to see the first-visit intro.
8. **Agents.**
   - Run SENTINEL by hand once (Actions, then workflow_dispatch). Its homepage checks were updated on this branch.
   - Expect PRISM to report drift unless the candidate reference was adopted.
9. **Then:** close #22 and #21 as described above.

## Rollback

- **Before merge:** nothing to undo; leave the PR closed or in draft.
- **Fastest after merge (no rebuild):** in Vercel, open Deployments, choose the previous production deployment,
  then *Promote to Production*. This is instant.
- **In git:**
  1. Run `git revert <squash-commit>` on `main` and push it (one commit, because of the squash). Vercel then
     redeploys the old site.
  2. Reopen #22 if the site-URL fix is still wanted.
- Domain and DNS stay untouched in every case.
- Visitors' saved choice (`lk.experience.v1`) is ignored by the old site; there is nothing to clean up.
- **Trigger a rollback if:**
  - any existing route or QR target stops returning 200;
  - the resume link breaks;
  - the home page shows a blank or broken intro on iPhone Safari;
  - metadata points at the wrong domain.
