/**
 * fresh7457r2 garble sources: cap slices left mid-word fragments
 * ("proces") and inline heading spans glued ("BlackNovember").
 * Extraction/excerpt truncation is word-boundary; headings and
 * link labels space-join inline elements.
 */
import { describe, expect, it } from "vitest";
import { extractHtmlPage, truncateAtWordBoundary } from "./oss-extraction";
import { mergeReferenceExtraction } from "./public-brand-reference";
import { ManualDraftService } from "./manual-draft";

describe("fresh7457r2 word-boundary truncation", () => {
  it("drops the partial word instead of storing a fragment", () => {
    const claims = "Verify before repeating superlatives about the booking process and prices";
    const cut = truncateAtWordBoundary(claims, claims.indexOf("process") + 6);
    expect(cut.endsWith("proces")).toBe(false);
    expect(cut).toBe("Verify before repeating superlatives about the booking");
  });

  it("keeps whole values and hard-slices a single overlong token", () => {
    expect(truncateAtWordBoundary("Black November", 300)).toBe("Black November");
    expect(truncateAtWordBoundary("x".repeat(400), 300)).toHaveLength(300);
    expect(truncateAtWordBoundary("word ".repeat(100), 52)).not.toMatch(/\s$/);
  });

  it("heading inline spans space-join instead of gluing", () => {
    const page = extractHtmlPage(
      `<!doctype html><html><head><title>Kempinski</title></head><body>
       <main><h1><span>Black</span><span>November</span> spa days</h1>
       <h2>Rooms <em>and</em> suites in San Lawrenz, Gozo, Malta for couples</h2>
       <p>${"Hotel stays and spa days for couples visiting Gozo. ".repeat(10)}</p>
       <a href="/offers"><span>Black</span><span>November</span> offers</a></main></body></html>`,
      "https://kempinski.example/");
    expect(page.headings.map((h) => h.text)).toContain("Black November spa days");
    expect(page.headings.map((h) => h.text).join(" ")).not.toContain("BlackNovember");
    expect(page.links.map((l) => l.text)).toContain("Black November offers");
  });

  it("merged excerpt cap cuts at a word boundary", () => {
    const primary = {
      url: "https://kempinski.example/", retrievedAt: "2026-12-23T00:00:00.000Z",
      excerpt: "word ".repeat(2_380) + "process and prices for every guest booking direct today",
    };
    const extra = {
      url: "https://kempinski.example/offers", retrievedAt: "2026-12-23T00:00:00.000Z",
      excerpt: "subpage ".repeat(400),
    };
    const merged = mergeReferenceExtraction(primary as never, [extra as never]);
    expect(merged.excerpt.length).toBeLessThanOrEqual(12_000);
    expect(merged.excerpt).not.toMatch(/proces$|subpag$/);
  });
});

/**
 * fresh7457r2 save gate wiring: route plumbs brandName + confirmed
 * geography/text (server-set __* fields) into ManualDraftService,
 * which passes them to evaluateDraftAdmission. A Kempinski draft
 * containing Ta' Cenc blocks at save; own-name/locality drafts pass.
 */
describe("fresh7457r2 draft save foreign-name gate", () => {
  const makeService = () => {
    const saved: string[] = [];
    const repo = {
      saveManualDraft: async (_a: string, c: { id: string }, a: { id: string }) => {
        saved.push(c.id);
        return { campaignId: c.id, assetId: a.id };
      },
    };
    const media = { requireAssets: async () => [] };
    return { service: new ManualDraftService(repo as never, media as never), saved };
  };
  const base = {
    requestId: "123e4567-e89b-42d3-a456-426614174000",
    intent: "Free post preview", audience: "Couples", format: "image",
    mediaAssetIds: [] as string[],
    __brandName: "Kempinski Hotel San Lawrenz",
    __geography: "San Lawrenz, Malta",
    __sectorPack: "hotels-experiences",
    __confirmedText: "Luxury hotel\nWarm and calm",
  };

  it("Kempinski draft containing Ta' Cenc blocks at save (title, caption, CTA)", async () => {
    for (const draft of [
      { title: "Ta' Cenc vibes await", caption: "Spa days and slow mornings in San Lawrenz.", cta: "Book now" },
      { title: "Spa days in San Lawrenz", caption: "Sunset dinner at Ta' Cenc tonight, then back to Kempinski.", cta: "Book now" },
      { title: "Spa days in San Lawrenz", caption: "Spa days and slow mornings at Kempinski.", cta: "Book at Ta' Cenc" },
    ]) {
      const { service, saved } = makeService();
      await expect(service.save("acct", "ws", "brand-kempinski", { ...base, ...draft }))
        .rejects.toThrow(/admission eval \(foreign-brand-name\)/);
      expect(saved).toHaveLength(0);
    }
  });

  it("own-name and locality drafts pass and save", async () => {
    const { service, saved } = makeService();
    const result = await service.save("acct", "ws", "brand-kempinski", {
      ...base,
      title: "Kempinski spa days in San Lawrenz",
      caption: "Slow mornings at Kempinski Hotel San Lawrenz, Gozo, Malta. Day trips to St Julian's and Mellieha Bay.",
      cta: "Book your stay",
    });
    expect(result.campaignId).toBeTruthy();
    expect(saved).toHaveLength(1);
  });

  it("TEST-labelled brand name still gates on the clean name", async () => {
    const { service, saved } = makeService();
    await expect(service.save("acct", "ws", "brand-kempinski", {
      ...base, __brandName: "TEST r2 Hotel - Kempinski",
      title: "Dinner at Ta' Cenc", caption: "Dinner tonight in Gozo.", cta: "Book now",
    })).rejects.toThrow(/foreign-brand-name/);
    expect(saved).toHaveLength(0);
  });
});
