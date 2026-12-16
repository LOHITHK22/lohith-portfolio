// Visitor-experience copy (/visitor). The opening paragraph is Lohith's own wording from the v2
// brief; everything else restates facts already in data/experience.ts, data/education.ts and
// data/projects.ts. No hobbies, struggles or achievements are invented; personal photos and
// stories for the five chapters are listed as needed in docs/ASSET_REQUIREMENTS.md.

export const storyOpening = [
  "I started by working with data. Somewhere along the way, I became more interested in what happens after a system finds a problem. Can it understand what went wrong, choose a safe response and prove that it worked?",
  "At Worldpay that meant payment data: reconciliation, billing checks, fraud alerts and forecasts that treasury planned cash around. At Uline it means supply chain reporting, the validation that keeps numbers honest and forecasts for demand planning.",
  "On my own time I build the next step: agents that can diagnose a broken pipeline, and evaluation that checks whether an AI judge deserves to be trusted.",
];

export type Interest = { id: string; title: string; line: string; href: string; linkLabel: string };

// Chapter 03: each interest points at real work on this site.
export const interests: Interest[] = [
  { id: "ai", title: "Artificial intelligence", line: "Useful when it is measured. RAG Sentinel checks an LLM judge against 1,000 human labels before trusting it.", href: "/projects/rag-sentinel", linkLabel: "RAG Sentinel" },
  { id: "agents", title: "Autonomous agents", line: "Agents that act only inside a policy: low-risk repairs run, risky ones wait for a person.", href: "/projects/pipelinemedic-ai", linkLabel: "PipelineMedic AI" },
  { id: "data", title: "Data systems", line: "Kafka to an Iceberg lakehouse, and a PySpark job tuned from 24.6 to 13.8 minutes.", href: "/projects/aws-streaming-platform", linkLabel: "AWS Streaming Data Platform" },
  { id: "reliability", title: "Engineering reliability", line: "Validate the repair, roll back if it fails, and write it all to an audit log.", href: "/developer#workspace", linkLabel: "Engineering workspace" },
  { id: "automation", title: "Creative automation", line: "Seven narrated agent characters, voiced with pre-rendered speech, that introduce how this site is maintained.", href: "/agent-hq", linkLabel: "Agent HQ" },
  { id: "learning", title: "Learning and experimenting", line: "A SQL mystery and a pipeline incident you can play in the browser, built to teach what I practise.", href: "/explorer#playground", linkLabel: "AI Lab" },
];

export const storyFuture =
  "Next, I want to work where applied AI meets data infrastructure: agents that are allowed to act because they are measured, constrained and accountable, on top of pipelines that people trust.";
