# Asset requirements

The site is complete with current assets. The hero uses the alpha-matted portrait, colour-cleaned by
`scripts/assets/refine-portrait.py` from the untouched original in `assets/source/lohith-cinematic-original.webp`
(teal cast and edge contamination removed; no pixel moved, warped or generated) and served as a static
responsive set in `public/images/hero/`. The recruiter page uses `public/images/lohith-portrait-2026.webp`.
Everything below would **improve** it; nothing is blocking.

The hero matte comes from a single photograph whose background was already removed. Hair edges are as good
as that matte allows; a new studio photograph against a plain backdrop (section 1 lighting) would give a
cleaner edge than any further processing.

## 1. Intro footage (optional upgrade to "subject emerges / walks out")

| | |
|---|---|
| Camera | locked off on a tripod, lens at chest height, 35–50mm equivalent |
| Framing | full body to mid-thigh, subject centred, 25% headroom (the wordmark sits behind the head) |
| Background | plain white or light grey, evenly lit, 2 m behind the subject (for matting) |
| Lighting | key light 45° camera-left, warm (3200K); rim light behind camera-right; no hard shadows on the backdrop |
| Clothing | dark, solid jacket (matches the current portrait); avoid fine stripes and white shirts touching the backdrop edge |
| Motion | start 1 step out of frame or in shadow, walk two slow steps to centre, stop, look into the lens, hold 3 s |
| Duration | 6–8 s, plus 2 s of empty backdrop before and after |
| Resolution / rate | 3840×2160 (or 1920×1080 minimum), 25 or 30 fps, constant frame rate |
| Format | ProRes 422 or H.264 high bitrate (≥40 Mbps), no stabilisation, no filters |
| Destination | `public/video/intro-source.mov` (source, not committed if > 50 MB), matted output `public/video/intro-1080.mp4` + poster `public/video/intro-poster.webp` |

Integration path (ready, not yet used): `components/cinematic/AlphaVideo.tsx` plays native alpha video and
keeps the still portrait as the poster and the fallback (reduced motion, data saver, unsupported codec, any
playback error). Deliver two encodes of the matted clip:

| File | Encode | For |
|---|---|---|
| `public/video/intro-walkin.webm` | VP9 with alpha (`ffmpeg -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M`) | Chrome, Edge, Firefox |
| `public/video/intro-walkin.mov` | HEVC with alpha (`avconvert`/Compressor "HEVC 8-bit with alpha") | Safari |

Target ≤ 2.5 MB each at 1080 px tall, 6 s. Then replace the `<img>` in `Stage.tsx` with
`<AlphaVideo webm=… hevc=… poster="/images/hero/lohith-hero-960.webp" alt=… />`. Do not create motion by
warping the still photograph.

## 2. Visitor chapters (personal material)

`/visitor` tells the story in five chapters built only from dated facts in `data/education.ts`,
`data/experience.ts` and `data/story.ts`. Each chapter currently uses a CSS backdrop, not a photograph,
so nothing personal is invented. To make the chapters personal, supply (landscape, ≥ 2000 px wide, rights
owned, one true caption each, nothing confidential from an employer):

| Chapter | Wanted | Destination |
|---|---|---|
| 01 Where I started | Chennai / campus photo from the B.Tech years | `public/images/story/01-start.webp` |
| 02 From payments to data engineering | A non-confidential work-era photo (no screens, badges or office interiors that identify systems) | `public/images/story/02-payments.webp` |
| 03 My master's journey | Rowan / Glassboro photo, graduation if you have one | `public/images/story/03-masters.webp` |
| 04 Building intelligent systems | Desk or whiteboard photo while building PipelineMedic AI | `public/images/story/04-building.webp` |
| 05 What I am pursuing next | Any portrait not already used on the site | `public/images/story/05-next.webp` |

Also useful: one or two sentences per chapter in your own words (why you made each move). Until then the
copy states only what the data files support.

## 3. Project imagery

Real screenshots (≥1600 px wide, PNG): PipelineMedic dashboard and an approval screen; RAG Sentinel
evaluation charts; data-platform DAG or Athena query views → `public/projects/<project-id>/*.png`.

## 4. JARVIS and AutoTube AI Studio

Public pages show only "Personal project · Private repository · In development" and a one-line summary.
The owner-described scope, pipeline and stack stay in `data/unpublishedProjects.ts` and are not rendered.
Evidence needed before any of it is shown, per item:

- A public repository, or a public README describing the architecture.
- Test results (CI run or test report) for each capability claimed (approvals, budgets, sandboxing, evaluation).
- AutoTube: one or two generated outputs you are happy to publish, with the human-approval step visible.
- Nothing from an employer or client, no credentials, no private endpoints.

Then promote the project into `data/projects.ts` and `data/caseStudies.ts` with `sourceKind: "repo"`.

## 5. Optional audio

Opt-in ambient sound for the intro/visitor scenes was not implemented. If wanted: a 20–40 s loop,
-24 LUFS, mono, `public/audio/ambient.mp3`, played only after an explicit "Sound on" click.
