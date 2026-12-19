"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Stage = "Task" | "Planner" | "Budget" | "Executor" | "Evaluator" | "Approval gate" | "Result";
type Step = { stage: Stage; status: "ok" | "wait" | "fail"; line: string; why: string };

/**
 * Illustrative agent traces. Hand-written to show the control flow (plan, budget, tools,
 * independent evaluation, approval); NOT recordings of JARVIS or any running system.
 * Nothing here calls a model, a tool, a shell or the network.
 */
const RUNS: { id: string; label: string; task: string; steps: Step[] }[] = [
  {
    id: "success",
    label: "Clean success",
    task: "Summarise yesterday's failed pipeline tasks for the on-call note.",
    steps: [
      { stage: "Planner", status: "ok", line: "plan: 1) read task logs  2) group by cause  3) draft summary", why: "The task is split into read-only steps before anything runs." },
      { stage: "Budget", status: "ok", line: "budget: 3 tool calls, 1 model call · reserved", why: "A ceiling is set up front, so a confused plan cannot loop forever." },
      { stage: "Executor", status: "ok", line: "tool get_task_logs(date=yesterday) → 4 failures", why: "Only tools on the allowlist can be called, with typed arguments." },
      { stage: "Evaluator", status: "ok", line: "check: every failure in the summary appears in the logs ✓", why: "A separate check compares the output with the evidence instead of trusting the writer." },
      { stage: "Approval gate", status: "ok", line: "read-only result · no approval needed", why: "Nothing changed in any system, so no human sign-off is required." },
      { stage: "Result", status: "ok", line: "delivered: 4 failures, 2 causes, links to logs", why: "Done within budget, with evidence attached." },
    ],
  },
  {
    id: "eval-fail",
    label: "Evaluator rejects",
    task: "Draft a weekly KPI note from the reporting tables.",
    steps: [
      { stage: "Planner", status: "ok", line: "plan: 1) query KPIs  2) compare to last week  3) draft note", why: "Read-only plan." },
      { stage: "Budget", status: "ok", line: "budget: 4 tool calls, 2 model calls · reserved", why: "Includes room for one retry." },
      { stage: "Executor", status: "ok", line: "tool run_report_query(kpi_weekly) → 8 rows", why: "Typed, allowlisted query, not free-form SQL." },
      { stage: "Evaluator", status: "fail", line: "check: 'on-time rate up 12%' not supported by rows ✗", why: "The draft claimed a number the data does not contain. The evaluator blocks it." },
      { stage: "Executor", status: "ok", line: "retry: redraft using only returned rows", why: "One bounded retry, still inside the reserved budget." },
      { stage: "Evaluator", status: "ok", line: "check: all figures traceable to rows ✓", why: "Now every number has a source." },
      { stage: "Result", status: "ok", line: "delivered after 1 retry", why: "The failure was caught before anyone saw it." },
    ],
  },
  {
    id: "approval-denied",
    label: "Approval denied",
    task: "Rerun the failed nightly load.",
    steps: [
      { stage: "Planner", status: "ok", line: "plan: 1) confirm failure  2) rerun task", why: "Step 2 changes a system, so it is marked as an action." },
      { stage: "Budget", status: "ok", line: "budget: 2 tool calls · reserved", why: "" },
      { stage: "Executor", status: "ok", line: "tool get_task_status(nightly_load) → failed", why: "Read-only confirmation first." },
      { stage: "Approval gate", status: "wait", line: "rerun_task is MEDIUM risk · single-use approval requested", why: "Actions that change systems wait for a person. The approval can be used once." },
      { stage: "Approval gate", status: "fail", line: "denied by reviewer: 'upstream file still missing'", why: "The human had context the agent did not. The agent stops; it does not retry around a no." },
      { stage: "Result", status: "fail", line: "no action taken · handed back with notes", why: "A safe stop is a correct outcome." },
    ],
  },
  {
    id: "budget",
    label: "Budget exhausted",
    task: "Find every report that references a renamed column.",
    steps: [
      { stage: "Planner", status: "ok", line: "plan: search report definitions page by page", why: "" },
      { stage: "Budget", status: "ok", line: "budget: 5 tool calls · reserved", why: "" },
      { stage: "Executor", status: "ok", line: "tool search_reports(page=1..5) → 31 matches, more pages remain", why: "" },
      { stage: "Budget", status: "fail", line: "limit reached: 5/5 tool calls", why: "The agent does not silently raise its own limit." },
      { stage: "Result", status: "wait", line: "partial result returned, marked incomplete", why: "Partial output is labelled partial, so nobody mistakes it for the full answer." },
    ],
  },
];

const COLOR = { ok: "text-[#7ee2a8]", wait: "text-[#f5b14c]", fail: "text-[#ff7849]" };
const MARK = { ok: "✓", wait: "…", fail: "✗" };
const WORD = { ok: "passed", wait: "waiting", fail: "stopped" };

export function AgentRun() {
  const reduced = useReducedMotion();
  const [runId, setRunId] = useState(RUNS[0].id);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  const radios = useRef<(HTMLButtonElement | null)[]>([]);
  const run = RUNS.find((r) => r.id === runId)!;

  useEffect(() => {
    if (!playing) return;
    if (shown >= run.steps.length) {
      setPlaying(false);
      return;
    }
    const t = window.setTimeout(() => setShown((s) => s + 1), reduced ? 300 : 1100);
    return () => window.clearTimeout(t);
  }, [playing, shown, run.steps.length, reduced]);

  const choose = (id: string, autoplay = true) => {
    setRunId(id);
    setShown(0);
    setPlaying(autoplay);
  };

  // Radio-group keyboard pattern: arrows move and select (showing that scenario's plan, without playing it).
  const onRadioKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = RUNS.findIndex((r) => r.id === runId);
    const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = (i + d + RUNS.length) % RUNS.length;
    choose(RUNS[next].id, false);
    radios.current[next]?.focus();
  };

  const latest = shown > 0 ? run.steps[shown - 1] : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <div>
        <div role="radiogroup" aria-label="Scenario" onKeyDown={onRadioKey} className="flex flex-wrap gap-2 lg:flex-col">
          {RUNS.map((r, i) => (
            <button
              key={r.id}
              ref={(el) => {
                radios.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={r.id === runId}
              tabIndex={r.id === runId ? 0 : -1}
              onClick={() => choose(r.id)}
              className="cine-focus min-h-[44px] rounded border border-cine-line px-3 text-left text-sm text-cine-fg2 hover:text-cine-fg aria-checked:border-cine-hi aria-checked:text-cine-fg"
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => (shown >= run.steps.length ? choose(runId) : setPlaying((p) => !p))} className="cine-focus inline-flex min-h-[44px] items-center gap-2 rounded border border-cine-line px-3 text-sm" aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause aria-hidden="true" className="h-4 w-4" /> : <Play aria-hidden="true" className="h-4 w-4" />}
            <span aria-hidden="true">{playing ? "Pause" : shown >= run.steps.length ? "Replay" : "Play"}</span>
          </button>
          <button type="button" onClick={() => setShown((s) => Math.min(run.steps.length, s + 1))} className="cine-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-cine-line px-3 text-sm" aria-label="Next step">
            <SkipForward aria-hidden="true" className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => { setShown(0); setPlaying(false); }} className="cine-focus inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-cine-line px-3 text-sm" aria-label="Reset">
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div className="min-w-0 rounded border border-cine-line bg-black/60">
        <p className="flex flex-wrap items-baseline justify-between gap-2 border-b border-cine-line px-4 py-3 font-mono text-xs text-cine-fg2">
          <span>
            <span className="text-cine-fg">task</span> {run.task}
          </span>
          <span className="text-cine-fg3">{shown === 0 ? "execution plan" : `step ${shown} of ${run.steps.length}`}</span>
        </p>
        {/* The whole plan is visible from the start; steps light up as the run reaches them. */}
        <ol className="min-h-[18rem] space-y-3 p-4 font-mono text-[13px]">
          {run.steps.map((s, k) => {
            const done = k < shown;
            return (
              <li key={k} data-state={done ? "done" : "planned"} className="grid gap-1 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
                <span className={done ? COLOR[s.status] : "text-cine-fg2"}>
                  <span aria-hidden="true">{done ? MARK[s.status] : "○"}</span> {s.stage}
                  <span className="sr-only">, {done ? WORD[s.status] : "planned"}</span>
                </span>
                <span>
                  {/* Planned steps are dimmed by colour, not opacity, so they keep readable contrast. */}
                  <span className={done ? "text-cine-fg" : "text-cine-fg2"}>{s.line}</span>
                  {done && s.why && <span className="mt-0.5 block font-sans text-xs text-cine-fg2">{s.why}</span>}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="sr-only" aria-live="polite">
          {latest ? `Step ${shown} of ${run.steps.length}: ${latest.stage} ${WORD[latest.status]}. ${latest.line}` : ""}
        </p>
        <p className="border-t border-cine-line px-4 py-2 text-xs text-cine-fg3">
          Simulation: an illustrative trace written to show the control flow. Not a recording of JARVIS or any live system; nothing here executes.
        </p>
      </div>
    </div>
  );
}
