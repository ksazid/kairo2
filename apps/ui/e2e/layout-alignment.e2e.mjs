import { expect, test } from "@playwright/test";

const routes = [
  "/?brand=brand-1",
  "/content?brand=brand-1",
  "/content/campaign-ai/asset-ai?brand=brand-1",
  "/campaigns?brand=brand-1",
  "/calendar?brand=brand-1",
  "/discover?brand=brand-1",
  "/discover/opp-ai?brand=brand-1",
  "/brand?brand=brand-1",
  "/brand-kit?brand=brand-1",
  "/insights?brand=brand-1",
  "/settings?tab=channels&brand=brand-1",
];

async function seed(request, route) {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  // Realistic long titles/accounts so Content cards carry production-like text;
  // the empty fixture hid the mobile clipping this suite exists to catch.
  if (route.startsWith("/content") || route.startsWith("/campaigns")) {
    await request.post("http://127.0.0.1:4189/__e2e/content-items");
  }
}

for (const width of [1366, 834, 540, 390, 320]) {
  for (const route of routes) {
    test(`aligned, no horizontal overflow on ${route} at ${width}px`, async ({ page, context, request }) => {
      await seed(request, route);
      await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(500);
      const measured = await page.evaluate(() => {
        const workspace = document.querySelector(".workspace");
        const workspaceRect = workspace?.getBoundingClientRect();
        const gutter = workspaceRect
          ? Math.round(workspaceRect.left + parseFloat(getComputedStyle(workspace).paddingLeft))
          : null;
        const h1 = document.querySelector("h1");
        const h1Left = h1 ? Math.round(h1.getBoundingClientRect().left) : null;
        const cards = [...document.querySelectorAll(".content-table-row, .content-grid-card")]
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return { left: Math.round(rect.left), right: Math.round(rect.right), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
          });
        const navItems = [...document.querySelectorAll(".sidebar nav > a, .sidebar nav > details > summary")]
          .filter((el) => getComputedStyle(el).display !== "none")
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return { label: el.textContent?.trim(), left: Math.round(rect.left), right: Math.round(rect.right) };
          });
        const excerpts = [...document.querySelectorAll(".content-fingerprint")]
          .map((el) => {
            const style = getComputedStyle(el);
            const rect = el.getBoundingClientRect();
            const card = el.closest(".content-table-row, .content-grid-card");
            const cardRect = card?.getBoundingClientRect();
            return {
              display: style.display, overflow: style.overflow,
              textOverflow: style.textOverflow, whiteSpace: style.whiteSpace,
              rightGap: cardRect ? Math.round(cardRect.right - rect.right) : null,
            };
          });
        const navLabelGaps = [...document.querySelectorAll(".sidebar nav > a > span, .sidebar nav > details > summary > span")]
          .filter((el) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0)
          .map((el) => ({ label: el.textContent?.trim(), bottomGap: Math.round(innerHeight - el.getBoundingClientRect().bottom) }));
        return {
          excerpts, navLabelGaps,
          overflow: document.documentElement.scrollWidth - innerWidth,
      // Geometry: video/wrapper/overlay/badge must stay inside the fixed
      // thumbnail whatever the intrinsic aspect (portrait/landscape/square
      // fixtures). Regression: smooth-inputs card spilled onto card body.
      mediaGeometry: [...document.querySelectorAll(".content-grid-media")].map((media) => {
        const box = media.getBoundingClientRect();
        const inside = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
        };
        const play = media.querySelector(".content-video-play svg");
        const playRect = play?.getBoundingClientRect();
        const video = media.querySelector("video");
        return {
          height: box.height,
          videoInside: inside(video),
          wrapperInside: inside(media.querySelector(".content-video-preview")),
          fallbackInside: inside(media.querySelector(".content-media-fallback")),
          markerInside: inside(media.querySelector(".media-marker")),
          playInside: inside(play),
          playCentreDelta: playRect ? Math.max(
            Math.abs((playRect.left + playRect.right) / 2 - (box.left + box.right) / 2),
            Math.abs((playRect.top + playRect.bottom) / 2 - (box.top + box.bottom) / 2),
          ) : null,
          intrinsic: video ? `${video.videoWidth}x${video.videoHeight}` : null,
        };
      }),
          h1Delta: h1Left !== null && gutter !== null ? h1Left - gutter : null,
          cards,
          navItems,
        };
      });
      expect(measured.overflow, `${route} at ${width}px page overflow`).toBeLessThanOrEqual(0);
      expect(measured.h1Delta, `${route} at ${width}px h1 on gutter`).toBe(route.startsWith("/?") ? 19 : 0);
      for (const card of measured.cards) {
        expect(card.left, `${route} at ${width}px card left`).toBeGreaterThanOrEqual(0);
        expect(card.right, `${route} at ${width}px card right`).toBeLessThanOrEqual(width);
        expect(card.scrollWidth, `${route} at ${width}px card content clipped`).toBeLessThanOrEqual(card.clientWidth + 1);
      }
      for (const excerpt of measured.excerpts) {
        expect(excerpt.display, `${route} at ${width}px excerpt block layout`).toBe("block");
        expect(excerpt.overflow, `${route} at ${width}px excerpt overflow`).toBe("hidden");
        expect(excerpt.textOverflow, `${route} at ${width}px excerpt ellipsis`).toBe("ellipsis");
        expect(excerpt.whiteSpace, `${route} at ${width}px excerpt nowrap`).toBe("nowrap");
        if (excerpt.rightGap !== null) {
          expect(excerpt.rightGap, `${route} at ${width}px excerpt right padding inside card`).toBeGreaterThanOrEqual(8);
        }
      }
      if (width <= 620) {
        for (const gap of measured.navLabelGaps) {
          expect(gap.bottomGap, `${gap.label} nav label bottom padding at ${width}px`).toBeGreaterThanOrEqual(8);
        }
        expect(measured.navItems.map((item) => item.label)).toEqual(["This week", "Ideas", "Posts", "Calendar", "Results", "Brand", "More"]);
        for (const item of measured.navItems) {
          expect(item.left, `${item.label} nav left at ${width}px`).toBeGreaterThanOrEqual(0);
          expect(item.right, `${item.label} nav right at ${width}px`).toBeLessThanOrEqual(width);
        }
      }
    });
  }
}

test("mobile bottom nav labels are fully visible and More reaches secondary destinations", async ({ page, context, request }) => {
  await request.post("http://127.0.0.1:4189/__e2e/reset");
  await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/content?brand=brand-1");
  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  for (const label of ["This week", "Ideas", "Posts", "Calendar", "Results", "Brand"]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  const clipped = await nav.evaluate((el) =>
    [...el.querySelectorAll(":scope > a, :scope > details > summary")]
      .filter((item) => getComputedStyle(item).display !== "none")
      .filter((item) => item.scrollWidth > item.clientWidth + 1)
      .map((item) => item.textContent?.trim()));
  expect(clipped).toEqual([]);
  await nav.getByLabel("More destinations").click();
  await expect(nav.getByRole("link", { name: "Campaigns", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Settings", exact: true })).toBeVisible();
});

for (const width of [1366, 390]) {
  test(`content grid preview fallback and metadata wrap at ${width}px`, async ({ page, context, request }) => {
    await request.post("http://127.0.0.1:4189/__e2e/reset");
    await request.post("http://127.0.0.1:4189/__e2e/content-items");
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    await page.addInitScript(() => window.localStorage.setItem("kairo:list-view", "grid"));
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/content?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(700);
    // Fixture codec support varies by engine (WebKit cannot play VP9): the
    // reel card must either paint a seeked frame or show the intentional
    // fallback — never a stuck black video element.
    await page.waitForFunction(() => {
      const medias = [...document.querySelectorAll(".content-grid-media")];
      return medias.length > 0 && medias.every((media) => {
        const v = media.querySelector("video");
        if (!v) return true; // image or intentional fallback
        return v.readyState >= 2 && v.currentTime >= 0.7;
      });
    }, null, { timeout: 15000 });
    const measured = await page.evaluate(() => ({
      fallbacks: [...document.querySelectorAll(".content-grid-media .content-media-fallback")].map((el) => el.textContent?.trim()),
      videos: [...document.querySelectorAll(".content-grid-media video")].map((v) => ({ currentTime: v.currentTime, readyState: v.readyState, paused: v.paused, duration: v.duration })),
      playOverlays: document.querySelectorAll(".content-grid-media .content-video-play svg").length,
      reelMarkers: [...document.querySelectorAll(".content-grid-media .media-marker.reel")].map((el) => ({ text: el.textContent?.trim(), color: getComputedStyle(el).color })),
      brokenImages: [...document.querySelectorAll(".content-grid-media > img")].filter((img) => img.complete && img.naturalWidth === 0).length,
      placeholderImages: [...document.querySelectorAll(".content-grid-media > img")].filter((img) => img.src.includes("kairo-media-placeholder")).length,
      carouselThumbnails: [...document.querySelectorAll(".content-grid-media > img")].filter((img) => img.src.includes("malta-harbour")).map((img) => ({ loaded: img.complete && img.naturalWidth > 0, marker: img.closest(".content-grid-media")?.querySelector(".media-marker")?.textContent?.trim() })),
      versionAccounts: [...document.querySelectorAll(".content-grid-campaign .content-version-account")].map((el) => ({
        text: el.textContent?.trim(),
        whiteSpace: getComputedStyle(el).whiteSpace,
        lines: Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight || "18")),
      })),
      overflow: document.documentElement.scrollWidth - innerWidth,
      // Geometry: video/wrapper/overlay/badge must stay inside the fixed
      // thumbnail whatever the intrinsic aspect (portrait/landscape/square
      // fixtures). Regression: smooth-inputs card spilled onto card body.
      mediaGeometry: [...document.querySelectorAll(".content-grid-media")].map((media) => {
        const box = media.getBoundingClientRect();
        const inside = (el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
        };
        const play = media.querySelector(".content-video-play svg");
        const playRect = play?.getBoundingClientRect();
        const video = media.querySelector("video");
        return {
          height: box.height,
          videoInside: inside(video),
          wrapperInside: inside(media.querySelector(".content-video-preview")),
          fallbackInside: inside(media.querySelector(".content-media-fallback")),
          markerInside: inside(media.querySelector(".media-marker")),
          playInside: inside(play),
          playCentreDelta: playRect ? Math.max(
            Math.abs((playRect.left + playRect.right) / 2 - (box.left + box.right) / 2),
            Math.abs((playRect.top + playRect.bottom) / 2 - (box.top + box.bottom) / 2),
          ) : null,
          intrinsic: video ? `${video.videoWidth}x${video.videoHeight}` : null,
        };
      }),
    }));
    // Carousel fixture has no library preview but a rendered first-slide
    // thumbnail: the card shows that artwork (with its slide count), not
    // "Preview pending". Reel fixture preview is a video URL and must
    // render as <video> (or fall back), never <img>.
    expect(measured.carouselThumbnails).toEqual([{ loaded: true, marker: "5" }]);
    expect(measured.fallbacks.length).toBeLessThanOrEqual(3);
    expect(measured.fallbacks.every((text) => text === "Preview pending")).toBe(true);
    expect(measured.videos.length + measured.fallbacks.length).toBeGreaterThanOrEqual(2);
    for (const video of measured.videos) {
      expect(video.currentTime).toBeGreaterThanOrEqual(0.7); // past 0.6s black intro
      expect(video.readyState).toBeGreaterThanOrEqual(2);
      expect(video.paused).toBe(true); // no autoplay
    }
    expect(measured.playOverlays).toBe(measured.videos.length);
    expect(measured.reelMarkers.length).toBeGreaterThanOrEqual(1);
    for (const marker of measured.reelMarkers) expect(marker.color).toBe("rgb(255, 255, 255)");
    expect(measured.placeholderImages).toBe(0);
    expect(measured.brokenImages).toBe(0);
    expect(measured.overflow).toBeLessThanOrEqual(0);
    expect(measured.mediaGeometry.length).toBeGreaterThanOrEqual(3);
    for (const geo of measured.mediaGeometry) {
      expect(geo.height).toBeGreaterThanOrEqual(200);
      expect(geo.height).toBeLessThanOrEqual(225);
      for (const key of ["videoInside", "wrapperInside", "fallbackInside", "markerInside", "playInside"]) {
        if (geo[key] !== null) expect(geo[key], key).toBe(true);
      }
      if (geo.playCentreDelta !== null) expect(geo.playCentreDelta).toBeLessThanOrEqual(2);
    }
    // When the engine can play the fixtures, all three aspects are present.
    if (measured.videos.length >= 3) {
      const aspects = measured.mediaGeometry.map((g) => g.intrinsic).filter(Boolean);
      expect(aspects).toContain("270x480"); // portrait
      expect(aspects).toContain("320x180"); // landscape
      expect(aspects).toContain("240x240"); // square
    }
    expect(measured.versionAccounts.length).toBeGreaterThan(0);
    for (const entry of measured.versionAccounts) {
      expect(entry.whiteSpace).toBe("nowrap");
      expect(entry.lines).toBeLessThanOrEqual(1);
    }
  });
}

// Regression geometry for the 2026-12-11 production mobile screenshots:
// campaign title/objective/preview/progress/status painted over each
// other, the content format marker covered "Preview pending", the
// Insights "Audience" tab orphaned below its bar, and Home
// "Create draft" overlapped "See another". Ideas (/discover) is the
// control reference: segmented containers and selected segments must
// match its listing-view toggle treatment.
async function rects(page, selectors) {
  return page.evaluate((map) => {
    const out = {};
    for (const [name, selector] of Object.entries(map)) {
      const el = document.querySelector(selector);
      if (!el) { out[name] = null; continue; }
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      out[name] = {
        left: r.left, right: r.right, top: r.top, bottom: r.bottom,
        width: r.width, height: r.height,
        radius: style.borderRadius, padding: style.padding,
        background: style.backgroundColor, text: el.textContent?.trim(),
      };
    }
    const workspace = document.querySelector(".workspace");
    if (workspace) {
      const r = workspace.getBoundingClientRect();
      const style = getComputedStyle(workspace);
      out.__gutterLeft = r.left + parseFloat(style.paddingLeft);
      out.__gutterRight = r.right - parseFloat(style.paddingRight);
    }
    out.__overflow = document.documentElement.scrollWidth - innerWidth;
    return out;
  }, selectors);
}

function expectNoOverlap(measured, pairs, label) {
  for (const [a, b] of pairs) {
    const ra = measured[a]; const rb = measured[b];
    expect(ra, `${label}: ${a} present`).not.toBeNull();
    expect(rb, `${label}: ${b} present`).not.toBeNull();
    const overlapX = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
    const overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    expect(
      overlapX <= 1 || overlapY <= 1,
      `${label}: ${a} must not overlap ${b} (overlap ${Math.round(overlapX)}x${Math.round(overlapY)})`,
    ).toBe(true);
  }
}

for (const width of [390, 360, 320, 1366]) {
  test(`no element overlap on Campaigns/Content/Insights/Home at ${width}px`, async ({ page, context, request }) => {
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    const mobile = width <= 620;

    // Ideas reference standard for segmented controls.
    await seed(request, "/discover?brand=brand-1");
    await page.goto("/discover?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const ideas = await rects(page, {
      toggle: ".listing-view-toggle",
      toggleSelected: ".listing-view-toggle button[aria-pressed='true']",
    });
    expect(ideas.toggle, "Ideas listing toggle present").not.toBeNull();

    // Campaigns: long title/objective, placeholder preview, no dates.
    await seed(request, "/campaigns?brand=brand-1");
    await page.goto("/campaigns?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const campaign = await rects(page, {
      thumb: ".campaign-table-row .campaign-thumb",
      fallbackText: ".campaign-table-row .content-media-fallback > span",
      title: ".campaign-table-row .campaign-identity strong",
      objective: ".campaign-table-row .campaign-objective",
      progressCircle: ".campaign-table-row .campaign-progress > span",
      progressText: ".campaign-table-row .campaign-progress small",
      dates: ".campaign-table-row .campaign-dates",
      status: ".campaign-table-row > .campaign-status",
      openAction: ".campaign-table-row .campaign-actions > a",
      statusSelected: ".campaigns-status-tabs button[aria-pressed='true']",
    });
    expect(campaign.__overflow, `campaigns overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(campaign.fallbackText?.text, "campaign placeholder is the pending fallback, not a cropped graphic").toBe("Preview pending");
    if (mobile) expect(campaign.title.width, `campaign title column width at ${width}px`).toBeGreaterThanOrEqual(110);
    expectNoOverlap(campaign, [
      ["thumb", "title"], ["thumb", "objective"], ["title", "objective"],
      ["objective", "progressCircle"], ["objective", "dates"],
      ["progressCircle", "dates"], ["progressText", "dates"],
      ["progressCircle", "status"], ["status", "openAction"],
      ["dates", "openAction"],
    ], `campaigns at ${width}px`);
    expect(campaign.statusSelected.background, "campaign selected segment matches Ideas").toBe(ideas.toggleSelected.background);

    // Content: format/count marker must clear "Preview pending" text.
    await seed(request, "/content?brand=brand-1");
    await page.goto("/content?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const content = await page.evaluate(() => {
      const pairs = [...document.querySelectorAll(".content-table-row")].map((row) => {
        const marker = row.querySelector(".media-marker")?.getBoundingClientRect();
        const pending = row.querySelector(".content-media-fallback > span")?.getBoundingClientRect();
        const campaignCell = row.querySelector(".content-campaign-cell")?.getBoundingClientRect();
        const updated = row.querySelector(".content-updated-cell")?.getBoundingClientRect();
        const overlap = (a, b) => a && b
          ? Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
            && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          : false;
        return {
          markerCoversPending: overlap(marker, pending),
          campaignCoversDate: overlap(campaignCell, updated),
          hasPending: Boolean(pending),
        };
      });
      return { pairs, overflow: document.documentElement.scrollWidth - innerWidth };
    });
    expect(content.overflow, `content overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(content.pairs.some((pair) => pair.hasPending), "content fixture has a pending preview").toBe(true);
    for (const pair of content.pairs) {
      expect(pair.markerCoversPending, `content marker covers Preview pending at ${width}px`).toBe(false);
      expect(pair.campaignCoversDate, `content campaign cell covers date at ${width}px`).toBe(false);
    }

    // Insights: all four tabs inside one full-gutter bar, no orphan.
    await seed(request, "/insights?brand=brand-1");
    await page.goto("/insights?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const insights = await rects(page, {
      tabs: ".insights-tabs",
      channelTabs: ".insights-channel-tabs",
      evidence: ".insights-evidence",
      selected: ".insights-tabs button[aria-current='page']",
    });
    const tabButtons = await page.evaluate(() =>
      [...document.querySelectorAll(".insights-tabs button")].map((el) => {
        const r = el.getBoundingClientRect();
        return { label: el.textContent?.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height };
      }));
    expect(insights.__overflow, `insights overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(tabButtons.map((tab) => tab.label)).toEqual(["Overview", "Content", "Campaigns", "Audience"]);
    for (const tab of tabButtons) {
      expect(tab.left, `${tab.label} tab inside bar at ${width}px`).toBeGreaterThanOrEqual(insights.tabs.left - 1);
      expect(tab.right, `${tab.label} tab inside bar at ${width}px`).toBeLessThanOrEqual(insights.tabs.right + 1);
      expect(tab.top, `${tab.label} tab inside bar at ${width}px`).toBeGreaterThanOrEqual(insights.tabs.top - 1);
      expect(tab.bottom, `${tab.label} tab not orphaned below bar at ${width}px`).toBeLessThanOrEqual(insights.tabs.bottom + 1);
      expect(Math.abs(tab.top - tabButtons[0].top), `${tab.label} tab aligned at ${width}px`).toBeLessThanOrEqual(1);
      expect(Math.abs(tab.height - tabButtons[0].height), `${tab.label} tab same height at ${width}px`).toBeLessThanOrEqual(1);
    }
    if (mobile) {
      expect(Math.abs(insights.tabs.left - insights.__gutterLeft), `insights tabs on left gutter at ${width}px`).toBeLessThanOrEqual(1);
      expect(Math.abs(insights.tabs.right - insights.__gutterRight), `insights tabs on right gutter at ${width}px`).toBeLessThanOrEqual(1);
      expect(Math.abs(insights.channelTabs.left - insights.__gutterLeft), `insights channel tabs on gutter at ${width}px`).toBeLessThanOrEqual(1);
    }
    expect(insights.tabs.radius, "insights tabs radius matches Ideas toggle").toBe(ideas.toggle.radius);
    expect(insights.tabs.padding, "insights tabs padding matches Ideas toggle").toBe(ideas.toggle.padding);
    expect(insights.selected.background, "insights selected tab matches Ideas").toBe(ideas.toggleSelected.background);
    expectNoOverlap(insights, [["tabs", "evidence"]], `insights at ${width}px`);

    // Home: Create draft / See another / View evidence never overlap.
    await seed(request, "/?brand=brand-1");
    await page.goto("/?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const home = await page.evaluate(() => {
      const byText = (text) => [...document.querySelectorAll(".actions button, .actions a")]
        .find((el) => el.textContent?.trim() === text)?.getBoundingClientRect();
      const box = (r) => r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      return {
        create: box(byText("Create draft")),
        another: box(byText("See another")),
        evidence: box(byText("View evidence")),
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(home.overflow, `home overflow at ${width}px`).toBeLessThanOrEqual(0);
    expectNoOverlap(home, [["create", "another"], ["create", "evidence"], ["another", "evidence"]], `home at ${width}px`);
    expect(Math.abs(home.create.height - home.another.height), `home action heights match at ${width}px`).toBeLessThanOrEqual(1);
    expect(home.create.height, `home actions at Ideas control height at ${width}px`).toBeGreaterThanOrEqual(44);

    // Ideas concept preview: long source titles must sit in the evidence
    // card's text column. Regression (2026-12-12 screenshots): the Sources
    // <ul> had no grid column, so it fell into the 32px number column and
    // rendered one word per line with the card mostly empty.
    await seed(request, "/discover/opp-ai?brand=brand-1");
    await page.goto("/discover/opp-ai?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const preview = await rects(page, {
      sourcesCard: ".discover-evidence > div:first-child",
      sourcesNumber: ".discover-evidence > div:first-child > span",
      sourcesHeading: ".discover-evidence > div:first-child > h2",
      sourcesList: ".discover-evidence > div:first-child > ul",
      sourceLink: ".discover-evidence > div:first-child > ul > li:first-child > a",
      audienceCard: ".discover-evidence > div:nth-child(2)",
      confidenceCard: ".discover-evidence > div:nth-child(3)",
    });
    expect(preview.__overflow, `ideas preview overflow at ${width}px`).toBeLessThanOrEqual(0);
    expect(preview.sourcesList, "sources list present").not.toBeNull();
    expect(preview.sourceLink.text).toContain("Photobooks of the Year, 2026");
    // List uses the text column: nearly the full card width, never the
    // narrow number column, and the link wraps in a readable measure.
    expect(preview.sourcesList.width, `sources list width at ${width}px`)
      .toBeGreaterThanOrEqual(preview.sourcesCard.width - 90);
    expect(preview.sourceLink.width, `source link readable width at ${width}px`).toBeGreaterThanOrEqual(150);
    expect(preview.sourcesList.left, `sources list inside card at ${width}px`)
      .toBeGreaterThanOrEqual(preview.sourcesCard.left - 1);
    expect(preview.sourcesList.right, `sources list inside card at ${width}px`)
      .toBeLessThanOrEqual(preview.sourcesCard.right + 1);
    expect(preview.sourcesList.bottom, `sources list inside card at ${width}px`)
      .toBeLessThanOrEqual(preview.sourcesCard.bottom + 1);
    expectNoOverlap(preview, [
      ["sourcesNumber", "sourcesHeading"],
      ["sourcesNumber", "sourcesList"],
      ["sourcesHeading", "sourcesList"],
      ["sourcesCard", "audienceCard"],
      ["sourcesCard", "confidenceCard"],
    ], `ideas preview at ${width}px`);
  });
}

// Guided flow C: Brand facts → Ideas → Draft strip on both pages, renames,
// single Find ideas landing on Ideas, Using strip and gap/next actions.
for (const width of [390, 1366]) {
  test(`guided flow strip and renames at ${width}px`, async ({ page, context, request }) => {
    await context.addCookies([{ name: "kairo_access_token", value: "e2e-token", url: "http://127.0.0.1:4173" }]);
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });

    await seed(request, "/brand?brand=brand-1");
    await page.goto("/brand?brand=brand-1", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);
    const brandStrip = page.getByRole("navigation", { name: "Guided flow" });
    await expect(brandStrip.getByRole("link", { name: /Brand facts/ })).toHaveAttribute("aria-current", "step");
    await expect(brandStrip.getByRole("link", { name: /Ideas/ })).toBeVisible();
    await expect(brandStrip.getByRole("link", { name: /Draft/ })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Search topics" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Brand sources" })).toBeVisible();
    await expect(page.getByLabel("Next actions")).toBeVisible();
    const findIdeas = page.getByRole("button", { name: "Find ideas", exact: true });
    await expect(findIdeas).toHaveCount(1);
    await expect(findIdeas).toBeEnabled();
    await findIdeas.click();
    await expect(page).toHaveURL(/\/discover\?brand=brand-1$/);

    await page.waitForTimeout(500);
    const ideasStrip = page.getByRole("navigation", { name: "Guided flow" });
    await expect(ideasStrip.getByRole("link", { name: /Ideas/ })).toHaveAttribute("aria-current", "step");
    const using = page.getByLabel("Brand context in use");
    await expect(using).toContainText("Using");
    await expect(using.getByRole("link", { name: "Edit" })).toHaveAttribute("href", "/brand?brand=brand-1");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, `guided flow overflow at ${width}px`).toBeLessThanOrEqual(0);
    const stripBox = await ideasStrip.boundingBox();
    expect(stripBox.x + stripBox.width).toBeLessThanOrEqual(width + 1);
  });
}
