"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Pause, Play, RotateCcw } from "lucide-react";
import { PIPELINEMEDIC_COMMIT, PIPELINEMEDIC_REPO, sourceUrl } from "@/lib/incidentCommander/policy";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/*
 * PipelineMedic AI's incident loop, one stage at a time, for a single simulated incident (a Flink job that
 * keeps restarting). Stage behaviour follows the repository's README and docs at PIPELINEMEDIC_COMMIT;
 * tool names and risk levels are the real ones; every value in the "record" panes is illustrative.
 */
const TREE = `${PIPELINEMEDIC_REPO}/tree/${PIPELINEMEDIC_COMMIT}/backend/app`;

const STAGES = [
  {
    name: "Detection",
    what: "A plain-code detector sees the order-validator Flink job flapping between RUNNING and RESTARTING. No model is involved: an LLM never decides whether something is broken.",
    record: `incident  flink_job_failure
job       order-validator
state     RESTARTING (3 restarts / 10 min)
source    detector, not a model`,
    src: { label: "backend/app (detectors)", href: TREE },
  },
  {
    name: "Diagnosis",
    what: "The model provider (mock, OpenAI or Azure OpenAI) returns a structured diagnosis. Similar past incidents and recent events such as a deploy are context, never evidence.",
    record: `root_cause   "checkpoint storage unreachable after restart loop"
confidence   0.78
context      1 similar past incident, 1 deploy 40 min earlier
proposal     restart_flink_job(job="order-validator")`,
    src: { label: "backend/app (agent graph)", href: TREE },
  },
  {
    name: "Policy",
    what: "A deterministic engine reads the tool's risk from one YAML file. restart_flink_job is MEDIUM, so it needs a person. Five destructive tools are also hard-blocked in code.",
    record: `tool        restart_flink_job
risk        MEDIUM          # autonomy_policy.yaml
decision    APPROVAL_REQUIRED
hard_block  no`,
    src: { label: "autonomy_policy.yaml", href: sourceUrl("backend/app/policies/autonomy_policy.yaml") },
  },
  {
    name: "Approval",
    what: "The agent pauses on a persisted approval request. A human approves from the dashboard, the API or a signed link; the approval is single-use and cannot be replayed.",
    record: `approval_request  persisted, waiting
channel           dashboard
decision          approved by on-call
reusable          no (single-use)`,
    src: { label: "README: human approval", href: PIPELINEMEDIC_REPO + "#readme" },
  },
  {
    name: "Execution",
    what: "Only typed tools exist. The call is validated against its Pydantic input schema, then run through the registry; anything without an implementation simply cannot run.",
    record: `call     restart_flink_job
input    {"job": "order-validator"}   # schema-validated
result   accepted
audit    written (redacted)`,
    src: { label: "backend/app/tools/registry.py", href: sourceUrl("backend/app/tools/registry.py") },
  },
  {
    name: "Validation",
    what: "A tool returning success is not recovery. After a canary period the pipeline is re-measured independently of the tool that ran.",
    record: `canary        5 min
flink         RUNNING (0 restarts)
validated     99.6% of orders
consumer lag  back under threshold`,
    src: { label: "README: validation and rollback", href: PIPELINEMEDIC_REPO + "#readme" },
  },
  {
    name: "Recovery",
    what: "Recovery holds, so the incident is resolved and recorded. Had re-measurement failed, the change would have been rolled back and the incident left with a person.",
    record: `status     RESOLVED
duration   9 min (2 min waiting for approval)
rollback   not needed
memory     stored for future diagnoses`,
    src: { label: "Source tree", href: TREE },
  },
] as const;

export function IncidentFlow() {
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = STAGES.length - 1;

  useEffect(() => {
    if (!playing) return;
    if (i >= last) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setI((x) => x + 1), reduced ? 2600 : 2200);
    return () => window.clearTimeout(t);
  }, [playing, i, last, reduced]);

  const stage = STAGES[i];
  return (
    <div className="overflow-hidden rounded-md border border-d-line bg-d-bg">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-d-line bg-d-bg2 px-4 py-3">
        <p className="font-mono text-[12px] text-d-fg2">
          <span className="mr-2 rounded border border-d-amber/50 px-1.5 py-0.5 text-[11px] uppercase tracking-wider text-d-amber">Simulation</span>
          One incident through PipelineMedic AI. Illustrative values, not a live system.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (!playing && i >= last) setI(0);
              setPlaying((p) => !p);
            }}
            aria-pressed={playing}
            className="cine-focus inline-flex min-h-[44px] items-center gap-2 rounded border border-d-line px-3 font-mono text-[13px] text-d-fg hover:border-d-green"
          >
            {playing ? <Pause aria-hidden="true" className="h-4 w-4" /> : <Play aria-hidden="true" className="h-4 w-4" />}
            {playing ? "Pause" : "Play incident"}
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setI(0);
            }}
            aria-label="Restart from detection"
            className="cine-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-d-line text-d-fg2 hover:border-d-green hover:text-d-fg"
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* The stage rail: a real button per stage, with a progress line drawn behind them. */}
      <ol className="incident-rail relative grid grid-cols-7 gap-1 pt-5" style={{ ["--p" as string]: i / last }}>
        {STAGES.map((s, n) => (
          <li key={s.name} className="relative z-10 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setI(n);
              }}
              aria-current={n === i ? "step" : undefined}
              aria-label={`Stage ${n + 1} of ${STAGES.length}: ${s.name}`}
              className="cine-focus group flex min-h-[44px] w-full flex-col items-center gap-1.5 rounded pb-2"
            >
              <span
                aria-hidden="true"
                className={`flex h-7 w-7 items-center justify-center rounded-full border font-mono text-[11px] transition-colors duration-300 ${
                  n === i ? "border-d-green bg-d-green text-d-bg" : n < i ? "border-d-green/70 bg-d-bg text-d-green" : "border-d-line bg-d-bg text-d-fg2 group-hover:border-d-fg2"
                }`}
              >
                {n + 1}
              </span>
              <span aria-hidden="true" className={`hidden text-center font-mono text-[11px] leading-tight md:block ${n === i ? "text-d-fg" : "text-d-fg2"}`}>
                {s.name}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-px border-t border-d-line bg-d-line md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" aria-live="polite">
        <div className="bg-d-bg p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-d-green">
            {String(i + 1).padStart(2, "0")} / {String(STAGES.length).padStart(2, "0")} · {stage.name}
          </p>
          <p className="mt-2 text-[15px] leading-relaxed text-d-fg">{stage.what}</p>
          <a href={stage.src.href} target="_blank" rel="noopener noreferrer" className="cine-focus mt-3 inline-flex min-h-[44px] items-center gap-1 font-mono text-[13px] text-d-fg2 hover:text-d-green">
            {stage.src.label} <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
          </a>
        </div>
        <div className="bg-[#0a0c0d] p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-d-fg2">Record (illustrative)</p>
          <pre tabIndex={0} aria-label={`${stage.name} record`} className="mt-2 whitespace-pre-wrap break-words font-mono text-[13px] leading-[1.7] text-[#cfe9da]">
            <code>{stage.record}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
