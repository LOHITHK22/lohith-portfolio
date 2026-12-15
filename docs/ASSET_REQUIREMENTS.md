# Asset requirements

The site is complete with current assets: the intro uses the existing alpha-matted portrait
(`public/images/lohith-cinematic.webp`), the recruiter page uses `public/images/lohith-portrait-2026.webp`.
Everything below would **improve** it; nothing is blocking.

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

Integration path: matte to an alpha-packed video (colour left, alpha right), play it inside `.stage__subject`
through a small `<canvas>` compositor, keep the current still as the poster and the reduced-motion/lite fallback.

## 2. Visitor "human side" chapter (currently omitted on purpose)

No hobbies, interests or personal photos exist in the sources, so the chapter is not shown. To add it:
2–4 personal photographs (landscape, ≥2000 px wide, you own the rights) with one true sentence each →
`public/images/personal/*.webp` and a `humanSide` array in `data/story.ts`.

## 3. Project imagery

Real screenshots (≥1600 px wide, PNG): PipelineMedic dashboard and an approval screen; RAG Sentinel
evaluation charts; data-platform DAG or Athena query views → `public/projects/<project-id>/*.png`.

## 4. JARVIS and AutoTube AI Studio

To replace the "unverified scope" pages: a public repo or README, test results, and (AutoTube) one or two
outputs you are happy to publish. Update `data/unpublishedProjects.ts` or promote them into `data/projects.ts`.

## 5. Optional audio

Opt-in ambient sound for the intro/visitor scenes was not implemented. If wanted: a 20–40 s loop,
-24 LUFS, mono, `public/audio/ambient.mp3`, played only after an explicit "Sound on" click.
