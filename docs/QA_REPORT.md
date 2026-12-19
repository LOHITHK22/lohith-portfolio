# QA report (v2)

All results come from GitHub Actions (`.github/workflows/v2-verification.yml`, ubuntu-latest, Google Chrome),
against a production build (`npm run build` + `next start`) inside the runner. Nothing heavy is run locally.
The latest run is linked from PR #20; this file records the history up to the last docs update.

## Phase 4 / 4.1: walking intro, three experiences (latest verified commit `62bc09a`)

| Run | Commit | Playwright | What failed and why | Fix |
|---|---|---|---|---|
| [49966279296](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49966279296) | 7f00377 | 271 passed · 7 failed · 2 skipped | phone selector portals taller than an 844 px screen; `/visitor` closing links collided at 320 px; offline copy missed the animation chunk ("Loading chunk 347 failed"); returning-visitor test pressed Escape before hydration | 72a9733 (layout + offline fix; test waits for the film/still to mount) |
| [49968941156](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49968941156) | 72a9733 | 277 passed · 1 failed · 2 skipped | command menu (`v2-experiences.spec.ts:263`): Ctrl+K pressed before hydration was lost: the listener was only registered in a `useEffect`, and hydration can finish after `load` | 62bc09a: a server-rendered inline script records an early Ctrl/Cmd+K and the menu opens it on mount |
| [49979379837](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49979379837) | **62bc09a** | **280 passed · 0 failed · 0 flaky · 2 skipped** | — | — |

The same run's stress step ("Command menu, 30 cold loads each, no retries") ran the 4 command-menu tests
×30: **120/120 passed**. That covers the unchanged original test, plus Ctrl+K and Cmd+K pressed while every
script chunk is held back 1.5 s. No timeout was raised and no sleep was added. The reduced-motion test now also
asserts that no `/video/` request is made. Lint, `tsc`, unit tests, build, the Lighthouse job and the asset build all pass.

### Lighthouse, run 49979379837 (median of 3, simulated slow 4G, CI runner)

| Page | Mobile perf | Mobile LCP (before, 53f6fd2) | Mobile LCP now | Desktop perf / LCP |
|---|---|---|---|---|
| `/` | 96–97 | 3.99 s | 2.61 s | 100 / 0.56–0.59 s |
| `/explorer` | 96–97 | 3.76 s | 2.76 s | 100 |
| `/developer` | 96–97 | 3.01 s | 2.61 s | 100 |
| `/recruiter` | 96–97 | 2.72 s | 2.63 s | 100 |
| `/visitor` | 96–97 | 2.60 s | 2.61 s | 100 |

Accessibility 100, SEO 100, CLS 0 on every page. Best practices 96, caused only by `/_vercel/insights/script.js`,
which 404s off Vercel.

**Accepted performance exception (owner decision, Phase 4.2).** Mobile LCP stays 0.11–0.26 s above the 2.5 s
target in simulation. The observed LCP in the same runs is 79–122 ms. The simulated figure charges the
230–265 KB fetched before LCP to slow 4G: about 110 KB of React/Next runtime, 74 KB of fonts (already subset)
and 20 KB of CSS. The only remaining lever was `font-display: optional` for Anton and JetBrains Mono, which
changes what visitors see. The owner chose to keep the typography. The exception holds pending
real-device verification (see `MANUAL_ACCEPTANCE.md`).

### Intro and recordings (artifacts `screenshots`, `recordings`)

- Frames at 0.5 / 1.5 / 3.2 / 4.5 / 9.5 s, desktop and phone:
  - LOHITH stays behind the subject; the face is never covered or altered.
  - KOVURI alone at 3.2 s; the roles are in by 4.5 s.
  - The film fades into the selector; the phone selector shows all three options in the first screen.
- Long animation frames: intro 3 frames, worst 55 ms, 0 over 100 ms (was 12 over 100 ms, worst 301 ms). Every
  recording has 0 frames over 100 ms (worst 92 ms, developer).
- Tests:
  - Returning visitors and reduced motion never request the video. `?intro=skip` uses the same no-intro
    path but has no test of its own.
  - The still fallback is used when the video fails to load.
  - Exactly three options.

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

## Phase 3 runs (visual refinement and performance)

| Run | Commit | Playwright | What failed and why | Fix |
|---|---|---|---|---|
| [49691581295](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49691581295) | 3d73075 | 270 passed · 1 failed · 2 skipped | horizontal overflow at 320 px on `/recruiter` (new header Ask button) | Resume label visually hidden below 380 px |
| [49694175218](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49694175218) | e1fe3c4 | 271 passed · 1 failed · 2 skipped | Agent HQ leak test: the 6th sample jumped (1116→1776 nodes, 350→377 listeners) after five flat samples; recording step lacked Playwright's ffmpeg | not reproduced in the next three runs (same code path, untouched by this phase); ffmpeg installed. Watch this test. |
| [49696463751](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49696463751) | 0f3c7d1 | **272 passed · 0 failed · 2 skipped** | visual job: contact sheets needed system ffmpeg | `apt-get install ffmpeg` |
| [49698844164](https://github.com/LOHITHK22/lohith-portfolio/actions/runs/49698844164) | baa4b65 | **273 passed · 0 failed · 2 skipped**; both jobs green | — | — |

New tests this phase: collision tests (every visible control on six pages at 320/390/768/1440, nothing
covers it), header Ask Lohith opens and returns focus, selector layout at 1280/1440/1920 (full width,
titles and CTAs in the first viewport, no clipping after hover), 2×2 on phones, "2+ years" computed from
the experience dates, PipelineMedic incident flow, explorer plan-before-Play and arrow-key focus, JARVIS
status labels without unsupported scope, assistant/command menu opening before their code has loaded,
and navigation by plain links with JavaScript disabled. No existing assertion was loosened.

### Lighthouse mobile, before → after (median of 3, simulated slow 4G, CI runner)

| Page | Perf before (49683356351) | Perf after (49698844164) | LCP before | LCP after | Observed LCP after | CLS |
|---|---|---|---|---|---|---|
| `/` | 89 | 87 | 3.84 s | 3.99 s | 0.39 s | 0 |
| `/recruiter` | 94 | 96 | 2.96 s | 2.77 s | 0.12 s | 0 |
| `/developer` | 95 | 94 | 2.93 s | 3.01 s | 0.11 s | 0 |
| `/visitor` | 95 | 96 | 2.97 s | 2.62 s | 0.10 s | 0 |
| `/explorer` | 89 | 89 | 3.76 s | 3.76 s | 0.13 s | 0 |

Desktop: 99–100 performance, LCP 0.59–0.84 s on every page. Accessibility 100 on all five (explorer and
visitor were 97/98 mid-phase: dimmed plan steps, a skipped heading level; both fixed). Best practices 96
(the Vercel analytics script 404s outside Vercel). SEO 100.

**The ≤ 2.5 s mobile LCP target is not met on any page.** The observed paint is 0.1–0.4 s; the simulated
value is high because Lighthouse charges every request made before LCP (fonts, CSS, ~170–270 KB of JS) to
slow 4G. Done: monospace font no longer preloaded, assistant and command-menu code fetched after load,
the intro wordmark shown at 0.15 s instead of 1.5 s, no portrait as LCP on `/visitor`. Not done (would need
a new dependency or would hide content to game the metric): font subsetting (no woff2 encoder available),
removing framer-motion from the explorer bundle. Lab numbers on a shared runner, not field data.

### Recordings (artifact `recordings`, run 49698844164)

Seven WebM recordings with contact sheets (2 fps): intro→selector, selector hover/focus, experience
transitions, visitor dial, developer incident + architecture, explorer agent run, phone intro + selector.
Reviewed frame by frame: no layout jumps, no flashes of unstyled content, the plan is visible before Play.
Long animation frames (`frames.json`): one-off ≤ 100 ms in every scenario except the intro at 1440 px
(12 frames over 100 ms, worst 301 ms) and the phone intro (1 frame, 136 ms). The runner renders on the CPU
while recording video, so this overstates real devices, but the intro (large blurred drop shadows on the
portrait) is the place to look if jank is reported.

## Earlier Lighthouse baseline (run 49683356351, median of 3 runs per page)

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

Phase 3, fixed from review: teal fringe (portrait re-cut), AI Lab container widths, empty agent-run panel,
tall selector portals (now a single row in the first viewport), overlapping years in the visitor portal,
portal art over text, band wordmark and head cropped, recruiter CTAs wrapping at 390 px, incident record
lines cut off. Screenshots now include 320 and 430 px and the PRISM candidate.

Open: personal photos for the visitor chapters (`ASSET_REQUIREMENTS.md`); the manual checks in
`MANUAL_ACCEPTANCE.md`; mobile LCP, which is accepted as a documented exception (Phase 4 section above).
