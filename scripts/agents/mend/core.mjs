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
    for (const [key, value] of walk(data)) if ((key === "url" || key === "image") && typeof value === "string" && /^https?:/.test(value)) add(`json-ld ${key}`, value);
  }
  return found;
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
];

/** Edits a repair would make to the given files ({ path, text }[]), limited to its allowed files. */
export function planRepair(repair, files, site) {
  const edits = [];
  for (const f of files) {
    if (!repair.allowedFiles.test(f.path)) continue;
    const after = repair.transform(f.text, site);
    if (after !== f.text) edits.push({ path: f.path, before: f.text, after });
  }
  return edits;
}

export function changedLines(edits) {
  let n = 0;
  for (const e of edits) {
    const a = e.before.split("\n");
    const b = e.after.split("\n");
    for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) n++;
  }
  return n;
}

/**
 * The evaluation policy. A proposal is made only if every rule holds; otherwise the reasons are reported
 * on the task and nothing is pushed.
 */
export function evaluate({ repair, before, after, checks, edits }) {
  const reasons = [];
  if (!before.length) reasons.push("the defect was not observed before the repair");
  if (after.length) reasons.push(`${after.length} finding(s) remain after the repair`);
  for (const [name, ok] of Object.entries(checks)) if (!ok) reasons.push(`verification check failed: ${name}`);
  if (!edits.length) reasons.push("the repair changed nothing");
  for (const e of edits) if (!repair.allowedFiles.test(e.path)) reasons.push(`edit outside the repair's allowed files: ${e.path}`);
  const lines = changedLines(edits);
  if (lines > repair.maxChangedLines) reasons.push(`${lines} changed lines (limit ${repair.maxChangedLines})`);
  if (repair.risk !== "low") reasons.push(`risk ${repair.risk}: needs a human, not an automatic proposal`);
  return { propose: reasons.length === 0, reasons, changedLines: lines };
}
