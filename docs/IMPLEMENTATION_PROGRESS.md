# Implementation progress (v2)

| Phase | Status | Notes |
|---|---|---|
| 0 Audit | ✅ | `PORTFOLIO_AUDIT.md`; reference repo unlicensed → studied only |
| 1 Design system | ✅ | `app/design-system.css`, Anton self-hosted, `DESIGN_SYSTEM.md` |
| 2 Cinematic intro | ✅ | CSS-only stage, skip/Esc/replay, reduced-motion + returning-visitor skip, lite tier, no audio |
| 3 Experience selector | ✅ | 4 portals (3 since Phase 4), keyboard arrows, remember + opt-out, "Last time you chose" |
| 4 Recruiter | ✅ | server-rendered, print styles, verified metrics only |
| 5 Developer | ✅ | workspace, architecture, verbatim code, recovery paths, 11 questions, GitHub with cache/fallback |
| 6 Visitor | ✅ | time-machine dial + five chapters (started → payments → master's → building → next), scroll-linked drift without hijacking; personal photos still needed |
| 7 Explorer | ✅ | AI team, playground, illustrative orchestration traces, AI Lab, live/scripted table |
| 8 Ask Lohith + Ctrl+K | ✅ | live model when configured, else labelled local search; both adapt to the experience (live: one fixed style line per allow-listed mode) |
| 9 SEO | ✅ | per-route metadata + canonicals, Person/Project JSON-LD, sitemap, robots |
| 10 Testing | ✅ | see `QA_REPORT.md` |
| 11 Docs | ✅ | this folder |

## Phase 3: visual refinement and performance

| Area | Status | Notes |
|---|---|---|
| Hero | ✅ | portrait re-cut from the original (teal fringe removed, face untouched, `scripts/assets/refine-portrait.py`); rim light, haze, floor shadow, grain, pointer camera; KOVURI on its own band; `AlphaVideo` layer ready for real footage |
| Selector | ✅ | full width, labels in the first viewport at 1280–1920, new copy, per-portal art, parallax, focus = hover, 2×2 on phones |
| Floating controls | ✅ | Ask Lohith and the AI-team button moved into the page/header; collision tests at 320/390/768/1440 on six pages |
| "2+ years" claim | ✅ | matches the resume; tenure test computes it from the experience dates |
| Developer | ✅ | PipelineMedic 7-stage simulated incident, labelled "Simulation" |
| Explorer | ✅ | plan visible before Play, roving keyboard focus, one live status line, aligned widths |
| JARVIS / AutoTube | ✅ | "Personal project / Private repository / In development"; unsupported scope hidden |
| Performance | ⚠️ | mobile LCP ≤ 2.5 s **not reached** in lab runs (see QA_REPORT.md) |

## Phase 4 / 4.1 / 4.2: walking intro, three experiences, release preparation

| Area | Status | Notes |
|---|---|---|
| Walking intro | ✅ | Lohith's own footage; per-frame matte (8 CI shards) puts LOHITH behind him, his pixels unchanged; KOVURI and roles are page text timed from the video clock; still fallback (`INTRO_VIDEO.md`) |
| Three experiences | ✅ | Recruiter, Developer, Visitor; the AI Lab (`/explorer`) is kept and linked from Developer, Visitor and the command menu |
| Mobile performance | ⚠️ accepted | fonts subset, framer-motion lazy-loaded, lighter critical path; simulated mobile LCP 2.61–2.76 s (was up to 3.99 s), observed 79–122 ms. The owner kept Anton and JetBrains Mono rather than switch to `font-display: optional`, so this is a documented exception pending real-device checks |
| Command menu before hydration | ✅ | root cause and fix in `QA_REPORT.md`; 120/120 cold-load stress runs |
| Production URLs | ✅ | `lib/site.ts` falls back to the real domain in production builds (supersedes MEND PR #22) |
| CI | ✅ | run 49979379837 on `62bc09a`: 280 passed · 0 failed · 0 flaky · 2 skipped |
| Release preparation | ✅ | `DEPLOYMENT_READINESS.md` (squash merge, #22 closure, readiness checks, post-deploy steps, rollback), `MANUAL_ACCEPTANCE.md`, PRISM candidate in `agents/prism/reference/candidate/` |
| Manual acceptance | ⏳ | iPhone Safari, VoiceOver, large display, owner review: not done yet |

## Not done (by design or blocked)

- Opt-in ambient sound.
- Field Core Web Vitals (lab Lighthouse runs in CI; see QA_REPORT.md).
- JARVIS connection: interfaces only (`JARVIS_INTEGRATION.md`).
