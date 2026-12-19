// Verbatim excerpts from the public PipelineMedic AI repository, pinned to one commit so the
// line links never drift. Re-copy (do not edit) if the commit changes.
import { PIPELINEMEDIC_COMMIT } from "@/lib/incidentCommander/policy";

const blob = (path: string, from: number, to: number) =>
  `https://github.com/LOHITHK22/PipelineMedic-AI/blob/${PIPELINEMEDIC_COMMIT}/${path}#L${from}-L${to}`;

// PipelineMedic's fixed incident graph (shown in the AI Lab and on the Developer portal). The LLM only diagnoses
// and plans; detection, policy, execution, validation and rollback are deterministic code.
export const PIPELINEMEDIC_GRAPH = ["Detect", "Diagnose (LLM)", "Plan", "Policy", "Execute", "Validate", "Resolve"];
export const PIPELINEMEDIC_LLM_STEPS = new Set(["Diagnose (LLM)", "Plan"]);

export type CodeExcerpt = { id: string; title: string; why: string; path: string; lang: string; href: string; code: string };

export const pipelineMedicExcerpts: CodeExcerpt[] = [
  {
    id: "hard-block",
    title: "Destructive tools are refused in code",
    why: "Even an edited policy file cannot unlock these five operations: they have no implementation and are never registered.",
    path: "backend/app/tools/registry.py",
    lang: "python",
    href: blob("backend/app/tools/registry.py", 23, 51),
    code: `# Hard-coded, never configurable at runtime. These tools are declared for
# catalog completeness / documentation of the permission model but are NOT
# implemented -- calling them always raises ToolPermissionError.
CRITICAL_HARD_BLOCK = {
    "drop_database_table",
    "truncate_topic",
    "delete_dag",
    "run_arbitrary_sql",
    "run_shell_command",
}

# ⋯ lines 34–45 (_REGISTRY of the 17 typed tools) omitted here ⋯

def get_tool(name: str) -> BaseTool:
    if name in CRITICAL_HARD_BLOCK:
        raise ToolPermissionError(f"Tool '{name}' is CRITICAL and permanently hard-blocked; it has no implementation.")
    if name not in _REGISTRY:
        raise KeyError(f"Unknown tool: {name}")
    return _REGISTRY[name]`,
  },
  {
    id: "policy",
    title: "One policy file decides autonomy",
    why: "Risk level maps to an outcome: LOW runs, MEDIUM and HIGH pause for a persisted approval, CRITICAL is blocked.",
    path: "backend/app/policies/autonomy_policy.yaml",
    lang: "yaml",
    href: blob("backend/app/policies/autonomy_policy.yaml", 31, 48),
    code: `# Overall incident-level autonomy decision by (incident risk level).
# LOW  -> AUTO_EXECUTE   (fully automatic, no human involved)
# MEDIUM/HIGH -> APPROVAL_REQUIRED (persisted ApprovalRequest, agent pauses)
# CRITICAL -> BLOCKED (never auto or approval-executed; requires manual out-of-band action)
autonomy_by_risk:
  LOW: AUTO_EXECUTE
  MEDIUM: APPROVAL_REQUIRED
  HIGH: APPROVAL_REQUIRED
  CRITICAL: BLOCKED

# Actions that are hard-blocked in code regardless of policy file contents
# (defense in depth -- see app/tools/registry.py CRITICAL_HARD_BLOCK).
hard_blocked_tools:
  - drop_database_table
  - truncate_topic
  - delete_dag
  - run_arbitrary_sql
  - run_shell_command`,
  },
];
