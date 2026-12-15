import type { MetadataRoute } from "next";
import { flagshipProjects } from "@/data/projects";
import { unpublishedProjects } from "@/data/unpublishedProjects";

const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = [
    "/", "/recruiter", "/developer", "/visitor", "/explorer",
    ...flagshipProjects.map((p) => `/projects/${p.id}`),
    ...unpublishedProjects.map((p) => `/projects/${p.id}`),
    "/playground/incident-commander", "/playground/sql-detective", "/agent-hq", "/agents", "/resources", "/event",
  ];
  return paths.map((p) => ({ url: `${site}${p}`, priority: p === "/recruiter" || p === "/" ? 1 : 0.7 }));
}
