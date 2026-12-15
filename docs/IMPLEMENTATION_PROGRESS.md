# Implementation progress (v2)

| Phase | Status | Notes |
|---|---|---|
| 0 Audit | ✅ | `PORTFOLIO_AUDIT.md`; reference repo unlicensed → studied only |
| 1 Design system | ✅ | `app/design-system.css`, Anton self-hosted, `DESIGN_SYSTEM.md` |
| 2 Cinematic intro | ✅ | CSS-only stage, skip/Esc/replay, reduced-motion + returning-visitor skip, lite tier, no audio |
| 3 Experience selector | ✅ | 4 portals, keyboard arrows, remember + opt-out, "Last time you chose" |
| 4 Recruiter | ✅ | server-rendered, print styles, verified metrics only |
| 5 Developer | ✅ | workspace, architecture, verbatim code, recovery paths, 11 questions, GitHub with cache/fallback |
| 6 Visitor | ✅ (partial) | chapters, time dial, creative universe; **human-side chapter omitted** (no source material) |
| 7 Explorer | ✅ | AI team, playground, illustrative orchestration traces, AI Lab, live/scripted table |
| 8 Ask Lohith + Ctrl+K | ✅ | live model when configured, else labelled local search; mode-adapted locally only |
| 9 SEO | ✅ | per-route metadata + canonicals, Person/Project JSON-LD, sitemap, robots |
| 10 Testing | ✅ | see `QA_REPORT.md` |
| 11 Docs | ✅ | this folder |

## Not done (by design or blocked)

- Intro video of the subject walking out: needs footage (`ASSET_REQUIREMENTS.md` §1).
- Opt-in ambient sound.
- Restyling the reused legacy sections in `/explorer` to v2 tokens.
- Lighthouse / field Core Web Vitals: need a deployed preview.
- JARVIS connection: interfaces only (`JARVIS_INTEGRATION.md`).
