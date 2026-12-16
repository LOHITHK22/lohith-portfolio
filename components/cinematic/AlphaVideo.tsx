"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Drop-in layer for future transparent footage of the subject (for example a short real walk-in clip).
 * Uses the browsers' native alpha video: VP9 WebM with alpha (Chrome, Edge, Firefox) and HEVC with alpha
 * (Safari, .mov/.mp4 tagged hvc1). No WebGL compositor, no frame processing.
 *
 * The still `poster` (an RGBA WebP such as the hero cut-out) is always rendered first and stays when:
 * the visitor prefers reduced motion, data saver is on, the browser can play neither source, or playback
 * fails. So the hero never depends on the video. See docs/ASSET_REQUIREMENTS.md for the footage spec.
 */
export function AlphaVideo({
  webm,
  hevc,
  poster,
  alt,
  className,
  loop = false,
}: {
  webm: string;
  hevc?: string;
  poster: string;
  alt: string;
  className?: string;
  loop?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [play, setPlay] = useState(false);

  useEffect(() => {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || nav.connection?.saveData) return;
    const v = document.createElement("video");
    const ok = v.canPlayType('video/webm; codecs="vp09.00.10.08"') || (hevc && v.canPlayType('video/mp4; codecs="hvc1"'));
    if (ok) setPlay(true);
  }, [hevc]);

  return (
    <div className={className} style={{ position: "relative" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- poster must render before any script runs */}
      <img src={poster} alt={alt} style={{ width: "100%", height: "100%", objectFit: "contain", objectPosition: "bottom" }} />
      {play && (
        <video
          ref={ref}
          aria-hidden="true"
          autoPlay
          muted
          playsInline
          loop={loop}
          preload="auto"
          poster={poster}
          onError={() => setPlay(false)}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", objectPosition: "bottom" }}
        >
          {hevc && <source src={hevc} type='video/mp4; codecs="hvc1"' />}
          <source src={webm} type="video/webm" />
        </video>
      )}
    </div>
  );
}
