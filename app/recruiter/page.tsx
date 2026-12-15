import type { Metadata } from "next";
import { profile } from "@/data/profile";
import { ExperienceNav } from "@/components/navigation/ExperienceNav";
import { RecruiterProfile } from "@/components/recruiter/RecruiterProfile";
import { ExperienceExtras } from "@/components/shared/ExperienceExtras";

export const metadata: Metadata = {
  title: { absolute: `${profile.name} | Experience, Projects & Resume` },
  description: `${profile.name}: ${profile.currentStatus}. Experience, measured results, selected projects, skills, education and resume.`,
  alternates: { canonical: "/recruiter" },
};

export default function RecruiterPage() {
  return (
    <div className="min-h-screen bg-r-bg">
      <ExperienceNav
        mode="recruiter"
        theme="ivory"
        links={[
          { href: "#impact", label: "Impact" },
          { href: "#experience", label: "Experience" },
          { href: "#projects", label: "Projects" },
          { href: "#skills", label: "Skills" },
          { href: "#education", label: "Education" },
          { href: "#contact", label: "Contact" },
        ]}
      />
      <RecruiterProfile />
      <ExperienceExtras mode="recruiter" />
    </div>
  );
}
