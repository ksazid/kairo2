import { describe, expect, it } from "vitest";
import { cleanBrandFieldProposals } from "./brand-field-cleanup";
import type { BrandBrainProposal } from "./brand-brain-bootstrap";

const proposal = (fieldKey: string, value: string, section: BrandBrainProposal["section"]): BrandBrainProposal =>
  ({ section, fieldKey, value, sourceIds: ["s1"], evidence: "quote-derived", evidenceQuote: value });

describe("round11 Mdina readiness facts", () => {
  it("audience cap-cut tail 'with a store' is salvaged, not shown truncated", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("audience.primary", "Gift buyers, homeware shoppers and visitors with a store", "audience"),
    ], { brandName: "Mdina Glass", vocabulary: ["handmade glassware vases gift buyers visitors"] });
    expect(cleaned[0]?.value).not.toContain("with a store");
    expect(cleaned[0]?.value).toMatch(/gift buyers/i);
  });

  it("offer drops unverified lampwork/jewellery/tumblers, keeps evidenced glassware/vases", () => {
    const cleaned = cleanBrandFieldProposals([
      proposal("identity.products-services", "Glassware, Vases, Lampwork, Jewellery, Tumblers", "identity"),
    ], { brandName: "Mdina Glass", vocabulary: ["Mdina Glass handmade glassware and vases made in Malta since 1968"] });
    const value = cleaned.find((f) => f.fieldKey === "identity.products-services")?.value ?? "";
    expect(value).toMatch(/glassware/i);
    expect(value).toMatch(/vases/i);
    expect(value).not.toMatch(/lampwork|jewellery|tumblers/i);
  });
});
