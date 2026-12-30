// Owner-only session for /admin. Server-side only (never imported by client components).
//
// Sign-in is GitHub OAuth through a dedicated GitHub App the owner creates (least privilege: its user token can do
// only what both the App and the owner may do). The session cookie is sealed with AES-256-GCM under
// ADMIN_SESSION_SECRET: the browser holds only ciphertext, and any change to it fails authentication. The
// GitHub user token inside never reaches client code. Every check fails closed: without full configuration the
// admin routes do not exist (404).
import crypto from "node:crypto";

export const SESSION_COOKIE = "__Host-admin_session";
export const STATE_COOKIE = "__Host-admin_state";
export const SESSION_SECONDS = 8 * 60 * 60; // GitHub App user tokens expire after 8 hours too

/** @typedef {{ clientId: string; clientSecret: string; secret: string; login: string; id: number }} AdminConfig */
/** @typedef {{ id: number; login: string; token: string; sid: string; exp: number }} AdminSession */

/**
 * Admin configuration from the server environment, or null when anything is missing (routes 404).
 * @param {Record<string, string | undefined>} [env]
 * @returns {AdminConfig | null}
 */
export function adminConfig(env = process.env) {
  const c = {
    clientId: env.ADMIN_GITHUB_CLIENT_ID,
    clientSecret: env.ADMIN_GITHUB_CLIENT_SECRET,
    secret: env.ADMIN_SESSION_SECRET,
    login: env.ADMIN_GITHUB_LOGIN,
    id: Number(env.ADMIN_GITHUB_ID),
  };
  if (!c.clientId || !c.clientSecret || !c.login || !Number.isInteger(c.id) || c.id <= 0) return null;
  if (!c.secret || c.secret.length < 32) return null; // a short secret would make the seal guessable
  return /** @type {AdminConfig} */ (c);
}

const key = (secret) => crypto.createHash("sha256").update(`admin-session-v1:${secret}`).digest();

export function seal(payload, secret) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(secret), iv);
  const body = Buffer.concat([c.update(JSON.stringify(payload), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function unseal(value, secret) {
  try {
    const [iv, tag, body] = String(value ?? "").split(".").map((p) => Buffer.from(p, "base64url"));
    if (!iv || iv.length !== 12 || !tag || tag.length !== 16 || !body) return null;
    const d = crypto.createDecipheriv("aes-256-gcm", key(secret), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8"));
  } catch {
    return null;
  }
}

/**
 * A new session for the GitHub user, only if it is the configured owner (numeric id and login both match).
 * @returns {AdminSession | null}
 */
export function newSession(user, token, cfg, now = Date.now()) {
  if (!isOwner(user, cfg)) return null;
  return { id: user.id, login: user.login, token, sid: crypto.randomBytes(16).toString("base64url"), exp: now + SESSION_SECONDS * 1000 };
}

export const isOwner = (user, cfg) => Boolean(cfg && user && user.id === cfg.id && String(user.login).toLowerCase() === cfg.login.toLowerCase());

/**
 * The session from the cookie value, or null (missing, tampered, expired, or no longer the owner).
 * @param {string | undefined | null} cookieValue
 * @param {AdminConfig | null} cfg
 * @returns {AdminSession | null}
 */
export function readSession(cookieValue, cfg, now = Date.now()) {
  if (!cfg || !cookieValue) return null;
  const s = unseal(cookieValue, cfg.secret);
  if (!s || typeof s.exp !== "number" || s.exp <= now || !isOwner(s, cfg) || typeof s.token !== "string" || typeof s.sid !== "string") return null;
  return s;
}

/** CSRF token bound to the session; a form must send it back. @type {(session: AdminSession, cfg: AdminConfig) => string} */
export const csrfToken = (session, cfg) => crypto.createHmac("sha256", key(cfg.secret)).update(`csrf:${session.sid}`).digest("base64url");

export function safeEqual(a, b) {
  const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? ""));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/**
 * Consequential actions: each needs its exact confirmation phrase typed by the owner.
 * @type {Record<"stop-on" | "stop-off" | "run-agent" | "run-mend" | "close-issue", { label: string; phrase: (target: string) => string; targets?: string[] }>}
 */
export const ACTIONS = {
  "stop-on": { label: "Turn the emergency stop on", phrase: () => "STOP" },
  "stop-off": { label: "Release the emergency stop", phrase: () => "RELEASE STOP" },
  "run-agent": { label: "Run one monitoring agent", phrase: (t) => `RUN ${t}`, targets: ["scout", "sync", "sentinel", "pulse", "nova", "forge", "prism"] },
  "run-mend": { label: "Run MEND once", phrase: () => "RUN MEND" },
  "close-issue": { label: "Close an issue with a comment", phrase: (t) => `CLOSE #${t}` },
};

/**
 * @typedef {{ ok: true; action: keyof typeof ACTIONS; target: string } | { ok: false; status: number; error: string }} ActionCheck
 */
/**
 * Validates a submitted action. `origin` is the request's Origin header, `self` the site origin. Returns
 * { ok: true, action, target } or { ok: false, status, error }.
 */
/**
 * @param {{ form: Record<string, string>; session: AdminSession | null; cfg: AdminConfig | null; origin: string | null; self: string }} args
 * @returns {ActionCheck}
 */
export function checkAction({ form, session, cfg, origin, self }) {
  if (!cfg) return { ok: false, status: 404, error: "not configured" };
  if (!session) return { ok: false, status: 401, error: "sign in first" };
  if (!origin || origin !== self) return { ok: false, status: 403, error: "cross-site request refused" };
  if (!safeEqual(form.csrf, csrfToken(session, cfg))) return { ok: false, status: 403, error: "form expired: reload and try again" };
  const def = ACTIONS[form.action];
  if (!def) return { ok: false, status: 400, error: "unknown action" };
  const target = String(form.target ?? "").trim();
  if (def.targets && !def.targets.includes(target)) return { ok: false, status: 400, error: "unknown target" };
  if (form.action === "close-issue" && !/^\d{1,6}$/.test(target)) return { ok: false, status: 400, error: "issue number required" };
  if (String(form.confirm ?? "").trim() !== def.phrase(target)) return { ok: false, status: 400, error: `type "${def.phrase(target)}" to confirm` };
  return { ok: true, action: /** @type {keyof typeof ACTIONS} */ (form.action), target };
}
