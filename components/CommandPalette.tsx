"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Search,
  FileText,
  Zap,
  Github,
  Linkedin,
  Mail,
  Home,
  Sparkles,
  Wrench,
  Briefcase,
  GraduationCap,
  Users,
  FlaskConical,
  Command as CommandIcon,
  type LucideIcon,
} from "lucide-react";
import { profile } from "@/data/profile";
import { track } from "@/lib/analytics";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useRouter } from "next/navigation";
import { allExperienceModes } from "@/data/experiences";
import { flagshipProjects } from "@/data/projects";
import { unpublishedProjects } from "@/data/unpublishedProjects";
import { skillGroups } from "@/data/skills";

type Command = {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  keywords?: string;
  action: () => void;
};

export function CommandPalette({ defaultOpen = false }: { defaultOpen?: boolean } = {}) {
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const router = useRouter();
  const commands: Command[] = useMemo(() => {
    const go = (href: string) => () => router.push(href);
    const external = (href: string, event: "github_click" | "linkedin_click") => () => {
      track(event, { source: "command_palette" });
      window.open(href, "_blank", "noopener,noreferrer");
    };
    return [
      { id: "home", label: "Home", hint: "Choose an experience", icon: Home, keywords: "start switch experience", action: go("/?intro=skip") },
      ...allExperienceModes.map((m) => ({ id: m.id, label: `${m.label} experience`, hint: m.description, icon: m.id === "recruiter" ? Zap : m.id === "developer" ? Wrench : m.id === "visitor" ? Sparkles : FlaskConical, keywords: `${m.title} ${m.tagline}`, action: go(m.href) })),
      ...flagshipProjects.map((p) => ({ id: `project-${p.id}`, label: p.name, hint: "Case study", icon: Briefcase, keywords: `project ${p.tech.join(" ")}`, action: go(`/projects/${p.id}`) })),
      ...unpublishedProjects.map((p) => ({ id: `project-${p.id}`, label: p.name, hint: "Personal project, in development", icon: Briefcase, keywords: "project", action: go(`/projects/${p.id}`) })),
      ...skillGroups.map((g) => ({ id: `skills-${g.id}`, label: `Skills: ${g.label}`, hint: g.skills.slice(0, 3).join(", "), icon: GraduationCap, keywords: `skill ${g.skills.join(" ")}`, action: go("/recruiter#skills") })),
      { id: "incident", label: "Pipeline Incident Commander", hint: "Playable simulation", icon: FlaskConical, keywords: "demo pipelinemedic kafka flink airflow", action: go("/playground/incident-commander") },
      { id: "sql", label: "SQL Detective", hint: "Browser-local SQL challenges", icon: FlaskConical, keywords: "demo sqlite data quality", action: go("/playground/sql-detective") },
      { id: "agent-run", label: "Agent orchestration demo", hint: "Planner, executor, evaluator, approval", icon: FlaskConical, keywords: "demo jarvis trace", action: go("/explorer#agent-run") },
      { id: "ai-lab", label: "AI Lab demos", hint: "MCP, tool calling, RAG evaluation", icon: FlaskConical, keywords: "mcp rag tool calling orchestration demo", action: go("/explorer#ai-lab") },
      { id: "ai-team", label: "Meet My AI Team", hint: "Narrated, scripted introduction", icon: Users, keywords: "audio voice agents tour", action: go("/explorer#ai-team") },
      { id: "agent-hq", label: "Agent HQ", hint: "The agents' office", icon: Users, action: go("/agent-hq") },
      { id: "agents", label: "Agent Activity Center", hint: "Real scheduled runs", icon: Users, keywords: "github actions maintenance monitoring", action: go("/agents") },
      { id: "resources", label: "AI Resources", hint: "Curated reading list", icon: FlaskConical, keywords: "papers mcp rag links", action: go("/resources") },
      { id: "event", label: "AI Event Mode", hint: "45-second narrated demo", icon: Zap, keywords: "event demo", action: go("/event") },
      {
        id: "resume",
        label: "View Resume",
        hint: "Open PDF",
        icon: FileText,
        keywords: "cv pdf download",
        action: () => {
          track("resume_view_click", { source: "command_palette" });
          window.open(profile.resumeUrl, "_blank", "noopener,noreferrer");
        },
      },
      { id: "contact", label: "Contact", hint: profile.email, icon: Mail, keywords: "email hire", action: go("/recruiter#contact") },
      { id: "github", label: "Open GitHub", hint: profile.githubLabel, icon: Github, action: external(profile.githubUrl, "github_click") },
      { id: "linkedin", label: "Open LinkedIn", hint: profile.linkedinLabel, icon: Linkedin, action: external(profile.linkedinUrl, "linkedin_click") },
      { id: "replay", label: "Replay intro", hint: "Cinematic opening", icon: Sparkles, action: () => window.location.assign("/?intro=replay") },
    ];
  }, [router]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q) || c.keywords?.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpenRequest = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("open-command-palette", onOpenRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("open-command-palette", onOpenRequest);
    };
  }, []);

  useEffect(() => {
    if (open) {
      track("command_palette_open");
    } else {
      // Reset on close, not on open, so nothing typed right after opening is wiped.
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const runCommand = (cmd: Command) => {
    track("command_palette_select", { command: cmd.id });
    cmd.action();
    setOpen(false);
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const cmd = filtered[activeIndex];
      if (cmd) runCommand(cmd);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.01 : 0.15 }}
          className="fixed inset-0 z-[70] flex items-start justify-center bg-base-950/80 px-4 pt-24 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            initial={{ opacity: 0, y: -8, scale: reducedMotion ? 1 : 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: reducedMotion ? 1 : 0.98 }}
            transition={{ duration: reducedMotion ? 0.01 : 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-lg overflow-hidden rounded-2xl"
          >
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-slate-400" />
              <input
                ref={inputRef}
                // Focused as it mounts, before the first paint: a 50 ms delay here lost the first keystrokes.
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onInputKeyDown}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Jump to a section, or run a command..."
                aria-label="Command palette search"
                className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              <kbd className="hidden shrink-0 rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:block">
                esc
              </kbd>
            </div>

            <div role="listbox" className="max-h-80 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-slate-500">No matching commands.</p>
              ) : (
                filtered.map((cmd, i) => {
                  const Icon = cmd.icon;
                  const active = i === activeIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => setActiveIndex(i)}
                      onClick={() => runCommand(cmd)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                        active ? "bg-white/10 text-white" : "text-slate-300"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-accent-cyan" />
                      <span className="flex-1 font-medium">{cmd.label}</span>
                      <span className="text-xs text-slate-500">{cmd.hint}</span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="flex items-center gap-4 border-t border-white/10 px-4 py-2.5 text-[11px] text-slate-500">
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-white/10 bg-white/5 px-1 py-0.5 font-mono">↑↓</kbd>
                navigate
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-white/10 bg-white/5 px-1 py-0.5 font-mono">↵</kbd>
                select
              </span>
              <span className="ml-auto flex items-center gap-1">
                <CommandIcon className="h-3 w-3" />K to toggle
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
