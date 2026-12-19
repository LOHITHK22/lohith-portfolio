import { test, expect } from "@playwright/test";
import { RENDITIONS, pickIntroRendition, type Rendition, type Viewer } from "../../components/cinematic/introMedia";

// A candidate ladder (as the intro lab tests it) next to the approved one shipped in RENDITIONS.
const AV1 = 'video/webm; codecs="av01.0.12M.08"';
const H264 = 'video/mp4; codecs="avc1.640033"';
const LADDER: Rendition[] = [
  ...[3840, 2560, 1920].flatMap((w) => [
    { src: `/v/${w}.webm`, type: AV1, width: w, height: (w * 9) / 16 },
    { src: `/v/${w}.mp4`, type: H264, width: w, height: (w * 9) / 16 },
  ]),
  { src: "/v/portrait.webm", type: AV1, width: 1080, height: 1920, portrait: true },
  { src: "/v/portrait.mp4", type: H264, width: 1080, height: 1920, portrait: true },
];
const all = () => true;
const view = (v: Partial<Viewer>): Viewer => ({ portrait: false, width: 1440, height: 900, dpr: 1, canPlay: all, ...v });

test.describe("intro rendition choice", () => {
  test("the shipped list (Phase 4.7 cut b): AV1 first, H.264 when only it plays, portrait cut on phones, lite on slow links", () => {
    const avc = (t: string) => t.includes("avc1");
    expect(pickIntroRendition(RENDITIONS, view({}))!.src).toBe("/video/intro-v3/b-1080-av1-crf30.webm");
    expect(pickIntroRendition(RENDITIONS, view({ width: 3840, height: 2160 }))!.src).toBe("/video/intro-v3/b-2160-av1-crf30.webm");
    expect(pickIntroRendition(RENDITIONS, view({ canPlay: avc }))!.src).toBe("/video/intro-v3/b-1080-h264-crf20.mp4");
    // 4K screen without AV1 or HEVC: the 1080p H.264 file, the only H.264 encode shipped for landscape.
    expect(pickIntroRendition(RENDITIONS, view({ width: 3840, height: 2160, canPlay: avc }))!.src).toBe("/video/intro-v3/b-1080-h264-crf20.mp4");
    expect(pickIntroRendition(RENDITIONS, view({ portrait: true, width: 390, height: 844, dpr: 3 }))!.src).toBe("/video/intro-v3/b-portrait-av1-crf30.webm");
    expect(pickIntroRendition(RENDITIONS, view({ width: 3840, height: 2160, effectiveType: "3g" }))!.src).toBe("/video/intro-v3/b-1080-av1-crf38.webm");
    // Nothing reports playable (old browser): the last, most compatible regular source is tried.
    expect(pickIntroRendition(RENDITIONS, view({ canPlay: () => false }))!.src).toBe("/video/intro-v3/b-1080-h264-crf20.mp4");
  });

  test("size follows device pixels across the covered film: 4K, 1440p, 1080p", () => {
    expect(pickIntroRendition(LADDER, view({ width: 3840, height: 2160 }))!.width).toBe(3840);
    expect(pickIntroRendition(LADDER, view({ width: 1920, height: 1080, dpr: 2 }))!.width).toBe(3840); // 4K laptop/5K panel
    expect(pickIntroRendition(LADDER, view({ width: 2560, height: 1440 }))!.width).toBe(2560);
    expect(pickIntroRendition(LADDER, view({ width: 1920, height: 1080 }))!.width).toBe(1920);
    expect(pickIntroRendition(LADDER, view({ width: 1366, height: 768 }))!.width).toBe(1920);
    // A tall window crops the 16:9 film's sides, so it needs more width than the window itself.
    expect(pickIntroRendition(LADDER, view({ width: 1200, height: 1300 }))!.width).toBe(2560);
  });

  test("codec preference is list order among what plays", () => {
    expect(pickIntroRendition(LADDER, view({ width: 1920, height: 1080 }))!.type).toBe(AV1);
    expect(pickIntroRendition(LADDER, view({ width: 1920, height: 1080, canPlay: (t) => t === H264 }))!.type).toBe(H264);
  });

  test("phones get the portrait encode; slow networks the smallest; Data Saver none (still frame)", () => {
    expect(pickIntroRendition(LADDER, view({ portrait: true, width: 390, height: 844, dpr: 3 }))!.src).toBe("/v/portrait.webm");
    expect(pickIntroRendition(LADDER, view({ width: 3840, height: 2160, effectiveType: "3g" }))!.width).toBe(1920);
    expect(pickIntroRendition(LADDER, view({ width: 3840, height: 2160, effectiveType: "2g" }))!.width).toBe(1920);
    expect(pickIntroRendition(LADDER, view({ width: 3840, height: 2160, effectiveType: "4g" }))!.width).toBe(3840);
    expect(pickIntroRendition(LADDER, view({ saveData: true }))).toBeNull();
  });
});

test("a lite encode is used only on slow connections, in the right orientation", () => {
  const withLite: Rendition[] = [
    ...LADDER,
    { src: "/v/lite.webm", type: AV1, width: 1920, height: 1080, lite: true },
    { src: "/v/lite-portrait.webm", type: AV1, width: 1080, height: 1920, portrait: true, lite: true },
  ];
  expect(pickIntroRendition(withLite, view({ width: 3840, height: 2160, effectiveType: "3g" }))!.src).toBe("/v/lite.webm");
  expect(pickIntroRendition(withLite, view({ portrait: true, width: 390, height: 844, dpr: 3, effectiveType: "2g" }))!.src).toBe("/v/lite-portrait.webm");
  expect(pickIntroRendition(withLite, view({ width: 1366, height: 768 }))!.src).toBe("/v/1920.webm"); // never chosen otherwise
  // A lite encode this browser cannot play falls back to the smallest regular one.
  expect(pickIntroRendition(withLite, view({ width: 3840, height: 2160, effectiveType: "3g", canPlay: (t) => t === H264 }))!.src).toBe("/v/1920.mp4");
});
