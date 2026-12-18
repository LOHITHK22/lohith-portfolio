// Files written by scripts/assets/build-intro.py (see docs/INTRO_VIDEO.md). Beats are seconds into the film,
// measured from the footage: he touches his sunglasses at 3.0 s, which is when KOVURI appears.
export const IDENTITY = ["Applied AI", "Data Engineering", "Autonomous Systems"];

export const INTRO = {
  beats: { kovuri: 3.0, roles: 3.4 },
  /** Portrait screens get the 9:16 cut; everything else the 16:9 one. */
  portraitQuery: "(max-aspect-ratio: 1/1)",
  desktop: {
    first: "/images/intro/intro-desktop-first.webp",
    /** Poster widths for srcset; the film covers the screen, so it is shown at max(100vw, 16/9 x 100vh). */
    firstSrcSet: "/images/intro/intro-desktop-first.webp 1600w",
    end: "/images/intro/intro-desktop-end.webp",
    end960: "/images/intro/intro-desktop-end-960.webp",
  },
  mobile: {
    first: "/images/intro/intro-mobile-first.webp",
    firstSrcSet: "/images/intro/intro-mobile-first.webp 608w",
    end: "/images/intro/intro-mobile-end.webp",
  },
} as const;

/** One encode of the film. List order is preference: the first playable one at the chosen size wins. */
export type Rendition = { src: string; type: string; width: number; height: number; portrait?: true; /** only for slow connections */ lite?: true };

// One line per rendition (the intro lab rewrites this list on its runner to test candidate ladders).
export const RENDITIONS: readonly Rendition[] = [
  { src: "/video/intro-desktop.webm", type: 'video/webm; codecs="vp9"', width: 1600, height: 900 },
  { src: "/video/intro-desktop.mp4", type: 'video/mp4; codecs="avc1.640028"', width: 1600, height: 900 },
  { src: "/video/intro-mobile.webm", type: 'video/webm; codecs="vp9"', width: 608, height: 1080, portrait: true },
  { src: "/video/intro-mobile.mp4", type: 'video/mp4; codecs="avc1.640028"', width: 608, height: 1080, portrait: true },
];

export type Viewer = {
  portrait: boolean;
  /** CSS pixels of the viewport and the device pixel ratio. */
  width: number;
  height: number;
  dpr: number;
  saveData?: boolean;
  /** navigator.connection.effectiveType, when the browser has it. Its downlink figure is not used: Chrome
   * estimates it from the first few transfers and reported under 1.5 Mbit/s on a fast connection in CI. */
  effectiveType?: string;
  canPlay: (type: string) => boolean;
};

const SLOW = ["slow-2g", "2g", "3g"];

/**
 * Exactly one file per visit: the smallest size that covers the screen in device pixels (object-fit: cover,
 * up to 15% upscale); on a slow connection (2g/3g) a lite encode if the list has one, else the smallest; none with
 * Data Saver (the still is shown).
 */
export function pickIntroRendition(list: readonly Rendition[], v: Viewer): Rendition | null {
  if (v.saveData) return null;
  const slow = SLOW.includes(v.effectiveType ?? "");
  const lite = list.filter((r) => r.lite && !!r.portrait === v.portrait && v.canPlay(r.type));
  if (slow && lite.length) return lite[0];
  const pool = list.filter((r) => !r.lite && !!r.portrait === v.portrait);
  if (!pool.length) return null;
  const playable = pool.filter((r) => v.canPlay(r.type));
  const usable = playable.length ? playable : [pool[pool.length - 1]]; // as before: the most compatible source
  const widths = Array.from(new Set(usable.map((r) => r.width))).sort((a, b) => a - b);
  let target = widths[0];
  if (!slow) {
    const aspect = usable[0].width / usable[0].height;
    const need = Math.max(v.width, v.height * aspect) * v.dpr; // device pixels across the film's width
    target = widths.find((w) => w >= need / 1.15) ?? widths[widths.length - 1];
  }
  return usable.find((r) => r.width === target)!;
}
