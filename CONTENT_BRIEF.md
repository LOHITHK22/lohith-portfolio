# Content brief (v2)

The facts on the site live in typed data files, and those files are the source of truth. This brief
summarises them for people; if the two disagree, the data files win. An earlier version of this brief
described a different work history (Mercury, Rowan ACM, Roothoot) that the current resume
(`public/Lohith_Kovuri_Resume.pdf`) does not support. That version is still in git history and is not
used anywhere on the site.

| Topic | Source file |
|---|---|
| Name, contact, headline, portraits | `data/profile.ts` (the phone number appears only in the generated vCard) |
| Work history and resume bullets | `data/experience.ts` (bullets match the resume word for word) |
| Recruiter impact numbers | `data/achievements.ts` (each number must appear in a resume bullet, checked at build time) |
| Education and certifications | `data/education.ts` |
| Projects and case studies | `data/projects.ts`, `data/caseStudies.ts` |
| Private projects (JARVIS, AutoTube AI Studio) | `data/unpublishedProjects.ts` (only labels and a summary are shown) |
| Visitor story and timeline | `data/story.ts`, `data/timeline.ts` (dates are taken from experience and education) |
| The three experiences and the AI Lab | `data/experiences.ts` |

## Identity

- **Lohith Kovuri.** Data Analyst working across data engineering and AI/LLM systems.
- From the resume summary: "2+ years of Python and SQL experience in supply chain and payments". A unit test
  checks this claim against the dated roles: Worldpay (Jan 2022 – Jul 2023) and Uline (Jul 2025 – present).
- Location: San Francisco, CA, USA. Open to new opportunities. The site does not state work authorization or
  sponsorship.

## Experience

1. **Data Analyst, Uline.** Remote, USA, Jul 2025 – present. Supply chain reporting automation, Snowflake
   validation, R forecasting, Tableau and Power BI.
2. **Data Analyst, Worldpay, LLC.** Jan 2022 – Jul 2023. Payment data reconciliation, fraud and billing
   checks, and treasury forecasting.

## Education

- M.S. Data Science, Rowan University, Glassboro, NJ, Sep 2023 – May 2025.
- B.Tech Information Technology, Dr. MGR Educational and Research Institute, Chennai, Sep 2019 – May 2023.

## Projects

All of these are personal projects, not employment.

- **PipelineMedic AI** (flagship). Public repository, checked against the README at a pinned commit.
- RAG Sentinel, AWS Streaming Data Platform and RetailBench Data Platform. These come from the resume, and
  their pages say so.
- JARVIS and AutoTube AI Studio are shown only as "Personal project · Private repository · In development".
  See `docs/ASSET_REQUIREMENTS.md` for the evidence needed before anything more is shown.

## Three experiences (selector copy, verified at `62bc09a`)

| # | Portal | Line | Call to action |
|---|---|---|---|
| 01 | Recruiter | Experience, achievements, resume and hiring information. | View professional profile |
| 02 | Developer | Architecture, source code, AI agents and engineering demos. | Explore my systems |
| 03 | Visitor | Personal journey, creative work and interactive storytelling. | Discover my story |

The **AI Lab** (`/explorer`, "Try AI systems and engineering challenges.", CTA "Enter the AI Lab") is no longer
a selector option. It is linked from the Developer and Visitor pages and the command menu.

## Intro film

Lohith's own footage, unaltered (see `docs/INTRO_VIDEO.md`). On-screen text: LOHITH (baked behind him),
KOVURI, and "Applied AI · Data Engineering · Autonomous Systems". There is no other copy in the intro.

## Rules for new copy

- Every number must come from a data file. Do not round numbers up.
- Mark every simulation as a simulation. Do not show fake live activity.
- Do not invent personal history, hobbies, metrics or employers.
- Leave confidential employer details out entirely.
