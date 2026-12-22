# NOVA's open findings: investigation and recommendations (Phase 5.5)

NOVA has reported the same three findings in every daily run since at least 2026-12-19 (runs 50502534306,
50642981404 and 50878192069). Nothing has been changed yet. The approved introduction video is not replaced, and
no visual change is made without the owner's approval.

## 1. Mobile video edge shimmer: 12.3 to 14.3 (threshold 6) on `/` at 390×844 @3×

**What NOVA measures** (`scripts/agents/nova.mjs`): it scales three consecutive decoded frames down to 320 px
wide and, at strong edges, averages the second difference over time, |frame3 − 2·frame2 + frame1|. Steady motion
scores about 0; flicker does not cancel out. Production measures one point of the film per run.

**Test** (run locally on 2026-12-22 with NOVA's exact code in Chrome; script and raw results in the owner's
evidence folder, `intro-v3-review/phase55/nova/`): every committed rendition, 10 time points across the film
each. Portrait files were measured at 390×844 @3×, landscape files at 1920×1080.

| Rendition | Median shimmer | Highest | Points over 6 |
|---|---|---|---|
| portrait AV1 CRF 30 (served to phones) | 17.9 | 38.8 | 7/10 |
| portrait AV1 CRF 38 | 19.6 | 34.4 | 8/10 |
| portrait H.264 CRF 20 (highest bitrate) | 20.2 | 37.3 | 8/10 |
| portrait H.264 CRF 24 | 15.5 | 34.7 | 8/10 |
| portrait HEVC CRF 22 / 26 | 15.5 / 16.6 | 34.0 / 33.8 | 8/10 |
| landscape 1080 AV1 CRF 30 (desktop) | 6.9 | 45.5 | 5/10 |
| landscape 2160 AV1 CRF 30 | 13.6 | 48.9 | 7/10 |

At any one moment of the film, all six portrait encodes score almost the same. At 1.2 s they score 14.1, 13.9,
14.1, 14.1, 14.1 and 13.9; at 4.7 s every one scores 2.0 to 2.1. The highest-bitrate file does not score lower
than the most compressed one, and the 4K landscape file scores higher than the 1080p one.

**Conclusion.** The metric is measuring motion in the footage itself, such as the subject's movement and the
camera's acceleration at that moment. It is not measuring compression artifacts. Re-encoding, raising the
bitrate or switching codecs would not change the result, and would replace approved media for no gain. The
desktop file passes in production only because a single sampled point happened to be calm.

**Recommendations**

1. Keep the approved film and all its renditions as they are.
2. Recalibrate the check instead of the media. Measure each rendition **relative to the highest-quality master of
   the same orientation at the same time point** (for example, flag only when it exceeds the H.264 CRF 20 file by
   more than 25%), and sample several points instead of one. A true encoding defect would then still be caught,
   while motion in the film would not.
3. Until then, have someone look at the opening seconds on a real phone and record the result. That judgement is
   what the metric is trying to stand in for.

## 2. Two text sizes below 14 px

| Where | Measured | Source | Why |
|---|---|---|---|
| `/` at 390×844, the intro's roles line (APPLIED AI · DATA ENGINEERING · AUTONOMOUS SYSTEMS) | 13.12 px | `app/design-system.css` `.film__roles`: `clamp(0.82rem, 0.7rem + 0.45vw, 1.15rem)` | At 390 px the fluid value is 12.96 px, so the 0.82rem floor (13.12 px) applies |
| `/recruiter` at 1920×1080, the "Professional impact" heading | 12.8 px | `.eyebrow` uses `--t-xs`: `clamp(0.75rem, 0.72rem + 0.1vw, 0.8rem)` | The token's maximum is 0.8rem (12.8 px) at every width; this eyebrow is a real `h2` |

Neither breaks a WCAG rule (WCAG sets no minimum font size), and both pass NOVA's contrast check. They are below NOVA's
own readability target for key text.

**Recommendations** (small, reversible CSS changes; each needs the owner's approval because both are part of the
approved design):

1. Roles line: raise only the floor, from `0.82rem` to `0.875rem` (14 px). Desktop sizes do not change. At 390 px
   the longest role, "AUTONOMOUS SYSTEMS" (18 monospace characters with 0.22em tracking), is about 207 px wide in
   a 390 px column, so it still fits on one line.
2. "Professional impact": keep `.eyebrow` sitewide and give this one heading a 14 px size (for example a
   `text-[0.875rem]` utility on the `h2` in `components/recruiter/RecruiterProfile.tsx`). Raising `--t-xs`
   itself would enlarge every eyebrow on the site, which is a wider design change.
3. After either change, NOVA's next daily run is the check, together with the `tap-targets` and `v2-experiences`
   browser tests that cover these screens.
