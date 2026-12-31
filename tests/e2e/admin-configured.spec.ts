import { test, expect, type APIRequestContext } from "@playwright/test";
import { ADMIN_E2E_ENV, ADMIN_E2E_PORT } from "../fixtures/admin-env.mjs";
import { adminConfig, csrfToken, newSession, seal, SESSION_SECONDS } from "../../lib/admin/session.mjs";

// The command center with sign-in configured (test-only values, second server in playwright.config.ts).
// Every refusal here happens before any GitHub call: unauthenticated visits, sign-in failures, expired, forged
// or non-owner sessions, and actions without the origin, CSRF token or exact confirmation.
const BASE = `http://localhost:${ADMIN_E2E_PORT}`;
const cfg = adminConfig(ADMIN_E2E_ENV)!;
const owner = { id: 4242, login: "e2e-owner" };
const cookie = (value: string) => ({ cookie: `__Host-admin_session=${value}` });
const get = (request: APIRequestContext, path: string, headers: Record<string, string> = {}) => request.get(BASE + path, { headers, maxRedirects: 0 });

test("without a session every admin page sends the visitor to sign in, and sign-in goes to GitHub with a state", async ({ request }) => {
  const page = await get(request, "/admin/agents");
  expect(page.status()).toBe(307);
  expect(page.headers().location).toMatch(/\/admin\/login$/);
  const login = await get(request, "/admin/login");
  expect(login.status()).toBe(307);
  const to = new URL(login.headers().location);
  expect(to.origin + to.pathname).toBe("https://github.com/login/oauth/authorize");
  expect(to.searchParams.get("client_id")).toBe(ADMIN_E2E_ENV.ADMIN_GITHUB_CLIENT_ID);
  expect(to.searchParams.get("redirect_uri")).toBe(`${BASE}/admin/callback`);
  const state = to.searchParams.get("state")!;
  expect(state.length).toBeGreaterThanOrEqual(32);
  expect(login.headers()["set-cookie"]).toMatch(new RegExp(`__Host-admin_state=${state};.*HttpOnly`, "i"));
  expect(login.headers()["set-cookie"]).not.toContain(ADMIN_E2E_ENV.ADMIN_GITHUB_CLIENT_SECRET);
});

test("sign-in failures: missing code, a state that was not issued here, and a code GitHub does not accept", async ({ request }) => {
  expect((await get(request, "/admin/callback?state=abc")).status()).toBe(403);
  const wrong = await get(request, "/admin/callback?code=x&state=forged", { cookie: "__Host-admin_state=issued" });
  expect(wrong.status()).toBe(403);
  expect(await wrong.text()).toMatch(/not started here/);
  expect((await get(request, "/admin/callback?code=x&state=forged")).status()).toBe(403);
  // Matching state, but the code is not a real one: GitHub refuses it (or is unreachable). No session either way.
  const refused = await get(request, "/admin/callback?code=not-a-real-code&state=s1", { cookie: "__Host-admin_state=s1" });
  expect(refused.status()).toBe(403);
  expect(refused.headers()["set-cookie"] ?? "").not.toMatch(/__Host-admin_session=[^;]/);
});

test("expired, forged, re-keyed and non-owner sessions are refused", async ({ request }) => {
  const t0 = Date.now() - (SESSION_SECONDS + 60) * 1000;
  const refused = [
    seal(newSession(owner, "gho_x", cfg, t0)!, cfg.secret), // expired 8 hours + 1 minute ago
    seal({ id: 7, login: "e2e-owner", token: "gho_x", sid: "s", exp: Date.now() + 60_000 }, cfg.secret), // someone else's id
    seal(newSession(owner, "gho_x", cfg)!, "another-secret-of-sufficient-length-0000"), // not sealed by this server
    "garbage.value.here",
  ];
  for (const c of refused) {
    const r = await get(request, "/admin/agents", cookie(c));
    expect(r.status()).toBe(307);
    expect(r.headers().location).toMatch(/\/admin\/login$/);
  }
});

test("a valid owner session opens the command center without exposing its token", async ({ request }) => {
  const session = newSession(owner, "gho_test_token_never_in_html", cfg)!;
  const r = await get(request, "/admin/agents", cookie(seal(session, cfg.secret)));
  expect(r.status()).toBe(200);
  const html = (await r.text()).replaceAll("<!-- -->", ""); // React's text-boundary markers in server HTML
  expect(html).toContain("Command center");
  expect(html).toContain("signed in as e2e-owner");
  expect(html).not.toContain("gho_test_token_never_in_html");
  expect(html).not.toContain(ADMIN_E2E_ENV.ADMIN_SESSION_SECRET);
  expect(html).not.toContain(ADMIN_E2E_ENV.ADMIN_GITHUB_CLIENT_SECRET);
  expect(html).toMatch(/noindex/);
  expect(r.headers()["cache-control"] ?? "").toMatch(/no-store|private|no-cache/);
});

test("actions are authorized on the server: session, same origin, CSRF token and exact confirmation", async ({ request }) => {
  const session = newSession(owner, "gho_x", cfg)!;
  const good = { action: "stop-off", target: "", confirm: "RELEASE STOP", csrf: csrfToken(session, cfg) };
  const post = (form: Record<string, string>, headers: Record<string, string>) => request.post(`${BASE}/admin/actions`, { form, headers, maxRedirects: 0 });
  const sealed = cookie(seal(session, cfg.secret));
  expect((await post(good, { origin: BASE })).status(), "no session").toBe(401);
  expect((await post(good, { ...cookie(seal(newSession(owner, "gho_x", cfg, Date.now() - (SESSION_SECONDS + 1) * 1000)!, cfg.secret)), origin: BASE })).status(), "expired session").toBe(401);
  expect((await post(good, { ...sealed, origin: "https://evil.example" })).status(), "cross-site").toBe(403);
  expect((await post(good, sealed)).status(), "no origin").toBe(403);
  expect((await post({ ...good, csrf: "stale" }, { ...sealed, origin: BASE })).status(), "wrong CSRF token").toBe(403);
  const unconfirmed = await post({ ...good, confirm: "release stop" }, { ...sealed, origin: BASE });
  expect(unconfirmed.status()).toBe(303);
  expect(decodeURIComponent(unconfirmed.headers().location)).toMatch(/Not done: type "RELEASE STOP"/);
  const merge = await post({ ...good, action: "merge-pr" }, { ...sealed, origin: BASE });
  expect(decodeURIComponent(merge.headers().location)).toMatch(/Not done: unknown action/);
});
