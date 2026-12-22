// Controlled autonomy: permission levels, repair limits and the gate every publication passes through.
// The policy is code plus agents/config.json "autonomy"; config can only tighten it (levels above 3,
// merges, deploys, dependency changes and paid calls are clamped off here). MEND, ATLAS and ECHO read
// it; none of them can change it: these files are on the repair engine's protected list.

export const LEVELS = ["observe", "recommend", "repair", "propose", "merge", "deploy"];
export const MAX_AUTONOMOUS_LEVEL = 3; // 4 (merge) and 5 (deploy) are human-only

export const DEFAULT_LIMITS = {
  maxProposalsPerDay: 3,
  maxActivePerDefect: 1,
  maxAttemptsPerTask: 2,
  maxOpenRepairPrs: 3,
  maxFilesPerRepair: 5,
  maxChangedLinesPerRepair: 100,
  maxConcurrentRepairs: 1,
  cooldownHours: 24,
  maxUsdPerRun: 0,
  allowDependencyChanges: false,
  autoMerge: false,
  autoDeploy: false,
};

/** The six typed repairs that passed their own positive, negative and ambiguous fixtures (mend-fixtures.yml).
 * Config may narrow this list (autonomy.allowedRepairs), never widen it; anything else is escalated. */
export const SUPPORTED_REPAIRS = ["site-url-production-fallback", "external-link-noopener", "crawl-basics", "internal-link-route", "sitemap-remove-dead", "decorative-image-alt"];

/** Paths no repair may touch, whatever its own allow-list says (personal content, media, security, CI, policy). */
export const PROTECTED_PATHS = [
  /^\.github\//, // workflows and repository automation
  /^\.env/, /(^|\/)\.npmrc$/, /secret|credential|token/i,
  /^package(-lock)?\.json$/, /^pnpm-lock|^yarn\.lock$/, // no dependency changes
  /^next\.config\./, /^middleware\.ts$/, /^vercel\.json$/, // deployment and request handling
  /^app\/api\//, /^lib\/(rateLimit|security|auth)/i, // server endpoints, rate limits, auth
  /^public\//, /^assets\//, // resume, contact card, intro films, approved art: every published static file
  /^data\//, // personal facts, employment, projects, resume claims and every other content record
  /^agents\/config\.json$/, /^agents\/prism\/reference\//, // policy and approved visual references
  /^scripts\/agents\/(policy|verifier|tasks|echo|atlas)\.mjs$/, /^scripts\/agents\/mend\//, /^scripts\/agents\/tests\//, // the rules, the engine and their tests
  /^SECURITY|^docs\/(AUTONOMY_SECURITY|REPAIR_POLICY)\.md$/,
];

export const isProtected = (p) => PROTECTED_PATHS.some((r) => r.test(p));

export function loadPolicy(config = {}) {
  const a = config.autonomy ?? {};
  const limits = { ...DEFAULT_LIMITS };
  // Config may lower numeric limits, never raise them above the defaults.
  for (const [k, v] of Object.entries(a.limits ?? {})) if (typeof DEFAULT_LIMITS[k] === "number" && typeof v === "number" && v >= 0) limits[k] = Math.min(v, DEFAULT_LIMITS[k]);
  return {
    level: Math.max(0, Math.min(MAX_AUTONOMOUS_LEVEL, Number.isInteger(a.level) ? a.level : MAX_AUTONOMOUS_LEVEL)),
    emergencyStop: a.emergencyStop === true,
    limits: { ...limits, allowDependencyChanges: false, autoMerge: false, autoDeploy: false, maxUsdPerRun: 0 },
    allowedRepairs: Array.isArray(a.allowedRepairs) ? SUPPORTED_REPAIRS.filter((r) => a.allowedRepairs.includes(r)) : [...SUPPORTED_REPAIRS],
  };
}

/** The emergency stop: agents/config.json autonomy.emergencyStop, or the repository variable AUTONOMY_EMERGENCY_STOP=true. */
export const stopped = (policy, env = process.env) => policy.emergencyStop || String(env.AUTONOMY_EMERGENCY_STOP ?? "").toLowerCase() === "true";

const day = (iso) => String(iso).slice(0, 10);
/** Ledger kind of runs against this base branch: production (main) work and demonstrations never count against each other. */
const kindFor = (baseBranch) => (baseBranch === "main" ? "operational" : "demonstration");
export const entryKind = (e) => e?.kind ?? "operational";
/** A PR's base, when the list does not name it, is assumed to be main: an unknown PR counts against production limits. */
export const prBase = (p) => p?.baseRefName ?? "main";

/**
 * May this run do `action` ("repair" | "propose") for `task`? Every rule that fails is listed. Fails closed:
 * no history -> no publication; no PR list -> no publication.
 */
export function gate({ policy, action, task, history, historyLoaded, openPrs, now = new Date().toISOString(), env = process.env, edits = [], baseBranch = "main" }) {
  const reasons = [];
  const need = action === "propose" ? 3 : action === "repair" ? 2 : action === "recommend" ? 1 : 0;
  const L = policy.limits;
  if (stopped(policy, env)) reasons.push("emergency stop is on");
  if (policy.level < need) reasons.push(`autonomy level ${policy.level} (${LEVELS[policy.level]}) is below ${need} (${LEVELS[need]})`);
  if (action === "repair" || action === "propose") {
    if (!historyLoaded) reasons.push("execution history could not be loaded: fail closed");
    if (!Array.isArray(openPrs)) reasons.push("open pull requests could not be listed: fail closed");
    const entries = (history?.entries ?? []).filter((e) => entryKind(e) === kindFor(baseBranch));
    const repairId = task?.proposedChange?.repair;
    if (repairId && !(policy.allowedRepairs ?? SUPPORTED_REPAIRS).includes(repairId)) reasons.push(`repair ${repairId} is not one of the supported repair categories`);
    const mine = entries.filter((e) => e.selected?.id === task?.detector || e.task?.id === task?.id);
    if (task && (task.retries ?? 0) >= L.maxAttemptsPerTask) reasons.push(`task used ${task.retries} of ${L.maxAttemptsPerTask} attempts`);
    const last = mine.find((e) => ["rejected", "proposed", "approved-not-pushed"].includes(e.outcome));
    if (last && Date.parse(now) - Date.parse(last.at) < L.cooldownHours * 3600e3) reasons.push(`cooldown: the last attempt (${last.outcome}) was at ${last.at}, under ${L.cooldownHours} h ago`);
    if (action === "propose") {
      const today = entries.filter((e) => e.outcome === "proposed" && day(e.at) === day(now)).length;
      if (today >= L.maxProposalsPerDay) reasons.push(`${today} proposal(s) today (limit ${L.maxProposalsPerDay})`);
      const agentPrs = (openPrs ?? []).filter((p) => p.headRefName?.startsWith("agent/mend-") && prBase(p) === baseBranch);
      if (agentPrs.length >= L.maxOpenRepairPrs) reasons.push(`${agentPrs.length} open repair PR(s) (limit ${L.maxOpenRepairPrs})`);
      const sameDefect = agentPrs.filter((p) => task?.proposedChange && p.headRefName.includes(`mend-${task.proposedChange.repair}`)).length;
      if (sameDefect >= L.maxActivePerDefect) reasons.push(`an open repair PR already exists for this defect`);
    }
    const files = new Set(edits.map((e) => e.path));
    if (files.size > L.maxFilesPerRepair) reasons.push(`${files.size} files changed (limit ${L.maxFilesPerRepair})`);
    for (const f of files) if (isProtected(f)) reasons.push(`protected path: ${f}`);
  }
  return { allowed: reasons.length === 0, reasons };
}
