// Test-only admin configuration for the second e2e server (tests/e2e/admin-configured.spec.ts). Not a secret:
// it exists only in tests; production's ADMIN_* values live in Vercel and are never committed.
export const ADMIN_E2E_PORT = 3109;
export const ADMIN_E2E_ENV = {
  ADMIN_GITHUB_CLIENT_ID: "Iv1.e2e-test-client",
  ADMIN_GITHUB_CLIENT_SECRET: "e2e-test-client-secret",
  ADMIN_SESSION_SECRET: "e2e-only-session-secret-not-used-anywhere-else",
  ADMIN_GITHUB_LOGIN: "e2e-owner",
  ADMIN_GITHUB_ID: "4242",
};
