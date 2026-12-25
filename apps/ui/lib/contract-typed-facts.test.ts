import { describe, expect, it } from "vitest";
import {
  askLaterQuestions, branchPickOptions, freePosts, placesAttemptStatus, yesRightSteps,
} from "./value-first";

/** Exact proof 2026-12-22 (UI): be.HOTEL attribution/town, OPA
 *  audience quote, DWL reload pack/audience. Fixtures, not live. */
describe("contract typed facts UI", () => {
  it("be.HOTEL: Powered by Google + match + St Julian's town survive reload fields", () => {
    const fields = [{
      fieldKey: "identity.places-fallback",
      value: "suggested|live|attempted|St Julian's|82",
      state: "inferred",
      evidenceQuote: "Powered by Google · Google Places fallback after blocked crawl: suggested · match 82/100 · town St Julian's · slot placesReceipt · Suggested — owner must confirm.",
    }];
    const status = placesAttemptStatus(fields);
    expect(status?.label).toContain("Powered by Google");
    expect(status?.label).toContain("match 82/100");
    expect(status?.label).toContain("St Julian's");
    expect(status?.attribution).toBe("Powered by Google");
    const branch = branchPickOptions([], {
      mode: "live",
      branchOptions: [{ placeId: "x", name: "be.HOTEL Malta", address: "Bay Street, Malta", town: "St Julian's", country: "MT", category: "Hotel", score: 82 }],
    });
    expect(branch.options).toEqual(["St Julian's, Malta"]);
    expect(branch.attribution).toBe("Powered by Google");
  });

  it("Enterprise usage receipt shows in Places label (prop + persisted reload, cap = manual)", () => {
    const fromProp = placesAttemptStatus([], {
      status: "suggested", mode: "live", attribution: "Powered by Google",
      usage: { enterpriseReason: "monthly-cap-exceeded", receipt: {
        month: "2026-12", date: "2026-12-22", enterpriseMonthCalls: 900,
        enterpriseDayCalls: 12, enterpriseMonthlyCap: 900, enterpriseDailyCap: null,
        enterpriseMonthRemaining: 0, enterpriseDayRemaining: null,
        reason: "monthly-cap-exceeded", counter: "persistent" } },
    } as never);
    expect(fromProp?.label).toContain("Enterprise contact usage 900/900 this month · 12 (no daily cap) today");
    expect(fromProp?.label).toContain("contact details weren't fetched (usage cap reached) — add them manually");
    const reloaded = placesAttemptStatus([{
      fieldKey: "identity.places-fallback",
      value: "suggested|live|attempted|Birkirkara|88|41/900|3/no-daily-cap|contact-missing",
      state: "inferred",
      evidenceQuote: "Powered by Google · Google Places fallback after blocked crawl: suggested · match 88/100 · town Birkirkara · slot placesReceipt · Suggested — owner must confirm.",
    }]);
    expect(reloaded?.label).toContain("Enterprise contact usage 41/900 this month · 3 (no daily cap) today");
    expect(reloaded?.label).not.toContain("weren't fetched");
  });

  it("OPA: website-quote audience is not a Yes step or ask-later first option or draft copy", () => {
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "inferred" },
      { fieldKey: "audience.primary", value: '"Welcome to OPA, the best Greek dining experience in Malta"', state: "inferred", version: 1 },
      { fieldKey: "identity.products-services", value: "Restaurant dining and menus", state: "inferred", version: 1 },
    ];
    expect(yesRightSteps(fields, { brandName: "OPA", websiteUrl: "https://opamalta.com" })
      .find((s) => s.label === "Audience")?.value).toMatch(/Not known yet/);
    const audienceQ = askLaterQuestions(fields, { brandName: "OPA", websiteUrl: "https://opamalta.com" })
      .find((q) => q.fieldKey === "audience.primary");
    expect(audienceQ?.options[0]).toBe("Local diners");
    const posts = freePosts("OPA", [
      { fieldKey: "identity.sector-pack-id", value: "hospitality", state: "confirmed" },
      { fieldKey: "audience.primary", value: '"Welcome to OPA, the best Greek dining experience in Malta"', state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Restaurant dining and menus", state: "confirmed" },
      { fieldKey: "identity.offers", value: "Set menu — EUR 25/45 (website · 2026-12-22)", state: "confirmed" },
    ]);
    expect(posts).toHaveLength(3);
    expect(posts.map((p) => p.caption).join(" ")).not.toContain("Welcome to OPA");
    expect(posts.map((p) => p.caption).join(" ")).toContain("EUR 25/45");
  });

  it("DWL reload: Suggested pack/audience/offer fields keep drafts specific, audience not shortened", () => {
    const fields = [
      { fieldKey: "identity.sector-pack-id", value: "real-estate", state: "confirmed" },
      { fieldKey: "audience.primary", value: "Buyers, sellers, landlords and tenants", state: "confirmed" },
      { fieldKey: "identity.products-services", value: "Property sales and lettings", state: "confirmed" },
      { fieldKey: "identity.geography", value: "Mosta, Malta", state: "confirmed" },
    ];
    const posts = freePosts("DWL", fields);
    expect(posts).toHaveLength(3);
    expect(posts.map((p) => `${p.headline} ${p.caption} ${p.why}`).join(" "))
      .toContain("Buyers, sellers, landlords and tenants");
    expect(posts.map((p) => p.caption).join(" ")).toContain("Mosta");
  });
});
