import { describe, expect, it } from "vitest";
import { classifyHook, compareCompetitors, normalizeCompetitorProfile } from "./competitor-analysis";

describe("competitor analysis (manual, no scraping)", () => {
  it("classifies hook patterns", () => {
    expect(classifyHook("Why is your skin still dry?")).toBe("question");
    expect(classifyHook("3 mistakes killing your bookings")).toBe("mistake");
    expect(classifyHook("5 ways to style a satchel")).toBe("number-list");
    expect(classifyHook("Before and after: 6 weeks")).toBe("before-after");
    expect(classifyHook("The myth about SPF nobody tells you")).toBe("myth-bust");
    expect(classifyHook("How to choose the right size")).toBe("how-to");
    expect(classifyHook("€10 biryani until Friday")).toBe("offer");
    expect(classifyHook("A quiet morning at the studio")).toBe("other");
  });

  it("normalizes manual entries and rejects out-of-range values", () => {
    const profile = normalizeCompetitorProfile({
      id: "", name: " Spicee Hutt ", handle: "@spiceehutt",
      pillars: ["Menu", "menu", " Offers "], postsPerWeek: 5,
      formatMix: { reel: 60, photo: 40 }, hooks: ["€10 biryani until Friday", "€10 biryani until Friday"],
    });
    expect(profile.id).toBe("spicee-hutt");
    expect(profile.handle).toBe("spiceehutt");
    expect(profile.pillars).toEqual(["menu", "offers"]);
    expect(profile.hooks).toHaveLength(1);
    expect(profile.hookPatterns.offer).toBe(1);
    expect(profile.source).toBe("manual");
    expect(() => normalizeCompetitorProfile({ id: "x", name: "X", postsPerWeek: 99 })).toThrow(/postsPerWeek/);
    expect(() => normalizeCompetitorProfile({ id: "x", name: " " })).toThrow(/name/);
  });

  it("compares pillars, cadence, formats and hooks with grounded recommendations", () => {
    const comparison = compareCompetitors(
      {
        id: "own", name: "Naan Bar", pillars: ["menu", "chef story"], postsPerWeek: 2,
        formatMix: { reel: 10, carousel: 50, photo: 40 }, hooks: ["A quiet morning"],
      },
      [
        {
          id: "a", name: "Rival A", pillars: ["menu", "offers", "reviews"], postsPerWeek: 6,
          formatMix: { reel: 70, photo: 30 }, hooks: ["€9 lunch until Friday", "Free dessert this week"],
        },
        {
          id: "b", name: "Rival B", pillars: ["offers", "behind the scenes"], postsPerWeek: 4,
          formatMix: { reel: 50, carousel: 50 }, hooks: ["How to book a table"],
        },
      ],
    );
    expect(comparison.pillarGaps[0]).toEqual({ pillar: "offers", usedBy: ["Rival A", "Rival B"] });
    expect(comparison.uniquePillars).toEqual(["chef story"]);
    expect(comparison.cadence).toEqual({ ownPerWeek: 2, competitorMedianPerWeek: 5, deltaPerWeek: -3 });
    expect(comparison.formatDeltas.find((row) => row.format === "reel")?.delta).toBe(-50);
    expect(comparison.hookPatterns.find((row) => row.pattern === "offer")?.competitorCount).toBe(2);
    expect(comparison.recommendations.join(" ")).toContain("offers");
    expect(comparison.recommendations.join(" ")).toContain("chef story");
    expect(comparison.basis).toContain("does not scrape");
  });

  it("requires at least one competitor", () => {
    expect(() => compareCompetitors({ id: "own", name: "Own" }, [])).toThrow(/at least one/);
  });
});
