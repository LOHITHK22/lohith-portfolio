// ATLAS: turns findings from any agent into structured, prioritised tasks, assigns each to the agent that
// can act on it, and decides what the improvement pipeline does with it. Pure functions, no I/O; unit-tested
// in scripts/agents/tests/atlas-echo.test.mjs. The pipeline that runs the decisions is scripts/agents/mend/run.mjs.

/**
 * What ATLAS knows about each detector: who acts on it, how much it matters, and which typed repair (if
 * any) can fix it. A detector without a repair is reported or escalated to a human, never improvised.
 */
export const CATALOG = {
  "absolute-url-host": { owner: "MEND", category: "seo", severity: "high", repair: "site-url-production-fallback", title: "Published URLs point at the wrong origin" },
  "crawl-basics": { owner: "MEND", category: "seo", severity: "medium", repair: "crawl-basics", title: "robots.txt / sitemap.xml missing" },
  "external-link-noopener": { owner: "MEND", category: "security", severity: "low", repair: "external-link-noopener", title: "New-tab links without rel=noopener" },
  "heading-structure": { owner: "SENTINEL", category: "accessibility", severity: "medium", repair: null, title: "Server HTML without exactly one h1" },
  "sentinel-failure": { owner: "SENTINEL", category: "reliability", severity: "critical", repair: null, title: "Confirmed live-site failure" },
  "pulse-regression": { owner: "PULSE", category: "performance", severity: "medium", repair: null, title: "Performance regression" },
  "pulse-video-startup": { owner: "PULSE", category: "performance", severity: "medium", repair: null, title: "Slow intro video startup" },
  "pulse-frame-stalls": { owner: "PULSE", category: "performance", severity: "medium", repair: null, title: "Frame stalls during load" },
  "nova-video-clarity": { owner: "NOVA", category: "visual", severity: "medium", repair: null, title: "Video shown upscaled or soft" },
  "nova-video-shimmer": { owner: "NOVA", category: "visual", severity: "low", repair: null, title: "Edge shimmer in the intro video" },
  "nova-typography": { owner: "NOVA", category: "visual", severity: "medium", repair: null, title: "Key text below readability thresholds" },
  "nova-mobile-crop": { owner: "NOVA", category: "visual", severity: "high", repair: null, title: "Key content cropped on a phone" },
  "nova-consistency": { owner: "NOVA", category: "visual", severity: "low", repair: null, title: "Inconsistent heading typography" },
  "nova-layout": { owner: "NOVA", category: "visual", severity: "high", repair: null, title: "Horizontal overflow" },
  "nova-animation": { owner: "NOVA", category: "visual", severity: "low", repair: null, title: "Long animation frames" },
  "nova-intro-playback": { owner: "NOVA", category: "visual", severity: "critical", repair: null, title: "Intro film does not play correctly" },
  "nova-intro-poster": { owner: "NOVA", category: "visual", severity: "medium", repair: null, title: "Intro poster missing before the first frame" },
  "nova-intro-timing": { owner: "NOVA", category: "visual", severity: "medium", repair: null, title: "Name reveal out of sync with the film" },
  "nova-intro-layering": { owner: "NOVA", category: "visual", severity: "high", repair: null, title: "LOHITH not behind the subject" },
  "nova-intro-transition": { owner: "NOVA", category: "visual", severity: "high", repair: null, title: "Blank or slow hand-off to the selector" },
  "nova-intro-reduced-motion": { owner: "NOVA", category: "accessibility", severity: "high", repair: null, title: "Reduced motion still loads or shows the film" },
  "dead-resource-link": { owner: "FORGE", category: "content", severity: "low", repair: null, title: "Resource link confirmed dead" },
  "broken-internal-link": { owner: "MEND", category: "navigation", severity: "high", repair: "internal-link-route", title: "Internal link answers 404" },
  "sitemap-invalid-entry": { owner: "MEND", category: "seo", severity: "medium", repair: "sitemap-remove-dead", title: "Sitemap lists a page that does not load" },
  "decorative-image-alt": { owner: "MEND", category: "accessibility", severity: "medium", repair: "decorative-image-alt", title: "Decorative image without alt=\"\"" },
  "image-missing-alt": { owner: "NOVA", category: "accessibility", severity: "medium", repair: null, title: "Image without alternative text (text unknown: a human writes it)" },
  "improvement": { owner: "PRISM", category: "enhancement", severity: "info", repair: null, title: "Optional improvement" },
};

// P0 critical production failure · P1 broken core functionality · P2 performance or accessibility
// regression · P3 minor usability or visual defect · P4 optional enhancement. Score = severity base +
// up to 10 for repeated instances + up to 5 for spread across pages; transparent and unit-tested.
const SCORE = { critical: 90, high: 70, medium: 50, low: 30, info: 10 };

export function tierOf(priority) {
  return priority >= 85 ? "P0" : priority >= 65 ? "P1" : priority >= 45 ? "P2" : priority >= 25 ? "P3" : "P4";
}

const fkey = (f) => `${f.detector}|${f.page}|${f.where}`;
const complete = (f) => Boolean(f.detector && f.page && f.where && f.value !== undefined && f.value !== null && String(f.value) !== "");

/**
 * One task per detector: a repair fixes every instance, and the evidence lists them all. Identical findings
 * (same detector, page, place) are counted once. Findings a detector marked ambiguous, or that lack evidence,
 * go to a separate task that is never repaired.
 */
export function buildTasks(findings) {
  const by = new Map();
  const seen = new Set();
  let duplicates = 0;
  for (const f of findings) {
    if (seen.has(fkey(f))) {
      duplicates++;
      continue;
    }
    seen.add(fkey(f));
    const id = !complete(f) ? `${f.detector}:unverified` : f.ambiguous ? `${f.detector}:ambiguous` : f.detector;
    if (!by.has(id)) by.set(id, []);
    by.get(id).push(f);
  }
  const tasks = [...by.entries()].map(([id, fs]) => {
    const detector = fs[0].detector;
    const c = CATALOG[detector] ?? { owner: "SENTINEL", category: "unknown", severity: "low", repair: null, title: detector };
    const pages = new Set(fs.map((f) => f.page)).size;
    const priority = SCORE[c.severity] + Math.min(10, (fs.length - 1) * 2) + Math.min(5, pages - 1);
    const unverified = id.endsWith(":unverified");
    const ambiguous = id.endsWith(":ambiguous");
    return { id, detector, title: c.title + (ambiguous ? " (ambiguous)" : unverified ? " (unverified)" : ""), owner: c.owner, category: c.category, severity: c.severity, repair: unverified || ambiguous ? null : c.repair, priority, tier: tierOf(priority), verified: !unverified, ambiguous, findings: fs };
  });
  tasks.duplicates = duplicates;
  return tasks;
}

/**
 * The decision for one task. Order matters:
 *   no typed repair, ambiguous, or a repair outside the supported categories
 *                              -> escalate (a human gets an issue); P4 enhancements are only reported
 *   rejected maxAttempts times -> skip (bounded retry: the same repair is not tried forever)
 *   an open PR proposes it     -> verify-only (re-verify against current main, never a duplicate PR)
 *   an open PR changes its files -> defer (do not compete with work under review)
 *   otherwise                  -> propose
 */
export function decide(task, { openPrs = [], rejectedAttempts = 0, maxAttempts = 2, touches = null, openIssues = [], branches = [], lessons = null, allowedRepairs = null } = {}) {
  if (task.verified === false) return { action: "report", reason: "unverified: the finding lacks page, location or observed value; ATLAS does not act on it" };
  // Ambiguous and unsupported defects are escalated to a human whatever their tier (Phase 5.5 pilot rule).
  if (task.ambiguous) return { action: "escalate", reason: `ambiguous: ${task.findings[0].ambiguous}; a human chooses the fix` };
  const lesson = lessons?.[task.id];
  if (lesson?.humanRejected && task.repair) return { action: "skip", reason: `a human closed the PR for ${task.repair} without merging (${lesson.humanRejected}); not proposed again` };
  if (lesson?.regressedAfterMerge) return { action: "escalate", reason: `the merged fix (${lesson.regressedAfterMerge}) did not hold: the defect is back` };
  if (!task.repair && lesson?.recurring >= 3 && task.tier !== "P4") return { action: "escalate", reason: `recurring: reported in ${lesson.recurring} runs without a fix` };
  const issue = openIssues.find((i) => i.title?.includes(task.title));
  const tracked = issue ? ` (already tracked in issue #${issue.number}: no new issue)` : "";
  if (!task.repair) return task.tier === "P4" ? { action: "report", reason: `optional enhancement; recorded for ${task.owner}${tracked}` } : { action: "escalate", reason: `no typed repair; ${task.owner} owns it and a human decides${tracked}`, ...(issue ? { issue: issue.number } : {}) };
  if (allowedRepairs && !allowedRepairs.includes(task.repair)) return { action: "escalate", reason: `repair ${task.repair} is outside the supported repair categories; a human decides${tracked}` };
  if (rejectedAttempts >= maxAttempts) return { action: "skip", reason: `repair ${task.repair} was rejected ${rejectedAttempts} time(s); needs a human` };
  const same = openPrs.find((p) => p.headRefName?.includes(`mend-${task.repair}`));
  if (same) return { action: "verify-only", reason: `open PR #${same.number} already proposes ${task.repair}; re-verify it against current main, no new PR` };
  const parked = branches.find((b) => b.startsWith(`agent/mend-${task.repair}-`));
  if (parked) return { action: "defer", reason: `branch ${parked} already carries this repair without an open PR; a human opens or deletes it` };
  const overlap = touches && openPrs.find((p) => touches.some((f) => (p.files ?? []).includes(f)));
  if (overlap) return { action: "defer", reason: `open PR #${overlap.number} already changes ${touches.filter((f) => overlap.files.includes(f)).join(", ")}` };
  return { action: "propose", reason: "typed repair available and nothing under review overlaps it" };
}

/** Rank tasks, decide each, and select at most one repairable task per run (bounded work per run). */
export function plan(findings, ctx = {}) {
  const built = buildTasks(findings);
  const tasks = built
    .map((t) => ({ ...t, decision: decide(t, { ...ctx, rejectedAttempts: ctx.attempts?.(t.id, t.repair) ?? 0, touches: ctx.touchesOf?.(t.repair) ?? null }) }))
    .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  const selected = tasks.find((t) => t.decision.action === "propose" || t.decision.action === "verify-only") ?? null;
  return { tasks, selected: selected?.id ?? null, duplicates: built.duplicates };
}
