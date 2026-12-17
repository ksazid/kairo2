import { describe, expect, it } from "vitest";
import { deterministicFallbackCandidates, type HunterRunInput } from "./hunter";

const input: HunterRunInput = {
  accountId: "account-1",
  brand: {
    workspaceId: "workspace-1", brandId: "brand-1", contextVersion: "v1",
    brandName: "Luzzu Cruises", audience: "Visitors and families",
  },
};

describe("Hunter deterministic fallback (model unavailable)", () => {
  it("builds evidence-linked candidates only from supplied evidence", () => {
    const candidates = deterministicFallbackCandidates(input, [
      { title: "Blue Lagoon swim stops guide", summary: "Best times to visit Comino.", sourceUrl: "https://example.mt/a", platform: "web", retrievedAt: "2026-12-17T00:00:00.000Z", provider: "test" },
      { title: "x", sourceUrl: "https://example.mt/b", platform: "web", retrievedAt: "2026-12-17T00:00:00.000Z", provider: "test" },
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.sourceUrl).toBe("https://example.mt/a");
    expect(candidates[0]?.rationale).toContain("Luzzu Cruises");
    expect(candidates[0]?.scores.evidence).toBeGreaterThan(0.5);
  });

  it("empty evidence stays honestly empty", () => {
    expect(deterministicFallbackCandidates(input, [])).toEqual([]);
  });
});
