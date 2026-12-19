import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";

// Investigation, not a gate (runs only with AGENT_HQ_STUDY=1, from .github/workflows/agent-hq-study.yml).
// Repeats the "repeated visits" flow of agent-hq.spec.ts 30 times and samples each visit twice:
//   now      right after the visit is ready (forced GC), as the regression test does
//   settled  after 4 s more and two forced GCs, so anything still being torn down has finished
// plus where the nodes are (inside the Agent HQ root or elsewhere) and the meeting phase, so a growing count
// can be told apart: a leak grows in both samples; delayed cleanup grows "now" but not "settled"; expected
// rendering follows the phase (a meeting's bubbles) and does not trend.
type W = { __agentHqLoops?: number };
const VISITS = 30;

test.skip(!process.env.AGENT_HQ_STUDY, "investigation only");
test.setTimeout(10 * 60_000);

test("Agent HQ: 30 visits, counts now and settled", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-chrome");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const sample = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const { metrics } = await cdp.send("Performance.getMetrics");
    const m = Object.fromEntries(metrics.map((x: { name: string; value: number }) => [x.name, x.value]));
    const dom = await page.evaluate(() => {
      const root = document.querySelector('[data-testid="agent-hq"]');
      return {
        live: document.getElementsByTagName("*").length,
        hq: root ? root.getElementsByTagName("*").length : -1,
        phase: document.querySelector('[data-testid="hq-phase"]')?.textContent?.trim().slice(0, 40) ?? "",
      };
    });
    return { nodes: m.Nodes as number, listeners: m.JSEventListeners as number, heapMB: Math.round(((m.JSHeapUsedSize as number) / 1048576) * 10) / 10, ...dom };
  };
  const root = page.getByTestId("agent-hq");
  await page.goto("/agent-hq");
  await expect(root).toHaveAttribute("data-ready", "true");
  const rows: unknown[] = [];
  for (let i = 0; i < VISITS; i++) {
    await page.getByRole("button", { name: /^Quick meeting/ }).click();
    await page.getByTestId("hq-agent-sentinel").click();
    await expect(root).toHaveAttribute("data-selected", "sentinel");
    await page.getByRole("link", { name: "Agents", exact: true }).first().click();
    await expect(page).toHaveURL(/\/agents$/);
    await page.goBack();
    await expect(root).toHaveAttribute("data-ready", "true");
    await expect.poll(() => page.evaluate(() => (window as unknown as W).__agentHqLoops)).toBe(1);
    const now = await sample();
    await page.waitForTimeout(4000);
    await cdp.send("HeapProfiler.collectGarbage");
    const settled = await sample();
    rows.push({ visit: i + 1, now, settled });
  }
  fs.mkdirSync("test-results", { recursive: true });
  fs.writeFileSync("test-results/agent-hq-study.json", JSON.stringify(rows, null, 1));
  console.log(JSON.stringify(rows));
});
