// The independent evaluator. MEND produces a patch; this module decides, from evidence produced in a
// separate job, whether the patch is correct. Its rules and the list of required checks live here, not in
// the repair, and the repair engine may not edit this file (policy.mjs PROTECTED_PATHS). Fails closed:
// anything missing, empty, skipped, failed or about another commit is a rejection.
import { isProtected, DEFAULT_LIMITS } from "./policy.mjs";

export const REQUIRED_CHECKS = ["lint", "typecheck", "agent unit tests", "security scan", "production build", "serve and re-run detectors", "browser smoke", "browser regression tests"];

const key = (f) => `${f.detector}|${f.page}|${f.where}`;

/** Files and changed lines in a unified diff (as produced by `git diff`). */
export function parsePatch(patch) {
  const files = [];
  let added = 0, removed = 0;
  const addedLines = [];
  for (const line of String(patch ?? "").split("\n")) {
    const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
    if (m) files.push(m[2]);
    else if (line.startsWith("+") && !line.startsWith("+++")) (added++, addedLines.push(line.slice(1)));
    else if (line.startsWith("-") && !line.startsWith("---")) removed++;
  }
  return { files, added, removed, changed: Math.max(added, removed), addedLines };
}

const SECRET_PATTERNS = [/sk-[A-Za-z0-9_-]{20,}/, /gh[pousr]_[A-Za-z0-9]{30,}/, /github_pat_[A-Za-z0-9_]{30,}/, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /xox[baprs]-[A-Za-z0-9-]{10,}/, /AIza[0-9A-Za-z_-]{35}/];
export const scanSecrets = (lines) => lines.filter((l) => SECRET_PATTERNS.some((r) => r.test(l))).length;

/**
 * @param o.detector       the defect the task is about
 * @param o.before         findings that reproduced the defect (baseline)
 * @param o.after          findings on the repaired build (null = verification produced nothing)
 * @param o.checks         { name: boolean } from the verify job
 * @param o.patch          the exact diff that was verified
 * @param o.allowedFiles   RegExp from the repair's definition
 * @param o.baseCommit     the commit the repair was made against
 * @param o.verifiedCommit the commit the verify job checked out
 */
export function verifyRepair({ detector, before, after, checks, patch, allowedFiles, baseCommit, verifiedCommit, limits = DEFAULT_LIMITS }) {
  const reasons = [];
  if (!checks || typeof checks !== "object" || !Object.keys(checks).length) reasons.push("no verification results: an empty checks object is not success");
  for (const name of REQUIRED_CHECKS) {
    if (!checks || !(name in checks)) reasons.push(`required check did not run: ${name}`);
    else if (checks[name] !== true) reasons.push(`required check failed: ${name}`);
  }
  if (!Array.isArray(before) || !before.some((f) => f.detector === detector)) reasons.push("the original problem was not reproduced before the repair");
  if (!Array.isArray(after)) reasons.push("no after-repair findings: verification evidence is missing");
  else {
    const still = after.filter((f) => f.detector === detector);
    if (still.length) reasons.push(`${still.length} ${detector} finding(s) remain after the repair`);
    const b = new Set((before ?? []).map(key));
    const fresh = after.filter((f) => !b.has(key(f)));
    if (fresh.length) reasons.push(`regression: ${fresh.length} new finding(s) (${fresh.slice(0, 3).map(key).join(", ")})`);
  }
  if (!baseCommit || !verifiedCommit) reasons.push("verification does not name the commit it checked");
  else if (baseCommit !== verifiedCommit) reasons.push(`verification ran on ${verifiedCommit.slice(0, 7)}, the repair was made on ${baseCommit.slice(0, 7)}`);
  const p = parsePatch(patch);
  if (!p.files.length) reasons.push("the patch changes nothing");
  for (const f of p.files) {
    if (!(allowedFiles instanceof RegExp) || !allowedFiles.test(f)) reasons.push(`file outside the repair's allowed paths: ${f}`);
    if (isProtected(f)) reasons.push(`protected file changed: ${f}`);
  }
  if (p.files.length > limits.maxFilesPerRepair) reasons.push(`${p.files.length} files (limit ${limits.maxFilesPerRepair})`);
  if (p.changed > limits.maxChangedLinesPerRepair) reasons.push(`${p.changed} changed lines (limit ${limits.maxChangedLinesPerRepair})`);
  if (scanSecrets(p.addedLines)) reasons.push("the patch adds something that looks like a credential");
  return { pass: reasons.length === 0, reasons, files: p.files, changedLines: p.changed };
}
