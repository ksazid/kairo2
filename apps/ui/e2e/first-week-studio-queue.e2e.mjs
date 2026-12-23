import { expect, test } from "@playwright/test";

// Fresh-brand proof failures (2026-12-15): text-only first-week cards,
// generic identical Change design, Studio thumbnails leaking TheDukeMan,
// queue without thumbnail/Edit/Approve split, save-all >30s serial,
// stale confirm gate after Yes.

test.beforeEach(async ({ context, request }) => {
  expect((await request.post("http://127.0.0.1:4189/__e2e/reset")).ok()).toBe(true);
  expect((await request.post("http://127.0.0.1:4189/__e2e/first-week")).ok()).toBe(true);
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
});

async function geometry(page, selector) {
  return page.evaluate((sel) => {
    const els = [...document.querySelectorAll(sel)];
    const boxes = els.map((e) => {
      const r = e.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    });
    let overlaps = 0;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++;
    }
    return { count: boxes.length, overlaps, overflow: document.documentElement.scrollWidth - innerWidth, boxes };
  }, selector);
}

test("Yes confirms each field, gate clears, first-week cards have artwork/why/CTA/Replace", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/setup?brand=brand-1");
  await expect(page.locator(".value-first-post")).toHaveCount(0);
  await expect(page.getByText("Confirm your sector and a product", {exact:false})).toBeVisible();
  await page.getByRole("button", { name: "Yes, that’s right" }).click();
  await expect(page.getByText("Yes, that’s right ✓")).toHaveCount(1);
  // A confirmed service is sufficient. Audience stays optional until explicitly accepted.
  await expect(page.locator(".value-first-post")).toHaveCount(3);
  await page.getByText("Optional audience and targeting").click();
  await page.getByRole("button", {name:"Confirm audience"}).click();
  await expect(page.locator("details").filter({hasText:"Optional audience and targeting"}).getByText("Confirmed",{exact:true})).toBeVisible();
  await expect(page.getByText("Confirm your sector and a product", {exact:false})).toHaveCount(0);

  const cards = page.locator(".value-first-post");
  await expect(cards).toHaveCount(3);
  await expect(page.locator(".value-first-artwork")).toHaveCount(3);
  await expect(page.getByText("Why this post:")).toHaveCount(3);
  await expect(page.getByText("Call to action:")).toHaveCount(3);
  await expect(page.getByRole("link", { name: "Replace image" })).toHaveCount(3);
  await expect(page.getByText("Add your photo")).toHaveCount(3);
  await expect(page.locator(".value-first-artwork img")).toHaveCount(0);
  await expect(page.getByText("Sample design · Add your photo")).toHaveCount(3);
  await expect(page.locator(".value-first-post strong", { hasText: "Celebration cakes at Manouche" }).first()).toBeVisible();

  // Change design is post-specific, never three identical generic links.
  const hrefs = await page.getByRole("link", { name: "Change design" }).evaluateAll(
    (els) => els.map((e) => e.getAttribute("href")));
  expect(new Set(hrefs).size).toBe(3);
  expect(hrefs[0]).toContain("template=hero-dish");
  expect(hrefs[2]).toContain("template=menu-tour");

  const geo = await geometry(page, ".value-first-post");
  expect(geo.overflow).toBeLessThanOrEqual(0);
  expect(geo.overlaps).toBe(0);
  const actions = await geometry(page, ".value-first-post-actions a, .value-first-post-actions button");
  expect(actions.boxes.every((b) => b.height >= 44)).toBe(true);
  await page.screenshot({ path: "test-results/first-week-cards-390.png", fullPage: true });
});

test("save-all runs sequentially and reports elapsed time", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/setup?brand=brand-1");
  await page.getByRole("button", { name: "Yes, that’s right" }).click();
  await expect(page.locator(".value-first-post")).toHaveCount(3);
  // Warm the dev-server route compile so timing measures save concurrency,
  // not first-hit compilation.
  await page.request.post("/api/content/manual-draft", { data: { brandId: "brand-1", title: "warm", caption: "warm", format: "image", requestId: "warm" } });
  const started = Date.now();
  await page.getByRole("button", { name: "Save all 3 as drafts" }).click();
  await expect(page.getByRole("button", { name: "All 3 saved ✓" })).toBeVisible();
  const elapsed = Date.now() - started;
  // Stub render is 400ms each; sequential (fresh6322: parallel
  // renders contended on free API, unconfirmed 0/3) = ~1200ms.
  expect(elapsed).toBeGreaterThanOrEqual(1100);
  expect(elapsed).toBeLessThan(5000);
  await expect(page.getByText(/Saved all 3 in/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Saved ✓ Open draft" })).toHaveCount(3);
});

test("Change design opens Studio on that post; thumbnails show only this brand", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/setup?brand=brand-1");
  await page.getByRole("button", { name: "Yes, that’s right" }).click();
  await page.getByRole("link", { name: "Change design" }).nth(1).click();
  await expect(page).toHaveURL(/template=first-time/);
  await expect(page.getByRole("textbox", { name: "Headline", exact: true })).toHaveValue("First time at Manouche?");
  await expect(page.getByRole("textbox", { name: "Call to action", exact: true })).toHaveValue("See the menu");
  // No other brand anywhere in Studio thumbnails (was TheDukeMan SVGs).
  const studioText = await page.locator("#template-studio").innerText();
  expect(studioText).not.toMatch(/Duke/i);
  expect(studioText).toContain("Manouche");
  await expect(page.locator(".ts-thumb")).not.toHaveCount(0);
  await expect(page.getByText("Recommended for your brand")).toBeVisible();
  await expect(page.locator(".ts-recommended-card")).toHaveCount(6);
  const recGeo = await page.evaluate(() => {
    const row = document.querySelector(".ts-recommended-row");
    const cards = [...document.querySelectorAll(".ts-recommended-card")];
    return { rowOverflow: row ? row.scrollWidth - row.clientWidth : -1,
      pageOverflow: document.documentElement.scrollWidth - innerWidth,
      heights: cards.map((c) => c.getBoundingClientRect().height),
      contained: cards.every((c) => { const t = c.querySelector(".ts-thumb")?.getBoundingClientRect(); const b = c.getBoundingClientRect(); return Boolean(t && t.bottom <= b.bottom + 1); }) };
  });
  expect(recGeo.pageOverflow).toBeLessThanOrEqual(0);
  expect(recGeo.contained).toBe(true);
  expect(Math.min(...recGeo.heights)).toBeGreaterThanOrEqual(304);
  await expect(page.locator('#template-studio img[src*="template-pool"]')).toHaveCount(0);
  const geo = await geometry(page, ".ts-card");
  expect(geo.overflow).toBeLessThanOrEqual(0);
  const thumbs = await page.evaluate(() => [...document.querySelectorAll(".ts-card")].slice(0, 4).map((card) => {
    const thumb = card.querySelector(".ts-thumb")?.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    return { thumbHeight: thumb?.height ?? 0, contained: Boolean(thumb && thumb.bottom <= box.bottom + 1 && thumb.top >= box.top - 1) };
  }));
  expect(thumbs.length).toBeGreaterThan(0);
  expect(thumbs.every((t) => t.thumbHeight >= 80 && t.contained)).toBe(true);
  await page.locator("#template-studio").screenshot({ path: "test-results/studio-manouche-390.png" });
});

test("This week queue: thumbnail plus Edit/Approve split", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?brand=brand-1");
  const card = page.locator(".week-queue-card").first();
  await expect(card).toBeVisible();
  await expect(card.locator("img.week-queue-thumb")).toHaveCount(1);
  await expect(card.getByRole("link", { name: /^Edit / })).toBeVisible();
  const approve = card.getByRole("link", { name: /^Approve / });
  await expect(approve).toBeVisible();
  expect(await approve.getAttribute("href")).toContain("#approval");
  const geo = await geometry(page, ".week-queue-card");
  expect(geo.overflow).toBeLessThanOrEqual(0);
  expect(geo.overlaps).toBe(0);
  const actions = await geometry(page, ".week-queue-actions a");
  expect(actions.boxes.every((b) => b.height >= 44)).toBe(true);
  await page.screenshot({ path: "test-results/this-week-queue-390.png", fullPage: true });
});

for (const width of [320, 540]) {
  test(`first-week + queue geometry at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/setup?brand=brand-1");
    await page.getByRole("button", { name: "Yes, that’s right" }).click();
    await expect(page.locator(".value-first-post")).toHaveCount(3);
    let geo = await geometry(page, ".value-first-post, .value-first-artwork");
    expect(geo.overflow).toBeLessThanOrEqual(0);
    await page.goto("/?brand=brand-1");
    await expect(page.locator(".week-queue-card").first()).toBeVisible();
    geo = await geometry(page, ".week-queue-card");
    expect(geo.overflow).toBeLessThanOrEqual(0);
    expect(geo.overlaps).toBe(0);
  });
}
