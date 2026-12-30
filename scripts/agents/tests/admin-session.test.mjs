// /admin authentication and authorization core (lib/admin/session.mjs): fails closed everywhere.
import test from "node:test";
import assert from "node:assert/strict";
import { adminConfig, seal, unseal, newSession, readSession, csrfToken, checkAction, safeEqual, SESSION_SECONDS } from "../../../lib/admin/session.mjs";

const env = { ADMIN_GITHUB_CLIENT_ID: "Iv1.x", ADMIN_GITHUB_CLIENT_SECRET: "s", ADMIN_SESSION_SECRET: "x".repeat(40), ADMIN_GITHUB_LOGIN: "Owner", ADMIN_GITHUB_ID: "42" };
const cfg = adminConfig(env);
const owner = { id: 42, login: "owner" };

test("admin does not exist unless fully configured with a long secret", () => {
  assert.ok(cfg);
  for (const k of Object.keys(env)) assert.equal(adminConfig({ ...env, [k]: "" }), null, k);
  assert.equal(adminConfig({ ...env, ADMIN_SESSION_SECRET: "short" }), null);
  assert.equal(adminConfig({ ...env, ADMIN_GITHUB_ID: "abc" }), null);
});

test("only the configured owner gets a session: id and login must both match", () => {
  assert.ok(newSession(owner, "t", cfg));
  assert.equal(newSession({ id: 42, login: "someone-else" }, "t", cfg), null, "a renamed or different account");
  assert.equal(newSession({ id: 7, login: "Owner" }, "t", cfg), null, "someone who took the login name");
});

test("the sealed cookie hides the token and any change to it is rejected", () => {
  const s = newSession(owner, "gho_secret", cfg);
  const c = seal(s, cfg.secret);
  assert.doesNotMatch(c, /gho_secret|owner/);
  assert.deepEqual(readSession(c, cfg), s);
  const parts = c.split(".");
  const flipped = [parts[0], parts[1], parts[2].slice(0, -2) + (parts[2].endsWith("A") ? "BB" : "AA")].join(".");
  assert.equal(readSession(flipped, cfg), null);
  assert.equal(readSession(c, { ...cfg, secret: "y".repeat(40) }), null, "another secret cannot open it");
  assert.equal(unseal("garbage", cfg.secret), null);
});

test("sessions expire, and are refused if the owner changes in configuration", () => {
  const t0 = Date.parse("2026-12-30T00:00:00Z");
  const c = seal(newSession(owner, "t", cfg, t0), cfg.secret);
  assert.ok(readSession(c, cfg, t0 + 1000));
  assert.equal(readSession(c, cfg, t0 + SESSION_SECONDS * 1000 + 1), null);
  assert.equal(readSession(c, adminConfig({ ...env, ADMIN_GITHUB_ID: "43" }), t0 + 1000), null);
  assert.equal(readSession(seal({ ...newSession(owner, "t", cfg, t0), token: 5 }, cfg.secret), cfg, t0), null);
});

test("actions need a session, the same origin, the session's CSRF token and the exact confirmation", () => {
  const session = newSession(owner, "t", cfg);
  const self = "https://lohithkovuri.store";
  const form = { action: "stop-off", confirm: "RELEASE STOP", csrf: csrfToken(session, cfg) };
  assert.deepEqual(checkAction({ form, session, cfg, origin: self, self }), { ok: true, action: "stop-off", target: "" });
  assert.equal(checkAction({ form, session, cfg: null, origin: self, self }).status, 404);
  assert.equal(checkAction({ form, session: null, cfg, origin: self, self }).status, 401);
  assert.equal(checkAction({ form, session, cfg, origin: "https://evil.example", self }).status, 403);
  assert.equal(checkAction({ form, session, cfg, origin: null, self }).status, 403);
  assert.equal(checkAction({ form: { ...form, csrf: csrfToken(newSession(owner, "t", cfg), cfg) }, session, cfg, origin: self, self }).status, 403, "another session's token");
  assert.match(checkAction({ form: { ...form, confirm: "release stop" }, session, cfg, origin: self, self }).error, /type "RELEASE STOP"/);
  assert.equal(checkAction({ form: { ...form, action: "merge-pr" }, session, cfg, origin: self, self }).status, 400, "merging is not an action");
  const run = { action: "run-agent", target: "nova", confirm: "RUN nova", csrf: form.csrf };
  assert.ok(checkAction({ form: run, session, cfg, origin: self, self }).ok);
  assert.equal(checkAction({ form: { ...run, target: "mend", confirm: "RUN mend" }, session, cfg, origin: self, self }).error, "unknown target");
  assert.equal(checkAction({ form: { action: "close-issue", target: "1;rm", confirm: "CLOSE #1;rm", csrf: form.csrf }, session, cfg, origin: self, self }).error, "issue number required");
});

test("constant-time comparison refuses empty values", () => {
  assert.equal(safeEqual("", ""), false);
  assert.equal(safeEqual("a", "a"), true);
  assert.equal(safeEqual("a", "ab"), false);
});
