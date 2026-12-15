// Summarises Lighthouse JSON reports (artifacts/lighthouse/*.json) as a Markdown table.
// Usage: node scripts/ci/lighthouse-summary.mjs <dir>  → prints Markdown, also written to <dir>/summary.md
import { readdirSync, readFileSync, writeFileSync } from "fs";
import path from "path";

const dir = process.argv[2] ?? "artifacts/lighthouse";
const pct = (c) => (c?.score == null ? "n/a" : Math.round(c.score * 100));
const ms = (a) => (a?.numericValue == null ? "n/a" : `${(a.numericValue / 1000).toFixed(2)} s`);
const rows = readdirSync(dir)
  .filter((f) => f.endsWith(".report.json"))
  .sort()
  .map((f) => {
    const r = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    const c = r.categories, a = r.audits;
    const cls = a["cumulative-layout-shift"]?.numericValue;
    return `| ${f.replace(".report.json", "")} | ${pct(c.performance)} | ${pct(c.accessibility)} | ${pct(c["best-practices"])} | ${pct(c.seo)} | ${ms(a["largest-contentful-paint"])} | ${cls == null ? "n/a" : cls.toFixed(3)} | ${ms(a["total-blocking-time"]).replace(" s", "")} |`;
  });
const md = [
  "| Page (form factor) | Perf | A11y | Best practices | SEO | LCP | CLS | TBT (s) |",
  "|---|---|---|---|---|---|---|---|",
  ...rows,
  "",
  "Lab data from a shared GitHub-hosted runner (simulated throttling); not field Core Web Vitals. INP needs field data.",
].join("\n");
writeFileSync(path.join(dir, "summary.md"), md);
console.log(md);
