import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, request }) => {
  expect((await request.post("http://127.0.0.1:4189/__e2e/reset")).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
});

for (const width of [390, 320]) {
  test(`stage 1 offers optional Instagram connect, no overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/brands/new?connect=instagram");
    await expect(page.getByRole("heading", { name: "Add your brand" })).toBeVisible();
    const box = page.getByRole("checkbox", { name: /Connect Instagram after adding this link \(optional\)/ });
    await expect(box).toBeVisible();
    await expect(box).toBeChecked();
    await expect(page.getByText(/last 12 authorised posts/).first()).toBeVisible();
    await expect(page.getByText(/Leave this unticked to use the website only/)).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("This week: one h1, visible labels, disabled reasons, no duplicate setup card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?brand=brand-1");
  await expect(page.getByRole("heading", { level: 1, name: "This week" })).toBeVisible();
  await expect(page.getByText("New here? Set up in 4 short steps")).toHaveCount(0);
  await expect(page.getByText("Public link", { exact: true })).toBeVisible();
  await expect(page.getByText("Your idea", { exact: true })).toBeVisible();
  await expect(page.getByText(/Paste a link to enable/)).toBeVisible();
  await expect(page.getByText(/Add your idea to enable/)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  // Create controls share one height (one CSS system).
  const heights = await page.evaluate(() =>
    [...document.querySelectorAll(".format-tabs a, .format-tabs button")].map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
});

for (const width of [320, 390, 540]) {
  test(`step cards equal height per row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/brands/new");
    const rows = await page.evaluate(() => {
      const cards = [...document.querySelectorAll(".k-stepper a")].map((e) => {
        const r = e.getBoundingClientRect();
        return { top: Math.round(r.top), height: Math.round(r.height) };
      });
      const byRow = {};
      for (const c of cards) (byRow[c.top] ??= []).push(c.height);
      return Object.values(byRow);
    });
    expect(rows.length).toBeGreaterThan(0);
    for (const heights of rows) expect(new Set(heights).size).toBe(1);
  });
}

test("This week: Trending contrast, carousel peek, bottom-nav clearance", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?brand=brand-1");
  const checks = await page.evaluate(() => {
    const pill = document.querySelector(".idea i");
    const row = document.querySelector(".discover-row");
    const cs = pill ? getComputedStyle(pill) : null;
    const cards = row ? [...row.children].map((e) => e.getBoundingClientRect()) : [];
    const rowRect = row?.getBoundingClientRect();
    return {
      pillColor: cs?.color, pillBg: cs?.backgroundColor,
      scrollbar: row ? getComputedStyle(row).scrollbarWidth : null,
      peek: cards.length > 1 && rowRect ? cards[1].left < rowRect.right && cards[1].right > rowRect.right : null,
      workspacePadBottom: parseFloat(getComputedStyle(document.querySelector(".workspace")).paddingBottom),
    };
  });
  // White text on dark green (was lime-on-green, unreadable).
  expect(checks.pillColor).toBe("rgb(255, 255, 255)");
  expect(checks.pillBg).toBe("rgb(20, 83, 45)");
  expect(checks.scrollbar).not.toBe("none");
  if (checks.peek !== null) expect(checks.peek).toBe(true);
  // Fixed nav is 66px; page bottom padding must clear it with room to spare.
  expect(checks.workspacePadBottom).toBeGreaterThanOrEqual(100);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  const clearance = await page.evaluate(() => {
    const nav = document.querySelector(".sidebar").getBoundingClientRect();
    const els = [...document.querySelectorAll(".workspace a, .workspace button")].filter((e) => e.getBoundingClientRect().height > 0);
    const last = els[els.length - 1]?.getBoundingClientRect();
    return { navTop: nav.top, lastBottom: last?.bottom };
  });
  expect(clearance.lastBottom).toBeLessThanOrEqual(clearance.navTop);
});

test("original theme restored: red tints, gradient primary, 15px cards, 10px controls", async ({ page }) => {
  await page.setViewportSize({ width: 540, height: 1170 });
  await page.goto("/brands/new");
  const onboarding = await page.evaluate(() => {
    const current = document.querySelector(".k-stepper .is-current a");
    const num = document.querySelector(".k-stepper .is-current b");
    const submit = document.querySelector(".onboarding-form > button");
    const card = document.querySelector(".onboarding-card");
    const cs = (e) => (e ? getComputedStyle(e) : null);
    return {
      stepBg: cs(current)?.backgroundImage, stepBorder: cs(current)?.borderColor,
      numBg: cs(num)?.backgroundColor, numColor: cs(num)?.color,
      submitBg: cs(submit)?.backgroundImage, submitBorder: cs(submit)?.borderColor,
      submitRadius: cs(submit)?.borderRadius, cardRadius: cs(card)?.borderRadius,
    };
  });
  expect(onboarding.stepBg).toContain("rgba(234, 40, 4");
  expect(onboarding.stepBorder).toBe("rgb(234, 40, 4)");
  expect(onboarding.numBg).toBe("rgb(192, 31, 0)");
  expect(onboarding.numColor).toBe("rgb(255, 255, 255)");
  expect(onboarding.submitBg).toContain("linear-gradient");
  expect(onboarding.submitBorder).toBe("rgb(234, 40, 4)");
  expect(onboarding.submitRadius).toBe("10px");
  expect(onboarding.cardRadius).toBe("15px");

  await page.goto("/?brand=brand-1");
  const week = await page.evaluate(() => {
    const dates = document.querySelector(".week-dates");
    const status = document.querySelector(".week-status");
    const queueCard = document.querySelector(".week-queue-card");
    const create = document.querySelector(".format-tabs a, .format-tabs button");
    const navActive = document.querySelector(".sidebar nav a.active");
    const cs = (e) => (e ? getComputedStyle(e) : null);
    return {
      datesColor: cs(dates)?.color,
      statusBg: cs(status)?.backgroundColor, statusColor: cs(status)?.color,
      statusRadius: cs(status)?.borderRadius,
      queueRadius: cs(queueCard)?.borderRadius,
      createRadius: cs(create)?.borderRadius,
      navBg: cs(navActive)?.backgroundImage,
      overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
  expect(week.datesColor).toBe("rgb(192, 31, 0)");
  if (week.statusBg) {
    expect(week.statusBg).toBe("rgba(234, 40, 4, 0.09)");
    expect(week.statusColor).toBe("rgb(192, 31, 0)");
    expect(week.statusRadius).toBe("999px");
  }
  if (week.queueRadius) expect(week.queueRadius).toBe("15px");
  expect(week.createRadius).toBe("10px");
  expect(week.navBg).toContain("rgba(234, 40, 4");
  expect(week.overflow).toBeLessThanOrEqual(0);
});
