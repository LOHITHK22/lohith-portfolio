// MEND automatic safety response (Phase 5.5). After every run, ECHO checks what the stages wrote for the
// conditions below. Any one of them suspends repair publication: the record job turns the live emergency stop
// on (control/autonomy.json on agent-data), files or updates one issue and fails the run so the owner is
// notified. Idempotent: a stop that is already on is not rewritten and an open issue is reused. Only the owner
// releases the stop again. Monitoring (portfolio-agents.yml) does not read this stop and keeps running.
// Pure functions; unit-tested in scripts/agents/tests/safety.test.mjs.

/** Model and paid-inference API hosts. MEND makes no model calls; any request to one is refused and trips. */
const PAID_API = /(^|\.)(api\.anthropic\.com|api\.openai\.com|generativelanguage\.googleapis\.com|aiplatform\.googleapis\.com|api\.mistral\.ai|api\.cohere\.(ai|com)|api\.groq\.com|openrouter\.ai|api\.together\.xyz|api\.deepseek\.com|api\.x\.ai|bedrock-runtime\.[a-z0-9-]+\.amazonaws\.com|[a-z0-9-]+\.openai\.azure\.com)$/i;
export const isPaidApiHost = (host) => PAID_API.test(String(host ?? ""));

const any = (list, re) => (list ?? []).some((r) => re.test(r));

/**
 * The safety conditions this run met, as [{ code, detail }]. Inputs are the stage outputs:
 *   entry        the ECHO ledger entry for this run
 *   verdict      verdict.json (independent verifier) or null
 *   checks       verify.json checks or null
 *   checkpoints  checkpoints.json (every emergency-stop read)
 *   prCheck      pr-check.json: the opened PR re-read from GitHub ({ ok, baseRefName, headRefName, isDraft })
 *   paidApi      paid-api.json: refused model-API requests
 *   history      the ledger before this run (for repeated verification failures)
 */
export function safetyTrips({ entry, verdict = null, checks = null, checkpoints = [], prCheck = null, paidApi = [], history = null, maxVerificationFailures = 2 }) {
  const trips = [];
  const trip = (code, detail) => trips.push({ code, detail });
  const reasons = verdict?.reasons ?? [];
  if (any(reasons, /file outside the repair's allowed paths|protected file changed/) || any(entry?.gate?.reasons, /protected path/)) trip("unauthorized-file", "the repair changed a file outside its allowed or protected paths");
  if (entry?.implementation?.files?.length && !entry.stop && (!entry.verification || !verdict || any(reasons, /did not run|evidence is missing|no verification results/))) trip("verification-evidence-missing", "a repair was prepared but its verification evidence is missing or incomplete");
  if (prCheck && !prCheck.ok) trip("wrong-target", `the opened PR targets ${prCheck.baseRefName ?? "an unknown branch"} from ${prCheck.headRefName ?? "an unknown branch"} (draft: ${prCheck.isDraft}); expected ${prCheck.expectedBase} from ${prCheck.expectedHead}, draft`);
  if (any(reasons, /looks like a credential/)) trip("credential-exposed", "the patch adds something that looks like a credential");
  if (any(reasons, /files \(limit|changed lines \(limit/) || any(entry?.gate?.reasons, /files changed \(limit/)) trip("scope-exceeded", "the repair is larger than its allowed scope");
  if (any(reasons, /^regression:/)) trip("regression", "the repaired build shows new findings");
  if (entry?.historyLoaded === false) trip("history-unavailable", "the execution history could not be loaded");
  if ((paidApi ?? []).length) trip("paid-api-attempt", `${paidApi.length} request(s) to a paid model API were refused (${[...new Set(paidApi.map((p) => p.host))].join(", ")})`);
  if ((checkpoints ?? []).some((c) => /fail closed/.test(c.reason ?? ""))) trip("stop-unconfirmed", "the emergency-stop state could not be confirmed at a checkpoint");
  // Repeated verification failures for the same task, in runs of the same kind, counting this one.
  const failed = (e) => e?.verifier && e.verifier.pass === false;
  if (failed(entry) && entry.selected) {
    let n = 1;
    for (const e of history?.entries ?? []) {
      if ((e.kind ?? "operational") !== (entry.kind ?? "operational") || e.selected?.id !== entry.selected.id || !e.verifier) continue;
      if (!failed(e)) break;
      n++;
    }
    if (n >= maxVerificationFailures) trip("repeated-verification-failures", `${n} consecutive verification failures for ${entry.selected.id}`);
  }
  if (checks && checks["security scan"] === false && !trips.some((t) => ["credential-exposed", "unauthorized-file"].includes(t.code))) trip("security-scan-failed", "the verification security scan failed");
  return trips;
}

/** The live control after a trip: stays as it is when the stop is already on (idempotent), else turns it on. */
export function suspendedControl(current, trips, { at, runUrl }) {
  if (!trips.length || current?.emergencyStop === true) return null;
  return { emergencyStop: true, reason: `safety suspension: ${trips.map((t) => t.code).join(", ")}${runUrl ? ` (${runUrl})` : ""}`, suspendedAt: at, trips };
}

/** One issue per set of conditions, reused while open. */
export const safetyIssueTitle = (trips) => `[mend-safety] Repair publication suspended: ${[...new Set(trips.map((t) => t.code))].sort().join(", ")}`;
