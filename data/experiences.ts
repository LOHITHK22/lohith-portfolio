// The four visitor experiences offered after the intro (app/page.tsx). Copy from the v2 briefs.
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

export const experienceModes: ExperienceMode[] = [
  {
    id: "recruiter",
    num: "01",
    title: "Recruiter",
    tagline: "I'm hiring.",
    description: "Experience, impact and resume.",
    cta: "View professional profile",
    href: "/recruiter",
    label: "Recruiter",
  },
  {
    id: "developer",
    num: "02",
    title: "Developer",
    tagline: "I'm a developer.",
    description: "Architecture, code and engineering decisions.",
    cta: "Explore my systems",
    href: "/developer",
    label: "Developer",
  },
  {
    id: "visitor",
    num: "03",
    title: "Visitor",
    tagline: "I'm just looking around.",
    description: "My story, background and journey.",
    cta: "Discover my story",
    href: "/visitor",
    label: "Visitor",
  },
  {
    id: "explorer",
    num: "04",
    title: "Explorer",
    tagline: "I want to try something.",
    description: "Try AI systems and engineering challenges.",
    cta: "Enter the AI Lab",
    href: "/explorer",
    label: "Explorer",
  },
];
