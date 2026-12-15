// Projects Lohith named in the v2 brief that have NO public repository or resume entry yet.
// Their pages exist so incoming links never 404, but they state only what Lohith described,
// mark every item as unverified, and show no metrics, outputs or live endpoints.
// Replace `scope` with evidence-backed `status` entries once material is published (docs/ASSET_REQUIREMENTS.md).

export type UnpublishedProject = {
  id: string;
  name: string;
  summary: string;
  /** Areas the project covers, as described by Lohith. Never shown as verified. */
  scope: string[];
  /** Pipeline stages as described by Lohith (rendered as a flow, labelled "as described"). */
  flow?: string[];
  stack?: string[];
};

export const unpublishedProjects: UnpublishedProject[] = [
  {
    id: "jarvis",
    name: "JARVIS",
    summary: "A personal autonomous-assistant engineering project: planning, tool execution and evaluation under explicit permission boundaries.",
    scope: [
      "Planning and task decomposition",
      "Tool execution and agent orchestration",
      "Sandboxed execution with permission boundaries",
      "Single-use approvals and budget management",
      "Execution tracing and independent evaluation",
      "Reliability testing and multi-agent experiments",
    ],
  },
  {
    id: "autotube-ai",
    name: "AutoTube AI Studio",
    summary: "A creative-automation pipeline that takes a topic through research, scripting, voice and visuals to an edited video, with a human approval gate before publishing.",
    flow: ["Topic", "Research", "Script", "Character planning", "Scene planning", "Voice generation", "Visual generation", "Editing", "Quality evaluation", "Human approval", "Publishing"],
    stack: ["FastAPI", "Celery", "Redis", "PostgreSQL", "FFmpeg"],
    scope: ["Multi-agent orchestration", "Resource monitoring", "Cost controls", "Human approval gates"],
  },
];
