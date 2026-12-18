// The shipping film comes from components/cinematic/introFilm.json, written by `scripts/assets/intro_v3.py pack`
// (see docs/INTRO_VIDEO.md). Restoring that file to the approved film's entries is the rollback path.
import film from "./introFilm.json";

export const IDENTITY = ["Applied AI", "Data Engineering", "Autonomous Systems"];

type Poster = { src: string; width: number };
const srcSet = (list: readonly Poster[]) => list.map((p) => `${p.src} ${p.width}w`).join(", ");
const last = (list: readonly Poster[]) => list[list.length - 1].src;
const layout = film.portraitLayout as { head_top_px: number; subject_height_px: number } | null;

export const INTRO = {
  /** Seconds on the film's own clock: KOVURI as his hand comes down from the sunglasses, then the roles. */
  beats: film.beats,
  durationS: film.durationS,
  /** Portrait screens get the 9:16 composition; everything else the 16:9 one. */
  portraitQuery: "(max-aspect-ratio: 1/1)",
  desktop: { first: last(film.posters.desktopFirst), firstSrcSet: srcSet(film.posters.desktopFirst), end: last(film.posters.desktopEnd), endSrcSet: srcSet(film.posters.desktopEnd) },
  mobile: { first: last(film.posters.portraitFirst), firstSrcSet: srcSet(film.posters.portraitFirst), end: last(film.posters.portraitEnd), endSrcSet: srcSet(film.posters.portraitEnd) },
  /** Intrinsic sizes of the two compositions (all posters of one composition share its aspect ratio). */
  desktopSize: { width: 1600, height: 900 },
  mobileSize: layout ? { width: 1080, height: 1920 } : { width: 608, height: 1080 },
  /** Portrait: where his face sits, as a fraction of the frame's height (the home band centres on it). */
  mobileFaceY: layout ? (layout.head_top_px + 0.07 * layout.subject_height_px) / 1920 : 0.12,
} as const;

/** One encode of the film. List order is preference: the first playable one at the chosen size wins. */
export type Rendition = { src: string; type: string; width: number; height: number; portrait?: boolean; /** only for slow connections */ lite?: boolean };

export const RENDITIONS: readonly Rendition[] = film.renditions as Rendition[];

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
