import { describe, expect, it } from "vitest";
import { straightLocationSuggestion, straightMediaAllowed, straightOfferSuggestion, straightSectorPack } from "./straight-path";

describe("straight shadow path golden corpus", () => {
  it("Make aesthetics is clinics, not salon", () => {
    expect(straightSectorPack("Make make.mt", "Candela Laser Hair Removal, Botox Anti-Wrinkle Treatments, Dermal Fillers, Our Treatments")).toBe("clinics");
    expect(straightOfferSuggestion("Wait at least, Our Treatments, Candela Laser Hair Removal, Botox® Anti-Wrinkle Treatments", "clinics")).toContain("Laser Hair Removal");
  });
  it("Solana hotel blocked fallback sector + no junk offer", () => {
    expect(straightSectorPack("Solana Hotel solanahotel.com.mt")).toBe("hotels-experiences");
    expect(straightOfferSuggestion("Unknown — no evidenced offer found", "hotels-experiences")).toBeUndefined();
  });
  it("Terrone restaurant, offer junk dropped", () => {
    expect(straightSectorPack("Terrone terrone.com.mt", "Festive Menus, Vouchers, Events, online booking, dining experiences")).toBe("hospitality");
    expect(straightOfferSuggestion("Terrone, Adrian Hili, Festive Menus, Vouchers, Events, Back, online booking", "hospitality")).toBeUndefined();
  });
  it("Sothebys real estate clean offer", () => {
    expect(straightSectorPack("Malta Sotheby's maltasothebysrealty.com", "Residential sales, Commercial sales, Lettings, Property management, Valuations")).toBe("real-estate");
    expect(straightOfferSuggestion("Residential sales, Commercial sales, Lettings, Property management, Valuations", "real-estate")).toContain("Residential Sales");
  });
  it("Le Salon is salon not hotel, location cleaned", () => {
    expect(straightSectorPack("Le Salon lesalonmalta.com", "OUR MISSION, Address: 60 San Duminku Sliema, SLM 1407, MT (35.90980, Westin Dragonara Resort, cut")).toBe("salons-spas");
    expect(straightLocationSuggestion("Address: 60 San Duminku Sliema, SLM 1407, MT (35.90980, Westin Dragonara Resort")).toBe("Sliema, Malta");
    expect(straightOfferSuggestion("OUR MISSION, Address: 60 San Duminku Sliema, Westin Dragonara Resort", "salons-spas")).toBeUndefined();
  });
  it("Juliani/Bernards/Monada/QuickLets/DeanGera/SaintJames", () => {
    expect(straightSectorPack("Hotel Juliani hoteljuliani.com", "Zest Cafe dining")).toBe("hotels-experiences");
    expect(straightOfferSuggestion("Register your property, sell or rent your property", "real-estate")).toBeUndefined();
    expect(straightOfferSuggestion("Shampoo, conditioner, add to cart, shop", "salons-spas")).toBeUndefined();
    expect(straightOfferSuggestion("Property Owner Login, 2 bedroom apartment, villa for rent", "real-estate")).toBeUndefined();
    expect(straightOfferSuggestion("Gift vouchers, Buy a voucher, Good to know", "salons-spas")).toBeUndefined();
    expect(straightSectorPack("Saint James Hospital", "healthcare medical surgical")).toBe("clinics");
  });
  it("media lock: dental never hotel/restaurant/real-estate/salon, unknown alt rejected", () => {
    for (const pack of ["hotels-experiences", "hospitality", "real-estate", "salons-spas"])
      expect(straightMediaAllowed(pack, "Woman smiling at dental clinic")).toBe(false);
    expect(straightMediaAllowed("hospitality", "")).toBe(false);
    expect(straightMediaAllowed("hospitality", "Restaurant table with plated food")).toBe(true);
    expect(straightMediaAllowed("clinics", "Woman smiling at dental clinic")).toBe(true);
  });
});
