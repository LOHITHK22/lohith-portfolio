// Files written by scripts/assets/build-intro.py (see docs/INTRO_VIDEO.md). Beats are seconds into the film,
// measured from the footage: he touches his sunglasses at 3.0 s, which is when KOVURI appears.
export const IDENTITY = ["Applied AI", "Data Engineering", "Autonomous Systems"];

export const INTRO = {
  beats: { kovuri: 3.0, roles: 3.4 },
  /** Portrait screens get the 9:16 cut; everything else the 16:9 one. */
  portraitQuery: "(max-aspect-ratio: 1/1)",
  desktop: {
    webm: "/video/intro-desktop.webm",
    mp4: "/video/intro-desktop.mp4",
    first: "/images/intro/intro-desktop-first.webp",
    end: "/images/intro/intro-desktop-end.webp",
    end960: "/images/intro/intro-desktop-end-960.webp",
  },
  mobile: {
    webm: "/video/intro-mobile.webm",
    mp4: "/video/intro-mobile.mp4",
    first: "/images/intro/intro-mobile-first.webp",
    end: "/images/intro/intro-mobile-end.webp",
  },
} as const;
