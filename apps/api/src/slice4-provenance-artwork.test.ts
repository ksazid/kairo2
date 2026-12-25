/** Slice 4: provenance preserve on confirm (both stores) +
 *  Canvix artwork text fit. Pg store runs against a fake pool
 *  that records SQL: the assertion is which statements run
 *  (evidence/confidence/source rows preserved vs cleared), the
 *  exact behaviour that differed. Memory store is end-to-end. */
import { describe, expect, it } from "vitest";
import { MemoryKairoRepository } from "./store";
import { PgKairoRepository } from "./postgres-store";
import { buildCanvixDesignPlan } from "./canvix-templates";
import type { FilledVariant } from "@kairo/domain/restaurant-templates";

const VALUE = "Family-run dental clinic in Birkirkara since 1998";
const RECEIPT = "Family-run dental clinic in Birkirkara since 1998 · admission 100/100 admit";

async function memorySetup() {
  const repo = new MemoryKairoRepository();
  const account = await repo.resolveAccount({ provider: "test", subject: "owner" });
  const { brand } = await repo.createWorkspaceWithBrand(account.id,
    { workspaceName: "W", brandName: "Clinic" });
  const source = await repo.createKnowledgeSource(account.id, brand.id, {
    type: "website", status: "active", title: "Site",
    sourceUrl: "https://clinic.example.mt", rawContent: VALUE,
  } as never);
  await repo.recordInferredBrandBrainField(account.id, brand.id, {
    section: "identity", fieldKey: "identity.description", value: VALUE,
    sourceIds: [source.id], evidenceQuote: RECEIPT, confidence: "high",
  } as never);
  return { repo, account, brand, source };
}

describe("provenance preserve: memory store", () => {
  it("value-unchanged confirm preserves evidence/confidence/sources", async () => {
    const { repo, account, brand, source } = await memorySetup();
    const confirmed = await repo.putConfirmedBrandBrainField(
      account.id, brand.id, "identity.description",
      { section: "identity", value: VALUE } as never);
    expect(confirmed.state).toBe("confirmed");
    expect(confirmed.evidenceQuote).toBe(RECEIPT);
    expect(confirmed.confidence).toBe("high");
    expect(confirmed.sourceIds).toEqual([source.id]);
  });
  it("owner-edited value clears the receipt", async () => {
    const { repo, account, brand } = await memorySetup();
    const confirmed = await repo.putConfirmedBrandBrainField(
      account.id, brand.id, "identity.description",
      { section: "identity", value: "Owner rewritten description of the clinic" } as never);
    expect(confirmed.evidenceQuote).toBeUndefined();
    expect(confirmed.confidence).toBeUndefined();
    expect(confirmed.sourceIds).toEqual([]);
  });
});

/** Minimal fake pool: answers the queries putConfirmed makes and
 *  records every statement. */
function fakePool(existingValue: string) {
  const statements: string[] = [];
  const fieldRow = {
    id: "field-1", workspace_id: "ws-1", brand_id: "brand-1",
    section: "identity", field_key: "identity.description",
    value: existingValue, state: "confirmed", version: 2,
    confirmed_by_account_id: "acct-1", updated_at: new Date(),
    evidence_quote: RECEIPT, confidence_level: "high",
    source_ids: ["src-1"],
  };
  const client = {
    async query(sql: string) {
      statements.push(sql);
      if (/select b\.workspace_id/.test(sql)) return { rows: [{ workspace_id: "ws-1" }], rowCount: 1 };
      if (/from brand_brain_fields where brand_id/.test(sql))
        return { rows: [{ id: "field-1", version: 1, value: existingValue }], rowCount: 1 };
      if (/from brand_brain_fields f/.test(sql)) return { rows: [fieldRow], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  return { pool: { connect: async () => client } as never, statements };
}

describe("provenance preserve: postgres store", () => {
  it("value-unchanged confirm: no evidence null, no source delete", async () => {
    const { pool, statements } = fakePool(VALUE);
    const repo = new PgKairoRepository(pool);
    const field = await repo.putConfirmedBrandBrainField(
      "acct-1", "brand-1", "identity.description",
      { section: "identity", value: VALUE } as never);
    expect(field.evidenceQuote).toBe(RECEIPT);
    expect(field.sourceIds).toEqual(["src-1"]);
    expect(statements.some((s) => /evidence_quote=null/.test(s))).toBe(false);
    expect(statements.some((s) => /delete from brand_brain_field_sources/.test(s))).toBe(false);
  });
  it("owner-edited value: evidence nulled, sources deleted", async () => {
    const { pool, statements } = fakePool(VALUE);
    const repo = new PgKairoRepository(pool);
    await repo.putConfirmedBrandBrainField(
      "acct-1", "brand-1", "identity.description",
      { section: "identity", value: "Owner rewritten description" } as never);
    expect(statements.some((s) => /evidence_quote=null/.test(s))).toBe(true);
    expect(statements.some((s) => /delete from brand_brain_field_sources/.test(s))).toBe(true);
  });
});

describe("canvix artwork fit", () => {
  const palette = { bg: "#ffffff", fg: "#202020", accent: "#ea2804" };
  const variant = (slots: Partial<FilledVariant["slots"]>): FilledVariant => ({
    templateId: "hero-dish", format: "post", variant: 1, layout: "photo-hero",
    slots: { brand: "Clinic", photo: "Add your photo", headline: "Implants",
      body: "", price: "", cta: "Book now", badge: "New", ...slots },
    media: { kind: "placeholder" } as never, caption: "",
    truth: { pass: true, reasons: [] },
  } as FilledVariant);
  const texts = (plan: ReturnType<typeof buildCanvixDesignPlan>) =>
    plan.steps.filter((s) => s.tool === "add_text")
      .map((s) => s.args as { text: string; fontSize: number; width: number });

  it("long brand + headline fit their boxes (scaled/ellipsis, no overflow estimate)", () => {
    const plan = buildCanvixDesignPlan(variant({
      brand: "The Very Long Brand Name Hotel And Spa And Wellness Centre Malta",
      headline: "Fresh pistachio croissants and single origin coffee every single morning",
    }), { palette, hasPhoto: false });
    for (const t of texts(plan)) {
      // Longest word fits its box at the chosen font size.
      const longest = Math.max(...t.text.split(/\s+/).map((w) => w.length));
      expect(longest * t.fontSize * 0.58).toBeLessThanOrEqual(t.width + 1);
    }
    const brandText = texts(plan).find((t) => /Very Long|…/.test(t.text));
    expect(brandText).toBeDefined();
    expect(brandText!.fontSize).toBeLessThan(36);
  });
  it("blank-pending photo rect is labelled, never blank", () => {
    const plan = buildCanvixDesignPlan(variant({}), { palette, hasPhoto: false });
    expect(texts(plan).some((t) => /add your photo|sample/i.test(t.text))).toBe(true);
  });
});
