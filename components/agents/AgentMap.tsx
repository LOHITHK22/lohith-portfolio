"use client";

import { useState } from "react";

/*
 * How the maintenance agents connect, read from their code (scripts/agents/astra.mjs, atlas.mjs, mend/run.mjs):
 * ASTRA runs the monitoring agents in order; SCOUT's verified items feed FORGE; SENTINEL failures and the
 * detector findings of PULSE, NOVA and PRISM go to ATLAS; PRISM also reads this run's results; SCRIBE records the
 * run. The MEND pipeline (manual today) uses ATLAS's plan, verifies a repair and ECHO records the outcome.
 * Every proposal ends with a person. Selecting a node highlights only these edges.
 */
export type MapAgent = { id: string; name: string; role: string; does: string };

const COLUMNS: { title: string; ids: string[] }[] = [
  { title: "Orchestrate", ids: ["astra"] },
  { title: "Observe", ids: ["scout", "sync", "sentinel", "pulse", "nova"] },
  { title: "Decide", ids: ["atlas", "prism"] },
  { title: "Act", ids: ["forge", "mend"] },
  { title: "Record", ids: ["scribe", "echo"] },
  { title: "Approve", ids: ["human"] },
];

const EDGES: [string, string, string][] = [
  ...["scout", "sync", "sentinel", "pulse", "nova", "prism", "forge", "scribe"].map((t) => ["astra", t, "runs"] as [string, string, string]),
  ["astra", "atlas", "runs the planner"],
  ["scout", "forge", "verified resources"],
  ["sentinel", "atlas", "reproduced failures"],
  ["pulse", "atlas", "findings"],
  ["nova", "atlas", "findings"],
  ["prism", "atlas", "findings"],
  ["sentinel", "prism", "this run's results"],
  ["pulse", "prism", "this run's results"],
  ["nova", "prism", "this run's results"],
  ["atlas", "mend", "prioritised task"],
  ["mend", "echo", "pipeline outcome"],
  ["forge", "human", "pull request"],
  ["prism", "human", "prompt awaiting approval"],
  ["mend", "human", "draft pull request"],
  ["sentinel", "human", "issue"],
];

export function AgentMap({ agents }: { agents: MapAgent[] }) {
  const [sel, setSel] = useState<string>("atlas");
  const byId = Object.fromEntries(agents.map((a) => [a.id, a]));
  const name = (id: string) => (id === "human" ? "Owner review" : byId[id]?.name ?? id);
  const incoming = EDGES.filter((e) => e[1] === sel);
  const outgoing = EDGES.filter((e) => e[0] === sel);
  const related = new Set([...incoming.map((e) => e[0]), ...outgoing.map((e) => e[1])]);
  const a = byId[sel];

  return (
    <div className="ops-map">
      <div className="ops-map__grid" role="group" aria-label="Agent architecture: select an agent to see its connections">
        {COLUMNS.map((c) => (
          <div key={c.title} className="ops-map__col">
            <p className="ops-label">{c.title}</p>
            {c.ids.map((id) => (
              <button
                key={id}
                type="button"
                className="ops-map__node"
                aria-pressed={sel === id}
                data-related={related.has(id) || undefined}
                data-human={id === "human" || undefined}
                onClick={() => setSel(id)}
              >
                <span>{name(id)}</span>
                <small>{id === "human" ? "merge or decline" : byId[id]?.role}</small>
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="ops-map__detail" aria-live="polite">
        <p className="ops-map__title">{name(sel)}</p>
        <p>{sel === "human" ? "Nothing reaches the site without a person: every pull request, draft repair and PRISM prompt waits here. No agent can merge or deploy." : a?.does}</p>
        <dl>
          <dt>Receives</dt>
          <dd>{incoming.length ? incoming.map((e) => `${name(e[0])} (${e[2]})`).join(", ") : "Starts the run"}</dd>
          <dt>Sends</dt>
          <dd>{outgoing.length ? outgoing.map((e) => `${name(e[1])} (${e[2]})`).join(", ") : "Nothing: a person decides"}</dd>
        </dl>
        {a && (
          <a className="ops-link" href={`#agent-${sel}`}>
            Details and evidence for {a.name}
          </a>
        )}
      </div>
    </div>
  );
}
