# Design system (v2)

All tokens live in `app/design-system.css` as CSS custom properties; Tailwind exposes them as
`cine-*`, `r-*` (recruiter) and `d-*` (developer) colors and `font-anton`.

## Color

| Token | Value | Use |
|---|---|---|
| `--c-bg` / `--c-bg-2` / `--c-bg-3` | #050505 / #0C0C0C / #151412 | cinematic backgrounds |
| `--c-fg` / `--c-fg-2` / `--c-fg-3` | #F4F1EA / #A5A5A5 / #8A8782 | text (fg-3 small print only, 5.6:1) |
| `--c-accent` / `--c-accent-deep` / `--c-accent-hi` | #FF4D24 / #A32610 / #FF7849 | light, active states, focus |
| `--r-bg` / `--r-fg` / `--r-fg-2` / `--r-accent` | #F6F3EC / #121110 / #4D4A45 / #B3300F | recruiter ivory editorial (accent darkened for 5.9:1 on ivory) |
| `--d-bg…` / `--d-green` / `--d-amber` | graphite / #7EE2A8 / #F5B14C | developer workspace |

Orange is light, not decoration: key light, the active portal, the dial hand, focus rings.

## Type (three families)

- **Anton** (display, condensed, OFL, self-hosted `app/fonts/anton-latin.woff2`, 18 KB): titles, `.f-display`.
- **Inter** (body).
- **JetBrains Mono** (technical labels, `.eyebrow`, code).

Legacy Montserrat/Space Grotesk remain only for not-yet-restyled legacy sections and are no longer preloaded.
Fluid scale `--t-xs … --t-hero` uses `clamp()`; `--t-hero` scales the LOHITH wordmark from 5.5rem to 24rem.

## Space and layout

4px-based `--s-*` scale; `--w-text` 68ch, `--w-content` 72rem, `--w-wide` 88rem; `--gutter` clamp(1.25rem, 4vw, 3rem).
`.shell` / `.shell-wide` containers. Hairline dividers (`--c-line`) instead of rounded cards wherever possible.

## Motion tokens

`--m-fast` 160ms, `--m-base` 320ms, `--m-slow` 700ms, `--m-scene` 1100ms, `--m-stagger` 80ms;
easings `--e-out`, `--e-in-out`, `--e-cine`. `prefers-reduced-motion` collapses all animation
(global rule in `globals.css`) and suppresses the intro.

## The cinematic stage

`components/cinematic/Stage.tsx` + `.stage*` CSS. Layers, back to front: warm key light (pointer-driven
`--lx/--ly` on desktop) → drifting smoke → **LOHITH wordmark** → floor reflection → **portrait cut-out**
(`public/images/lohith-cinematic.webp`, real RGBA matte, warm-regraded with CSS filters and an ember
drop-shadow rim) → dust → vignette → film grain. No WebGL, no video, renders without JavaScript.

Intro timeline (`.intro-playing`): light 0–1.4s, subject 0.5–1.7s, wordmark 1.5–2.6s, KOVURI 2.5s,
identity lines 2.8–3.8s, hand-off at 4.6s (3.8s on the lite tier). Lite tier (≤4 GB RAM, ≤4 cores,
Save-Data or ≤640px) drops smoke and dust.

## Experience themes

| Experience | Theme | Motion |
|---|---|---|
| `/` selector | cinema, four art-directed portals | flex-grow expansion on hover/focus |
| `/recruiter` | ivory editorial, large numerals | none (static, server-rendered) |
| `/developer` | graphite grid, mono, green/amber status | functional only (flow playback) |
| `/visitor` | cinema chapters, per-project light | dial hand, hover light |
| `/explorer` | dark control room | demo-driven |
