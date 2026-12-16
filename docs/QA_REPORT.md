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
| [49680823256](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49680823256) | 042b27f | 232 passed · 1 failed · 2 skipped | same test: an absolutely positioned hidden span is also joined with a space | exact `aria-label`, visible text `aria-hidden` |
| [49683356351](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49683356351) | c32e72c | **233 passed · 0 failed · 2 skipped** (235 total: 233 existing + 2 added for experience-aware answers) | — | — |

The 2 skipped tests are touch-only Agent HQ checks (`agent-hq-intro.spec.ts` "@mobile phone: controls…", `agent-hq.spec.ts` "seven-agent roster… @mobile") that the existing suite skips on the desktop project; not skipped by this work. Tests were not weakened:
only URLs that the redesign moved were updated.

Other checks in every run: lint ✅, `tsc` ✅, agent + security unit tests ✅, build ✅, Security checks
workflow ✅, Agent unit tests workflow ✅.

## Lighthouse (run 49683356351, median of 3 runs per page)

| Page | Perf mobile (runs) | Perf desktop | A11y | Best practices | SEO | LCP mobile | LCP desktop | CLS |
|---|---|---|---|---|---|---|---|---|
| `/recruiter` | 94 (71/94/95) | 100 | 100 | 96 | 100 | 2.96 s | 0.65 s | 0 |
| `/developer` | 95 (94/95/95) | 100 | 100 | 96 | 100 | 2.93 s | 0.65 s | 0 |
| `/visitor` | 95 (90/95/95) | 100 | 100 | 96 | 100 | 2.97 s | 0.79 s | 0 |
| `/` | 89 (88/89/89) | 99 | 100 | 96 | 100 | 3.84 s | 0.85 s | 0 |
| `/explorer` | 89 (89/89/89) | 100 | 100 | 96 | 100 | 3.76 s | 0.77 s | 0 |

- Accessibility 100 on every page (was 97 on `/explorer` in runs 2–3; fixed).
- Best practices 96 everywhere: one console 404 for `/_vercel/insights/script.js`, which only exists on Vercel.
- `/recruiter` mobile: 95 in runs 1, 3, 4; median 94 in run 5 (one 71 outlier). The 95+ target is met on
  desktop and borderline on mobile.
- **Mobile LCP misses 2.5 s on every page** (2.9–3.8 s, simulated slow 4G). On `/` it is the portrait
  (~3 s load); on `/explorer` the Anton heading (render delay). Desktop LCP is 0.65–0.85 s. Lab data on a
  shared runner, not field data; INP needs field data.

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
Lohith launcher covering content on phones (icon-only below 640 px), dial hand captured mid-transition,
long portal titles clipped when a neighbour expands (titles now sized to the portal width).

Open: teal fringe on the portrait cut-out edges (asset: needs a cleaner matte); AI Lab inner sections use a
narrower container than the v2 sections around them; the agent-run panel is empty until played; selector
portals at 1440–1920 are tall with the copy at the bottom (by design, but heavy).
