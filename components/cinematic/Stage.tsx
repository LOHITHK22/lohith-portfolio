import Image from "next/image";
import { profile } from "@/data/profile";

// Fixed positions (not Math.random) so server and client markup match.
const DUST = [
  [12, 78, 0], [22, 64, 2.1], [31, 86, 4.4], [38, 70, 1.2], [46, 82, 6.3], [55, 74, 3.1], [61, 88, 5.2],
  [68, 66, 0.7], [74, 80, 7.4], [81, 72, 2.8], [88, 84, 4.9], [17, 90, 6.8], [50, 92, 1.9], [92, 62, 5.9],
] as const;

export const IDENTITY = ["Applied AI", "Data Engineering", "Autonomous Systems"];

/**
 * The signature composition: warm key light, smoke, the LOHITH wordmark BEHIND the cut-out
 * portrait (a real RGBA matte, public/images/lohith-cinematic.webp), a floor reflection, dust,
 * vignette and film grain. Pure markup + CSS (app/design-system.css), so it renders without
 * JavaScript and without WebGL. `band` is the shorter version used at the top of the home page.
 */
export function Stage({ variant = "full", priority = false }: { variant?: "full" | "band"; priority?: boolean }) {
  const band = variant === "band";
  return (
    <div
      className="stage grain h-full w-full"
      style={band ? ({ ["--t-hero" as string]: "clamp(5.5rem, 1rem + 18vw, 15rem)" } as React.CSSProperties) : undefined}
      data-stage
    >
      <div className="stage__light" />
      <div className="stage__smoke" />
      <div aria-hidden="true" className="stage__word">LOHITH</div>
      <div aria-hidden="true" className="stage__reflect">LOHITH</div>
      <div className="stage__subject" style={band ? { width: "min(42svh, 70vw)" } : undefined}>
        <Image
          src={profile.heroPortrait.src}
          alt={profile.heroPortrait.alt}
          width={profile.heroPortrait.width}
          height={profile.heroPortrait.height}
          priority={priority}
          sizes={band ? "(max-width: 640px) 80vw, 46vh" : "(max-width: 640px) 118vw, 78vh"}
        />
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
