# QA report (v2)

All results come from GitHub Actions (`.github/workflows/v2-verification.yml`, ubuntu-latest, Google Chrome),
against a production build (`npm run build` + `next start`) inside the runner. Nothing heavy is run locally.
The latest run is linked from PR #20; this file records the history up to the last docs update.

## Test runs

| Run | Commit | Playwright (233 tests: desktop + @mobile) | What failed and why | Fix |
|---|---|---|---|---|
| [49672352486](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49672352486) | 02566bc | 227 passed · 4 failed · 2 skipped | 2× SQL Detective tests still targeted the old homepage (`/#playground`, `/#pipelinemedic`); 2× horizontal overflow at 390 px on the playground pages (4th link added to the shared subpage nav) | tests retargeted to `/explorer` and `/developer#workspace` (same assertions); nav tightened |
| [49675276437](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49675276437) | e8f0ed2 | 232 passed · 1 failed · 2 skipped | Ctrl+K: text typed straight after opening was lost (input focused after a 50 ms delay): **a real bug** | input focused on mount; query reset on close |
| [49678141608](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49678141608) | 63dddb9 | 232 passed · 1 failed · 2 skipped | home link accessible name read "Lohith Kovuri , home" after the label-in-name fix (flex items are joined with a space) | ", home" nested in the name span |

The 2 skipped tests are skipped by the existing suite itself (not by this work). Tests were not weakened:
only URLs that the redesign moved were updated.

Other checks in every run: lint ✅, `tsc` ✅, agent + security unit tests ✅, build ✅, Security checks
workflow ✅, Agent unit tests workflow ✅.

## Lighthouse (run 49678141608, median of 3 runs per page)

| Page | Perf mobile | Perf desktop | A11y | Best practices | SEO | LCP mobile | CLS |
|---|---|---|---|---|---|---|---|
| `/recruiter` | 95 (83/95/95) | 100 | 100 | 96 | 100 | 2.97 s | 0 |
| `/developer` | 95 | 100 | 100 | 96 | 100 | 2.93 s | 0 |
| `/visitor` | 95 (90/95/95) | 100 | 100 | 96 | 100 | 2.97 s | 0 |
| `/` | 88 | 99 | 100 | 96 | 100 | 3.92 s | 0 |
| `/explorer` | 89 | 100 | 97 | 96 | 100 | 3.76 s | 0 |

- Best practices 96 everywhere: one console 404 for `/_vercel/insights/script.js`, which only exists on Vercel.
- `/explorer` 97: low-contrast chip (fixed after this run) and `label-content-name-mismatch` on the shared
  agent constellation buttons (decorative initials "AS" vs. name "Go to ASTRA…"; pre-existing component,
  also on `/event`; not changed).
- Mobile LCP on `/` is the portrait (load time ~3 s under simulated slow 4G); on `/explorer` it is the
  Anton heading (render delay). **Below the 2.5 s target on mobile for `/`, `/explorer`, and slightly
  above it for the others.** Lab data on a shared runner, not field data; INP needs field data.

## Accessibility, keyboard, motion

Covered by tests: skip/Esc/replay of the intro, reduced motion (static composition, no intro), no-JS
rendering, arrow-key portals, Switch experience by keyboard (Esc closes), Ctrl+K, time-dial slider keys,
one `h1` per page, no console errors, no horizontal overflow at 320/390 px. Lighthouse accessibility 100 on
four of five experiences. **Not done:** manual screen-reader pass (NVDA/VoiceOver), real-device testing.
Animation: TBT ≤ 0.1 s and CLS 0 on every page.

## Visual review (CI screenshots, artifact `screenshots`)

390 / 768 / 1440 / 1920 px: intro frames (0.3–4.4 s), selector, hover state, every experience, two
project pages, Switch menu, Ask Lohith, command menu, recovery path, time dial, agent run, reduced motion.

Fixed from review: mobile hero overlap, developer-portal diagram on mobile, focus ring colour, blank visitor
chapter, unsourced contact line, AI Lab teal styling (now `.v2-lab`), scroll-gated AI Lab sections, Ask
Lohith launcher covering content on phones (icon-only below 640 px).

Open: teal fringe on the portrait cut-out edges (asset: needs a cleaner matte); AI Lab inner sections use a
narrower container than the v2 sections around them; the agent-run panel is empty until played; selector
portals at 1440–1920 are tall with the copy at the bottom (by design, but heavy).
