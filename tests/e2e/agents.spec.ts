import { test, expect } from "@playwright/test";

// /agents and /resources read live data from the agent-data branch. Whatever
// that data is (none yet, or real runs), the pages must render, never show
// local test runs, and never break the rest of the site.
test.describe("agent activity center", () => {
  test("renders with real data or an honest empty state", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto("/agents");
    await expect(page.getByRole("heading", { level: 1, name: /Agent Activity Center/ })).toBeVisible();
    for (const name of ["ASTRA", "SCOUT", "SYNC", "SENTINEL", "PULSE", "FORGE", "PRISM", "SCRIBE", "NOVA", "ATLAS", "MEND", "ECHO"]) {
      await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
    }
    await expect(page.getByRole("heading", { level: 2, name: /Improvement prompts · PRISM/ })).toBeVisible();
    // The pipeline panel shows recorded runs or says plainly that there are none / they could not be loaded.
    await expect(page.getByRole("heading", { level: 2, name: /Improvement pipeline/ })).toBeVisible();
    await expect(page.getByText(/Last success/).first()).toBeVisible();
    // Every agent states its mode, schedule, last failure, autonomy and permissions (12 cards, none missing).
    for (const id of ["agent-mode", "agent-schedule", "last-failure"]) await expect(page.getByTestId(id)).toHaveCount(12);
    await expect(page.getByTestId("agent-mend").getByTestId("agent-mode")).toHaveText(/approval required/);
    const hasHistory = await page.getByRole("table").count();
    // The activity log's own message (issue #27: other panels say "could not be loaded" too when data is down).
    if (!hasHistory) await expect(page.getByTestId("activity-state")).toHaveText(/No cloud runs have been recorded yet|The activity log could not be loaded/);
    await expect(page.locator("body")).not.toContainText("local-20");
    expect(errors).toEqual([]);
  });

  test("resources page lists categories and links back to the agents", async ({ page }) => {
    await page.goto("/resources");
    await expect(page.getByRole("heading", { level: 1, name: /AI Resources/ })).toBeVisible();
    for (const c of ["LLMs", "Agents", "MCP", "RAG", "Evaluation", "Data engineering"]) {
      await expect(page.getByRole("heading", { level: 2, name: c })).toBeVisible();
    }
    await page.getByRole("link", { name: "SCOUT agent" }).click();
    await expect(page).toHaveURL(/\/agents$/);
  });
});
