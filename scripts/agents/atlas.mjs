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
};

const SCORE = { critical: 90, high: 70, medium: 50, low: 30 };

export function tierOf(priority) {
  return priority >= 85 ? "P0" : priority >= 65 ? "P1" : priority >= 45 ? "P2" : "P3";
}

/** One task per detector: a repair fixes every instance, and the evidence lists them all. */
export function buildTasks(findings) {
  const by = new Map();
  for (const f of findings) {
    if (!by.has(f.detector)) by.set(f.detector, []);
    by.get(f.detector).push(f);
  }
  return [...by.entries()].map(([detector, fs]) => {
    const c = CATALOG[detector] ?? { owner: "SENTINEL", category: "unknown", severity: "low", repair: null, title: detector };
    const pages = new Set(fs.map((f) => f.page)).size;
    const priority = SCORE[c.severity] + Math.min(10, (fs.length - 1) * 2) + Math.min(5, pages - 1);
    return { id: detector, detector, title: c.title, owner: c.owner, category: c.category, severity: c.severity, repair: c.repair, priority, tier: tierOf(priority), findings: fs };
  });
}

/**
 * The decision for one task. Order matters:
 *   no typed repair            -> escalate (P0/P1: a human gets an issue) or report (recorded only)
 *   rejected maxAttempts times -> skip (bounded retry: the same repair is not tried forever)
 *   an open PR proposes it     -> verify-only (re-verify against current main, never a duplicate PR)
 *   an open PR changes its files -> defer (do not compete with work under review)
 *   otherwise                  -> propose
 */
export function decide(task, { openPrs = [], rejectedAttempts = 0, maxAttempts = 2, touches = null } = {}) {
  if (!task.repair) return task.tier === "P0" || task.tier === "P1" ? { action: "escalate", reason: `no typed repair; ${task.owner} owns it and a human decides` } : { action: "report", reason: `no typed repair; recorded for ${task.owner}` };
  if (rejectedAttempts >= maxAttempts) return { action: "skip", reason: `repair ${task.repair} was rejected ${rejectedAttempts} time(s); needs a human` };
  const same = openPrs.find((p) => p.headRefName?.includes(`mend-${task.repair}`));
  if (same) return { action: "verify-only", reason: `open PR #${same.number} already proposes ${task.repair}; re-verify it against current main, no new PR` };
  const overlap = touches && openPrs.find((p) => touches.some((f) => (p.files ?? []).includes(f)));
  if (overlap) return { action: "defer", reason: `open PR #${overlap.number} already changes ${touches.filter((f) => overlap.files.includes(f)).join(", ")}` };
  return { action: "propose", reason: "typed repair available and nothing under review overlaps it" };
}

/** Rank tasks, decide each, and select at most one repairable task per run (bounded work per run). */
export function plan(findings, ctx = {}) {
  const tasks = buildTasks(findings)
    .map((t) => ({ ...t, decision: decide(t, { ...ctx, rejectedAttempts: ctx.attempts?.(t.id, t.repair) ?? 0, touches: ctx.touchesOf?.(t.repair) ?? null }) }))
    .sort((a, b) => b.priority - a.priority);
  const selected = tasks.find((t) => t.decision.action === "propose" || t.decision.action === "verify-only") ?? null;
  return { tasks, selected: selected?.id ?? null };
}
