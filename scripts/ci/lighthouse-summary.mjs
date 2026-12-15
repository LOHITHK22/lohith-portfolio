// Summarises Lighthouse JSON reports (artifacts/lighthouse/*.json) as a Markdown table.
// Usage: node scripts/ci/lighthouse-summary.mjs <dir>  → prints Markdown, also written to <dir>/summary.md
import { readdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";

const dir = process.argv[2] ?? "artifacts/lighthouse";
const pct = (c) => (c?.score == null ? "n/a" : Math.round(c.score * 100));
const ms = (a) => (a?.numericValue == null ? "n/a" : `${(a.numericValue / 1000).toFixed(2)} s`);
// Reports are named <page>-<formFactor>-run<N>.report.json; each page is represented by its median-performance run.
const groups = {};
for (const f of readdirSync(dir).filter((f) => f.endsWith(".report.json"))) {
  const r = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
  (groups[f.replace(/(-run\d+)?\.report\.json$/, "")] ??= []).push(r);
}
const rows = Object.keys(groups)
  .sort()
  .map((f) => {
    const runs = groups[f].sort((a, b) => (a.categories.performance?.score ?? 0) - (b.categories.performance?.score ?? 0));
    const r = runs[Math.floor((runs.length - 1) / 2)];
    const perfs = runs.map((x) => Math.round((x.categories.performance?.score ?? 0) * 100)).join("/");
    const c = r.categories, a = r.audits;
    const cls = a["cumulative-layout-shift"]?.numericValue;
    return `| ${f} | ${pct(c.performance)} (${perfs}) | ${pct(c.accessibility)} | ${pct(c["best-practices"])} | ${pct(c.seo)} | ${ms(a["largest-contentful-paint"])} | ${cls == null ? "n/a" : cls.toFixed(3)} | ${ms(a["total-blocking-time"]).replace(" s", "")} |`;
  });
const md = [
  "| Page (form factor) | Perf: median (all runs) | A11y | Best practices | SEO | LCP | CLS | TBT (s) |",
  "|---|---|---|---|---|---|---|---|",
  ...rows,
  "",
  "Median of 3 runs per page. Lab data from a shared GitHub-hosted runner (simulated throttling); not field Core Web Vitals. INP needs field data.",
].join("\n");
writeFileSync(path.join(dir, "summary.md"), md);
console.log(md);
