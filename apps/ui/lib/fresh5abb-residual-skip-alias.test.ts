/**
 * Fresh 5abb322 night proof: clinic residual price question
 * reappeared after skip/reload. UI side: the panel/flow must carry
 * the canonical alias-expanded skip value, and the brain route ack
 * must report the server-stored union value, not the client value.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  residualQuestions, residualSkippedValue, skippedResidualSlots,
} from "./value-first";

const DATE_FIELDS = (pack: string, hero: string) => [
  { fieldKey: "identity.sector-pack-id", value: pack, state: "confirmed", section: "identity" },
  { fieldKey: "identity.geography", value: "Sliema, Malta", state: "confirmed", section: "identity" },
  { fieldKey: "identity.contact", value: "Message us on WhatsApp", state: "confirmed", section: "identity" },
  { fieldKey: "identity.products-services", value: hero, state: "confirmed", section: "identity" },
];

describe("fresh5abb residual skip alias (UI)", () => {
  it("clinic price skip survives reload under a changed pack", () => {
    const clinic = DATE_FIELDS("clinics", "Dental treatments");
    const stored = residualSkippedValue(clinic, "consultation");
    const reloaded = [...DATE_FIELDS("hospitality", "Restaurant dining and menus"),
      { fieldKey: "content.residual-skipped", value: stored, state: "confirmed", section: "content-strategy" }];
    expect(residualQuestions(reloaded, { brandName: "Clinic" })
      .some((q) => q.slot === "setMenuPrice")).toBe(false);
    expect(skippedResidualSlots(reloaded).has("offerPrice")).toBe(true);
  });

  it("service alias + duplicate rows union; ask: alias-syncs (Slice 3)", () => {
    const fields = [
      { fieldKey: "content.residual-skipped", value: "specialties", state: "confirmed" },
      { fieldKey: "content.residual-skipped", value: "ask:audience.primary,location", state: "confirmed" },
    ];
    const skipped = skippedResidualSlots(fields);
    for (const alias of ["specialties", "cuisine", "amenity", "focus", "treatments"])
      expect(skipped.has(alias)).toBe(true);
    expect(skipped.has("location")).toBe(true);
    // Slice 3: ask: skips alias-sync with residual slots so
    // skipping audience/location/feature on either surface
    // persists on the other after reload.
    expect([...skipped].filter((s) => s.startsWith("ask:")).sort())
      .toEqual(["ask:audience.primary", "ask:identity.geography",
        "ask:identity.products-services"]);
    expect(residualSkippedValue([], "ask:audience.primary"))
      .toBe("audience,ask:audience.primary");
  });

  it("ack returns the server-stored union value, shape unchanged", () => {
    const route = readFileSync(new URL("../app/api/brain/route.ts", import.meta.url), "utf8");
    expect(route).toContain('stored?.state !== "confirmed" || !stored.value');
    expect(route).toContain("value: stored.value");
    expect(route).not.toContain("value: stored?.value ?? validated");
    expect(route).toContain("saved: true, fieldKey");
    const api = readFileSync(new URL("./brand-brain-api.ts", import.meta.url), "utf8");
    expect(api).toContain("Promise<BrandBrainFieldDto>");
    expect(api).toContain("return bodyOrError<BrandBrainFieldDto>");
  });

  it("setup flow local skip state uses the canonical expanded value", () => {
    const flow = readFileSync(new URL("../app/setup/flow-b-client.tsx", import.meta.url), "utf8");
    expect(flow).toContain("residualSkippedValue(prev,slot)");
  });
});
