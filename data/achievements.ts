// Recruiter impact numbers. Each one must appear verbatim in a bullet in data/experience.ts;
// the check below fails the build if a bullet changes and a number would drift.
import { experience } from "./experience";

export type Achievement = { value: string; label: string; experienceId: string; match: string };

const RAW: Achievement[] = [
  { value: "75,000+", label: "monthly inventory and order records analyzed in SQL", experienceId: "uline", match: "75,000+ monthly" },
  { value: "15 hrs", label: "of manual reporting work saved every week", experienceId: "uline", match: "15 hours of manual work a week" },
  { value: "30%", label: "faster reporting turnaround from KPI dashboards", experienceId: "uline", match: "reporting turnaround by 30%" },
  { value: "22%", label: "fewer procurement reporting discrepancies", experienceId: "uline", match: "discrepancies by 22%" },
  { value: "15%", label: "lower demand-forecast error than baseline", experienceId: "uline", match: "forecast error by 15%" },
  { value: "18%", label: "fewer billing discrepancies from SQL validation", experienceId: "worldpay", match: "billing discrepancies by 18%" },
];

for (const a of RAW) {
  const role = experience.find((e) => e.id === a.experienceId);
  if (!role?.bullets.some((b) => b.includes(a.match))) {
    throw new Error(`achievements: "${a.match}" not found in ${a.experienceId} bullets`);
  }
}

export const achievements = RAW.map((a) => ({ ...a, company: experience.find((e) => e.id === a.experienceId)!.company }));

/** Verbatim from the resume's professional summary. */
export const experienceSummary = "2+ years of Python and SQL experience in supply chain and payments";
