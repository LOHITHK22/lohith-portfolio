// GitHub calls for /admin, made with the owner's own GitHub App user token (from the sealed session cookie).
// Server-side only. There is deliberately no merge, approve, deploy, branch-protection or secret operation here.
const REPO = "LOHITHK22/lohith-portfolio";
const API = "https://api.github.com";

async function gh<T = unknown>(token: string, path: string, init: { method?: string; body?: unknown; accept?: string } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: { authorization: `Bearer ${token}`, accept: init.accept ?? "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...(init.body ? { "content-type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`GitHub ${init.method ?? "GET"} ${path.split("?")[0]} → ${res.status}`);
  if (res.status === 204) return null as T;
  return (init.accept?.includes("diff") ? res.text() : res.json()) as Promise<T>;
}

type FileRef = { sha: string; content: string };
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

async function readDataFile<T>(token: string, path: string): Promise<{ sha: string | null; data: T | null }> {
  try {
    const f = await gh<FileRef>(token, `/repos/${REPO}/contents/${path}?ref=agent-data`);
    return { sha: f.sha, data: JSON.parse(Buffer.from(f.content, "base64").toString("utf8")) as T };
  } catch (e) {
    if (String(e).includes("→ 404")) return { sha: null, data: null };
    throw e;
  }
}

async function writeDataFile(token: string, path: string, data: unknown, sha: string | null, message: string) {
  await gh(token, `/repos/${REPO}/contents/${path}`, { method: "PUT", body: { message, content: b64(JSON.stringify(data, null, 2) + "\n"), branch: "agent-data", ...(sha ? { sha } : {}) } });
}

export async function setEmergencyStop(token: string, on: boolean, login: string) {
  const { sha } = await readDataFile(token, "control/autonomy.json");
  const reason = `${on ? "turned on" : "released"} by ${login} from /admin/agents at ${new Date().toISOString()}`;
  await writeDataFile(token, "control/autonomy.json", { emergencyStop: on, reason }, sha, `Emergency stop ${on ? "on" : "released"} (owner, /admin/agents)`);
}

export async function dispatchWorkflow(token: string, workflow: "portfolio-agents.yml" | "mend.yml", inputs: Record<string, string> = {}) {
  await gh(token, `/repos/${REPO}/actions/workflows/${workflow}/dispatches`, { method: "POST", body: { ref: "main", inputs } });
}

export async function closeIssue(token: string, n: number, login: string) {
  await gh(token, `/repos/${REPO}/issues/${n}/comments`, { method: "POST", body: { body: `Closed by ${login} from the owner command center after review.` } });
  await gh(token, `/repos/${REPO}/issues/${n}`, { method: "PATCH", body: { state: "closed" } });
}

export type AuditEntry = { at: string; login: string; action: string; target: string; result: string };

/** Appends to control/audit.json on agent-data (newest first, last 200 kept). */
export async function appendAudit(token: string, entry: AuditEntry) {
  const { sha, data } = await readDataFile<{ entries: AuditEntry[] }>(token, "control/audit.json");
  const entries = [entry, ...(data?.entries ?? [])].slice(0, 200);
  await writeDataFile(token, "control/audit.json", { entries }, sha, `Owner action: ${entry.action} ${entry.target}`.trim());
}

type Issue = { number: number; title: string; html_url: string; labels: { name: string }[]; created_at: string; pull_request?: unknown };
type Pull = { number: number; title: string; html_url: string; draft: boolean; head: { ref: string }; base: { ref: string }; user: { login: string }; created_at: string };
type Run = { id: number; name: string; html_url: string; event: string; conclusion: string | null; status: string; run_started_at: string; updated_at: string; head_branch: string };

/** Everything the command center shows beyond the public data. Each part fails on its own. */
export async function ownerData(token: string) {
  const part = async <T,>(f: () => Promise<T>): Promise<{ value: T | null; error: string | null }> => {
    try {
      return { value: await f(), error: null };
    } catch (e) {
      return { value: null, error: String((e as Error).message ?? e) };
    }
  };
  const [issues, pulls, runs, audit] = await Promise.all([
    part(async () => (await gh<Issue[]>(token, `/repos/${REPO}/issues?state=open&per_page=50`)).filter((i) => !i.pull_request)),
    part(async () => {
      const open = (await gh<Pull[]>(token, `/repos/${REPO}/pulls?state=open&per_page=50`)).filter((p) => p.head.ref.startsWith("agent/"));
      // Before-and-after diffs of the agent proposals (first 4, trimmed): read here, approved on GitHub.
      return Promise.all(open.map(async (p, i) => ({ ...p, diff: i < 4 ? (await gh<string>(token, `/repos/${REPO}/pulls/${p.number}`, { accept: "application/vnd.github.v3.diff" })).slice(0, 12_000) : null })));
    }),
    part(async () => (await gh<{ workflow_runs: Run[] }>(token, `/repos/${REPO}/actions/runs?per_page=100&created=>=${new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)}`)).workflow_runs),
    part(async () => (await readDataFile<{ entries: AuditEntry[] }>(token, "control/audit.json")).data?.entries ?? []),
  ]);
  return { issues, pulls, runs, audit };
}
