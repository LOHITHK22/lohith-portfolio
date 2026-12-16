"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Send, X, Loader2 } from "lucide-react";
import type { ExperienceId } from "@/data/experiences";
import { track } from "@/lib/analytics";
import { OPEN_ASK_EVENT, takePendingAsk } from "@/lib/askEvents";

type Turn = { q: string; a: string; via: "live" | "local"; source?: { label: string; href: string } };

const SUGGEST: Record<ExperienceId, string[]> = {
  recruiter: ["What is his current role?", "What degree does he have?", "How do I contact him?"],
  developer: ["How does PipelineMedic stay safe?", "What is RAG Sentinel?", "Which skills for data engineering?"],
  visitor: ["Who is Lohith?", "Where is he based?", "What does he build?"],
  explorer: ["What demos can I try?", "What is PipelineMedic?", "Tell me about the SQL detective"],
};
const LIVE_LIMIT_KEY = "ask-lohith-count"; // shared with hooks/useAskLohith.ts
const LIVE_LIMIT = 6;

/**
 * "Ask Lohith": grounded Q&A on every experience. It asks the live model (/api/ask) when the
 * server has it configured; otherwise, or past the session limit, it answers from a local search
 * of this site's own content and says so. Answers are phrased for the current experience.
 */
export function AskLohith({ mode }: { mode: ExperienceId }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // Focus goes back to whatever opened the panel (the header button).
  const returnTo = useRef<HTMLElement | null>(null);

  // Opened from the header (no floating launcher, so nothing ever covers page content).
  useEffect(() => {
    const toggle = () => {
      takePendingAsk();
      setOpen((o) => {
        if (!o) returnTo.current = document.activeElement as HTMLElement | null;
        return !o;
      });
    };
    if (takePendingAsk()) {
      returnTo.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    }
    window.addEventListener(OPEN_ASK_EVENT, toggle);
    return () => window.removeEventListener(OPEN_ASK_EVENT, toggle);
  }, []);

  const close = () => {
    setOpen(false);
    returnTo.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        returnTo.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function ask(q: string) {
    const question = q.trim().slice(0, 300);
    if (!question || pending) return;
    setInput("");
    setPending(true);
    track("ask_question", { length: question.length, mode });
    // Loaded on first question so the knowledge base never weighs on page load.
    const { answerFor } = await import("@/lib/knowledge");
    const local = answerFor(question, mode);
    let turn: Turn = { q: question, a: local.text, via: "local", source: local.source };
    const used = Number(sessionStorage.getItem(LIVE_LIMIT_KEY) ?? 0);
    if (used < LIVE_LIMIT) {
      try {
        const res = await fetch("/api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, mode }) });
        const data = (await res.json()) as { answer?: string; live?: boolean };
        if (data.live && data.answer) {
          sessionStorage.setItem(LIVE_LIMIT_KEY, String(used + 1));
          turn = { ...turn, a: data.answer, via: "live" };
        }
      } catch {
        /* network failure: keep the local answer */
      }
    }
    setTurns((t) => [...t, turn]);
    setPending(false);
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(input);
  };

  if (!open) return null;
  return (
    <div className="no-print fixed bottom-4 left-4 z-50 sm:bottom-6 sm:left-6" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="ask-title"
          className="flex max-h-[70svh] w-[min(92vw,24rem)] flex-col overflow-hidden rounded-lg border border-white/10 bg-[#0e0e0e] text-[#f4f1ea] shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div>
              <p id="ask-title" className="font-anton text-lg uppercase tracking-wide">Ask Lohith</p>
              <p className="text-xs text-[#a5a5a5]">Answers come only from this site&apos;s content.</p>
            </div>
            <button type="button" onClick={close} aria-label="Close Ask Lohith" className="cine-focus flex h-11 w-11 items-center justify-center rounded-full hover:bg-white/10">
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3 text-sm" aria-live="polite">
            {turns.length === 0 && (
              <div className="space-y-2">
                <p className="text-[#a5a5a5]">Try one of these:</p>
                {SUGGEST[mode].map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)} className="cine-focus block min-h-[40px] w-full rounded border border-white/10 px-3 py-2 text-left hover:border-[#ff7849]">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i}>
                <p className="font-semibold">{t.q}</p>
                <p className="mt-1 leading-relaxed text-[#d8d4cc]">{t.a}</p>
                <p className="mt-1 text-xs text-[#a5a5a5]">
                  {t.via === "live" ? "Live model answer, grounded in site content" : "Local search of site content (no AI model)"}
                  {t.source && (
                    <>
                      {" · "}
                      <a href={t.source.href} className="underline underline-offset-2 hover:text-[#ff7849]">{t.source.label}</a>
                    </>
                  )}
                </p>
              </div>
            ))}
            {pending && <Loader2 aria-label="Answering" className="h-4 w-4 animate-spin text-[#ff7849]" />}
          </div>
          <form onSubmit={onSubmit} className="flex gap-2 border-t border-white/10 p-3">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={300}
              aria-label="Your question about Lohith"
              placeholder="Ask about experience, projects, skills"
              className="min-h-[44px] w-full rounded-full border border-white/10 bg-white/5 px-4 text-sm placeholder:text-[#8a8782] focus:border-[#ff7849] focus:outline-none"
            />
            <button type="submit" disabled={!input.trim() || pending} aria-label="Ask" className="cine-focus flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#ff4d24] text-black disabled:opacity-40">
              <Send aria-hidden="true" className="h-4 w-4" />
            </button>
          </form>
        </div>
    </div>
  );
}
