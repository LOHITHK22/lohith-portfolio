import { test, expect, type Page } from "@playwright/test";

// /agents in four data states. CI builds the site once per state (.github/workflows/agents-page.yml):
//   real     production data: agent-data branch + GitHub API (every claim is checked against those records)
//   empty    nothing recorded yet (404s)
//   error    data and GitHub API unavailable (500 / 403)
//   enabled  schedule on, a failed agent, a skipped agent, a rejected and a proposed repair (fixture server)
// Without AGENTS_SCENARIO (the normal e2e run) it checks the real state.
const SCENARIO = process.env.AGENTS_SCENARIO ?? "real";
const DATA = process.env.AGENT_DATA_URL ?? "https://raw.githubusercontent.com/LOHITHK22/lohith-portfolio/agent-data";
const API = process.env.AGENT_GITHUB_API ?? "https://api.github.com";
const utc = (iso?: string | null) => (iso ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : "n/a");
const RUN_LINK = /^https:\/\/github\.com\/LOHITHK22\/lohith-portfolio\/actions\/runs\/\d+$/;

async function open(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("/agents");
  await expect(page.getByRole("heading", { level: 1, name: /Agent Activity Center/ })).toBeVisible();
  return errors;
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `test-results/agents-shots/${SCENARIO}-${name}.png`, fullPage: true });
}

test.describe(`/agents (${SCENARIO})`, () => {
  test("renders every agent with evidence fields, no simulated activity @mobile", async ({ page }, info) => {
    const errors = await open(page);
    for (const id of ["astra", "scout", "sync", "sentinel", "pulse", "forge", "prism", "scribe", "nova", "atlas", "mend", "echo"]) {
      const card = page.getByTestId(`agent-${id}`);
      await expect(card).toBeVisible();
      await expect(card.getByTestId("last-success")).toBeVisible();
      await expect(card.getByTestId("agent-status")).not.toHaveText(/running|active|online/i);
    }
    await expect(page.locator("body")).not.toContainText("local-20"); // local test runs never shown
    await expect(page.getByTestId("data-freshness")).toContainText(/Data read \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC/);
    // Timestamps are real dates and never in the future. The only exception is a planned run, explicitly marked
    // data-schedule="next" and labelled "Next scheduled ...".
    for (const label of await page.locator('[data-schedule="next"]').evaluateAll((ds) => ds.map((d) => d.previousElementSibling?.textContent ?? ""))) expect(label).toMatch(/^Next scheduled /);
    const recorded = await page.locator("main").evaluate((m) => {
      const c = m.cloneNode(true) as HTMLElement;
      c.querySelectorAll('[data-schedule="next"]').forEach((e) => e.remove());
      return c.textContent ?? "";
    });
    const stamps = [...recorded.matchAll(/(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC/g)];
    expect(stamps.length).toBeGreaterThan(0);
    for (const [, d, t] of stamps) expect(Date.parse(`${d}T${t}:00Z`)).toBeLessThanOrEqual(Date.now() + 5 * 60_000);
    // Every run link points at a real Actions run URL of this repository.
    for (const href of await page.locator('a[href*="/actions/runs/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")))) expect(href).toMatch(RUN_LINK);
    // Agent health: every registered agent has a row; detection, repair and deployment are reported separately.
    await expect(page.getByTestId("health-registered")).toHaveText("12");
    await expect(page.getByTestId("health-table").locator("tbody tr")).toHaveCount(12);
    await expect(page.getByTestId("health-deployed")).toHaveText("0: agents cannot deploy; merging deploys");
    await expect(page.getByTestId("health-cost")).toHaveText(/^\$0\.00 model calls · \$0\.00 GitHub Actions/);
    await shot(page, info.project.name);
    expect(errors).toEqual([]);
  });

  test("architecture map shows real connections; agent details expand @mobile", async ({ page }) => {
    await open(page);
    const map = page.getByRole("group", { name: /Agent architecture/ });
    await map.getByRole("button", { name: /^SENTINEL/ }).click();
    await expect(map.getByRole("button", { name: /^SENTINEL/ })).toHaveAttribute("aria-pressed", "true");
    const detail = page.locator(".ops-map__detail");
    await expect(detail).toContainText("Receives");
    await expect(detail).toContainText("ATLAS (reproduced failures)");
    await expect(detail).toContainText("Owner review (issue)");
    // Related agents are marked, unrelated ones are not.
    await expect(map.getByRole("button", { name: /^ATLAS/ })).toHaveAttribute("data-related", "true");
    await expect(map.getByRole("button", { name: /^SYNC/ })).not.toHaveAttribute("data-related", "true");
    const card = page.getByTestId("agent-mend");
    await card.getByText("How MEND works").click();
    await expect(card.getByText("Tools", { exact: true })).toBeVisible();
    await expect(card.getByText("Cannot", { exact: true })).toBeVisible();
    await expect(card).toContainText("npm (lint, typecheck, tests, build)");
  });

  test("navigation between agent pages @mobile", async ({ page }) => {
    await open(page);
    const nav = page.getByRole("navigation", { name: "Site" });
    await expect(nav.getByRole("link", { name: "Agents" })).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Resources" }).click();
    await expect(page).toHaveURL(/\/resources$/);
    await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Agents" }).click();
    await expect(page).toHaveURL(/\/agents$/);
  });

  test("accessibility basics @mobile", async ({ page }) => {
    await open(page);
    const issues = await page.evaluate(() => {
      const out: string[] = [];
      if (!document.documentElement.lang) out.push("no lang");
      if (document.querySelectorAll("h1").length !== 1) out.push("h1 count");
      if (!document.querySelector("main")) out.push("no main landmark");
      let prev = 1;
      document.querySelectorAll("main h1, main h2, main h3, main h4").forEach((h) => {
        const lvl = Number(h.tagName[1]);
        if (lvl > prev + 1) out.push(`heading jumps to ${h.tagName}: ${h.textContent?.slice(0, 40)}`);
        prev = lvl;
      });
      document.querySelectorAll("a[href], button").forEach((el) => {
        const name = (el.getAttribute("aria-label") || el.textContent || "").trim();
        if (!name) out.push(`unnamed ${el.tagName}: ${el.outerHTML.slice(0, 80)}`);
      });
      document.querySelectorAll("img").forEach((i) => !i.hasAttribute("alt") && out.push(`img without alt ${i.src}`));
      // Text contrast against the nearest solid background (WCAG AA: 4.5, or 3 for large text).
      const lum = (c: string) => {
        const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return { L: 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), a: m[3] ?? 1 };
      };
      const bg = (el: Element | null): number => {
        for (let n = el; n; n = n.parentElement) {
          const c = lum(getComputedStyle(n).backgroundColor);
          if (c.a >= 0.99) return c.L;
        }
        return 0; // page background is near-black
      };
      document.querySelectorAll("main *").forEach((el) => {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
        const s = getComputedStyle(el);
        if (!own || s.visibility === "hidden" || s.display === "none" || Number(s.opacity) < 0.5) return;
        const fg = lum(s.color).L;
        const b = bg(el);
        const ratio = (Math.max(fg, b) + 0.05) / (Math.min(fg, b) + 0.05);
        const large = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && Number(s.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5)) out.push(`contrast ${ratio.toFixed(2)}: "${el.textContent!.trim().slice(0, 40)}"`);
      });
      return [...new Set(out)];
    });
    expect(issues).toEqual([]);
    // Keyboard: the first focusable elements show a visible focus indicator.
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      const visible = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return true;
        const s = getComputedStyle(el);
        return s.outlineStyle !== "none" || s.boxShadow !== "none";
      });
      expect(visible).toBe(true);
    }
  });

  test("reduced motion: no endless animations @mobile", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page);
    const endless = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity).length);
    expect(endless).toBe(0);
  });

  test("responsive layout from phone to wide desktop", async ({ page }) => {
    await open(page);
    for (const [w, cols] of [[390, 1], [768, 2], [1024, 2], [1440, 3]] as const) {
      await page.setViewportSize({ width: w, height: 900 });
      const m = await page.evaluate(() => {
        const lefts = [...document.querySelectorAll('[data-testid^="agent-"]')].filter((e) => e.tagName === "LI").slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().left));
        return { overflow: document.documentElement.scrollWidth - innerWidth, cols: new Set(lefts).size };
      });
      expect(m.overflow, `overflow at ${w}px`).toBeLessThanOrEqual(1);
      expect(m.cols, `columns at ${w}px`).toBe(cols);
    }
  });

  test(`state-specific evidence (${SCENARIO})`, async ({ page }) => {
    await open(page);
    const card = (id: string) => page.getByTestId(`agent-${id}`);
    const status = page.getByTestId("schedule-status");

    if (SCENARIO === "empty") {
      await expect(page.getByText("No cloud runs have been recorded yet.", { exact: false })).toBeVisible();
      await expect(page.getByText("No pipeline runs recorded yet.")).toBeVisible();
      await expect(status).toHaveAttribute("data-state", "unknown");
      await expect(status).toContainText("no scheduled run has happened yet");
      for (const id of ["sentinel", "mend", "nova"]) await expect(card(id).getByTestId("last-success")).toHaveText("None recorded");
      await expect(page.getByTestId("health-last-ok")).toHaveText("None recorded");
      await expect(page.getByTestId("health-findings")).toHaveText("None recorded");
      await expect(page.getByTestId("health-7d")).toHaveText("0 executions · 0 failed");
      await expect(page.getByTestId("health-sentinel").locator("td").first()).toHaveText("None recorded");
      await expect(page.getByTestId("health-disabled")).toContainText("SENTINEL: no recorded run");
      // Engineering activity: honest empty state, no invented rates.
      await expect(page.getByTestId("eng-empty")).toHaveText(/No engineering tasks recorded yet/);
      for (const id of ["eng-success", "eng-fp", "eng-duration"]) await expect(page.getByTestId(id)).toHaveText("n/a");
      await expect(page.getByTestId("eng-attempted")).toHaveText("0");
      await expect(page.getByTestId("eng-stop")).toHaveText("Not set: repairs fail closed");
      // Production operations: honest empty values, nothing invented.
      const ops: Record<string, string> = { "ops-last-monitoring": "None recorded", "ops-last-maintenance": "None recorded", "ops-open-prs": "0 production · 0 demonstration", "ops-pending": "0", "ops-verified": "0", "ops-rejected": "0", "ops-escalated": "0", "ops-last-verified": "None recorded", "ops-spend": "$0.00 MEND · $0.00 PRISM (no API key)", "ops-safety": "None", "ops-next-monitoring": "Not known yet", "ops-next-maintenance": "Not known yet" };
      for (const [id, v] of Object.entries(ops)) await expect(page.getByTestId(id), id).toHaveText(v);
      await expect(page.getByTestId("ops-separation")).toContainText("Production runs: 0 · demonstrations: 0 · controlled tests: 0");
      await expect(page.getByTestId("ops-categories").locator("li")).toHaveCount(6);
      await expect(page.getByTestId("eng-demos")).toHaveCount(0);
    }

    if (SCENARIO === "error") {
      await expect(page.getByText(/activity log could not be loaded right now \(HTTP 500\)/)).toBeVisible();
      // Issue #27: several panels say "could not be loaded" at once; the activity log's message is identifiable on its own.
      expect(await page.getByText(/could not be loaded/).count()).toBeGreaterThan(1);
      await expect(page.getByTestId("activity-state")).toHaveText(/^The activity log could not be loaded right now \(HTTP 500\)/);
      await expect(page.getByText(/pipeline history could not be loaded \(HTTP 500\)/)).toBeVisible();
      await expect(page.getByText(/Schedule status could not be read from GitHub right now \(GitHub API 403\); it is not assumed/)).toBeVisible();
      await expect(status).toHaveCount(0); // never claims on or off without data
      await expect(page.getByTestId("eng-open")).toHaveText("unavailable");
      await expect(page.getByTestId("eng-empty")).toHaveText(/could not be loaded \(HTTP 500\)/);
      await expect(page.getByTestId("eng-stop")).toHaveText("Unreadable: repairs fail closed");
      await expect(page.locator("main")).not.toContainText(/run daily/);
      for (const id of ["ops-open-prs", "ops-pending", "ops-next-maintenance", "ops-next-monitoring", "ops-last-monitoring", "ops-last-maintenance"]) await expect(page.getByTestId(id), id).toHaveText("unavailable");
      for (const id of ["health-healthy", "health-failed", "health-last-ok", "health-findings", "health-7d", "health-30d", "health-approved", "health-schedules"]) await expect(page.getByTestId(id), id).toHaveText("unavailable");
    }

    if (SCENARIO === "enabled") {
      await expect(page.getByTestId("health-7d")).toHaveText(/^\d+ executions · \d+ failed$/);
      await expect(page.getByTestId("health-schedules")).toHaveText("1 of 2 (daily monitoring on, weekly repairs off)");
      await expect(page.getByTestId("health-disabled")).toContainText("MEND: weekly schedule off");
      for (const link of await page.getByTestId("health-table").locator("a").evaluateAll((as) => as.map((x) => x.getAttribute("href")))) expect(link).toMatch(RUN_LINK);
      await expect(status).toHaveAttribute("data-state", "on");
      await expect(status).toContainText("Scheduled monitoring: on. The latest scheduled run (2026-12-16 09:23 UTC) ended failure.");
      await expect(status).toContainText("Scheduled repairs (MEND): off.");
      await expect(page.locator("main")).toContainText("run daily");
      // A failed agent shows its failure; a skipped agent shows its last real execution, not the skipped run.
      await expect(card("sentinel").getByTestId("agent-status")).toHaveText(/Failure/);
      await expect(card("sentinel").getByTestId("failure")).toHaveText("/recruiter returned HTTP 500");
      await expect(card("sentinel").getByTestId("last-success")).toHaveText("2026-12-15 09:29 UTC");
      await expect(card("forge").getByTestId("last-executed")).toHaveText(/2026-12-15 09:29 UTC/);
      // Pipeline: rejected repair with its reason, proposed repair with its PR and before/after.
      const rejected = page.locator('[data-testid="ledger-entry"][data-outcome="rejected"]');
      await expect(rejected).toContainText("Why not proposed: verification check failed: production build");
      await expect(rejected).toContainText("verification 2/3 passed");
      const proposed = page.locator('[data-testid="ledger-entry"][data-outcome="proposed"]');
      await expect(proposed.getByRole("link", { name: /draft PR/ })).toHaveAttribute("href", "https://github.com/LOHITHK22/lohith-portfolio/pull/9001");
      await expect(proposed).toContainText("before → after: 2 resolved, 0 remaining, 0 new");
      await expect(card("mend").getByTestId("agent-status")).toHaveText("Rejected");
      await expect(card("mend").getByTestId("failure")).toHaveText("verification check failed: production build");
      // Engineering activity: counts from the two ledger entries and the task store.
      const eng: Record<string, string> = { "eng-attempted": "2", "eng-verified": "1", "eng-rejected": "1", "eng-prs": "1", "eng-pending": "1", "eng-success": "50%", "eng-fp": "n/a", "eng-cost": "$0.00", "eng-open": "0", "eng-stop": "Off" };
      for (const [id, v] of Object.entries(eng)) await expect(page.getByTestId(id), id).toHaveText(v);
      // Production operations: eleven demonstrations in the ledger change none of these.
      const ops: Record<string, string> = { "ops-last-monitoring": "2026-12-16 09:23 UTC · failure", "ops-last-maintenance": "2026-12-16 10:41 UTC · rejected", "ops-open-prs": "1 production · 1 demonstration", "ops-pending": "1", "ops-verified": "1", "ops-rejected": "1", "ops-escalated": "0", "ops-last-verified": "2026-12-15 10:41 UTC", "ops-spend": "$0.00 MEND · $0.00 PRISM (no API key)", "ops-stop": "Off", "ops-safety": "None", "ops-next-maintenance": "Not scheduled: weekly repairs are off" };
      for (const [id, v] of Object.entries(ops)) await expect(page.getByTestId(id), id).toHaveText(v);
      await expect(page.getByTestId("ops-next-monitoring")).toHaveText(/^\d{4}-\d{2}-\d{2} 09:23 UTC$/);
      await expect(page.getByTestId("ops-separation")).toContainText("Production runs: 2 · demonstrations: 11 · controlled tests: 0");
      await expect(page.getByTestId("ops-pr-list").getByRole("link")).toHaveText(["#9001"]);
      // Demonstrations: the latest five, newest first; four share one start time and are ordered by finish time, then run id.
      const demos = page.getByTestId("eng-demo");
      await expect(demos).toHaveCount(5);
      const runs = await demos.getByRole("link", { name: "run" }).evaluateAll((as) => as.map((a) => a.getAttribute("href")!.split("/").pop()));
      expect(runs).toEqual(["3011", "3010", "3009", "3008", "3007"]);
      await expect(demos.first()).toContainText("2026-12-18 23:30 UTC · proposed");
      const task = page.getByTestId("eng-task");
      await expect(task).toHaveCount(1); // the demonstration-only task is not a production task
      await task.locator("summary").click();
      await expect(task).toContainText("verify failed");
      await expect(task).toContainText("Attempts: 0");
    }

    if (SCENARIO === "real") {
      // Every date and status on the page must match the published records.
      // Compare with the records as they were when the page read them: agent-data can gain a commit
      // between the build and this test (a run that finishes meanwhile), which is staleness, not a wrong claim.
      // shortcut: the raw CDN can lag a commit by up to 5 min, so a commit just before the page's read can still
      // race; rare (agent-data gets a few commits a day). Upgrade: match the snapshot by the ledger's own updatedAt.
      let base = DATA;
      const readAt = await page.getByTestId("data-freshness").getAttribute("data-fetched-at");
      if (readAt && !process.env.AGENT_DATA_URL) {
        const headers: Record<string, string> = { accept: "application/vnd.github+json" };
        if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
        const res = await fetch(`${API}/repos/LOHITHK22/lohith-portfolio/commits?sha=agent-data&until=${readAt}&per_page=1`, { headers });
        const sha = res.ok ? (await res.json())[0]?.sha : null;
        if (sha) base = DATA.replace(/agent-data$/, sha);
      }
      const activity = await (await fetch(`${base}/activity.json`)).json().catch(() => null);
      const ledger = await (await fetch(`${base}/improvements/history.json`)).json().catch(() => null);
      test.skip(!activity, "agent-data could not be read by the test itself");
      const runs = activity.runs.filter((r: { trigger: string }) => r.trigger !== "local");
      await expect(page.locator("main")).toContainText(utc(runs[0].startedAt));
      if (activity.updatedAt) await expect(page.getByTestId("data-freshness")).toContainText(`run log last written ${utc(activity.updatedAt)}`);
      const names: Record<string, string> = { astra: "ASTRA", scout: "SCOUT", sync: "SYNC", sentinel: "SENTINEL", pulse: "PULSE", forge: "FORGE", prism: "PRISM", scribe: "SCRIBE", nova: "NOVA" };
      for (const [id, name] of Object.entries(names)) {
        let expected = "None recorded";
        for (const r of runs) {
          const a = r.agents.find((x: { agent: string; status: string }) => x.agent === name && ["success", "no-change"].includes(x.status));
          if (a) { expected = utc(a.finishedAt ?? r.startedAt); break; }
        }
        await expect(card(id).getByTestId("last-success"), name).toHaveText(expected);
      }
      // The page counts operational runs only; tests and demonstrations are listed apart.
      const entries = (ledger?.entries ?? []).filter((e: { trigger: string; kind?: string }) => e.trigger !== "local" && (!e.kind || e.kind === "operational"));
      const ok = entries.find((e: { errors: string[]; outcome: string }) => !e.errors.length && !e.outcome.startsWith("stopped"));
      for (const id of ["mend", "atlas", "echo"]) await expect(card(id).getByTestId("last-success")).toHaveText(ok ? utc(ok.at) : "None recorded");
      await expect(page.getByTestId("ledger-entry")).toHaveCount(Math.min(entries.length, 8));
      // Schedule: when the page states it, it must agree with GitHub.
      if (await status.count()) {
        const headers: Record<string, string> = { accept: "application/vnd.github+json" };
        if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
        const res = await fetch(`${API}/repos/LOHITHK22/lohith-portfolio/actions/workflows/portfolio-agents.yml/runs?event=schedule&per_page=30`, { headers });
        if (res.ok) {
          const latest = (await res.json()).workflow_runs?.[0];
          const state = !latest ? "unknown" : latest.conclusion === "skipped" ? "off" : "on";
          await expect(status).toHaveAttribute("data-state", state);
        }
      }
    }
  });
});
