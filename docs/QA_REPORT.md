# QA report (v2), 2026-12-15

Actual results from the local machine, against a production build (`npm run build` + `next start -p 3100`).

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ pass, 0 errors |
| `next lint` | ✅ no warnings or errors |
| `npm run build` | ✅ 24 static pages; `/` static (108 kB first load), `/recruiter` 107 kB, `/visitor` 110 kB, `/developer` 152 kB, `/explorer` 166 kB |
| Agent + security unit tests (`node --test`, as CI) | ✅ 60/60 |
| New `tests/e2e/v2-experiences.spec.ts` (desktop-chrome) | ✅ 19/19 (2 test-side fixes on the 2nd run; 11 failures on the 1st run were a stale server on port 3100 plus a sentence-splitting bug in `lib/knowledge.ts`, fixed) |
| Full Playwright suite (233 tests, desktop + mobile) | ⚠️ **not completed**: stopped by the system at test 61/233 because the machine ran low on memory. No failures had been reported up to that point. Must be re-run (CI or a machine with free memory) |
| Lighthouse / Core Web Vitals | ❌ not measured; needs a deployed preview |
| Screen-reader pass (NVDA/VoiceOver) | ❌ not done; keyboard paths are covered by tests |

## Covered by the v2 spec

Intro plays, auto-ends and focuses the selector; Skip button and Esc; replay; reduced motion → static;
returning visitor → no intro; direct links and in-site home link never show it; no-JS shows all content;
portal routes; remember + opt-out; arrow-key navigation; career-fair redirect; one `h1` and no console
errors on all experience and project pages; resume/vCard return 200; email and LinkedIn links; verified
metrics shown and 250,000 absent; Switch experience by mouse and keyboard (Esc closes); Ctrl+K navigation;
developer recovery path and unverified JARVIS view; time dial keyboard; orchestration trace; Ask Lohith local
fallback (the model endpoint is mocked; no paid calls); knowledge answers vs refusals; no horizontal
overflow at 320 and 390 px.

## Visual review (screenshots in `docs/screenshots/v2/`)

Fixed after review: mobile hero name overlapping the portrait; developer-portal diagram overlapping text
on mobile; teal focus ring on the programmatically focused heading (global focus ring now orange);
scroll-reveal that left visitor chapter 4 blank in full-page captures (removed); an unsourced
"I reply fastest by email" line (removed).

Open: legacy sections in `/explorer` keep teal styling and stay hidden until scrolled into view; a light
teal rim on the portrait edges in the intro. **The screenshots predate these fixes** and were not
re-captured (memory).
