import { NextResponse, type NextRequest } from "next/server";
import { adminConfig, checkAction, readSession, SESSION_COOKIE } from "@/lib/admin/session.mjs";
import { appendAudit, closeIssue, dispatchWorkflow, setEmergencyStop } from "@/lib/admin/github";

export const dynamic = "force-dynamic";

/**
 * Consequential owner actions. Authorization happens here, on the server, for every request: configured,
 * signed-in owner, same-origin, session-bound CSRF token, exact confirmation phrase. Each action runs with the
 * owner's own GitHub token and is appended to control/audit.json on agent-data.
 */
export async function POST(req: NextRequest) {
  const cfg = adminConfig();
  if (!cfg) return new NextResponse("Not found", { status: 404 });
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value, cfg);
  const form = Object.fromEntries((await req.formData()).entries()) as Record<string, string>;
  const self = new URL(req.url).origin;
  const check = checkAction({ form, session, cfg, origin: req.headers.get("origin"), self });
  const back = (result: string) => NextResponse.redirect(new URL(`/admin/agents?result=${encodeURIComponent(result)}#result`, self), 303);
  if (!check.ok) return check.status === 400 ? back(`Not done: ${check.error}`) : new NextResponse(check.error, { status: check.status });
  if (!session) return new NextResponse("sign in first", { status: 401 }); // checkAction already refuses this
  const { action, target } = check;
  let result: string;
  try {
    if (action === "stop-on") await setEmergencyStop(session.token, true, session.login);
    else if (action === "stop-off") await setEmergencyStop(session.token, false, session.login);
    else if (action === "run-agent") await dispatchWorkflow(session.token, "portfolio-agents.yml", { only: target });
    else if (action === "run-mend") await dispatchWorkflow(session.token, "mend.yml");
    else if (action === "close-issue") await closeIssue(session.token, Number(target), session.login);
    result = `Done: ${action}${target ? ` ${target}` : ""}`;
  } catch (e) {
    result = `Failed: ${action}${target ? ` ${target}` : ""}: ${(e as Error).message}`;
  }
  try {
    await appendAudit(session.token, { at: new Date().toISOString(), login: session.login, action, target, result });
  } catch (e) {
    result += ` (audit entry not written: ${(e as Error).message})`;
  }
  return back(result);
}
