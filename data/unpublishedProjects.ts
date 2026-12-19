// Personal projects in private repositories, with nothing public to check yet. The public pages show only
// the honest status labels and a one-line summary. `scope`, `flow` and `stack` are Lohith's own description
// and are NOT rendered anywhere until evidence exists (what is needed: docs/ASSET_REQUIREMENTS.md).

export type UnpublishedProject = {
  id: string;
  name: string;
  summary: string;
  /** Plain status labels shown in place of any claims. */
  labels: string[];
  /** Areas the project covers, as described by Lohith. Internal until evidence is published. */
  scope: string[];
  /** Pipeline stages as described by Lohith. Internal until evidence is published. */
  flow?: string[];
  stack?: string[];
};

export const unpublishedProjects: UnpublishedProject[] = [
  {
    id: "jarvis",
    name: "JARVIS",
    labels: ["Personal project", "Private repository", "In development"],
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
    labels: ["Personal project", "Private repository", "In development"],
    summary: "A creative-automation pipeline that takes a topic through research, scripting, voice and visuals to an edited video, with a human approval gate before publishing.",
    flow: ["Topic", "Research", "Script", "Character planning", "Scene planning", "Voice generation", "Visual generation", "Editing", "Quality evaluation", "Human approval", "Publishing"],
    stack: ["FastAPI", "Celery", "Redis", "PostgreSQL", "FFmpeg"],
    scope: ["Multi-agent orchestration", "Resource monitoring", "Cost controls", "Human approval gates"],
  },
];
