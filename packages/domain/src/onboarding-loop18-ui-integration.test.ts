/** Loop18 UI integration (828/832, HEAD 8bc15f2): four UI
 *  failures, all A/B regressions, no stale fixture.
 *  A: "diners" people-plural singularised to venue canonical
 *     "diner", laundering confirmed audience "Local diners"
 *     into a restaurant offer template tap (QA A.3).
 *  A: "Hospice palliative care" suggested clinics via the
 *     specialist-care term, beating non-demo hospice-care.
 *  B: acquisition-stock check ran before structured source
 *     on the no-refs path, so stale Licensed-stock
 *     caption/attribution overrode owner/brand and re-fired
 *     the publish photo prompt.
 *  Local only, builder recurrence -- not QA sign-off,
 *  hybrid flag OFF, no deploy/live/Places/Groq. */
import { describe, expect, it } from "vitest";
import { mediaSourceLabel, resolveMediaSource } from "./media-source";
import {
  canonicalTermOccurrences, offerTokens, primaryOfferCluster,
  straightSectorPack,
} from "./straight-path";
import { singularizeTermToken } from "./term-morphology";

describe("diners people-plural never venue diner (A)", () => {
  it("morphology + canonical + cluster", () => {
    expect(singularizeTermToken("diners")).toBe("diners");
    expect(singularizeTermToken("diner")).toBe("diner");
    expect(canonicalTermOccurrences(
      offerTokens("Local diners"), "hospitality")).toEqual([]);
    expect(primaryOfferCluster("hospitality", "Local diners"))
      .toBeUndefined();
    // Singular venue identity still evidences restaurant.
    expect(canonicalTermOccurrences(
      offerTokens("diner"), "hospitality").length)
      .toBeGreaterThan(0);
    expect(primaryOfferCluster("hospitality", "Joe's diner")?.key)
      .toBe("restaurant");
    // Ordinary plurals unchanged.
    expect(singularizeTermToken("menus")).toBe("menu");
    expect(singularizeTermToken("pizzas")).toBe("pizza");
  });
});

describe("hospice identity non-demo, palliative clinics (A)", () => {
  it("straight pack precedence", () => {
    // Generic here; UI non-demo lexicon names hospice-care.
    expect(straightSectorPack("Hospice palliative care",
      "Hospice palliative care")).toBe("generic");
    expect(straightSectorPack("St Mary Hospice", "")).toBe("generic");
    // Specialist-care service without hospice identity: clinics.
    expect(straightSectorPack("Palliative care",
      "Palliative care")).toBe("clinics");
    // Demo identity noun wins; body-only hospice mention
    // never flips a clinic.
    expect(straightSectorPack("Hospice clinic",
      "Hospice clinic palliative care")).toBe("clinics");
    expect(straightSectorPack("Dental clinic",
      "Dental clinic; hospice referrals welcome")).toBe("clinics");
  });
});

describe("structured owner/brand beats stale stock, no refs (B)", () => {
  const stockCaption =
    "Your guide.\n\nSample imagery · Licensed stock · Jane Doe";
  it("owner/brand/none + stale caption/attribution", () => {
    for (const mediaSource of ["owner", "brand"] as const) {
      const info = resolveMediaSource({
        mediaSource, caption: stockCaption,
        mediaAttribution: "Licensed stock · Jane Doe",
      });
      expect(info).toEqual({ mediaSource });
      expect(mediaSourceLabel(info)).toBe("Your photo");
    }
    expect(resolveMediaSource({
      mediaSource: "none", caption: stockCaption,
      mediaAttribution: "Licensed stock · Jane Doe",
    })).toEqual({ mediaSource: "none" });
  });
  it("stock structured / legacy / refs acquisition preserved", () => {
    expect(resolveMediaSource({
      mediaSource: "stock", caption: "Your guide.",
      mediaAttribution: "Licensed stock · Jane Doe",
    }).mediaSource).toBe("stock");
    expect(resolveMediaSource({ caption: stockCaption }).mediaSource)
      .toBe("stock");
    // QA 5a107cc B: acquisition disclosure over genuine
    // owner refs is still stock on the refs path.
    expect(resolveMediaSource({
      caption: "Brunch\nDownloaded from Velmora", hasMedia: true,
      mediaSource: "owner",
      refs: [{ id: "o", kind: "image", source: "uploaded" }],
    }).mediaSource).toBe("stock");
    // AI disclosure still beats owner without refs.
    expect(resolveMediaSource({
      caption: "Brunch\nMade with GenAI", mediaSource: "owner",
    }).mediaSource).toBe("ai");
  });
});
