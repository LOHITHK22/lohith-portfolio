import { NextResponse } from "next/server";
import { adminConfig, SESSION_COOKIE } from "@/lib/admin/session.mjs";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  if (!adminConfig()) return new NextResponse("Not found", { status: 404 });
  const self = new URL(req.url).origin;
  if (req.headers.get("origin") !== self) return new NextResponse("Cross-site request refused", { status: 403 });
  const res = NextResponse.redirect(new URL("/", self), 303);
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
