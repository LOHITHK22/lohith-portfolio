# Portfolio audit (Phase 0): v2 cinematic redesign

Audited on 2026-12-15, on branch `feat/cinematic-portfolio-v2` (from `main` @ `0f7a2b8`).

## Stack (unchanged)

Next.js 14.2.35 App Router, React 18, TypeScript (strict), Tailwind 3, framer-motion, lucide-react,
@vercel/analytics, Playwright. **No new runtime dependencies were added.** WebGL/Three/GSAP were
considered and rejected: the RGBA cut-out portrait plus CSS layering gives true subject-in-front-of-type
compositing with zero JS cost (see DESIGN_SYSTEM.md).

## Sources of truth

| Fact | Source | Notes |
|---|---|---|
| Identity, contact, status | `data/profile.ts` | from `public/Lohith_Kovuri_Resume.pdf` |
| Jobs | `data/experience.ts` | Uline (Jul 2025–Present), Worldpay (Jan 2022–Jul 2023), both Data Analyst |
| Education, certifications | `data/education.ts` | |
| Projects | `data/projects.ts`, `data/caseStudies.ts` | PipelineMedic verified against repo |
| **New** impact numbers | `data/achievements.ts` | each value is asserted against a resume bullet at build time |
| **New** timeline | `data/timeline.ts` | derived from experience/education; no duplicated dates |
| **New** story copy | `data/story.ts` | opening paragraph is Lohith's own wording from the brief |
| **New** code excerpts | `data/codeExcerpts.ts` | verbatim, pinned to PipelineMedic commit `bff6d31` |
| **New** unpublished projects | `data/unpublishedProjects.ts` | JARVIS, AutoTube: scope only, marked unverified |

`CONTENT_BRIEF.md` is **stale** (it still describes a "Software Engineer at Mercury" profile). The data
files and the resume PDF agree with each other and were treated as authoritative. Recommend updating or
archiving `CONTENT_BRIEF.md`.

## Claims checked during the audit

| Claim in the v2 brief | Result |
|---|---|
| 17 typed MCP tools, 10 read-only listed by default, 121 tests (63 MCP), 5 destructive ops never registered | ✅ PipelineMedic README @ `bff6d31` (HEAD on 2026-12-15) |
| 75,000+ records, 15 hrs, 30%, 22%, 15% | ✅ resume |
| 250,000+ monthly payment transactions | ❌ not in resume or data: **not displayed** |
| "Verified years of experience" | resume says "2+ years": used verbatim |
| JARVIS features | ❌ no public repo; only a private `jarvis-sandbox-demo`. Shown as unverified scope |
| AutoTube AI Studio | ❌ no repo; only mentioned as the TTS casting approach. Shown as unverified scope |
| Work authorization, availability | not in sources: not shown (availability = "Open to new opportunities" from data) |

## Reference repository

`gireeshkumarreddy/cinematic-portofilo` has **no license**, so no code or assets were copied. It was studied
only for ideas (subject over wordmark, timeline clock). Its approach (double-width alpha-packed video in
WebGL) was not needed: we have a real alpha matte of Lohith's own portrait.

## Preserved

AI team (`TeamSection`, `AgentTeamExperience`, audio, captions), Agent HQ, AI Lab (8 simulations),
Incident Commander, SQL Detective, `/event` (kiosk, offline, QR), `/agents`, `/resources`, all maintenance
agents and workflows, `/api/ask` (guards, rate limits; gained a `live` flag), security headers,
analytics events, case-study pages (`/projects/[id]`), the career-fair QR (`/?careerfair=true` now
redirects to `/recruiter`).

## Removed (dead after the redesign; recoverable from git)

Old single-page homepage components: Hero, HeroScene, NeuralField, CursorGlow, Navigation,
ScrollProgressBar, WhyMe, FlagshipSystem, ProjectShowcase, GitHubProjects, ExperienceTimeline, Skills,
EducationCertifications, Contact, CareerFairBanner, PageViewTracker, StackedSectionHeader,
AnimatedCounter, ArchitectureFlow, Terminal(+Lazy), RecruiterMode(+Lazy), `lib/utils.ts`, `lib/vcard.ts`,
`hooks/useCanHover.ts`, `data/terminal.ts`.

**PRISM homepage welcome** (`PrismWelcome`, its data, manifest, generator script, `public/audio/prism`,
and `tests/e2e/prism-welcome.spec.ts`) was removed because it attempted voice autoplay on the homepage,
which the v2 brief forbids (sound off by default, opt-in only). The PRISM *agent* is untouched.

## Technical debt noted, not fixed

- Reused legacy sections in `/explorer` (TeamSection, AILab, EngineeringPlayground) keep their teal
  styling and Montserrat/Space Grotesk fonts; a restyle to v2 tokens is the next visual task.
- Those sections use framer-motion `whileInView`, so they are invisible until scrolled to (and in
  full-page screenshots).
- PRISM compares `/` with the old "Design A" reference image; the reference must be re-captured after
  merge or PRISM will report drift weekly (see DEPLOYMENT_READINESS.md).
- `CONTENT_BRIEF.md` is out of date (above).
