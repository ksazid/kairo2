/** Fix loop QA c8bf970 classes 3-7 held-out variants beyond QA
 *  probes: Places exact corroboration + receipt redaction,
 *  residual dedupe/town/generic, claim variants + false blocks,
 *  artwork long-word, legacy media derivation, mediaSource
 *  server authority (create/select). Local only. */
import { describe, expect, it } from "vitest";
import {
  placesConfidenceGate, placesProposals, type PlaceCandidate,
} from "./places-fallback";
import { residualQueueFromFields, specificServiceNames } from "./brand-brain-wiring";
import { evaluateClaimText } from "./extraction-quality-gate";
import { isBlockedClaimCopy } from "./brand-brain-wiring";
import { fitArtworkText } from "./artwork-fit";
import {
  mediaSourceFromAttribution, mediaSourceLabel, resolveMediaSource,
  stockAttributionFromCaption, captionWithoutStockAttribution,
} from "./media-source";
import { CampaignService, ContentAssetSelectionService } from "./campaign-service";

const place = (extra: Partial<PlaceCandidate> = {}): PlaceCandidate => ({
  placeId: "p1", name: "Pearl Dental", category: "Dental clinic",
  address: "Triq il-Kbira, Mosta, Malta", locality: "Mosta", country: "MT",
  website: "https://www.pearldental.com.mt", phone: "+356 9912 3456", ...extra,
});

describe("Places exact host/phone corroboration (class 4)", () => {
  it("lookalike hosts never corroborate; exact host does", () => {
    for (const src of ["https://pearldental.com.mt.evil.com",
      "https://evil-pearldental.com.mt", "visit pearldental.com.mt.evil.com today",
      "https://pearldental.com.mt@evil.com"]) {
      const gate = placesConfidenceGate(place(), 50, { websiteContact: src });
      expect(gate.townContactAllowed, src).toBe(false);
    }
    for (const src of ["https://pearldental.com.mt/contact",
      "www.pearldental.com.mt", "Book at pearldental.com.mt today"]) {
      const gate = placesConfidenceGate(place(), 50, { websiteContact: src });
      expect(gate.townContactAllowed, src).toBe(true);
      expect(gate.reason).toBe("corroborated");
    }
  });
  it("phone substring never corroborates; exact national/intl does", () => {
    for (const src of ["+356 9912 34567", "199123456", "9912 3456 7"]) {
      const gate = placesConfidenceGate(place(), 50, { knownPhone: src });
      expect(gate.townContactAllowed, src).toBe(false);
    }
    for (const src of ["9912 3456", "+35699123456", "00356 9912 3456", "Call 99123456 now"]) {
      const gate = placesConfidenceGate(place(), 50, { knownPhone: src });
      expect(gate.townContactAllowed, src).toBe(true);
    }
  });
  it("gated town redacted from every evidenceQuote at all scores", () => {
    for (const score of [49, 50, 79]) {
      const proposals = placesProposals(place(), score, "live");
      for (const p of proposals) {
        expect(p.evidenceQuote, `${score} ${p.fieldKey}`).not.toContain("Mosta");
        expect(p.value).not.toContain("Mosta");
      }
      expect(proposals[0]!.evidenceQuote).toContain("Powered by Google");
    }
    const allowed = placesProposals(place(), 95, "live");
    expect(allowed.some((p) => p.evidenceQuote.includes("Mosta"))).toBe(true);
  });
});

describe("residual dedupe / town candidates / generic (class 5)", () => {
  const F = (fieldKey: string, value: string, state = "inferred", section = "identity") =>
    ({ fieldKey, value, state, section }) as never;
  it("one question per field; label counts fields honestly", () => {
    const fields = [
      F("identity.name", "Perry Estate Agents", "confirmed"),
      F("identity.sector-pack-id", "real-estate"),
      F("identity.description", "Verify you are human. Cloudflare captcha."),
      F("content.enrichment-residual", "bot-check: confirm manually", "inferred", "content-strategy"),
    ];
    const queue = residualQueueFromFields(fields, "real-estate", "2026-12-23",
      { brandName: "Perry Estate Agents" });
    const fieldKeys = queue.open.map((q) => q.fieldKey);
    expect(new Set(fieldKeys).size).toBe(fieldKeys.length);
    expect(queue.openCount).toBe(queue.open.length);
    expect(queue.tapsLabel).toBe(`3 taps + ${queue.open.length} residual questions`);
  });
  it("free-text town conflict is typed residual, no candidates (fix-loop5 A.2)", () => {
    const fields = [
      F("identity.name", "Brillace Café", "confirmed"),
      F("identity.sector-pack-id", "hospitality"),
      F("identity.description", "Cafe in Sliema and also Valletta serving coffee"),
    ];
    const queue = residualQueueFromFields(fields, "hospitality", "2026-12-23",
      { brandName: "Brillace Café" });
    const town = queue.open.find((q) => q.fieldKey === "identity.geography");
    expect(town?.options).toEqual([]);
    expect(town?.state).toBe("open");
  });
  it("generic Treatments/Services never close the service question", () => {
    expect(specificServiceNames("Treatments")).toEqual([]);
    expect(specificServiceNames("Services")).toEqual([]);
    expect(specificServiceNames("Laser treatments")).toEqual(["Laser treatments"]);
    const fields = [
      F("identity.sector-pack-id", "clinics", "confirmed"),
      F("identity.products-services", "Treatments", "confirmed"),
    ];
    const queue = residualQueueFromFields(fields, "clinics", "2026-12-23");
    expect(queue.open.some((q) => q.fieldKey === "identity.products-services")).toBe(true);
  });
});

describe("claim variants + false blocks (class 7)", () => {
  const blocked = [
    "Malta's leading dental clinic for implants",
    "A leading provider of aesthetic treatments",
    "The leading salon in Sliema for hair colour",
    "No.1 rated cafe in Valletta for coffee",
    "No 1 choice for property sales in Malta",
    "Award-winning restaurant serving Maltese food",
    "Award winning spa treatments in St Julian's",
    "Guaranteed results for every skin treatment",
    "We guarantee whiter teeth in one visit",
    "100% effective laser hair removal treatments",
    "Clinically proven skin treatments for all ages",
    "Fpistachio Croisant served fresh every morning",
    "Fresh cofee and pastries in Mosta daily",
    "Best coffee in malta | gzira & st",
    "Dental implants and orthodontics in Birkirkara and",
    "Hair styling and colour treatments in Sliema -",
  ];
  it.each(blocked)("rejects: %s", (value) => {
    expect(evaluateClaimText(value, { fieldKey: "identity.description" }).verdict).toBe("reject");
  });
  const legit = [
    "Cured meats and cheeses from local producers",
    "Best enjoyed chilled with fresh seafood",
    "Best served warm with coffee in the morning",
    "Best before end of the month, store cool",
    "Leading to the terrace, our cafe serves brunch",
    "Dental implants and orthodontics in Birkirkara",
    "Fresh pistachio croissant served every morning",
  ];
  it.each(legit)("admits: %s", (value) => {
    expect(evaluateClaimText(value, { fieldKey: "identity.description" }).verdict).not.toBe("reject");
    expect(isBlockedClaimCopy(value)).toBe(false);
  });
  it("artwork single long word is cut to fit the box", () => {
    const fit = fitArtworkText("Supercalifragilisticexpialidociousbrandname",
      { width: 260, fontSize: 19, minFontSize: 13, maxLines: 3 });
    const longest = Math.max(...fit.text.split(/\s+/).map((w) => w.length));
    expect(longest * fit.fontSize * 0.58).toBeLessThanOrEqual(260);
    expect(fit.truncated).toBe(true);
    const held = fitArtworkText("Antidisestablishmentarianismhotelspa",
      { width: 200, fontSize: 26, minFontSize: 16, maxLines: 1 });
    expect(Math.max(...held.text.split(/\s+/).map((w) => w.length))
      * held.fontSize * 0.58).toBeLessThanOrEqual(200);
  });
});

describe("legacy media derivation variants (class 3)", () => {
  const variants: Array<[string, string]> = [
    ["Great food.\nSample imagery · Jane Doe\n#malta #cafe", "Jane Doe"],
    ["Great food.\nSample imagery - Jane Doe", "Jane Doe"],
    ["Great food.\n• Sample imagery: Jane Doe", "Jane Doe"],
    ["Great food.\nSample imagery — Jane Doe\nBook today", "Jane Doe"],
    ["sample imagery · jane doe", "jane doe"],
    ["SAMPLE IMAGERY · JANE DOE", "JANE DOE"],
    ["Great food.\nStock photo | Jane Doe", "Jane Doe"],
    ["Great food.\n- Licensed stock: Jane Doe", "Jane Doe"],
  ];
  it.each(variants)("derives stock: %s", (caption, attribution) => {
    expect(stockAttributionFromCaption(caption)).toBe(attribution);
    expect(resolveMediaSource({ caption }).mediaSource).toBe("stock");
    expect(captionWithoutStockAttribution(caption)).not.toMatch(/sample imagery|stock photo|licensed stock/i);
  });
  it("legacy owner label never derives brand from caption; case variants never stock", () => {
    expect(resolveMediaSource({ caption: "Our salon.\nYour photo", hasMedia: true }))
      .toEqual({});
    expect(mediaSourceFromAttribution("your photo")).toEqual({ mediaSource: "brand" });
    expect(mediaSourceFromAttribution("YOUR PHOTO")).toEqual({ mediaSource: "brand" });
    expect(mediaSourceLabel({ mediaSource: "stock", mediaAttribution: "Jane Doe" }))
      .toBe("Sample imagery · Jane Doe");
    expect(mediaSourceLabel({ mediaSource: "stock", mediaAttribution: "x".repeat(200) })!.length)
      .toBeLessThan(110);
  });
  it("sentence mentioning sample imagery is not a label", () => {
    expect(stockAttributionFromCaption("We never use sample imagery in our posts."))
      .toBeUndefined();
  });
});

describe("mediaSource server authority (class 3)", () => {
  const campaign = { id: "c1", workspaceId: "w1", brandId: "b1", ideaId: null, researchId: null,
    angleId: null, name: "Launch", objective: "Go", supportingClaimIds: [], status: "draft",
    createdAt: "2026-12-23T00:00:00.000Z" } as never;
  function repo(initialVersion: Record<string, unknown>) {
    const detail = { campaign, assets: [{ asset: { id: "a1", workspaceId: "w1", brandId: "b1",
      campaignId: "c1", channel: "instagram", format: "image", audience: "Clients",
      topic: "Launch", hookType: "manual", cta: "Book", supportingClaimIds: [],
      currentVersion: 1, status: "draft", createdAt: "2026-12-23T00:00:00.000Z" },
      versions: [{ id: "v1", workspaceId: "w1", brandId: "b1", campaignId: "c1", assetId: "a1",
        version: 1, parentVersionId: null, content: "Copy.\n\nSample imagery · Jane Doe",
        supportingClaimIds: [], actor: "user", action: "manual-edit",
        createdAt: "2026-12-23T00:00:00.000Z", mediaSource: "stock",
        mediaAttribution: "Jane Doe", ...initialVersion }] }] };
    return { detail,
      saveCampaign: async () => campaign, listCampaigns: async () => [campaign],
      getCampaign: async () => detail,
      saveAssetWithVersion: async (_a: string, _asset: unknown, v: unknown) => {
        detail.assets[0]!.versions.push(v as never); return detail; },
      appendVersion: async (_a: string, _b: string, _c: string, _d: string,
        _e: number, build: (asset: never, parent: never) => unknown) => {
        const entry = detail.assets[0]!;
        const next = build(entry.asset as never, entry.versions.at(-1) as never) as { version: number };
        entry.versions.push(next as never);
        (entry.asset as { currentVersion: number }).currentVersion = next.version;
        return detail; } };
  }
  it("createAsset strips client-supplied mediaSource owner", async () => {
    const r = repo({});
    const service = new CampaignService(r as never, {} as never);
    await service.createAsset("acct", "b1", "c1", { channel: "instagram", format: "image",
      audience: "Clients", topic: "T", hookType: "h", cta: "Book",
      content: "Copy.\n\nSample imagery · Jane Doe",
      mediaSource: "owner", mediaAttribution: "spoof" } as never);
    const version = r.detail.assets[0]!.versions.at(-1) as unknown as Record<string, unknown>;
    expect(version.mediaSource).toBe("none");
  });
  it("select subset/document/template never relabels owner; genuine new image does", async () => {
    const stockRef = { libraryId: "lib", libraryAssetId: "stock-1", libraryName: "Stock",
      provider: "manual", externalId: "stock-1", name: "stock.jpg", kind: "image",
      mimeType: "image/jpeg", indexedAt: "2026-12-23T00:00:00.000Z" };
    const stockRef2 = { ...stockRef, libraryAssetId: "stock-2", externalId: "stock-2" };
    const libraries = {
      listLibraries: async () => [{ id: "lib", workspaceId: "w1", brandId: "b1",
        name: "Lib", provider: "manual", status: "connected",
        createdAt: "2026-12-23T00:00:00.000Z", updatedAt: "2026-12-23T00:00:00.000Z" }],
      listAssets: async () => [], getAssetsByIds: async (_a: string, _b: string, ids: string[]) =>
        ids.map((id) => ({ id, workspaceId: "w1", brandId: "b1", libraryId: "lib",
          externalId: id, name: id, kind: id.includes("doc") ? "document" : "image",
          mimeType: id.includes("doc") ? "application/pdf" : "image/jpeg",
          ...(id === "owner-photo" ? { source: "uploaded" } : {}),
          indexedAt: "2026-12-23T00:00:00.000Z" })),
    };
    // Subset of existing stock refs.
    let r = repo({ libraryAssetRefs: [stockRef, stockRef2] });
    let service = new ContentAssetSelectionService(r as never, libraries as never);
    await service.select("acct", "b1", "c1", "a1", { expectedVersion: 1, libraryAssetIds: ["stock-1"] });
    expect((r.detail.assets[0]!.versions.at(-1) as unknown as Record<string, unknown>).mediaSource)
      .toBe("stock");
    // Document asset: partial detach recomputes — parent stock
    // must not persist over a document (QA e78a852 B.3).
    r = repo({ libraryAssetRefs: [] });
    service = new ContentAssetSelectionService(r as never, libraries as never);
    await service.select("acct", "b1", "c1", "a1", { expectedVersion: 1, libraryAssetIds: ["doc-1"] });
    const docVersion = r.detail.assets[0]!.versions.at(-1) as unknown as Record<string, unknown>;
    expect(docVersion.mediaSource).toBe("none");
    expect(docVersion.content).not.toContain("Sample imagery");
    // Template artwork id.
    r = repo({ libraryAssetRefs: [] });
    service = new ContentAssetSelectionService(r as never, libraries as never);
    await service.select("acct", "b1", "c1", "a1", { expectedVersion: 1, libraryAssetIds: ["template-abc"] });
    expect((r.detail.assets[0]!.versions.at(-1) as unknown as Record<string, unknown>).mediaSource)
      .toBe("stock");
    // Genuine new owner image.
    r = repo({ libraryAssetRefs: [] });
    service = new ContentAssetSelectionService(r as never, libraries as never);
    await service.select("acct", "b1", "c1", "a1", { expectedVersion: 1, libraryAssetIds: ["owner-photo"] });
    const version = r.detail.assets[0]!.versions.at(-1) as unknown as Record<string, unknown>;
    expect(version.mediaSource).toBe("owner");
    expect(version.content).not.toContain("Sample imagery");
  });
});
