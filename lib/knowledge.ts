// Local knowledge search for "Ask Lohith". Every document is assembled from the approved data
// files (no other text), so an answer can only restate something already on the site. Used when
// the live model (/api/ask) is not configured or fails, and always for source links.
import { profile } from "@/data/profile";
import { experience } from "@/data/experience";
import { education, certifications } from "@/data/education";
import { flagshipProjects, secondaryProjects } from "@/data/projects";
import { caseStudies } from "@/data/caseStudies";
import { skillGroups } from "@/data/skills";
import { unpublishedProjects } from "@/data/unpublishedProjects";
import type { ExperienceId } from "@/data/experiences";

export type KnowledgeDoc = {
  id: string;
  title: string;
  answer: string;
  technical?: string;
  demo?: { label: string; href: string };
  keywords: string;
  source: { label: string; href: string };
};

export function buildKnowledge(): KnowledgeDoc[] {
  const docs: KnowledgeDoc[] = [
    {
      id: "about",
      title: "Who is Lohith",
      answer: `${profile.name} is a data analyst working across data engineering and AI systems. ${profile.heroParagraph}`,
      keywords: "who about summary introduce background overview applied ai",
      source: { label: "Visitor story", href: "/visitor" },
    },
    {
      id: "current",
      title: "Current role",
      answer: `${profile.currentStatus}.`,
      keywords: "current now job role position employer working today status open available",
      source: { label: "Experience", href: "/recruiter#experience" },
    },
    {
      id: "location",
      title: "Location",
      answer: `He is based in ${profile.location}. ${profile.locationNote}. Work authorization is not listed on this site; please ask him directly.`,
      keywords: "location where based live city relocate relocation authorization visa sponsorship",
      source: { label: "Contact", href: "/recruiter#contact" },
    },
    {
      id: "contact",
      title: "Contact",
      answer: `Email ${profile.email}, or LinkedIn at ${profile.linkedinLabel}. The recruiter page also has a downloadable contact card.`,
      keywords: "contact email reach hire interview linkedin message talk phone",
      source: { label: "Contact", href: "/recruiter#contact" },
    },
    {
      id: "resume",
      title: "Resume",
      answer: "The resume is a one-page PDF you can open or download from any page's header.",
      keywords: "resume cv pdf download",
      source: { label: "Resume (PDF)", href: profile.resumeUrl },
    },
    {
      id: "education",
      title: "Education",
      answer: education.map((e) => `${e.degree}, ${e.institution} (${e.period})`).join("; ") + ".",
      keywords: "education degree master masters university college school study studied rowan data science btech bachelor",
      source: { label: "Education", href: "/recruiter#education" },
    },
    {
      id: "certifications",
      title: "Certifications",
      answer: `Certifications: ${certifications.map((c) => c.name).join("; ")}.`,
      keywords: "certification certifications certified aws cloud power bi credential",
      source: { label: "Certifications", href: "/recruiter#education" },
    },
    {
      id: "skills",
      title: "Skills",
      answer: skillGroups.map((g) => `${g.label}: ${g.skills.join(", ")}`).join(". ") + ".",
      keywords: "skills stack tools technologies languages know python sql " + skillGroups.flatMap((g) => g.skills).join(" "),
      source: { label: "Skills", href: "/recruiter#skills" },
    },
    {
      id: "demos",
      title: "Interactive demos",
      answer: "You can play a simulated pipeline incident, solve SQL data-quality cases in your browser, step through an agent orchestration trace, and meet a scripted team of seven narrated agent characters.",
      demo: { label: "Open the AI Lab", href: "/explorer" },
      keywords: "demo demos try play interactive lab playground game simulation sql incident agent team",
      source: { label: "AI Lab", href: "/explorer" },
    },
  ];

  for (const e of experience) {
    docs.push({
      id: `exp-${e.id}`,
      title: `${e.role} at ${e.company}`,
      answer: `${e.role} at ${e.company}, ${e.period}. ${e.summary} ${e.bullets.slice(0, 2).join(" ")}`,
      technical: `Tools: ${e.tech.join(", ")}. ${e.bullets.slice(2).join(" ")}`,
      keywords: `${e.company} ${e.role} experience work job ${e.tech.join(" ")} ${e.bullets.join(" ")}`,
      source: { label: `${e.company} experience`, href: "/recruiter#experience" },
    });
  }

  for (const p of flagshipProjects) {
    const study = caseStudies[p.id];
    docs.push({
      id: `project-${p.id}`,
      title: p.name,
      answer: `${p.name}: ${p.tagline}. ${p.impact}`,
      technical: `Architecture: ${p.architecture}. Stack: ${p.tech.join(", ")}.${study ? ` Key decision: ${study.decisions[0].title}. ${study.decisions[0].body} Limitation: ${study.limitations[0]}` : ""}`,
      demo: p.id === "pipelinemedic-ai" ? { label: "Play the incident simulation", href: "/playground/incident-commander" } : undefined,
      keywords: `project ${p.name} ${p.id.replace(/-/g, " ")} ${p.tech.join(" ")} ${p.problem} ${p.challenge}`,
      source: p.githubUrl ? { label: "Repository", href: p.githubUrl } : { label: "Case study", href: `/projects/${p.id}` },
    });
  }

  for (const p of secondaryProjects) {
    docs.push({
      id: `repo-${p.id}`,
      title: p.name,
      answer: `${p.name}: ${p.description} ${p.whyItMatters}`,
      keywords: `project repo ${p.name.replace(/-/g, " ")} ${p.stack} ${p.description}`,
      source: { label: "Repository", href: p.githubUrl },
    });
  }

  for (const p of unpublishedProjects) {
    docs.push({
      id: `unpublished-${p.id}`,
      title: p.name,
      answer: `${p.name}: ${p.summary} Its repository is private and no results are published yet, so nothing about it can be verified on this site.`,
      keywords: `project ${p.name} ${p.id.replace(/-/g, " ")} ${p.scope.join(" ")}`,
      source: { label: `${p.name} page`, href: `/projects/${p.id}` },
    });
  }
  return docs;
}

const STOP = new Set("a an and are as at be by can could did do does for from has have he him his how i in is it its me my of on or tell that the their them there this to was what when where which who why will with you your about lohith kovuri".split(" "));
const ALIAS: Record<string, string> = { cv: "resume", job: "work", jobs: "work", employer: "work", worked: "work", degree: "education", masters: "education", hire: "contact", email: "contact", certs: "certifications", cert: "certification", projects: "project", tools: "skills", stack: "skills" };

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#. ]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/\.$/, ""))
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => ALIAS[w] ?? w);
}

export function search(question: string, docs: KnowledgeDoc[]): { doc: KnowledgeDoc; score: number } | null {
  const q = tokens(question);
  if (!q.length) return null;
  let best: { doc: KnowledgeDoc; score: number } | null = null;
  for (const doc of docs) {
    const title = new Set(tokens(doc.title));
    const kw = new Set(tokens(doc.keywords));
    let score = 0;
    for (const w of q) score += title.has(w) ? 3 : kw.has(w) ? 1.5 : 0;
    if (!best || score > best.score) best = { doc, score };
  }
  return best && best.score >= 1.5 ? best : null;
}

export const NO_ANSWER = `I don't have that in this site's content, so I won't guess. Please ask Lohith directly at ${profile.email}.`;

/** Phrase one document for the visitor's chosen experience. */
export function answerFor(question: string, mode: ExperienceId, docs = buildKnowledge()) {
  const hit = search(question, docs);
  if (!hit) return { text: NO_ANSWER, source: { label: "Contact", href: "/recruiter#contact" }, demo: undefined };
  const { doc } = hit;
  // A sentence ends after a lowercase letter, digit, % or ")" — so "M.S." and "Dr. MGR" stay whole.
  const sentences = doc.answer.split(/(?<=[a-z0-9%)][.!?])(?<!\bDr\.)\s+/);
  const text =
    mode === "recruiter" ? sentences.slice(0, 2).join(" ").trim()
    : mode === "developer" ? `${doc.answer} ${doc.technical ?? ""}`.trim()
    : mode === "explorer" && doc.demo ? `${sentences.slice(0, 2).join(" ").trim()} Try it: ${doc.demo.label}.`
    : doc.answer;
  return { text, source: doc.source, demo: doc.demo };
}
