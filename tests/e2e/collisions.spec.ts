import { test, expect, type Page } from "@playwright/test";

// No control may sit on top of another one. Every visible link and button on the primary pages is placed
// at the bottom edge of the viewport (where floating launchers live) and in the middle, and must receive
// a hit at its centre and at four inset corners of its visible area. Runs at phone, tablet and desktop widths.

const PAGES = ["/?intro=skip", "/recruiter", "/developer", "/visitor", "/explorer", "/projects/pipelinemedic-ai"];
const WIDTHS = [320, 390, 768, 1440];

async function findCollisions(page: Page) {
  return page.evaluate(() => {
    const clip = (el: Element) => {
      let r = el.getBoundingClientRect();
      let box = { l: r.left, t: r.top, r: r.right, b: r.bottom };
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX !== "visible" || s.overflowY !== "visible") {
          r = p.getBoundingClientRect();
          box = { l: Math.max(box.l, r.left), t: Math.max(box.t, r.top), r: Math.min(box.r, r.right), b: Math.min(box.b, r.bottom) };
        }
      }
      return { l: Math.max(box.l, 0), t: Math.max(box.t, 0), r: Math.min(box.r, innerWidth), b: Math.min(box.b, innerHeight) };
    };
    const isPinned = (el: Element) => {
      for (let p: Element | null = el; p; p = p.parentElement) {
        const pos = getComputedStyle(p).position;
        if (pos === "fixed" || pos === "sticky") return true;
      }
      return false;
    };
    const describe = (el: Element | null) =>
      el ? `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className).split(" ").slice(0, 3).join(".")} "${(el.textContent ?? "").trim().slice(0, 30)}"` : "nothing";

    const controls = Array.from(document.querySelectorAll("a[href], button, summary, [role=button], input, select, textarea")).filter((el) => {
      const r = el.getBoundingClientRect();
      // Pinned controls (headers) are what other things scroll under; they are checked from the other side.
      return r.width >= 8 && r.height >= 8 && r.height < innerHeight * 0.8 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !isPinned(el);
    });

    const problems: string[] = [];
    for (const el of controls) {
      for (const where of ["end", "center"] as const) {
        el.scrollIntoView({ block: where, inline: "nearest", behavior: "instant" });
        const v = clip(el);
        if (v.r - v.l < 4 || v.b - v.t < 4) continue; // scrolled out of its own clipping box (carousels)
        const ix = Math.min(4, (v.r - v.l) / 4), iy = Math.min(4, (v.b - v.t) / 4);
        const points: [number, number][] = [
          [(v.l + v.r) / 2, (v.t + v.b) / 2],
          [v.l + ix, v.t + iy],
          [v.r - ix, v.t + iy],
          [v.l + ix, v.b - iy],
          [v.r - ix, v.b - iy],
        ];
        // Only test points below a sticky header: content legitimately scrolls under it.
        const header = document.querySelector("header.sticky");
        const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
        for (const [x, y] of points) {
          if (y <= headerBottom) continue;
          const hit = document.elementFromPoint(x, y);
          if (!hit || !(el === hit || el.contains(hit) || hit.contains(el))) {
            problems.push(`${describe(el)} at ${where}: (${Math.round(x)},${Math.round(y)}) hits ${describe(hit)}`);
            break;
          }
        }
      }
    }
    return { checked: controls.length, problems: Array.from(new Set(problems)) };
  });
}

for (const path of PAGES) {
  for (const width of WIDTHS) {
    test(`no control covers another on ${path} at ${width}px${width === 390 ? " @mobile" : ""}`, async ({ page }, info) => {
      // The mobile project brings its own (touch) viewport; the desktop project is sized per case.
      if (info.project.name === "desktop-chrome") await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
      else test.skip(width !== 390, "mobile project runs the phone width only");
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      // Let lazy client extras (assistant, command menu) mount, then check.
      await page.waitForTimeout(500);
      const { checked, problems } = await findCollisions(page);
      expect(checked, "found controls to check").toBeGreaterThan(3);
      expect(problems, problems.join("\n")).toEqual([]);
    });
  }
}

test("the header Ask Lohith button opens the assistant and Escape returns focus to it @mobile", async ({ page }) => {
  await page.goto("/recruiter");
  const button = page.getByRole("button", { name: "Ask Lohith" });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Ask Lohith" });
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Your question about Lohith" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});
