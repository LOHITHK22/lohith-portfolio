import { test, expect, type Page } from "@playwright/test";

// Regression checks for the issues NOVA and PRISM filed (#29, #34), measured the way the agents measure them.

/** WCAG contrast of each matching element's text against its nearest opaque background (page: near-black). */
async function contrasts(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((els) => {
    const parse = (c: string) => c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1];
    const lum = (m: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]);
    };
    const bg = (el: Element | null) => {
      for (let n = el; n; n = n.parentElement) {
        const m = parse(getComputedStyle(n).backgroundColor);
        if ((m[3] ?? 1) >= 0.99) return lum(m);
      }
      return lum([2, 6, 8]); // ink-950
    };
    return els.map((el) => {
      const fg = lum(parse(getComputedStyle(el).color)), b = bg(el.parentElement);
      return { text: el.textContent?.trim(), ratio: (Math.max(fg, b) + 0.05) / (Math.min(fg, b) + 0.05) };
    });
  });
}

test("#29: agent names in the paused event demo meet WCAG AA, dimmed or not", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/event");
  await page.getByRole("button", { name: "Start 45-Second AI Experience" }).click();
  const dialog = page.getByRole("dialog", { name: "45-second AI experience" });
  await expect(dialog).toHaveAttribute("data-status", "playing", { timeout: 20_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(dialog).toHaveAttribute("data-status", "paused");
  const names = await contrasts(page, '[role="dialog"] span.font-mono.uppercase');
  expect(names.length).toBeGreaterThanOrEqual(6);
  for (const n of names) expect(n.ratio, `${n.text} ${n.ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
});

// #34's roles line (14 px on every phone and tablet, portrait and landscape) is checked in v2-experiences.spec.ts.

test("#34: section headings set as eyebrows are at least 14 px on the recruiter and home pages", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const [path, name] of [["/recruiter", "Professional impact"], ["/?intro=skip", "In brief"], ["/?intro=skip", "Case studies"]]) {
    await page.goto(path);
    const px = await page.getByRole("heading", { level: 2, name, exact: true }).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(px, `${path} ${name}`).toBeGreaterThanOrEqual(14);
  }
});
