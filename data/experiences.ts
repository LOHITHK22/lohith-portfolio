// The four visitor experiences offered after the intro (app/page.tsx). Copy from the v2 brief.
export type ExperienceId = "recruiter" | "developer" | "visitor" | "explorer";

export type ExperienceMode = {
  id: ExperienceId;
  num: string;
  title: string;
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
    title: "I'm hiring.",
    description: "Experience, accomplishments, resume and contact information.",
    cta: "View professional profile",
    href: "/recruiter",
    label: "Recruiter",
  },
  {
    id: "developer",
    num: "02",
    title: "I'm a developer.",
    description: "Architecture, source code, engineering decisions and testing.",
    cta: "Explore the engineering",
    href: "/developer",
    label: "Developer",
  },
  {
    id: "visitor",
    num: "03",
    title: "I'm just looking around.",
    description: "My story, interests and the things I build.",
    cta: "Discover my journey",
    href: "/visitor",
    label: "Visitor",
  },
  {
    id: "explorer",
    num: "04",
    title: "I want to try something.",
    description: "Interactive AI demonstrations, agents and engineering challenges.",
    cta: "Enter the AI Lab",
    href: "/explorer",
    label: "Explorer",
  },
];
