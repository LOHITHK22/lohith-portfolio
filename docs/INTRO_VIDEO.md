# Intro film

## Source

`assets/source/lohith-intro.mp4` is Lohith's own footage, supplied for the intro. It was remuxed only to remove
the audio track (`-c:v copy -an -movflags +faststart`): 10.07 s, 1920×1080, 30 fps, H.264, black stage, no
typography. He walks toward the camera in a black suit and sunglasses, touches the sunglasses at 3.0 s,
lowers his hand by 4.2 s, and stops at about 8.7 s.

## What the page shows

| Time | Event | Where it comes from |
|---|---|---|
| 0.35–1.65 s | LOHITH rises in behind him | baked into the video frames |
| 1.1–2.6 s | a soft warm light passes across the letters | baked |
| 3.0 s | KOVURI | page text, timed from the video clock |
| 3.4 s | Applied AI · Data Engineering · Autonomous Systems | page text, timed from the video clock |
| end | the film fades into the three-option selector | `CinematicIntro.tsx` |

KOVURI and the roles stay as real text, so they are crisp at every size, readable by screen readers (a
visually hidden sentence carries the full name and roles), and never duplicated in the frames.

## How LOHITH sits behind him

`scripts/assets/build-intro.py`, run by `.github/workflows/asset-build.yml`:

1. **Matte.** One subject matte per frame from BiRefNet-portrait (MIT licence) through rembg (MIT),
   with a 3-frame temporal median to stop edge flicker. CI splits the 302 frames over 8 parallel jobs,
   because the model needs about 23 s a frame on a CPU runner.
2. **Composite.** Background, then the wordmark (Anton, OFL), then his own pixels through the matte. His
   pixels are copied unchanged from the source: no warping, no retouching, and the letters can never be
   drawn over his face.
3. **Encode.** Desktop 1600×900 and mobile 608×1080 (a 9:16 crop centred on him), each as H.264 MP4 and
   VP9 WebM with no audio, plus first-frame and end-frame WebP posters.

The outputs are reviewed from the workflow artifact (contact sheets and a matte check), then committed by hand.

## Loading and fallbacks

- The first-frame poster is the page's first paint, with `fetchpriority="high"`. The video source is set
  only when the intro actually plays (first visit, motion allowed). Returning visitors and `?intro=skip`
  never download it.
- Mobile gets the portrait encode through `(max-aspect-ratio: 1/1)`; WebM (VP9) is used when the browser
  supports it, otherwise MP4.
- **Still mode:** with Save-Data on, if autoplay is refused, if the video fails, or if it hasn't started
  within 3.5 s, the end frame is shown with the same timed name reveal.
- Skip intro, Escape, reduced motion (no intro), `?intro=replay` and direct links all behave as before.

## Verification (commit `62bc09a`, CI run 49979379837)

- **Frames** at 0.5, 1.5, 3.2, 4.5 and 9.5 s, desktop and phone (artifact `screenshots`):
  - the matte is clean around the hair, hands and shoes;
  - LOHITH never covers the face, and the face is the source pixels;
  - KOVURI appears alone at 3.2 s, and the roles are in by 4.5 s.
  - At 390 px the wordmark fills the width exactly after the crop: tight, but nothing is cut off.
- **Transition:** the recording shows the film fading into the selector, and all three options fit the
  first phone screen.
- **Long animation frames:** 3 in the intro, worst 55 ms, none over 100 ms.
- **Tests:**
  - the film plays and KOVURI follows the video clock;
  - a failed video load switches to the still;
  - returning visitors and reduced motion never request `/video/`;
  - exactly three portals.
- **Not verified:** a real iPhone (autoplay in Low Power Mode, portrait crop on the device). See
  `MANUAL_ACCEPTANCE.md` §A.

| File | Size |
|---|---|
| `intro-desktop.mp4` / `.webm` | 1,084,979 / 495,023 B |
| `intro-mobile.mp4` / `.webm` | 751,205 / 444,864 B |

## Quality lab (commit `cea8aec`, CI run 50181634497)

`scripts/assets/intro_lab.py` rebuilds the film losslessly from the source and the CI mattes, encodes a ladder and measures it against that lossless reference. `.github/workflows/intro-lab.yml` runs it, and nothing in `public/` changes. VMAF was not available in Ubuntu's ffmpeg, so the lab reports SSIM, PSNR, detail retained (Laplacian variance relative to the lossless frame) and edge error.

### Where the softness comes from

| Cause | Evidence | Share |
|---|---|---|
| **Source compression** | `lohith-intro.mp4` is 1.86 Mbit/s at 1080p30, i.e. **0.030 bits per pixel**. Block structure is already visible on the forehead and hair in the untouched source frames (crop sheets). | main, cannot be recovered by encoding |
| **Desktop downscale then upscale** | The shipped desktop file is 1600×900 and is shown at 1.2× on 1920 px screens, 1.6× on 2560 px and 2× on Retina 1440. Face detail retained: **0.75 (MP4), 0.70 (WebM)** vs **1.03** for a native 1920×1080 CRF 19 encode. Edge error 2.97 → 2.13. | large, fixable |
| Masking | Mean face-pixel change from the matte composite: 0.07/255 | none |
| Browser | No CSS filters. `object-fit: cover` scaling only, as above | (the scaling) |

Mobile (608×1080 cropped from source pixels, shown at 2.3–2.6× on 3× phones) already keeps ~100% of face detail. Higher phone sharpness would need a sharper source; upscaling adds no detail.

### Encode ladder (current design, against the lossless rebuild)

| Encode | Size | Face SSIM | Face detail | Hair detail | Edge err | Startup bytes | Decode fps (1 thread) |
|---|---|---|---|---|---|---|---|
| shipped desktop MP4 (1600, CRF 23) | 1.08 MB | 0.970 | 0.75 | 0.90 | 2.97 | 24 KB | 621 |
| shipped desktop WebM (1600, VP9 33) | 0.50 MB | 0.964 | 0.70 | 0.81 | 3.18 | 16 KB | 816 |
| **1920 H.264 CRF 19** | 3.00 MB | 0.983 | 1.04 | 1.01 | 2.13 | 41 KB | 354 |
| 1920 H.264 CRF 17 | 3.73 MB | 0.985 | 1.03 | 1.01 | 1.97 | 47 KB | 359 |
| 1920 H.264 CRF 23 | 1.81 MB | 0.976 | 1.04 | 1.02 | 2.63 | 32 KB | 421 |
| 1920 VP9 CRF 28 | 0.93 MB | 0.976 | 0.95 | 0.89 | 2.45 | 30 KB | 515 |
| 1920 VP9 CRF 33 | 0.63 MB | 0.971 | 0.93 | 0.87 | 2.77 | 21 KB | 569 |
| mobile shipped MP4 (CRF 24) | 0.75 MB | 0.972 | 1.01 | 1.00 | 2.66 | 18 KB | 1090 |
| mobile H.264 CRF 19 | 1.57 MB | 0.981 | 1.01 | 1.00 | 2.13 | 26 KB | 793 |

CRF 17 costs 25% more bytes than CRF 19 for +0.002 face SSIM, so CRF 19 is the knee. VP9 keeps less hair detail than H.264 here (VP9 CRF 28: 0.89; H.264 CRF 23: 1.02), so for this film **H.264 should be the first source**, not WebM.

### Designs A and B (studio environment)

Both change only what is behind him: background, rim light, floor shadow and reflection, metallic LOHITH and a grade. The mean face-pixel change is 3.0/255 for A and 3.4/255 for B, which is the grade alone; no retouching. Occlusion (LOHITH behind his body) holds in every sampled frame. The 3.3 s light swell and the letter sweep follow the sunglasses touch at 3.0 s. Encoded sizes are about 15% larger than the current design at the same CRF, because the gradient background holds more information than black.

**Recommendation:** Design A (silver monochrome). Its neutral key keeps skin tones closest to the source (3.0 vs 3.4 change), its edge error is lower (2.28 vs 2.47 at CRF 19), and the ivory-silver letters read clearly against charcoal. B's champagne light warms the whole frame towards the "sunrise" look the brief rules out. This is a recommendation only: the approved current film stays live until you compare the recordings (artifact `intro-lab-comparison`).

**Encode recommendation, whichever design:** desktop native 1920×1080 H.264 CRF 19 as the first `<source>` (about 3.0–3.5 MB), VP9 CRF 28 as the fallback; mobile H.264 CRF 19 (about 1.6 MB). Startup cost, measured in Chrome on the CI runner (first presented frame, throttled; 0 dropped frames out of 302 for every encode):

| Encode (current design) | Slow 4G (1.6 Mbit/s, 150 ms) | Fast 4G (9 Mbit/s, 40 ms) |
|---|---|---|
| shipped desktop MP4 | 347 ms | 98 ms |
| desktop H.264 CRF 23, 1920 | 499 ms | 124 ms |
| **desktop H.264 CRF 19, 1920** | **655 ms** | **141 ms** |
| desktop VP9 CRF 28, 1920 | 339 ms | 102 ms |
| mobile H.264 CRF 19 | 500 ms | 126 ms |

The poster is on screen the whole time, so the extra ~300 ms on slow 4G shows as a slightly longer still, not a blank. If that is too much, H.264 CRF 23 at 1920 keeps the same face detail (1.04) for 1.8 MB and +150 ms.

Recordings for comparison (artifact `intro-lab-comparison`, run 50181634497, kept 14 days): `compare-desktop-current-a-b.mp4`, `compare-mobile-current-a-b.mp4`, `compare-desktop-shipped-vs-native-crf19.mp4`, and the real page from intro to selector at 1440 and 390 px for each design (`recordings/*-intro-to-selector-*.webm`). Poster-first loading, reduced-motion and returning-visitor skips are unchanged.

## Four-variant comparison in the real page (intro lab run 50194883947, 2026-12-18)

Artifact `intro-lab-comparison` contains:
- `index.html`, `report.md`
- `compare-desktop-4up.mp4`, `compare-mobile-4up.mp4`
- `compare-a-crf19-vs-crf23.mp4`, `compare-a-vs-b-crf19.mp4`
- page recordings from intro to selector, and lossless stills at 3.2 s and 4.5 s

It compares: current (shipped WebM) · Design A H.264 CRF 19 · Design A CRF 23 (mobile CRF 24) · Design B CRF 19. Desktop is 1920x1080; phone is 390x844 @3x with 4x CPU and 4G.

| Desktop | current | A CRF 19 | A CRF 23 | B CRF 19 |
|---|---|---|---|---|
| size | 0.50 MB | 3.49 MB | 1.95 MB | 3.51 MB |
| face detail (1.0 = source) | 0.70 | 1.03 | 1.03 | 1.03 |
| hair detail | 0.81 | 1.01 | 1.02 | 1.01 |
| subject edge error | 3.18 | 2.28 | 2.84 | 2.47 |
| first frame, page / slow 4G | 947 / 346 ms | 723 / 830 ms | 553 / 512 ms | 597 / 668 ms |
| KOVURI / roles | 3.01 / 3.41 s | 3.00 / 3.41 s | 3.00 / 3.40 s | 3.02 / 3.42 s |
| accent peak after the 3.0 s glasses touch | none (2.67 s, gain 0.11) | 3.27 s (gain 2.35) | 3.27 s (2.32) | 3.27 s (2.39) |
| dropped frames / long frames > 100 ms | 14 / 2 | 18 / 2 | 9 / 1 | 13 / 0 |

On mobile, every variant shows LOHITH behind the subject, a blank gap of 0 ms and the selector within 35 ms. Face detail is 0.92 (current), 1.03 (A CRF 19), 1.02 (A CRF 24) and 1.02 (B). The accent band measure found no clear peak on the portrait cut for any variant, so the mobile accent timing is **unverified**.

CRF 19 vs CRF 23: face and hair detail are equal. CRF 23 has a softer subject edge (2.84 vs 2.28) and is 44% smaller with a faster first frame. The visible difference is limited to the edge.

**Player note:** `CinematicIntro` prefers WebM whenever `canPlayType` reports VP9, so Chrome plays the WebM. The lab played the H.264 variants by pointing both slots at the MP4 on the runner only. Shipping Design A as H.264-first needs a source-order change in the player. That is a separate, reviewable change; it is not made.

## Premium 4K candidate (intro 4k run 50223704764, intro 4k compare run 50234071439, 2026-12-18)

**Result: partially native 4K.** The studio background and LOHITH are rendered at each film's own size. The subject is the 1080p source (H.264 1.86 Mbit/s, 30 fps, 8-bit, untagged colour), upscaled with the spline scaler: 1.33× for 1440p, 1.78× for portrait and 2× for 4K. A 540p round trip keeps subject SSIM at 0.9941, so the real detail is close to 540p. No native 4K or higher-bitrate original exists. The scalers tested (spline, lanczos, bicubic, bilinear) score within 0.0002 SSIM of each other. Nothing generative or sharpened is used.

Candidate ladder: one file per visit, picked by `pickIntroRendition`.

| Screen | Film (AV1 CRF 30, then HEVC CRF 22, then H.264 CRF 20) | AV1 size |
|---|---|---|
| 4K / DPR 2 | a-2160 | 1.96 MB |
| 1440p | a-1440 | 1.05 MB |
| 1080p laptop | a-1080 | 0.74 MB |
| Phone (portrait) | a-portrait 1080×1920 | 1.02 MB |
| 2g/3g (`effectiveType`) | lite: AV1 CRF 38 → HEVC CRF 26 → H.264 CRF 24 | 0.42 MB |
| Data Saver | still only | — |

The premium masters are H.264 CRF 16: 15.7 MB at 4K, 8.2 MB at 1440p, 4.9 MB at 1080p and 6.2 MB for portrait. Fidelity to the source counts only the subject's own pixels, measured on the source grid. Face SSIM is 0.981 (4K web) and 0.973 (1080 web), against 0.965 for the approved desktop webm.

Real page in Chrome on a CI runner (no GPU, unrecorded pass):
- **First frame:** 4K 1180 ms vs 1400 ms approved; 1080 laptop 636 vs 503 ms; slow 3G 3366 vs 3064 ms.
- **Dropped frames:** at most 5/302 in any scenario.
- **Other checks:** CLS 0 everywhere; beats within 40 ms; LOHITH stays behind the subject.
- **Memory:** about 460 MB more on 4K.
- **NOVA:** flags the portrait size as unexpected, because the candidate dims are not in `INTRO_EXPECT`. Its runner frame-drop counts vary from run to run.

Not live: the candidate exists only on the runner, and `public/` and `introMedia.ts` still ship the approved film. Review page and durable copies: `C:\Lohith\intro-4k-review\bundle`, plus the GitHub artifacts `intro-4k-review` and `intro-4k-*` (90 days).

## Phase 4.7 film (intro v3, cut b, 2026-12-18)

**Shipped on the feature branch only** (`components/cinematic/introFilm.json`, `public/video/intro-v3`,
`public/images/intro/v3`, written by the intro-v3 `pack` job). The approved film's files are untouched;
restoring the previous `introFilm.json` is the rollback.

**Footage and matte.** Untouched footage. Five clean-ups were measured on the face (run 50387953693):
deblock and denoise changed nothing visible, local contrast brightened skin (identity SSIM 0.96) and the
detail pass added flicker, so none is used. The guided-filter matte left a white fringe where LOHITH shows
at the shoulder; the plain matte is used. Separation: a soft backdrop light that follows him, a 0.10 rim,
the existing contact shadow and floor reflection. The source repeats a near-duplicate frame every fifth
frame (24 to 30 fps conversion); that cadence is in the source, not the matte.

**Three cuts, natural speed** (pose-matched cut, 8-frame subject dissolve; nothing retimed):

| Cut | Length | Sunglasses contact | KOVURI | Roles |
|---|---|---|---|---|
| a | 4.37 s | 1.8 s | 2.3 s | 2.7 s |
| **b (shipped)** | 5.33 s | 2.5 s | 3.0 s | 3.4 s |
| c (full take) | 10.07 s | 3.0 s | 3.0 s | 3.4 s |

Cut b plus the 700 ms settle into the home band gives an interactive selector at about 6 s.

**Portrait** is its own composition: native 1080×1920 studio, footage at 1.15×, feet at 77% of the
height, LOHITH 780 px wide behind his head (fits phones down to 20:9), the footage's background blended
into the studio over 160 px at its edges (the first render showed a lighter rectangle with hard seams).

**Hand-off.** The intro's picture lands on the home band's copy of the last frame (700 ms); the selector
is interactive from the start of the move. Skip cuts to the last frame (a dissolve showed two poses at
once), then settles the same way.

**Memory** (`scripts/assets/intro-memory.mjs`, review run 50395089341; Chrome on a CI runner, software
decode, PSS per process type so shared memory is counted once; MB):

| Build, screen | Before | Peak (renderer / GPU) | After end | After Skip | After navigating | 20 replays (first → last) |
|---|---|---|---|---|---|---|
| Phase 4.5 approved, 3840×2160 | 363 | 673 (318 / 165) | 643 | 666 | 556 | 672 → 660 |
| Phase 4.7, 3840×2160 | 364 | 1085 (645 / 250) | 745 | 720 | 564 | 764 → 792 (range 749–803) |
| Phase 4.7, 3840×2160 with the 1080p film | 386 | 857 (410 / 233) | 738 | 746 | 587 | 825 → 771 |
| Phase 4.7, 3840×2160 with no film | 383 | 744 (322 / 213) | 712 | 742 | 579 | 834 → 775 |
| Phase 4.7, 1920×1080 | 358 | 617 (325 / 83) | 523 | 576 | 511 | 573 → 561 |
| Phase 4.7, phone 390×844 @3x | 349 | 535 (282 / 45) | 448 | 472 | 467 | 484 → 481 |

Where the extra ~410 MB at 4K goes: about 230 MB is decoding 3840×2160 instead of 1920×1080 (same
screen, same page: 1085 vs 857, nearly all in the renderer, which decodes AV1 in software here; a 4K 8-bit
frame is 12.4 MB and the decoder holds reference and output frames). About 110 MB is playing any film at
all over the still page, and about 55 MB is the page itself at 4K with the larger posters. It is transient:
after the intro the total falls back by 340 MB, and after navigating it equals the approved build (564 vs
556). Twenty replays stay inside a 55 MB band with no upward trend; JS heap stays at 4.4 MB, DOM nodes
flat, and no `<video>` keeps a source after the intro (the player releases it). Hardware decoders on real
machines keep their buffers elsewhere; these figures are for the runner, not a device.

**Lighthouse** (same runner, same day, median of 3): unchanged from Phase 4.5. Desktop performance 100 on
all five pages; mobile 96; accessibility 100; SEO 100; best practices 96 (only the `/_vercel/insights`
script, which exists on Vercel and not on a local `next start`); CLS 0. Simulated mobile LCP 2.61–2.76 s
(Phase 4.5 build: 2.53–2.73 s), inside the exception accepted in Phase 4.2.

**Independent review** (`.github/workflows/phase47-independent.yml`: NOVA and PRISM from the agents
branch, read-only; runs 50404810216, 50406147801, 50407285888):
- NOVA: beats 3.01–3.03 s and 3.41–3.43 s (KOVURI, roles); first frame 417–886 ms; no stalls; the
  selector appears 300–326 ms after the end with no blank frame; reduced motion fetches no media. Dropped
  frames on the runner vary between runs (1–4/160, an earlier run 4–11/160 at 1920 while recording).
- NOVA's duration and portrait-size findings are expected: its `INTRO_EXPECT` still describes the approved
  10.07 s film. Its portrait layering finding is a false positive: it samples a band at 17% of the height,
  just above his hair in the portrait film (head top at 18.7%); the screenshot shows him in front of LOHITH.
  Desktop layering passes.
- PRISM: the distance to the Design A reference rises from 0.05 to 0.214 because the reference is the live
  teal home page, which the cinematic redesign replaces (the reference itself is unchanged, on purpose).
  Small text 24 → 3 (desktop) and 24 → 0 (phone). The four home footer links it counted as small (16 px
  tall) are now 44 px; the remaining one is the "remember" checkbox, whose 44 px label is the target.
