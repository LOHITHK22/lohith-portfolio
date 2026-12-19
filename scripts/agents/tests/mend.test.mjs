import test from "node:test";
import assert from "node:assert/strict";
import { absoluteUrlFindings, REPAIRS, planRepair, evaluate } from "../mend/core.mjs";

const SITE = "https://lohithkovuri.store";
const repair = REPAIRS.find((r) => r.id === "site-url-production-fallback");

test("detector: flags og:url, canonical and JSON-LD urls on another origin", () => {
  const html = `<meta property="og:url" content="http://localhost:3000"/><link rel="canonical" href="http://localhost:3000/recruiter"/>
  <script type="application/ld+json">{"@type":"Person","url":"http://localhost:3000","image":"http://localhost:3000/p.webp","sameAs":["https://github.com/x"]}</script>`;
  const f = absoluteUrlFindings(html, SITE, "/");
  assert.deepEqual(f.map((x) => x.where).sort(), ["canonical", "json-ld image", "json-ld url", "og:url"]);
});

test("detector: a correct page and relative URLs produce no findings", () => {
  const html = `<meta property="og:url" content="https://lohithkovuri.store"/><link rel="canonical" href="https://lohithkovuri.store/recruiter"/><meta property="og:image" content="/og.png"/>`;
  assert.deepEqual(absoluteUrlFindings(html, SITE), []);
});

test("repair: rewrites the localhost fallback, only in allowed files, and is idempotent", () => {
  const src = 'const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";\n';
  const edits = planRepair(repair, [{ path: "app/layout.tsx", text: src }, { path: "scripts/x.mjs", text: src }], SITE);
  assert.equal(edits.length, 1);
  assert.match(edits[0].after, /NODE_ENV === "production" \? "https:\/\/lohithkovuri\.store" : "http:\/\/localhost:3000"/);
  assert.deepEqual(planRepair(repair, [{ path: "app/layout.tsx", text: edits[0].after }], SITE), []);
});

test("policy: proposes only when the defect was seen, is gone, every check passed and the diff is small", () => {
  const edits = [{ path: "app/layout.tsx", before: "a\n", after: "b\n" }];
  const ok = { build: true, lint: true };
  const finding = [{ detector: "absolute-url-host", page: "/", where: "og:url" }];
  assert.equal(evaluate({ repair, before: finding, after: [], checks: ok, edits }).propose, true);
  assert.equal(evaluate({ repair, before: [], after: [], checks: ok, edits }).propose, false);
  assert.equal(evaluate({ repair, before: finding, after: finding, checks: ok, edits }).propose, false);
  assert.equal(evaluate({ repair, before: finding, after: [], checks: { ...ok, build: false }, edits }).propose, false);
  assert.equal(evaluate({ repair, before: finding, after: [], checks: ok, edits: [{ path: "package.json", before: "a", after: "b" }] }).propose, false);
  assert.equal(evaluate({ repair: { ...repair, risk: "medium" }, before: finding, after: [], checks: ok, edits }).propose, false);
});
