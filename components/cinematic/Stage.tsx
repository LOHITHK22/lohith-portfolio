import ReactDOM from "react-dom";
import { profile } from "@/data/profile";

// Fixed positions (not Math.random) so server and client markup match.
const DUST = [
  [12, 78, 0], [22, 64, 2.1], [31, 86, 4.4], [38, 70, 1.2], [46, 82, 6.3], [55, 74, 3.1], [61, 88, 5.2],
  [68, 66, 0.7], [74, 80, 7.4], [81, 72, 2.8], [88, 84, 4.9], [17, 90, 6.8], [50, 92, 1.9], [92, 62, 5.9],
] as const;

// Pre-cleaned, pre-sized WebP set made by scripts/assets/refine-portrait.py. Served as static files, so the
// hero never waits on a runtime image optimizer.
const HERO = [480, 720, 960, 1254].map((w) => `/images/hero/lohith-hero-${w}.webp ${w}w`).join(", ");

// One `sizes` for both variants, so the intro and the home band share one preload and one download.
const SIZES = "(max-width: 640px) 100vw, 78vh";

export const IDENTITY = ["Applied AI", "Data Engineering", "Autonomous Systems"];

/**
 * The signature composition: warm key light, textured backdrop, smoke, the LOHITH wordmark BEHIND the
 * cut-out portrait (a real RGBA matte, cleaned by scripts/assets/refine-portrait.py), a contact shadow
 * on the floor, a warm rim light, foreground haze, dust, vignette and film grain. The camera layer
 * drifts with the pointer (--cx/--cy). Photograph pixels are never moved or warped; only CSS light. Pure markup + CSS (app/design-system.css), so it renders without
 * JavaScript and without WebGL. `band` is the shorter version used at the top of the home page.
 */
export function Stage({ variant = "full", priority = false }: { variant?: "full" | "band"; priority?: boolean }) {
  const band = variant === "band";
  const sizes = SIZES;
  // Same preload next/image emits for priority images (the portrait is the LCP element on "/").
  if (priority) ReactDOM.preload("/images/hero/lohith-hero-960.webp", { as: "image", imageSrcSet: HERO, imageSizes: sizes, fetchPriority: "high" } as Parameters<typeof ReactDOM.preload>[1]);
  return (
    <div
      className="stage grain h-full w-full"
      style={band ? ({ ["--t-hero" as string]: "clamp(5.5rem, 1rem + 18vw, min(15rem, 22svh))" } as React.CSSProperties) : undefined}
      data-stage
    >
      <div className="stage__light" />
      <div className="stage__texture" />
      <div className="stage__smoke" />
      <div className="stage__camera">
        <div aria-hidden="true" className="stage__word">LOHITH</div>
        <div aria-hidden="true" className="stage__reflect">LOHITH</div>
        <div className="stage__floor" />
        <div className="stage__subject" style={band ? { width: "min(40svh, 70vw)" } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element -- static responsive set, see HERO */}
          <img
            src="/images/hero/lohith-hero-960.webp"
            srcSet={HERO}
            sizes={sizes}
            alt={profile.heroPortrait.alt}
            width={profile.heroPortrait.width}
            height={profile.heroPortrait.height}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            {...(priority ? { fetchpriority: "high" } : {})}
          />
          <span className="stage__rim" />
        </div>
        <div className="stage__haze" />
      </div>
      <div aria-hidden="true" className="stage__dust">
        {DUST.map(([x, y, d], i) => (
          <i key={i} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }} />
        ))}
      </div>
      <div className="stage__vignette" />
      {!band && (
        <div className="stage__second">
          <span aria-hidden="true" className="stage__kovuri">KOVURI</span>
          <p className="stage__roles">
            {IDENTITY.map((r) => (
              <span key={r}>{r.toUpperCase()}</span>
            ))}
          </p>
        </div>
      )}
    </div>
  );
}
