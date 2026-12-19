// MEND: the pure parts of the autonomous repair loop (no network, no git), unit-tested in
// scripts/agents/tests/mend.test.mjs. The loop itself is scripts/agents/mend/run.mjs.
//
// Detector -> typed repair -> independent verification -> evaluation policy -> proposal. The same shape as
// PipelineMedic AI: a detector decides that something is broken, a repair is a fixed, reviewed code change
// (never generated text), and nothing is proposed unless verification proves the defect is gone.

/** Absolute URLs a page publishes about itself (og:url, canonical, JSON-LD url/image) on the wrong origin. */
export function absoluteUrlFindings(html, expectedOrigin, page = "/") {
  const found = [];
  const add = (where, value) => {
    let origin;
    try {
      origin = new URL(value).origin;
    } catch {
      return; // relative or malformed: not this detector's concern
    }
    if (origin !== expectedOrigin) found.push({ detector: "absolute-url-host", page, where, value, expected: expectedOrigin });
  };
  for (const m of html.matchAll(/<meta[^>]+property="og:(url|image)"[^>]*content="([^"]+)"/g)) add(`og:${m[1]}`, decode(m[2]));
  for (const m of html.matchAll(/<link[^>]+rel="canonical"[^>]*href="([^"]+)"/g)) add("canonical", decode(m[1]));
  for (const m of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let data;
    try {
      data = JSON.parse(m[1]);
    } catch {
      continue;
    }
    // Only the page's own entities (top level or @graph): nested authors, publishers and sameAs links may
    // legitimately point elsewhere (e.g. a project's author url is a GitHub profile).
    const entities = Array.isArray(data) ? data : Array.isArray(data?.["@graph"]) ? data["@graph"] : [data];
    for (const e of entities)
      for (const key of ["url", "image"]) {
        const v = typeof e?.[key] === "string" ? e[key] : e?.[key]?.url;
        if (typeof v === "string" && /^https?:/.test(v)) add(`json-ld ${key}`, v);
      }
  }
  return found;
}

/** Links that open a new tab without rel=noopener/noreferrer (the opened page gets window.opener). */
export function linkRelFindings(html, page = "/") {
  const found = [];
  for (const m of html.matchAll(/<a\b[^>]*>/g)) {
    const tag = m[0];
    if (/target="_blank"/.test(tag) && !/rel="[^"]*\bno(opener|referrer)\b/.test(tag))
      found.push({ detector: "external-link-noopener", page, where: (tag.match(/href="([^"]*)"/) || [])[1] ?? "a", value: tag.slice(0, 160) });
  }
  return found;
}

/** Server-rendered HTML must carry exactly one h1 (crawlers and screen readers see it before any script runs). */
export function headingFindings(html, page = "/") {
  const n = (html.match(/<h1\b/g) || []).length;
  return n === 1 ? [] : [{ detector: "heading-structure", page, where: "h1", value: `${n} h1 element(s) in the server HTML` }];
}

/** robots.txt and sitemap.xml must answer 200. `statuses` is { "/robots.txt": 404, ... }. */
export function crawlFindings(statuses) {
  return Object.entries(statuses)
    .filter(([, code]) => code !== 200)
    .map(([p, code]) => ({ detector: "crawl-basics", page: p, where: p, value: `HTTP ${code}` }));
}

/**
 * Adds rel="noopener noreferrer" to <a>/<Link> JSX tags that open a new tab and have no rel at all. Tags are
 * found with a small scanner that skips quoted strings and {expressions}, so arrow functions inside
 * attributes do not end the tag early. Tags it cannot parse are left untouched.
 */
export function addNoopener(text) {
  let out = "";
  let i = 0;
  const open = /<(a|Link)\s/g;
  let m;
  while ((m = open.exec(text))) {
    let k = m.index + m[0].length;
    let depth = 0;
    let quote = null;
    for (; k < text.length; k++) {
      const c = text[k];
      if (quote) {
        if (c === quote) quote = null;
      } else if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    if (k >= text.length) break;
    const tag = text.slice(m.index, k + 1);
    const target = /\btarget=(?:"_blank"|'_blank'|\{"_blank"\})/;
    const fixed = target.test(tag) && !/\brel=/.test(tag) ? tag.replace(target, (t) => `${t} rel="noopener noreferrer"`) : tag;
    out += text.slice(i, m.index) + fixed;
    i = k + 1;
    open.lastIndex = k + 1;
  }
  return out + text.slice(i);
}

/** Static routes for a sitemap: every app page.tsx without dynamic segments, route groups or private folders. */
export function staticRoutes(paths) {
  return paths
    .filter((p) => /^app\/(?:.*\/)?page\.(tsx|ts|jsx|js)$/.test(p) && !/\[|\/_|\/api\//.test(p))
    .map((p) => "/" + p.replace(/^app\/?/, "").replace(/\/?page\.\w+$/, "").split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/"))
    .map((r) => (r === "/" ? "/" : r.replace(/\/$/, "")))
    .sort();
}

function* walk(v, key = "") {
  if (Array.isArray(v)) for (const x of v) yield* walk(x, key);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) yield* walk(x, k);
  else yield [key, v];
}

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'");

/**
 * Typed repairs. Each names the detector it answers, a risk level, the files it may touch and a pure
 * text transform. A repair that finds nothing to change returns no edits: the loop then escalates to a
 * human instead of improvising.
 */
export const REPAIRS = [
  {
    id: "site-url-production-fallback",
    detector: "absolute-url-host",
    risk: "low",
    touches: ["app/layout.tsx"],
    summary: "Production builds fall back to the real site address instead of http://localhost:3000 when NEXT_PUBLIC_SITE_URL is not set.",
    allowedFiles: /^app\/[\w/[\].-]+\.(ts|tsx)$/,
    maxChangedLines: 20,
    transform(text, site) {
      return text.replace(
        /process\.env\.NEXT_PUBLIC_SITE_URL \|\| "http:\/\/localhost:3000"/g,
        `process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? ${JSON.stringify(site)} : "http://localhost:3000")`
      );
    },
  },
  {
    id: "external-link-noopener",
    detector: "external-link-noopener",
    risk: "low",
    summary: 'Links that open a new tab get rel="noopener noreferrer", so the opened page cannot reach this one through window.opener.',
    allowedFiles: /^(app|components)\/[\w/[\].-]+\.tsx$/,
    maxChangedLines: 30,
    transform: (text) => addNoopener(text),
  },
  {
    id: "crawl-basics",
    detector: "crawl-basics",
    risk: "low",
    touches: ["app/robots.ts", "app/sitemap.ts"],
    summary: "Adds app/robots.ts and app/sitemap.ts (static routes) so /robots.txt and /sitemap.xml answer 200.",
    allowedFiles: /^app\/(robots|sitemap)\.ts$/,
    maxChangedLines: 60,
    create(paths, site) {
      const files = [];
      const siteExpr = `process.env.NEXT_PUBLIC_SITE_URL || ${JSON.stringify(site)}`;
      if (!paths.includes("app/robots.ts"))
        files.push({ path: "app/robots.ts", text: `import type { MetadataRoute } from "next";\n\nconst site = ${siteExpr};\n\nexport default function robots(): MetadataRoute.Robots {\n  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }], sitemap: \`\${site}/sitemap.xml\` };\n}\n` });
      if (!paths.includes("app/sitemap.ts"))
        files.push({ path: "app/sitemap.ts", text: `import type { MetadataRoute } from "next";\n\nconst site = ${siteExpr};\nconst routes = ${JSON.stringify(staticRoutes(paths))};\n\nexport default function sitemap(): MetadataRoute.Sitemap {\n  return routes.map((p) => ({ url: \`\${site}\${p === "/" ? "" : p}\` }));\n}\n` });
      return files;
    },
  },
];

/** Edits a repair would make to the given files ({ path, text }[]), limited to its allowed files. */
export function planRepair(repair, files, site, allPaths = files.map((f) => f.path)) {
  const edits = [];
  for (const f of repair.transform ? files : []) {
    if (!repair.allowedFiles.test(f.path)) continue;
    const after = repair.transform(f.text, site);
    if (after !== f.text) edits.push({ path: f.path, before: f.text, after });
  }
  for (const f of repair.create ? repair.create(allPaths, site) : []) edits.push({ path: f.path, before: "", after: f.text, created: true });
  return edits;
}

const key = (f) => `${f.detector}|${f.page}|${f.where}`;
/** Before/after by finding identity: what the repair resolved, and anything new it introduced. */
export function compareFindings(before, after, detector) {
  const b = new Set(before.map(key));
  const a = new Set(after.map(key));
  return {
    resolved: before.filter((f) => f.detector === detector && !a.has(key(f))).map(key),
    remaining: after.filter((f) => f.detector === detector).map(key),
    regressions: after.filter((f) => !b.has(key(f))).map(key),
  };
}

export function changedLines(edits) {
  let n = 0;
  for (const e of edits) {
    const a = e.before ? e.before.split("\n") : [];
    const b = e.after.split("\n");
    for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) n++;
  }
  return n;
}

/**
 * The evaluation policy. A proposal is made only if every rule holds; otherwise the reasons are reported
 * on the task and nothing is pushed.
 */
export function evaluate({ repair, before, after, checks, edits, openPrs = [] }) {
  const reasons = [];
  const cmp = compareFindings(before, after, repair.detector);
  if (!before.some((f) => f.detector === repair.detector)) reasons.push("the defect was not observed before the repair");
  if (cmp.remaining.length) reasons.push(`${cmp.remaining.length} finding(s) remain after the repair`);
  if (cmp.regressions.length) reasons.push(`the repaired build has ${cmp.regressions.length} new finding(s): ${cmp.regressions.slice(0, 3).join(", ")}`);
  for (const pr of openPrs) {
    const shared = edits.map((e) => e.path).filter((p) => (pr.files ?? []).includes(p));
    if (shared.length) reasons.push(`open PR #${pr.number} already changes ${shared.join(", ")}`);
  }
  for (const [name, ok] of Object.entries(checks)) if (!ok) reasons.push(`verification check failed: ${name}`);
  if (!edits.length) reasons.push("the repair changed nothing");
  for (const e of edits) if (!repair.allowedFiles.test(e.path)) reasons.push(`edit outside the repair's allowed files: ${e.path}`);
  const lines = changedLines(edits);
  if (lines > repair.maxChangedLines) reasons.push(`${lines} changed lines (limit ${repair.maxChangedLines})`);
  if (repair.risk !== "low") reasons.push(`risk ${repair.risk}: needs a human, not an automatic proposal`);
  return { propose: reasons.length === 0, reasons, changedLines: lines, comparison: cmp };
}
