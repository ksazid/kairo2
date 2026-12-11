import { expect, test } from "@playwright/test";

const routes = [
  "/?brand=brand-1",
  "/content?brand=brand-1",
  "/content/campaign-ai/asset-ai?brand=brand-1",
  "/campaigns?brand=brand-1",
  "/calendar?brand=brand-1",
  "/discover?brand=brand-1",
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
      expect(measured.h1Delta, `${route} at ${width}px h1 on gutter`).toBe(0);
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
        expect(measured.navItems.map((item) => item.label)).toEqual(["Home", "Ideas", "Content", "Calendar", "Insights", "More"]);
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
  for (const label of ["Home", "Ideas", "Content", "Calendar", "Insights"]) {
    await expect(nav.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  const clipped = await nav.evaluate((el) =>
    [...el.querySelectorAll(":scope > a, :scope > details > summary")]
      .filter((item) => getComputedStyle(item).display !== "none")
      .filter((item) => item.scrollWidth > item.clientWidth + 1)
      .map((item) => item.textContent?.trim()));
  expect(clipped).toEqual([]);
  await nav.getByLabel("More destinations").click();
  await expect(nav.getByRole("link", { name: "Brand voice & facts", exact: true })).toBeVisible();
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
