import { NextResponse, type NextRequest } from "next/server";
import { adminConfig, newSession, safeEqual, seal, SESSION_COOKIE, SESSION_SECONDS, STATE_COOKIE } from "@/lib/admin/session.mjs";

export const dynamic = "force-dynamic";

const refuse = (status: number, message: string) => {
  const res = new NextResponse(message, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  res.cookies.delete(STATE_COOKIE);
  return res;
};

/** GitHub sign-in callback: state check, code exchange, owner check, sealed session. */
export async function GET(req: NextRequest) {
  const cfg = adminConfig();
  if (!cfg) return new NextResponse("Not found", { status: 404 });
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (!code || !safeEqual(url.searchParams.get("state"), req.cookies.get(STATE_COOKIE)?.value)) return refuse(403, "Sign-in expired or was not started here. Start again from /admin/login.");
  const exchange = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ client_id: cfg.clientId, client_secret: cfg.clientSecret, code, redirect_uri: `${url.origin}/admin/callback` }),
    cache: "no-store",
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const token: unknown = exchange?.access_token;
  if (typeof token !== "string") return refuse(403, "GitHub did not complete the sign-in.");
  const user = await fetch("https://api.github.com/user", { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" }, cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const session = newSession(user, token, cfg);
  if (!session) return refuse(403, "This command center is for the site owner only.");
  const res = NextResponse.redirect(new URL("/admin/agents", url.origin));
  res.cookies.delete(STATE_COOKIE);
  res.cookies.set(SESSION_COOKIE, seal(session, cfg.secret), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_SECONDS });
  res.headers.set("cache-control", "no-store");
  return res;
}
