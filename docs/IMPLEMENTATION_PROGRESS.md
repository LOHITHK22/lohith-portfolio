# Implementation progress (v2)

| Phase | Status | Notes |
|---|---|---|
| 0 Audit | ✅ | `PORTFOLIO_AUDIT.md`; reference repo unlicensed → studied only |
| 1 Design system | ✅ | `app/design-system.css`, Anton self-hosted, `DESIGN_SYSTEM.md` |
| 2 Cinematic intro | ✅ | CSS-only stage, skip/Esc/replay, reduced-motion + returning-visitor skip, lite tier, no audio |
| 3 Experience selector | ✅ | 4 portals, keyboard arrows, remember + opt-out, "Last time you chose" |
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

## Not done (by design or blocked)

- Intro video of the subject walking out: needs footage (`ASSET_REQUIREMENTS.md` §1).
- Opt-in ambient sound.
- Field Core Web Vitals (lab Lighthouse runs in CI; see QA_REPORT.md).
- JARVIS connection: interfaces only (`JARVIS_INTEGRATION.md`).
