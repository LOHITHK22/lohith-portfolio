import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { adminConfig, STATE_COOKIE } from "@/lib/admin/session.mjs";

export const dynamic = "force-dynamic";

/** Starts GitHub sign-in. Without full admin configuration the route does not exist. */
export function GET(req: Request) {
  const cfg = adminConfig();
  if (!cfg) return new NextResponse("Not found", { status: 404 });
  const state = crypto.randomBytes(24).toString("base64url");
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.searchParams.set("client_id", cfg.clientId);
  authorize.searchParams.set("redirect_uri", `${new URL(req.url).origin}/admin/callback`);
  authorize.searchParams.set("state", state);
  const res = NextResponse.redirect(authorize);
  res.cookies.set(STATE_COOKIE, state, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  res.headers.set("cache-control", "no-store");
  return res;
}
