"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, Command, FileText, MessageCircle } from "lucide-react";
import { allExperienceModes, type ExperienceId } from "@/data/experiences";
import { profile } from "@/data/profile";
import { savePreference } from "@/lib/experiencePreference";
import { track } from "@/lib/analytics";
import { openAsk } from "@/lib/askEvents";

export type NavLink = { href: string; label: string };
type Theme = "ivory" | "graphite" | "cinema";

const THEMES: Record<Theme, { bar: string; link: string; menu: string; mark: string }> = {
  ivory: { bar: "bg-r-bg/90 text-r-fg border-r-line", link: "text-r-fg2 hover:text-r-fg", menu: "bg-white text-r-fg border-r-line", mark: "text-r-accent" },
  graphite: { bar: "bg-d-bg/90 text-d-fg border-d-line", link: "text-d-fg2 hover:text-d-fg", menu: "bg-d-bg2 text-d-fg border-d-line", mark: "text-d-green" },
  cinema: { bar: "bg-cine-bg/80 text-cine-fg border-cine-line", link: "text-cine-fg2 hover:text-cine-fg", menu: "bg-cine-bg2 text-cine-fg border-cine-line", mark: "text-cine-hi" },
};

/**
 * One header for every experience: home, section links for the current mode, resume, the
 * command menu, and a persistent "Switch experience" menu (native <details>, so it works with
 * keyboard and screen readers without extra script). Visiting a mode records it as the local
 * preference unless the visitor turned remembering off.
 */
export function ExperienceNav({ mode, theme, links }: { mode?: ExperienceId; theme: Theme; links: NavLink[] }) {
  const t = THEMES[theme];
  const menu = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (mode) savePreference(mode);
  }, [mode]);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);
  useEffect(() => {
    const close = (e: KeyboardEvent | MouseEvent) => {
      const el = menu.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) {
        el.open = false;
        if (e instanceof KeyboardEvent) el.querySelector("summary")?.focus();
      }
    };
    window.addEventListener("keydown", close);
    window.addEventListener("click", close);
    return () => {
      window.removeEventListener("keydown", close);
      window.removeEventListener("click", close);
    };
  }, []);

  return (
    <header className={`no-print sticky top-0 z-40 border-b backdrop-blur-md ${t.bar}`}>
      <div className="shell-wide flex h-14 items-center gap-3 sm:gap-5">
        <Link href="/?intro=skip" className="cine-focus flex min-h-[44px] items-center gap-2 rounded-sm font-anton text-lg uppercase tracking-wide" aria-label={`${profile.name}, home`}>
          {/* The name is an aria-label: hidden text inside a flex link is read with a stray space. It starts with the visible name. */}
          <span aria-hidden="true" className={t.mark}>LK</span>
          <span aria-hidden="true" className="hidden sm:inline">{profile.name}</span>
        </Link>
        <nav aria-label="Sections" className="hidden flex-1 items-center gap-5 text-sm lg:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className={`cine-focus rounded-sm py-1 ${t.link}`}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <a
            href={profile.resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("resume_view_click", { source: `nav_${mode ?? "page"}` })}
            className={`cine-focus inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium ${t.link}`}
          >
            <FileText aria-hidden="true" className="h-4 w-4" /> <span className="max-[379px]:sr-only">Resume</span>
          </a>
          <button
            type="button"
            onClick={openAsk}
            aria-haspopup="dialog"
            className={`cine-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full px-2 text-sm font-medium sm:px-3 ${t.link}`}
          >
            {/* Icon-only on phones; the accessible name is always the full "Ask Lohith". */}
            <MessageCircle aria-hidden="true" className={`h-4 w-4 ${t.mark}`} />
            <span className="sr-only md:not-sr-only">Ask Lohith</span>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("open-command-palette"))}
            className={`cine-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-full px-2 text-xs ${t.link}`}
            aria-label="Open command menu (Control or Command + K)"
          >
            <Command aria-hidden="true" className="h-4 w-4" /> <span className="hidden font-mono md:inline">K</span>
          </button>
          <details ref={menu} className="relative">
            <summary className={`cine-focus flex min-h-[44px] cursor-pointer list-none items-center gap-1 rounded-full border px-3 text-sm [&::-webkit-details-marker]:hidden ${t.bar}`}>
              <span className="hidden sm:inline">Switch experience</span>
              <span className="sm:hidden">Switch</span>
              <ChevronDown aria-hidden="true" className="h-4 w-4" />
            </summary>
            <div className={`absolute right-0 mt-2 w-72 rounded-md border p-2 shadow-2xl ${t.menu}`}>
              {allExperienceModes.map((m) => (
                <Link
                  key={m.id}
                  href={m.href}
                  aria-current={m.id === mode ? "page" : undefined}
                  className="cine-focus flex min-h-[44px] flex-col justify-center rounded px-3 py-2 hover:bg-black/5 aria-[current=page]:opacity-60"
                >
                  <span className="text-sm font-semibold">{m.label}{m.id === mode ? " (current)" : ""}</span>
                  <span className="text-xs opacity-75">{m.tagline}</span>
                </Link>
              ))}
              <Link href="/?intro=skip" className="cine-focus mt-1 flex min-h-[44px] items-center rounded border-t border-current/10 px-3 text-xs opacity-80 hover:opacity-100">
                Back to the start
              </Link>
            </div>
          </details>
        </div>
      </div>
      {links.length > 0 && (
        <nav aria-label="Sections (compact)" className="no-scrollbar flex gap-4 overflow-x-auto px-5 pb-2 text-sm [mask-image:linear-gradient(90deg,#000_85%,transparent)] lg:hidden">
          {links.map((l) => (
            <a key={l.href} href={l.href} className={`cine-focus inline-flex min-h-[36px] shrink-0 items-center ${t.link}`}>
              {l.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
