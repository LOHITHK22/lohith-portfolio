import { test, expect } from "@playwright/test";

// The owner command center exists only when its sign-in is configured on the server. The test build has no
// admin configuration, which is also production's state until the owner sets it up: every admin route is 404,
// nothing links to it, and search engines are told to stay out.
test("admin routes do not exist without server configuration", async ({ request }) => {
  for (const path of ["/admin/agents", "/admin/login", "/admin/callback?code=x&state=y"]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
  const post = await request.post("/admin/actions", { form: { action: "stop-off", confirm: "RELEASE STOP" }, headers: { origin: "http://localhost:3000" }, maxRedirects: 0 });
  expect(post.status()).toBe(404);
  expect((await request.post("/admin/logout", { maxRedirects: 0 })).status()).toBe(404);
  expect(await (await request.get("/robots.txt")).text()).toMatch(/Disallow: \/admin\//);
});

test("public pages never link to the command center", async ({ page }) => {
  for (const path of ["/agents", "/?intro=skip"]) {
    await page.goto(path);
    await expect(page.locator('a[href^="/admin"]')).toHaveCount(0);
  }
});
