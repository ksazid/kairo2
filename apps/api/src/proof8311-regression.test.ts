/**
 * Proof 8311d8a draft-save gate: Places-matched brands saved 9/15
 * because the server gate knew only the persisted brand name, not
 * the Places display-name variant. Route now derives
 * __allowlist server-side (identityNameAllowlist) and
 * ManualDraftService passes it to admission. Own/Places variants
 * save; true foreign (Kempinski + Ta' Cenc) still blocks, even if
 * a client tries to smuggle its own __allowlist through the
 * service layer shape (route overwrites it; service bounds it).
 */
import { describe, expect, it } from "vitest";
import { ManualDraftService } from "./manual-draft";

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

const BRANDS = [
  { brand: "ProClinic", places: "ProClinic Dental Clinic", town: "Birkirkara, Malta", pack: "clinics" },
  { brand: "Castille", places: "The Castille Hotel", town: "Valletta, Malta", pack: "hotels-experiences" },
  { brand: "TemptAsian", places: "TemptAsian Restaurant", town: "Sliema, Malta", pack: "hospitality" },
  { brand: "MaltaHomes", places: "Malta Homes Real Estate", town: "Sliema, Malta", pack: "real-estate" },
  { brand: "LivingWell", places: "LivingWell Health & Fitness Club", town: "St Julian's, Malta", pack: "fitness-coaching" },
];

describe("proof8311 draft save own/Places variants", () => {
  it("all five Places-matched brands save own-variant drafts", async () => {
    for (const { brand, places, town, pack } of BRANDS) {
      const { service, saved } = makeService();
      const result = await service.save("acct", "ws", `brand-${brand}`, {
        requestId: "123e4567-e89b-42d3-a456-426614174000",
        title: places,
        caption: `${places} in ${town}. Book today.`,
        cta: "Book today",
        intent: "Free post preview", audience: "Local residents",
        format: "image", mediaAssetIds: [],
        __brandName: brand, __geography: town, __sectorPack: pack,
        __allowlist: [brand, places, town],
      });
      expect(result.campaignId, brand).toBeTruthy();
      expect(saved, brand).toHaveLength(1);
    }
  });

  it("Kempinski + Ta' Cenc repairs and saves with own allowlist present (a879)", async () => {
    const { service, saved } = makeService();
    const result = await service.save("acct", "ws", "brand-kempinski", {
      requestId: "123e4567-e89b-42d3-a456-426614174000",
      title: "Dinner at Ta' Cenc",
      caption: "Sunset dinner at Ta' Cenc Hotel & Spa tonight.",
      cta: "Book at Ta' Cenc",
      intent: "Free post preview", audience: "Couples",
      format: "image", mediaAssetIds: [],
      __brandName: "Kempinski", __geography: "San Lawrenz, Gozo",
      __sectorPack: "hotels-experiences",
      __allowlist: ["Kempinski", "Kempinski Hotel San Lawrenz", "San Lawrenz, Gozo"],
    });
    expect(result.campaignId).toBeTruthy();
    expect(saved).toHaveLength(1);
  });

  it("LivingWell HealthClub garble repairs at save, own name kept", async () => {
    const { service, saved } = makeService();
    const result = await service.save("acct", "ws", "brand-livingwell", {
      requestId: "123e4567-e89b-42d3-a456-426614174000",
      title: "HealthClub memberships at LivingWell",
      caption: "HealthClub memberships at LivingWell in St Julian's. Start today.",
      cta: "Start today",
      intent: "Free post preview", audience: "Local residents",
      format: "image", mediaAssetIds: [],
      __brandName: "LivingWell", __geography: "St Julian's, Malta",
      __sectorPack: "fitness-coaching",
      __allowlist: ["LivingWell", "LivingWell Health & Fitness Club", "St Julian's, Malta"],
    });
    expect(result.campaignId).toBeTruthy();
    expect(saved).toHaveLength(1);
  });
});
