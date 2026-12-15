// Milestones for the visitor "time machine". Dates are derived from data/experience.ts and
// data/education.ts so they can never drift from the resume-sourced facts. Only years with a
// documented event appear; no events are invented for gaps.
import { experience } from "./experience";
import { education } from "./education";

export type Milestone = { id: string; year: number; title: string; detail: string };

function years(period: string): [number, number | null] {
  const found = period.match(/\d{4}/g) ?? [];
  return [Number(found[0]), found[1] ? Number(found[1]) : null];
}

const byId = <T extends { id: string }>(list: T[], id: string) => {
  const item = list.find((x) => x.id === id);
  if (!item) throw new Error(`timeline: missing ${id}`);
  return item;
};

const mgr = byId(education, "mgr");
const rowan = byId(education, "rowan");
const worldpay = byId(experience, "worldpay");
const uline = byId(experience, "uline");

export const milestones: Milestone[] = [
  { id: "btech-start", year: years(mgr.period)[0], title: "Information Technology", detail: `Began a ${mgr.degree} at ${mgr.institution}, ${mgr.location}.` },
  { id: "worldpay", year: years(worldpay.period)[0], title: `${worldpay.role}, Worldpay`, detail: worldpay.summary },
  { id: "btech-end", year: years(mgr.period)[1]!, title: "Degree complete", detail: `Finished the ${mgr.degree}. Worldpay ran until ${worldpay.period.split("–")[1].trim()}.` },
  { id: "ms-start", year: years(rowan.period)[0], title: "Data Science", detail: `Started an ${rowan.degree} at ${rowan.institution} (${rowan.detail}).` },
  { id: "ms-end", year: years(rowan.period)[1]!, title: "Master's complete", detail: `Completed the ${rowan.degree}, ${rowan.period}.` },
  { id: "uline", year: years(uline.period)[0], title: `${uline.role}, ${uline.company}`, detail: uline.summary },
  {
    id: "agents",
    year: 2026,
    // PipelineMedic AI's public repository was last updated in 2026 (verified against GitHub, Oct 2026).
    title: "Agents that repair pipelines",
    detail: "Built PipelineMedic AI: deterministic detectors, an LLM that proposes typed repairs, and a policy that sends risky fixes to a human.",
  },
];
