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
