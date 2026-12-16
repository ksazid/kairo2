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
    await expect(page.getByText(/highest-viewed and most-liked posts/).first()).toBeVisible();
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

test("theme defects fix: icons, queue primary, badges, settings, nav", async ({ page }) => {
  await page.setViewportSize({ width: 540, height: 1170 });
  await page.goto("/brands/new");
  const stepHeights = await page.evaluate(() =>
    [...document.querySelectorAll(".k-stepper a")].map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(new Set(stepHeights).size).toBe(1);

  await page.goto("/?brand=brand-1");
  const week = await page.evaluate(() => {
    const cs = (e) => (e ? getComputedStyle(e) : null);
    const icons = [...document.querySelectorAll(".format-tabs a svg, .format-tabs button svg")];
    const queueBtns = [...document.querySelectorAll(".week-queue-card .k-btn-secondary")];
    const navItems = [...document.querySelectorAll(".sidebar nav > a:not(.nav-secondary), .sidebar nav > details")];
    const nav = document.querySelector(".sidebar")?.getBoundingClientRect();
    const more = document.querySelector(".nav-more summary")?.getBoundingClientRect();
    const sector = [...document.querySelectorAll(".discovery-readiness-notice > a")][0];
    return {
      iconColors: icons.map((e) => cs(e).color),
      firstQueueBg: cs(queueBtns[0])?.backgroundImage,
      firstQueueColor: cs(queueBtns[0])?.color,
      secondQueueBg: cs(queueBtns[1])?.backgroundColor,
      navCount: navItems.length,
      navTops: navItems.map((e) => Math.round(e.getBoundingClientRect().top)),
      moreBottom: more?.bottom, navBottom: nav?.bottom, innerH: innerHeight,
      sectorColor: cs(sector)?.color,
      metaGap: (() => { const s = document.querySelector(".idea > small"); return s ? parseFloat(cs(s).columnGap) : null; })(),
    };
  });
  expect(new Set(week.iconColors)).toEqual(new Set(["rgb(192, 31, 0)"]));
  if (week.firstQueueBg) {
    expect(week.firstQueueBg).toContain("linear-gradient");
    expect(week.firstQueueColor).toBe("rgb(255, 255, 255)");
  }
  if (week.secondQueueBg) expect(week.secondQueueBg).toBe("rgb(255, 255, 255)");
  expect(week.navCount).toBe(7);
  expect(new Set(week.navTops).size).toBe(1);
  expect(week.moreBottom).toBeLessThanOrEqual(week.innerH);
  expect(week.navBottom).toBeLessThanOrEqual(week.innerH + 1);
  if (week.sectorColor) expect(week.sectorColor).toBe("rgb(192, 31, 0)");
  if (week.metaGap !== null) expect(week.metaGap).toBeGreaterThanOrEqual(10);

  await page.goto("/discover?brand=brand-1");
  const ideas = await page.evaluate(() => {
    const cs = (e) => (e ? getComputedStyle(e) : null);
    const badges = [...document.querySelectorAll(".discover-badges i")];
    const find = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Find new ideas"));
    return {
      badge: badges[0] ? { color: cs(badges[0]).color, bg: cs(badges[0]).backgroundColor } : null,
      fit: badges[1] ? { color: cs(badges[1]).color, bg: cs(badges[1]).backgroundColor } : null,
      findDisabled: find ? { disabled: find.disabled, opacity: cs(find).opacity, color: cs(find).color } : null,
    };
  });
  if (ideas.badge) {
    expect(ideas.badge.color).toBe("rgb(255, 255, 255)");
    expect(ideas.badge.bg).toBe("rgb(20, 83, 45)");
  }
  if (ideas.fit) {
    expect(ideas.fit.color).toBe("rgb(20, 83, 45)");
    expect(ideas.fit.bg).toBe("rgb(226, 243, 232)");
  }
  if (ideas.findDisabled?.disabled) {
    expect(ideas.findDisabled.opacity).toBe("1");
    expect(ideas.findDisabled.color).toBe("rgb(58, 58, 58)");
  }

  await page.goto("/settings?brand=brand-1");
  const settings = await page.evaluate(() => {
    const cs = (e) => (e ? getComputedStyle(e) : null);
    const save = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Save alert preferences"));
    const box = document.querySelector('input[type="checkbox"]');
    const rowIcon = document.querySelector('[class*="editableRow"] > svg');
    return {
      saveBg: cs(save)?.backgroundImage, saveColor: cs(save)?.color,
      accent: cs(box)?.accentColor,
      iconBg: cs(rowIcon)?.backgroundColor, iconColor: cs(rowIcon)?.color,
      iconW: rowIcon?.getBoundingClientRect().width,
    };
  });
  if (settings.saveBg) {
    expect(settings.saveBg).toContain("linear-gradient");
    expect(settings.saveColor).toBe("rgb(255, 255, 255)");
  }
  if (settings.accent) expect(settings.accent).toBe("rgb(192, 31, 0)");
  if (settings.iconBg) {
    expect(settings.iconBg).toBe("rgb(243, 240, 232)");
    expect(settings.iconColor).toBe("rgb(192, 31, 0)");
    expect(settings.iconW).toBeGreaterThanOrEqual(36);
  }
});

const CONTROL_PAGES = [
  "/brands/new", "/?brand=brand-1", "/discover?brand=brand-1",
  "/content?brand=brand-1", "/brand?brand=brand-1", "/calendar?brand=brand-1",
  "/insights?brand=brand-1", "/settings?brand=brand-1", "/campaigns?brand=brand-1",
];
for (const width of [320, 390, 540, 834, 1366]) {
  test(`control standard geometry at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    for (const url of CONTROL_PAGES) {
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(400);
      const r = await page.evaluate((width) => {
        const visible = (e) => { const b = e.getBoundingClientRect(), s = getComputedStyle(e);
          return b.width > 0 && b.height > 0 && s.display !== "none" && s.visibility !== "hidden"; };
        const buttons = [...document.querySelectorAll(".workspace button, .onboarding-card button")].filter(visible);
        const headerLinks = [...document.querySelectorAll(
          ".content-header-actions > a, .campaigns-header-actions > a, .discover-header-actions > a")].filter(visible);
        const pagination = [...document.querySelectorAll(".content-pagination button")].filter(visible);
        const bell = document.querySelector(".bell");
        const nav = [...document.querySelectorAll(".sidebar nav > a:not(.nav-secondary), .sidebar nav > details")].filter(visible);
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          smallButtons: buttons.filter((e) => e.getBoundingClientRect().height < 40)
            .map((e) => `${e.textContent.trim().slice(0, 30)}:${Math.round(e.getBoundingClientRect().height)}`),
          headerHeights: headerLinks.map((e) => Math.round(e.getBoundingClientRect().height)),
          paginationHeights: pagination.map((e) => Math.round(e.getBoundingClientRect().height)),
          bellH: bell && visible(bell) ? Math.round(bell.getBoundingClientRect().height) : null,
          navTops: width <= 620 ? nav.map((e) => Math.round(e.getBoundingClientRect().top)) : null,
          navBottom: width <= 620 ? document.querySelector(".sidebar")?.getBoundingClientRect().bottom : null,
          innerH: innerHeight,
        };
      }, width);
      expect(r.overflow, `${url} overflow`).toBeLessThanOrEqual(0);
      // Segmented tab buttons sit inside a 44px+ bar; standalone buttons >=40.
      expect(r.smallButtons.filter((s) => !/All|Needs|Ready|Scheduled|Live|Problem|Post|Reel|Carousel|Campaign|Last|Compare/.test(s)),
        `${url} small buttons`).toEqual([]);
      for (const h of r.headerHeights) expect(h).toBeGreaterThanOrEqual(44);
      for (const h of r.paginationHeights) expect(h).toBeGreaterThanOrEqual(44);
      if (r.bellH !== null) expect(r.bellH).toBeGreaterThanOrEqual(44);
      if (r.navTops && r.navTops.length) {
        expect(new Set(r.navTops).size).toBe(1);
        expect(r.navBottom).toBeLessThanOrEqual(r.innerH + 1);
      }
    }
  });
}

for (const width of [320, 390, 540]) {
  test(`fix3 checkbox rows, helper width, template cards at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    // Onboarding helper spans the form, no double gap.
    await page.goto("/brands/new");
    await expect(page.getByRole("heading", { name: "Add your brand", exact: true })).toBeVisible();
    const help = await page.evaluate(() => {
      const h = document.querySelector(".onboarding-help").getBoundingClientRect();
      const f = document.querySelector(".onboarding-form").getBoundingClientRect();
      const url = document.querySelector('input[name="publicSourceUrl"]').getBoundingClientRect();
      return { ratio: h.width / f.width, gap: h.top - url.bottom, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(help.ratio).toBeGreaterThan(0.95);
    expect(help.gap).toBeLessThanOrEqual(12);
    expect(help.overflow).toBeLessThanOrEqual(0);
    // Settings alert checkboxes: 22px box centred on the label first line.
    // Preferences load async; wait for them instead of a fixed delay.
    await page.goto("/settings?brand=brand-1");
    await expect(page.getByLabel("Content ready for approval")).toBeVisible();
    await expect(page.getByLabel("Connections that need attention")).toBeVisible();
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll('input[type="checkbox"]')]
        .filter((b) => b.getBoundingClientRect().height > 0 && b.closest("label")?.textContent.trim())
        .map((b) => {
          const br = b.getBoundingClientRect(), lr = b.closest("label").getBoundingClientRect();
          const range = document.createRange();
          const text = [...b.closest("label").childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
          let lineCentre = lr.top + lr.height / 2;
          if (text) { range.selectNodeContents(text); const tr = range.getBoundingClientRect(); lineCentre = tr.top + tr.height / 2; }
          return { boxH: br.height, rowH: lr.height, delta: Math.abs((br.top + br.height / 2) - lineCentre),
            display: getComputedStyle(b.closest("label")).display };
        }));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.boxH).toBeLessThanOrEqual(24);
      expect(r.rowH).toBeGreaterThanOrEqual(44);
      expect(r.delta).toBeLessThanOrEqual(4);
      expect(r.display).toBe("flex");
    }
    // Template Studio: every sublabel inside its button, equal row heights.
    await page.goto("/content?brand=brand-1");
    await expect(page.locator(".ts-card").first()).toBeVisible();
    await expect.poll(() => page.locator(".ts-card").count()).toBeGreaterThan(10);
    const tpl = await page.evaluate(() => {
      const cards = [...document.querySelectorAll(".ts-card")];
      return {
        count: cards.length,
        clipped: cards.filter((c) => {
          const b = c.getBoundingClientRect();
          return [...c.querySelectorAll("strong, small")].some((s) => s.getBoundingClientRect().bottom > b.bottom - 4);
        }).length,
        heightsByTop: Object.values(cards.reduce((acc, c) => {
          const b = c.getBoundingClientRect();
          (acc[Math.round(b.top)] ??= []).push(Math.round(b.height)); return acc;
        }, {})),
      };
    });
    expect(tpl.count).toBeGreaterThan(0);
    expect(tpl.clipped).toBe(0);
    for (const heights of tpl.heightsByTop) expect(new Set(heights).size).toBe(1);
    // Pagination geometry (stub list is empty, so render the component's
    // exact markup into the page and measure the shared CSS).
    const pag = await page.evaluate(() => {
      const host = document.querySelector(".workspace");
      const footer = document.createElement("footer");
      footer.className = "content-pagination";
      footer.innerHTML = `<span>Showing 1–12 of 60 content items</span><nav aria-label="Content pages">
        <button type="button" aria-label="Previous page">‹</button>
        ${[1,2,3,4,5].map((n) => `<button type="button" class="${n === 1 ? "active" : ""}">${n}</button>`).join("")}
        <button type="button" aria-label="Next page">›</button></nav>`;
      host.appendChild(footer);
      const btns = [...footer.querySelectorAll("button")].map((b) => {
        const r = b.getBoundingClientRect();
        return { top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right),
          w: Math.round(r.width), h: Math.round(r.height), bg: getComputedStyle(b).backgroundImage };
      });
      const nav = footer.querySelector("nav").getBoundingClientRect();
      footer.remove();
      return { btns, navLeft: Math.round(nav.left), navRight: Math.round(nav.right) };
    });
    for (const b of pag.btns) { expect(b.h).toBeGreaterThanOrEqual(44); expect(b.w).toBeGreaterThanOrEqual(44); }
    expect(pag.btns[1].bg).toContain("rgba(234, 40, 4"); // active page, red tint
    const tops = [...new Set(pag.btns.map((b) => b.top))];
    if (width >= 540) { // 7x44px targets + gaps cannot fit one row below ~430px
      expect(tops.length).toBe(1); // one row: Previous, 1-5, Next
    } else {
      expect(tops.length).toBe(2); // balanced grid, Next anchored at the end
      expect(pag.btns.at(-1).right).toBe(pag.navRight);
      expect(pag.btns.filter((b) => b.top === tops[0]).length).toBe(4);
    }
  });
}
