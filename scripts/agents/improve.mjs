// Weekly improvement analysis: recommendations even when nothing is broken. Deterministic rules over public
// evidence only: the live site, the public repositories the portfolio already links to, and the latest
// monitoring run. It writes a backlog (JSON + Markdown) and changes nothing: no issue, no PR, no content.
//   node scripts/agents/improve.mjs [site] [outDir]
import fs from "node:fs";
import path from "node:path";

const ACTIVITY_URL = "https://raw.githubusercontent.com/LOHITHK22/lohith-portfolio/agent-data/activity.json";
const UA = { "user-agent": "portfolio-improve/1", accept: "application/vnd.github+json", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };

/** Public repositories the portfolio links to (data/projects.ts). Nothing else is read. */
export const linkedRepos = (src) => [...new Set([...src.matchAll(/https:\/\/github\.com\/(LOHITHK22\/[A-Za-z0-9._-]+)/g)].map((m) => m[1]))];

const rec = (r) => ({ priority: "P4", risk: "low", ...r });

/** Pure rules: evidence in, recommendations out. Unit-tested. */
export function recommend({ repos = [], pages = [], run = null, thresholds = { lcpMs: 2500, transferKB: 1500 }, projectsUpdatedAt = null }) {
  const out = [];
  for (const r of repos) {
    if (r.status === 404 || r.archived) out.push(rec({ id: `repo-link-${r.repo}`, priority: "P2", problem: `The portfolio links to ${r.repo}, which is ${r.archived ? "archived" : "not reachable"}.`, evidence: [`GitHub API: ${r.archived ? "archived" : `HTTP ${r.status}`}`], benefit: "Visitors following a project link land on a working repository.", effort: "S", suggestion: "Update or remove the link in data/projects.ts (a human decides which).", acceptance: ["The link answers 200 and the repository is not archived, or the link is gone."] }));
    if (r.status !== 200) continue;
    if (!r.hasReadme) out.push(rec({ id: `readme-${r.repo}`, priority: "P3", problem: `${r.repo} has no README.`, evidence: ["GitHub API /readme: 404"], benefit: "Recruiters and developers who open the repository understand it in one read.", effort: "M", suggestion: "Add a README to that repository with the problem, architecture and how to run it.", acceptance: ["GET /repos/…/readme answers 200."] }));
    if (!r.description) out.push(rec({ id: `description-${r.repo}`, problem: `${r.repo} has no GitHub description.`, evidence: ["GitHub API: description is empty"], benefit: "The repository reads well in search results and on the profile.", effort: "S", suggestion: "Add a one-line description in the repository settings.", acceptance: ["The API returns a non-empty description."] }));
    if (projectsUpdatedAt && r.pushedAt && Date.parse(r.pushedAt) > Date.parse(projectsUpdatedAt))
      out.push(rec({ id: `fresh-${r.repo}`, priority: "P3", problem: `${r.repo} has changed since the case study was last edited.`, evidence: [`last push ${r.pushedAt}; data/projects.ts last changed ${projectsUpdatedAt}`, ...(r.latestRelease ? [`latest release ${r.latestRelease.tag} (${r.latestRelease.at})`] : [])], benefit: "The case study reflects the project as it is now.", effort: "S", suggestion: "Review the repository's recent changes; update the case study only with facts the repository shows. Nothing is changed automatically.", acceptance: ["A human has reviewed the case study against the repository."] }));
  }
  const desc = new Map();
  for (const p of pages) {
    if (p.status !== 200) continue;
    if (!p.description) out.push(rec({ id: `meta-description-${p.path}`, priority: "P3", problem: `${p.path} has no meta description.`, evidence: [`server HTML of ${p.path}: no <meta name="description">`], benefit: "Search results show a written summary instead of page text.", effort: "S", suggestion: "Add a description to the page's metadata export.", acceptance: ["The served HTML has a non-empty meta description."] }));
    else desc.set(p.description, [...(desc.get(p.description) ?? []), p.path]);
  }
  for (const [d, paths] of desc) if (paths.length > 1) out.push(rec({ id: `duplicate-description-${paths[0]}`, priority: "P4", problem: `${paths.length} pages share one meta description.`, evidence: [`"${d.slice(0, 80)}" on ${paths.join(", ")}`], benefit: "Each page is distinguishable in search results.", effort: "S", suggestion: "Give each page its own description in its metadata export.", acceptance: ["No two sitemap pages share a meta description."] }));
  for (const a of run?.agents ?? []) {
    if (a.agent === "NOVA")
      for (const f of a.findings ?? []) if (/typography|px \(min/.test(`${f.detail} ${f.title}`)) out.push(rec({ id: `nova-${(f.title ?? "").slice(0, 40)}`, priority: "P3", problem: `Small text: ${f.title}`, evidence: [`NOVA, run ${run.id}: ${f.title}`], benefit: "Readable labels on every device (accessibility).", effort: "S", suggestion: "Raise the font size of that element to at least 14 px in its stylesheet.", acceptance: ["NOVA reports no nova-typography finding for it."] }));
    if (a.agent === "PULSE")
      for (const m of a.measurements ?? []) {
        if (m.lcp && m.lcp > thresholds.lcpMs) out.push(rec({ id: `lcp-${m.page}`, priority: "P2", problem: `${m.page}: synthetic LCP ${m.lcp} ms (budget ${thresholds.lcpMs} ms).`, evidence: [`PULSE run ${run.id} (synthetic, GitHub runner)`], benefit: "Faster first view.", effort: "M", suggestion: "Inspect the LCP element and its loading priority.", acceptance: [`PULSE LCP for ${m.page} under ${thresholds.lcpMs} ms.`] }));
        if (m.transferKB && m.transferKB > thresholds.transferKB) out.push(rec({ id: `weight-${m.page}`, priority: "P3", problem: `${m.page}: ${m.transferKB} KB transferred (budget ${thresholds.transferKB} KB).`, evidence: [`PULSE run ${run.id}`], benefit: "Less data on mobile connections.", effort: "M", suggestion: "Find the largest requests and defer or compress them.", acceptance: [`PULSE transfer for ${m.page} under ${thresholds.transferKB} KB.`] }));
      }
  }
  const order = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };
  return out.sort((a, b) => order[a.priority] - order[b.priority] || a.id.localeCompare(b.id));
}

async function getJson(url) {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15_000) });
  return { status: res.status, data: res.ok ? await res.json() : null };
}

async function main() {
  const [site = "https://lohithkovuri.store", out = "improve"] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "../..");
  const src = fs.readFileSync(path.join(root, "data/projects.ts"), "utf8");
  const config = JSON.parse(fs.readFileSync(path.join(root, "agents/config.json"), "utf8"));
  let projectsUpdatedAt = null;
  try {
    projectsUpdatedAt = (await import("node:child_process")).execFileSync("git", ["log", "-1", "--format=%cI", "--", "data/projects.ts"], { cwd: root, encoding: "utf8" }).trim() || null;
  } catch {}
  const repos = [];
  for (const repo of linkedRepos(src)) {
    const r = await getJson(`https://api.github.com/repos/${repo}`);
    const readme = r.status === 200 ? (await getJson(`https://api.github.com/repos/${repo}/readme`)).status : null;
    const rel = r.status === 200 ? await getJson(`https://api.github.com/repos/${repo}/releases/latest`) : null;
    repos.push({ repo, status: r.status, archived: r.data?.archived ?? false, description: r.data?.description ?? "", pushedAt: r.data?.pushed_at ?? null, hasReadme: readme === 200, latestRelease: rel?.data ? { tag: rel.data.tag_name, at: rel.data.published_at } : null });
  }
  const pages = [];
  const xml = await (await fetch(`${site}/sitemap.xml`, { signal: AbortSignal.timeout(15_000) })).text();
  for (const loc of [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).slice(0, 40)) {
    const res = await fetch(loc, { signal: AbortSignal.timeout(15_000) });
    const html = res.ok ? await res.text() : "";
    pages.push({ path: new URL(loc).pathname, status: res.status, description: (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] ?? "" });
  }
  const activity = await getJson(ACTIVITY_URL);
  const run = (activity.data?.runs ?? []).find((r) => !r.dryRun && r.trigger === "schedule") ?? null;
  const backlog = recommend({ repos, pages, run, thresholds: config.prism?.thresholds ?? undefined, projectsUpdatedAt });
  const report = { generatedAt: new Date().toISOString(), site, sources: { repos: repos.length, pages: pages.length, monitoringRun: run?.id ?? null }, repos, pages, backlog };
  fs.writeFileSync(path.join(out, "backlog.json"), JSON.stringify(report, null, 2));
  const md = [`# Weekly improvement backlog (${report.generatedAt.slice(0, 10)})`, "", `Evidence: ${repos.length} linked public repositories, ${pages.length} sitemap pages, monitoring run ${run?.id ?? "none"}. Recommendations only: nothing was changed.`, "",
    ...(backlog.length ? backlog.flatMap((r) => [`## ${r.priority} · ${r.problem}`, "", `- Evidence: ${r.evidence.join("; ")}`, `- Benefit: ${r.benefit}`, `- Effort: ${r.effort} · Risk: ${r.risk}`, `- Suggestion: ${r.suggestion}`, `- Acceptance: ${r.acceptance.join("; ")}`, ""]) : ["No recommendations this week."])].join("\n");
  fs.writeFileSync(path.join(out, "backlog.md"), md);
  console.log(md);
}

if (process.argv[1]?.endsWith("improve.mjs")) await main();
