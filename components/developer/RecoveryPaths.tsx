"use client";

import { useState } from "react";
import Link from "next/link";

const STAGES = ["Detect", "Collect context", "Diagnose", "Propose repair", "Evaluate policy", "Approval", "Execute", "Validate", "Resolve or roll back"];
type Mark = "ok" | "wait" | "fail" | "skip";

// Simplified from PipelineMedic's docs/safety-model.md and autonomy_policy.yaml (commit-pinned).
const SCENARIOS: { id: string; label: string; tool: string; marks: Mark[]; outcome: string; why: string }[] = [
  {
    id: "low",
    label: "Poison message (LOW)",
    tool: "quarantine_message",
    marks: ["ok", "ok", "ok", "ok", "ok", "skip", "ok", "ok", "ok"],
    outcome: "Resolved automatically.",
    why: "LOW risk maps to AUTO_EXECUTE, so no human is involved. The repair still has to pass independent validation.",
  },
  {
    id: "approved",
    label: "Flink job down (MEDIUM, approved)",
    tool: "restart_flink_job",
    marks: ["ok", "ok", "ok", "ok", "wait", "ok", "ok", "ok", "ok"],
    outcome: "Resolved after a human approved.",
    why: "MEDIUM maps to APPROVAL_REQUIRED. The agent pauses on a persisted request; the approval is single-use, so it cannot be replayed.",
  },
  {
    id: "denied",
    label: "Flink job down (MEDIUM, denied)",
    tool: "restart_flink_job",
    marks: ["ok", "ok", "ok", "ok", "wait", "fail", "skip", "skip", "skip"],
    outcome: "Nothing runs. The incident stays with a person.",
    why: "A denial is a valid outcome. The agent never retries around a human decision.",
  },
  {
    id: "rollback",
    label: "Repair does not hold",
    tool: "apply_safe_config_patch",
    marks: ["ok", "ok", "ok", "ok", "wait", "ok", "ok", "fail", "fail"],
    outcome: "Rolled back with rollback_change.",
    why: "A tool returning success is not recovery. Re-measurement shows the pipeline is still unhealthy, so the change is reverted.",
  },
  {
    id: "critical",
    label: "Model proposes a shell command",
    tool: "run_shell_command",
    marks: ["ok", "ok", "ok", "fail", "fail", "skip", "skip", "skip", "skip"],
    outcome: "Blocked in code.",
    why: "run_shell_command is CRITICAL and in CRITICAL_HARD_BLOCK. It has no implementation, so no policy edit or approval can run it.",
  },
];

const STYLE: Record<Mark, string> = {
  ok: "border-d-green/60 bg-d-green/10 text-d-fg",
  wait: "border-d-amber/60 bg-d-amber/10 text-d-fg",
  fail: "border-red-400/70 bg-red-500/10 text-d-fg",
  skip: "border-d-line text-d-fg2/60 line-through",
};
const WORD: Record<Mark, string> = { ok: "passed", wait: "paused for policy", fail: "stopped", skip: "not reached" };

/** Pick an incident and see which path the safety model takes. */
export function RecoveryPaths() {
  const [id, setId] = useState(SCENARIOS[0].id);
  const s = SCENARIOS.find((x) => x.id === id)!;
  return (
    <div>
      <div role="radiogroup" aria-label="Incident scenario" className="flex flex-wrap gap-2">
        {SCENARIOS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={x.id === id}
            onClick={() => setId(x.id)}
            className="cine-focus min-h-[40px] rounded border border-d-line px-3 text-xs text-d-fg2 hover:text-d-fg aria-checked:border-d-green aria-checked:text-d-fg"
          >
            {x.label}
          </button>
        ))}
      </div>
      <ol className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-9" aria-label={`Path for ${s.label}`}>
        {STAGES.map((st, i) => (
          <li key={st} className={`rounded border px-2 py-2 font-mono text-[11px] leading-tight ${STYLE[s.marks[i]]}`}>
            {st}
            <span className="sr-only">: {WORD[s.marks[i]]}</span>
          </li>
        ))}
      </ol>
      <div className="mt-3 rounded border border-d-line bg-d-bg p-4 text-sm" aria-live="polite">
        <p>
          <span className="font-mono text-d-amber">{s.tool}</span> → <strong>{s.outcome}</strong>
        </p>
        <p className="mt-1 text-d-fg2">{s.why}</p>
      </div>
      <p className="mt-2 text-xs text-d-fg2">
        Simplified simulation of the documented safety model, not a live system.{" "}
        <Link href="/playground/incident-commander" className="underline underline-offset-2 hover:text-d-green">
          Play the full incident
        </Link>
        .
      </p>
    </div>
  );
}
