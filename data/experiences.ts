// The three primary experiences offered after the intro (app/page.tsx), plus the AI Lab (/explorer),
// which is reached from Developer and Visitor rather than from the selector. Copy from the v2 briefs.
export type ExperienceId = "recruiter" | "developer" | "visitor" | "explorer";

export type ExperienceMode = {
  id: ExperienceId;
  num: string;
  /** Portal headline (one word, so it never wraps awkwardly). */
  title: string;
  /** The visitor's own words, used in the Switch menu and command search. */
  tagline: string;
  description: string;
  cta: string;
  href: `/${ExperienceId}`;
  /** Short name used in navigation ("Recruiter view"). */
  label: string;
};

/** Exactly three primary experiences. */
export const experienceModes: ExperienceMode[] = [
  {
    id: "recruiter",
    num: "01",
    title: "Recruiter",
    tagline: "I'm hiring.",
    description: "Experience, achievements, resume and hiring information.",
    cta: "View professional profile",
    href: "/recruiter",
    label: "Recruiter",
  },
  {
    id: "developer",
    num: "02",
    title: "Developer",
    tagline: "I'm a developer.",
    description: "Architecture, source code, AI agents and engineering demos.",
    cta: "Explore my systems",
    href: "/developer",
    label: "Developer",
  },
  {
    id: "visitor",
    num: "03",
    title: "Visitor",
    tagline: "I'm just looking around.",
    description: "Personal journey, creative work and interactive storytelling.",
    cta: "Discover my story",
    href: "/visitor",
    label: "Visitor",
  },
];

/** The AI Lab: not a primary option, linked from Developer and Visitor (and the command menu). */
export const aiLab: ExperienceMode = {
  id: "explorer",
  num: "04",
  title: "AI Lab",
  tagline: "I want to try something.",
  description: "Try AI systems and engineering challenges.",
  cta: "Enter the AI Lab",
  href: "/explorer",
  label: "AI Lab",
};

export const allExperienceModes: ExperienceMode[] = [...experienceModes, aiLab];
