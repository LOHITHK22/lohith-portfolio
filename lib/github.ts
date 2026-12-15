// Public GitHub data for the developer page. Server-only, unauthenticated, cached for an hour by
// Next's fetch cache, so at most a few requests per hour reach GitHub (limit: 60/hour/IP).
// Any failure returns null and the page shows its static fallback; nothing is ever invented.
import { profile } from "@/data/profile";

export const GITHUB_REVALIDATE = 3600;
const USER = profile.githubUrl.split("/").pop()!;

export type PublicRepo = { name: string; description: string | null; language: string | null; pushedAt: string; url: string; stars: number };
export type CiRun = { conclusion: string | null; status: string; workflow: string; url: string; updatedAt: string };

async function get<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`https://api.github.com${path}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "portfolio-site" },
      next: { revalidate: GITHUB_REVALIDATE },
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export async function getPublicRepos(): Promise<{ repos: PublicRepo[]; fetchedAt: string } | null> {
  type Raw = { name: string; description: string | null; language: string | null; pushed_at: string; html_url: string; stargazers_count: number; fork: boolean; private: boolean };
  const raw = await get<Raw[]>(`/users/${USER}/repos?sort=pushed&per_page=30&type=owner`);
  if (!raw) return null;
  const repos = raw
    .filter((r) => !r.fork && !r.private)
    .map((r) => ({ name: r.name, description: r.description, language: r.language, pushedAt: r.pushed_at, url: r.html_url, stars: r.stargazers_count }));
  return { repos, fetchedAt: new Date().toISOString() };
}

export async function getLatestCi(repo: string): Promise<CiRun | null> {
  type Raw = { workflow_runs: { conclusion: string | null; status: string; name: string; html_url: string; updated_at: string }[] };
  const raw = await get<Raw>(`/repos/${USER}/${repo}/actions/runs?per_page=1&branch=main`);
  const run = raw?.workflow_runs?.[0];
  return run ? { conclusion: run.conclusion, status: run.status, workflow: run.name, url: run.html_url, updatedAt: run.updated_at } : null;
}
