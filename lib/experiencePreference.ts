// Local, opt-out preference storage for the experience selector and intro. Nothing here is sent
// anywhere; there is no tracking or fingerprinting. Keys are versioned so a future format change
// can ignore old values instead of misreading them.
import type { ExperienceId } from "@/data/experiences";

export const PREF_KEY = "lk.experience.v1";
export const REMEMBER_KEY = "lk.experience.remember.v1";
export const INTRO_SEEN_KEY = "lk.intro.seen.v1";

const IDS: ExperienceId[] = ["recruiter", "developer", "visitor", "explorer"];

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback; // storage disabled (private mode, blocked cookies)
  }
}

export const rememberEnabled = () => safe(() => localStorage.getItem(REMEMBER_KEY) !== "off", true);

export function setRemember(on: boolean) {
  safe(() => {
    localStorage.setItem(REMEMBER_KEY, on ? "on" : "off");
    if (!on) localStorage.removeItem(PREF_KEY);
  }, undefined);
}

export function getPreference(): ExperienceId | null {
  return safe(() => {
    const v = localStorage.getItem(PREF_KEY) as ExperienceId | null;
    return v && IDS.includes(v) ? v : null;
  }, null);
}

export function savePreference(id: ExperienceId) {
  if (rememberEnabled()) safe(() => localStorage.setItem(PREF_KEY, id), undefined);
}

export const markIntroSeen = () => safe(() => localStorage.setItem(INTRO_SEEN_KEY, "1"), undefined);

/**
 * Runs inline before first paint (app/page.tsx) so a returning visitor never sees a flash of the
 * intro. `?intro=replay` forces it; `?intro=skip` suppresses it. Kept tiny and dependency-free.
 */
export const introGateScript = `(function(){try{var q=new URLSearchParams(location.search).get('intro');var seen=localStorage.getItem('${INTRO_SEEN_KEY}');var rm=matchMedia('(prefers-reduced-motion: reduce)').matches;if(q!=='replay'&&(seen||rm||q==='skip'))document.documentElement.setAttribute('data-intro','skip');}catch(e){}})();`;
