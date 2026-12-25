import { describe, expect, it } from "vitest";
import type {
  AccountDto,
  BrandBrainFieldDto,
  BrandDto,
  CreateWorkspaceWithBrandRequest,
  CreateWorkspaceWithBrandResponse,
  ExternalIdentity,
  KnowledgeSourceDto,
  PutBrandBrainFieldRequest,
  WorkspaceDto,
} from "@kairo/contracts";
import type {
  KairoRepository,
  PreparedKnowledgeSourceInput,
  RecordInferredBrandBrainFieldInput,
} from "./index";
import {
  BrandBrainBootstrapService,
  gateBootstrapProposals,
  withBootstrapTimeout,
  deepExtractionProposals,
  isSignaturePhrase,
  type BrandBrainProposalGenerator,
  type PublicBrandReferenceReader,
} from "./brand-brain-bootstrap";
import { evaluateBrandDnaReadiness } from "./brand-dna-readiness";

const NOW = "2026-08-15T18:23:00.000Z";

class FakeRepository implements KairoRepository {
  account: AccountDto = { id: "account-1" };
  brand: BrandDto = {
    id: "brand-1",
    workspaceId: "workspace-1",
    name: "The Duke 390",
    publicProfileUrl: "https://www.instagram.com/_dukeman390/",
  };
  fields: BrandBrainFieldDto[] = [];
  sources: KnowledgeSourceDto[] = [];
  activeExtracts: Array<{ sourceId: string; title?: string; sourceUrl?: string; excerpt: string; contentType?: string; updatedAt: string }> = [];

  resolveAccount(_identity: ExternalIdentity): Promise<AccountDto> { return Promise.resolve(this.account); }
  createWorkspaceWithBrand(_accountId: string, _input: CreateWorkspaceWithBrandRequest): Promise<CreateWorkspaceWithBrandResponse> { throw new Error("unused"); }
  listWorkspacesForAccount(): Promise<WorkspaceDto[]> { return Promise.resolve([]); }
  hasWorkspaceAccess(): Promise<boolean> { return Promise.resolve(true); }
  listBrandsForAccount(): Promise<BrandDto[]> { return Promise.resolve([this.brand]); }
  getBrandForAccount(): Promise<BrandDto | null> { return Promise.resolve(this.brand); }
  listBrandBrainFields(): Promise<BrandBrainFieldDto[]> { return Promise.resolve(this.fields.map((field) => ({ ...field, sourceIds: [...field.sourceIds] }))); }
  putConfirmedBrandBrainField(accountId: string, _brandId: string, fieldKey: string, input: PutBrandBrainFieldRequest): Promise<BrandBrainFieldDto> {
    const existing = this.fields.find((field) => field.fieldKey === fieldKey);
    const field: BrandBrainFieldDto = {
      id: existing?.id ?? `field-${this.fields.length + 1}`,
      workspaceId: this.brand.workspaceId,
      brandId: this.brand.id,
      section: input.section,
      fieldKey,
      value: input.value,
      state: "confirmed",
      sourceIds: [],
      version: (existing?.version ?? 0) + 1,
      updatedAt: NOW,
      confirmedByAccountId: accountId,
    };
    this.fields = [...this.fields.filter((item) => item.fieldKey !== fieldKey), field];
    return Promise.resolve(field);
  }
  recordInferredBrandBrainField(_accountId: string, _brandId: string, input: RecordInferredBrandBrainFieldInput): Promise<BrandBrainFieldDto> {
    const existing = this.fields.find((field) => field.fieldKey === input.fieldKey);
    if (existing?.state === "confirmed") return Promise.resolve(existing);
    const field: BrandBrainFieldDto = {
      id: existing?.id ?? `field-${this.fields.length + 1}`,
      workspaceId: this.brand.workspaceId,
      brandId: this.brand.id,
      section: input.section,
      fieldKey: input.fieldKey,
      value: input.value,
      state: "inferred",
      sourceIds: [...input.sourceIds],
      version: (existing?.version ?? 0) + 1,
      updatedAt: NOW,
    };
    this.fields = [...this.fields.filter((item) => item.fieldKey !== input.fieldKey), field];
    return Promise.resolve(field);
  }
  listKnowledgeSources(): Promise<KnowledgeSourceDto[]> { return Promise.resolve(this.sources.map((source) => ({ ...source }))); }
  listActiveKnowledgeExtractsForBrandBrain() { return Promise.resolve(this.activeExtracts); }
  createKnowledgeSource(_accountId: string, _brandId: string, input: PreparedKnowledgeSourceInput): Promise<KnowledgeSourceDto> {
    const source: KnowledgeSourceDto = {
      id: `source-${this.sources.length + 1}`,
      workspaceId: this.brand.workspaceId,
      brandId: this.brand.id,
      type: input.type,
      status: input.status,
      ...(input.title ? { title: input.title } : {}),
      ...(input.sourceUrl ? { sourceUrl: input.sourceUrl } : {}),
      ...(input.contentType ? { contentType: input.contentType } : {}),
      ...(input.sizeBytes ? { sizeBytes: input.sizeBytes } : {}),
      hasPrivateContent: Boolean(input.rawContent),
      createdAt: NOW,
      updatedAt: NOW,
    };
    this.sources.push(source);
    return Promise.resolve(source);
  }
  setKnowledgeSourceStatus(): Promise<KnowledgeSourceDto> { throw new Error("unused"); }
  removeKnowledgeSource(): Promise<KnowledgeSourceDto> { throw new Error("unused"); }
}

class FakeReferenceReader implements PublicBrandReferenceReader {
  calls: string[] = [];
  async read(url: string) {
    this.calls.push(url);
    return {
      url,
      title: "The Duke 390",
      summary: "Duke 390 riding, ownership and motorcycle content.",
      excerpt: "Duke 390 rides, ownership notes, modifications and rider questions.",
      retrievedAt: NOW,
    };
  }
}

class FakeGenerator implements BrandBrainProposalGenerator {
  calls = 0;
  async propose() {
    this.calls += 1;
    return [
      { section: "positioning" as const, fieldKey: "positioning.market-position", value: "Rider-first Duke 390 media focused on useful ownership and riding insight.", sourceIds: ["source-1"] },
      { section: "audience" as const, fieldKey: "audience.primary", value: "Duke 390 owners, prospective owners and performance-bike enthusiasts.", sourceIds: ["source-1"] },
      { section: "boundaries" as const, fieldKey: "boundaries.sensitive-subjects", value: "Safety-critical modifications and risky public-road riding require extra care.", sourceIds: ["source-1"] },
    ];
  }
}

describe("BrandBrainBootstrapService", () => {
  it.each([false, true])("uses homepage product context rather than the car in Linear's embedded demo (model=%s)", async (model) => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Linear", publicSourceUrl: "https://linear.app/" };
    const reader: PublicBrandReferenceReader = {
      read: async url => ({ url, retrievedAt: NOW,
        title: "Linear – The system for product development",
        excerpt: "The product development system for teams and agents. Purpose-built for planning and building products. A demo issue mentions vehicle_state and a spinner that makes the car appear to disappear." }),
    };
    const generator: BrandBrainProposalGenerator = {
      propose: async () => [
        { section: "identity", fieldKey: "identity.category", value: "Vehicles and mobility", sourceIds: ["source-1"] },
        { section: "audience", fieldKey: "audience.primary", value: "Drivers, riders and vehicle owners", sourceIds: ["source-1"] },
        { section: "content-strategy", fieldKey: "content.pillars", value: "Automotive driving and maintenance", sourceIds: ["source-1"] },
        { section: "content-strategy", fieldKey: "content.preferred-topics", value: "Fleet advice", sourceIds: ["source-1"] },
      ],
    };
    const service = new BrandBrainBootstrapService(repository, model ? generator : undefined, reader);
    await service.build("account-1", "brand-1", {});
    expect(repository.fields.find(field => field.fieldKey === "audience.primary")).toMatchObject({
      state: "inferred", sourceIds: [], value: "Product and engineering teams that plan projects, track work and ship software",
    });
    expect(repository.fields.find(field => field.fieldKey === "content.pillars")?.value).toContain("issue tracking");
    expect(repository.fields.find(field => field.fieldKey === "identity.category")?.value).toContain("Software");
    await repository.putConfirmedBrandBrainField("account-1", "brand-1", "audience.primary", {
      section: "audience", value: "Product operations leads at small teams",
    });
    await service.build("account-1", "brand-1", { publicReferenceUrl: "https://linear.app/changelog" });
    expect(repository.fields.find(field => field.fieldKey === "audience.primary")).toMatchObject({
      state: "confirmed", value: "Product operations leads at small teams",
    });
  });

  it.each([
    ["Harbour Stay", "Our hotel has guest rooms and dining. Airport drivers can drop guests at the door.", /guests|diners/i],
    ["Duke Guides", "Motorcycle ownership, maintenance, riding advice and weekend ride notes.", /drivers|riders|owners/i],
    ["Acme", "Welcome, contact us for details. Our theme includes an illustration of a car.", /to be confirmed/i],
  ])("labels %s only when the source provides reliable audience evidence", async (title, excerpt, expected) => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: title, publicSourceUrl: "https://example.com/" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async url => ({ url, title, excerpt, retrievedAt: NOW }) });
    await service.build("account-1", "brand-1", {});
    expect(repository.fields.find(field => field.fieldKey === "audience.primary")).toMatchObject({
      value: expect.stringMatching(expected), sourceIds: [],
    });
  });

  it("does not confuse database career text with car rental evidence", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "PostgreSQL", publicProfileUrl: "https://www.postgresql.org/" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({
      url, title: "PostgreSQL", excerpt: "PostgreSQL is an open source object-relational database system. Discover how it works and find career opportunities.", retrievedAt: NOW,
    }) });
    await service.build("account-1", "brand-1", {});
    expect(repository.fields.find((field) => field.fieldKey === "audience.primary")?.value).not.toMatch(/vehicle|rental|fleet/);
    expect(repository.fields.find((field) => field.fieldKey === "identity.products-services")?.value).not.toMatch(/vehicle|rental|fleet/i);
  });

  it("never labels a generic website without a title as a GitHub repository", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Python", publicSourceUrl: "https://www.python.org/" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({
      url, excerpt: "Python is a programming language for developers and software teams.", retrievedAt: NOW,
    }) });

    await service.build("account-1", "brand-1", {});
    expect(repository.fields.find((field) => field.fieldKey === "identity.description")?.value).toMatch(/^Public Brand website\./);
    expect(repository.fields.find((field) => field.fieldKey === "identity.description")?.value).not.toMatch(/GitHub repository/i);
    expect(repository.fields.find((field) => field.fieldKey === "identity.products-services")?.value).toMatch(/programming language/i);
    expect(repository.fields.find((field) => field.fieldKey === "audience.primary")?.value).toMatch(/software developers/i);
    expect(repository.fields.find((field) => field.fieldKey === "content.pillars")?.value).toMatch(/programming tutorials|documentation/i);
    expect(repository.fields.find((field) => field.fieldKey === "identity.category")?.value).toMatch(/software|developer tools/i);
    expect(repository.fields.find((field) => field.fieldKey === "content.preferred-topics")?.value).toMatch(/programming capabilities|ecosystem news/i);
    expect(repository.fields.find((field) => field.fieldKey === "content.preferred-topics")?.value).not.toMatch(/What the Brand offers/i);
    expect(evaluateBrandDnaReadiness(repository.fields).gaps).toEqual(["boundaries"]);
  });

  it("keeps generic website descriptions concise instead of persisting whole-page copy", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Notion", publicSourceUrl: "https://www.notion.so/" };
    const repeated = "The AI workspace that works for you. ".repeat(25);
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({
      url, title: "Notion", excerpt: `${repeated}Build custom agents, search across connected apps, and automate busywork.`, retrievedAt: NOW,
    }) });

    await service.build("account-1", "brand-1", {});
    const description = repository.fields.find((field) => field.fieldKey === "identity.description")?.value ?? "";
    expect(description).toBe("Notion. The AI workspace that works for you.");
    expect(description.length).toBeLessThan(120);
  });

  it.each([
    ["vehicle rental", "Malta Cars", "Car rental with online booking and a flexible vehicle fleet.", /car rental, online booking/i, /rental booking/i],
    ["automotive owner content", "The Duke 390", "Motorcycle rides, ownership notes and maintenance advice for riders.", /motorcycle/i, /ownership guidance/i],
    ["restaurant", "Harbour Kitchen", "A restaurant menu featuring local food and seasonal dining experiences.", /restaurant menu, dining/i, /menus, food, dining/i],
    ["editorial publisher", "Lovin Malta", "Lovin Malta | News, Music, Food, Sport, Shows and more in Malta & Gozo", /news, music, food, sport, shows/i, /local news, culture, entertainment/i],
  ])("derives useful, non-placeholder %s Brand DNA without cross-category claims", async (_kind, title, excerpt, offering, pillars) => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: title, publicSourceUrl: "https://example.com/" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({ url, title, excerpt, retrievedAt: NOW }) });

    await service.build("account-1", "brand-1", {});
    expect(repository.fields.find((field) => field.fieldKey === "identity.products-services")?.value).toMatch(offering);
    expect(repository.fields.find((field) => field.fieldKey === "content.pillars")?.value).toMatch(pillars);
    expect(evaluateBrandDnaReadiness(repository.fields).gaps).toEqual(_kind === "vehicle rental" ? ["boundaries", "sector"] : ["boundaries"]);
    if (_kind === "automotive owner content") {
      expect(repository.fields.find((field) => field.fieldKey === "identity.products-services")?.value).not.toMatch(/rental|fleet booking/i);
    }
    if (_kind === "editorial publisher") {
      expect(repository.fields.find((field) => field.fieldKey === "identity.category")?.value).toMatch(/news.*media publisher/i);
      expect(repository.fields.find((field) => field.fieldKey === "identity.category")?.value).not.toMatch(/restaurant|hospitality/i);
    }
  });

  it("populates distinct deep fields from a craft website, not title repetition (Mdina Glass)", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Mdina Glass Test", publicSourceUrl: "https://www.mdinaglass.com/" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({
      url,
      title: "Mdina Glass Malta | Blown Glass | Handmade Glassware",
      excerpt: "Mdina Glass Malta | Blown Glass | Handmade Glassware. Malta's original and leading producer of handmade glassware since 1968. Each piece is unique because blown glass varies by hand. Shop glass vases, glassware sets and candleholders online or in our Malta outlets. Vases from \u20ac25.50 and candleholders from \u20ac10.50. Gift buyers choose handmade glass for weddings and homes. Fragile glassware needs careful packing and care.",
      retrievedAt: NOW,
    }) });
    await service.build("account-1", "brand-1", {});
    const byKey = (key: string) => repository.fields.find((field) => field.fieldKey === key)?.value ?? "";
    expect(byKey("identity.category")).toMatch(/handmade craft/i);
    expect(byKey("identity.geography")).toContain("Malta");
    expect(byKey("identity.language")).toMatch(/English \(Malta\)/);
    expect(byKey("identity.offers")).toContain("25.50");
    expect(byKey("content.terminology")).toMatch(/blown glass/);
    expect(byKey("content.preferred-topics")).not.toMatch(/What the Brand offers/i);
    const values = repository.fields.map((field) => field.value.trim().toLowerCase());
    expect(new Set(values).size).toBe(values.length);
    expect(values.filter((v) => v.includes("mdina glass malta | blown glass"))).toHaveLength(0);
    for (const key of ["identity.products-services", "identity.offers", "content.terminology", "identity.geography", "identity.category"]) {
      expect(repository.fields.find((field) => field.fieldKey === key)?.sourceIds.length).toBeGreaterThan(0);
    }
  });

  it("keeps an outdoor apparel brand out of the publisher category when its source mentions news", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Patagonia", publicSourceUrl: "https://eu.patagonia.com/gb/en/home" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({
      url,
      title: "Patagonia UK | Outdoor Clothing & Gear",
      excerpt: "Shop outdoor clothing, jackets, fleece, packs and gear. Read news and stories from the field.",
      retrievedAt: NOW,
    }) });

    await service.build("account-1", "brand-1", {});

    expect(repository.fields.find((field) => field.fieldKey === "identity.category")?.value).toBe("Outdoor apparel and gear retailer");
    expect(repository.fields.find((field) => field.fieldKey === "identity.products-services")?.value).toMatch(/outdoor clothing, gear, jackets, fleece, packs/i);
    expect(repository.fields.find((field) => field.fieldKey === "audience.primary")?.value).toMatch(/outdoor enthusiasts/i);
    expect(repository.fields.find((field) => field.fieldKey === "positioning.value-proposition")?.value).toMatch(/offers clothing and gear/i);
  });

  it("keeps editorial publisher core context truthful when the model returns a conflicting category", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Lovin Malta", publicSourceUrl: "https://lovinmalta.com/" };
    const reader: PublicBrandReferenceReader = {
      read: async (url) => ({
        url,
        title: "Lovin Malta | News, Music, Food, Sport, Shows and more in Malta & Gozo",
        excerpt: "Lovin Malta | News, Music, Food, Sport, Shows and more in Malta & Gozo",
        retrievedAt: NOW,
      }),
    };
    const generator: BrandBrainProposalGenerator = {
      propose: async () => [
        { section: "identity", fieldKey: "identity.category", value: "Automotive, vehicles and mobility", sourceIds: ["source-1"] },
        { section: "audience", fieldKey: "audience.primary", value: "Drivers and vehicle owners", sourceIds: ["source-1"] },
        { section: "content-strategy", fieldKey: "content.pillars", value: "Vehicles and ownership guidance", sourceIds: ["source-1"] },
      ],
    };

    await new BrandBrainBootstrapService(repository, generator, reader).build("account-1", "brand-1", {});

    expect(repository.fields.find((field) => field.fieldKey === "identity.category")?.value).toBe("News, culture and lifestyle media publisher");
    expect(repository.fields.find((field) => field.fieldKey === "audience.primary")?.value).toMatch(/local news, culture, entertainment/i);
    expect(repository.fields.find((field) => field.fieldKey === "content.pillars")?.value).toMatch(/local news, culture, entertainment/i);
  });

  it("fails closed when a persisted Brand URL is malformed", async () => {
    const repository = new FakeRepository();
    repository.brand = { ...repository.brand, publicProfileUrl: "javascript:alert(1)" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async () => { throw new Error("unavailable"); } });

    await expect(service.build("account-1", "brand-1", { primaryObjective: "build-authority" })).resolves.toMatchObject({
      generatorStatus: "unavailable",
      proposedCount: 0,
    });
  });
  it.each([
    ["instagram", "https://www.instagram.com/malta_bikes/", "audience.primary", /to be confirmed|connected|readable/i],
    ["facebook", "https://www.facebook.com/malta.cars/", "audience.primary", /to be confirmed|connected|readable/i],
    ["substack", "https://example.substack.com/", "identity.category", /independent publishing|newsletter/i],
    ["website", "https://example.com/", "identity.category", /business|organization/i],
  ])("creates a truthful %s fallback when the public source is blocked", async (_kind, url, expectedKey, expectedValue) => {
    const repository = new FakeRepository();
    repository.brand = { ...repository.brand, publicProfileUrl: url };
    const service = new BrandBrainBootstrapService(
      repository,
      undefined,
      { read: async () => { throw new Error("blocked"); } },
    );
    const result = await service.build("account-1", "brand-1", { primaryObjective: "grow-audience" });
    expect(result.generatorStatus).toBe("generated");
    expect(repository.fields.find((field) => field.fieldKey === expectedKey)?.value).toMatch(expectedValue);
    expect(repository.fields.find((field) => field.fieldKey === expectedKey)?.sourceIds).toEqual([]);
    expect(repository.fields.some((field) => field.fieldKey === "identity.sector-pack-id")).toBe(false);
  });

  it("records owner objective/directive as confirmed and generated strategy as source-backed inferred context", async () => {
    const repository = new FakeRepository();
    const reader = new FakeReferenceReader();
    const generator = new FakeGenerator();
    const service = new BrandBrainBootstrapService(repository, generator, reader);

    const result = await service.build("account-1", "brand-1", {
      primaryObjective: "grow-audience",
      ownerBoundary: "Do not present dangerous street riding as something to imitate.",
    });

    expect(result.generatorStatus).toBe("generated");
    expect(result.proposedCount).toBe(4); // 3 model + deep language
    expect(reader.calls).toEqual(["https://www.instagram.com/_dukeman390/"]);

    const goal = repository.fields.find((field) => field.fieldKey === "goals.objectives");
    expect(goal).toMatchObject({ state: "confirmed", value: "Grow audience" });
    const directive = repository.fields.find((field) => field.fieldKey === "boundaries.owner-directive");
    expect(directive).toMatchObject({ state: "confirmed" });

    const audience = repository.fields.find((field) => field.fieldKey === "audience.primary");
    expect(audience?.state).toBe("inferred");
    expect(audience?.sourceIds).toEqual(["source-1"]);
  });

  it("generates provisional inferred suggestions from owner context when every public reference is unreadable", async () => {
    const repository = new FakeRepository();
    let generatorInput: Parameters<BrandBrainProposalGenerator["propose"]>[0] | undefined;
    const reader: PublicBrandReferenceReader = { read: async () => { throw new Error("provider blocked public page"); } };
    const generator: BrandBrainProposalGenerator = {
      propose: async (input) => {
        generatorInput = input;
        return [{
          section: "positioning",
          fieldKey: "positioning.market-position",
          value: "A provisional motorcycle content Brand oriented around the owner's audience-growth objective.",
          sourceIds: [],
        }];
      },
    };
    const service = new BrandBrainBootstrapService(repository, generator, reader);

    const result = await service.build("account-1", "brand-1", {
      primaryObjective: "grow-audience",
      ownerBoundary: "Never glorify dangerous public-road riding.",
    });

    expect(generatorInput?.references).toHaveLength(1);
    expect(generatorInput?.existingConfirmed).toMatchObject({
      "goals.objectives": "Grow audience",
      "boundaries.owner-directive": "Never glorify dangerous public-road riding.",
    });
    // + Places attempt receipt + Slice 3 enrichment residual marker
    expect(result).toMatchObject({ generatorStatus: "generated", proposedCount: 3, sourceIds: [] });
    expect(repository.fields.find((field) => field.fieldKey === "content.enrichment-residual"))
      .toMatchObject({ state: "inferred" });
    expect(repository.fields.find((field) => field.fieldKey === "positioning.market-position")).toMatchObject({
      state: "inferred",
      sourceIds: [],
    });
  });

  it("never replaces an existing confirmed field with an inferred proposal", async () => {
    const repository = new FakeRepository();
    repository.fields.push({
      id: "field-existing",
      workspaceId: "workspace-1",
      brandId: "brand-1",
      section: "audience",
      fieldKey: "audience.primary",
      value: "Confirmed owner audience",
      state: "confirmed",
      sourceIds: [],
      version: 2,
      updatedAt: NOW,
      confirmedByAccountId: "account-1",
    });
    const service = new BrandBrainBootstrapService(repository, new FakeGenerator(), new FakeReferenceReader());

    const result = await service.build("account-1", "brand-1", { primaryObjective: "build-authority" });

    expect(repository.fields.find((field) => field.fieldKey === "audience.primary")?.value).toBe("Confirmed owner audience");
    expect(result.skippedConfirmedCount).toBe(1);
  });

  it("records bounded visual direction in the existing content-strategy section with active provenance", async () => {
    const repository = new FakeRepository();
    const generator: BrandBrainProposalGenerator = {
      propose: async () => [{
        section: "content-strategy",
        fieldKey: "content.visual-direction",
        value: "High-contrast motorcycle photography with restrained orange accents.",
        sourceIds: ["source-1"],
      }],
    };
    const service = new BrandBrainBootstrapService(repository, generator, new FakeReferenceReader());

    await service.build("account-1", "brand-1", { primaryObjective: "grow-audience" });

    expect(repository.fields.find((field) => field.fieldKey === "content.visual-direction")).toMatchObject({
      section: "content-strategy",
      state: "inferred",
      sourceIds: ["source-1"],
    });
  });

  it("passes an imported Instagram Knowledge snapshot into source-backed proposal generation", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Imported Brand" };
    repository.activeExtracts = [{ sourceId: "instagram-source", title: "Instagram profile snapshot", excerpt: JSON.stringify({ biography: "Evidence-led studio", recentMedia: [{ mediaType: "CAROUSEL_ALBUM", caption: "Practical growth lessons" }] }), contentType: "application/vnd.kairo.instagram-profile+json", updatedAt: NOW }];
    let inspected = "";
    const generator: BrandBrainProposalGenerator = { propose: async (input) => {
      inspected = input.references[0]?.excerpt ?? "";
      return [{ section: "voice", fieldKey: "voice.tone", value: "Practical and evidence-led.", sourceIds: ["instagram-source"] }];
    } };
    const service = new BrandBrainBootstrapService(repository, generator, new FakeReferenceReader());

    const result = await service.build("account-1", "brand-1", { primaryObjective: "build-authority" });

    expect(inspected).toContain("CAROUSEL_ALBUM");
    expect(result.sourceIds).toContain("instagram-source");
    expect(repository.fields.find((field) => field.fieldKey === "voice.tone")?.sourceIds).toEqual(["instagram-source"]);
  });

  it("rejects visual direction without active inspected-source provenance", async () => {
    const repository = new FakeRepository();
    const generator: BrandBrainProposalGenerator = {
      propose: async () => [{
        section: "content-strategy",
        fieldKey: "content.color-direction",
        value: "Orange and charcoal.",
        sourceIds: [],
      }],
    };
    const service = new BrandBrainBootstrapService(repository, generator, new FakeReferenceReader());

    await expect(service.build("account-1", "brand-1", { primaryObjective: "grow-audience" })).rejects.toThrow(/active source provenance/i);
  });

  it("keeps confirmed visual direction protected during an imported rebuild", async () => {
    const repository = new FakeRepository();
    repository.fields.push({
      id: "field-visual",
      workspaceId: "workspace-1",
      brandId: "brand-1",
      section: "content-strategy",
      fieldKey: "content.visual-direction",
      value: "Owner-confirmed minimal studio imagery.",
      state: "confirmed",
      sourceIds: [],
      version: 1,
      updatedAt: NOW,
      confirmedByAccountId: "account-1",
    });
    const generator: BrandBrainProposalGenerator = {
      propose: async () => [{
        section: "content-strategy",
        fieldKey: "content.visual-direction",
        value: "Imported alternative direction.",
        sourceIds: ["source-1"],
      }],
    };
    const service = new BrandBrainBootstrapService(repository, generator, new FakeReferenceReader());

    const result = await service.build("account-1", "brand-1", { primaryObjective: "grow-audience" });

    expect(repository.fields.find((field) => field.fieldKey === "content.visual-direction")?.value).toBe("Owner-confirmed minimal studio imagery.");
    expect(result.skippedConfirmedCount).toBe(1);
  });

  it("rejects proposal provenance that does not belong to the inspected Brand references", async () => {
    const repository = new FakeRepository();
    const generator: BrandBrainProposalGenerator = {
      propose: async () => [{ section: "audience", fieldKey: "audience.primary", value: "Unsupported audience", sourceIds: ["foreign-source"] }],
    };
    const service = new BrandBrainBootstrapService(repository, generator, new FakeReferenceReader());

    await expect(service.build("account-1", "brand-1", { primaryObjective: "grow-audience" })).rejects.toThrow(/provenance/i);
  });

  it("can save owner intent without inventing inferred fields when no generator is configured", async () => {
    const repository = new FakeRepository();
    const service = new BrandBrainBootstrapService(repository, undefined, new FakeReferenceReader());

    const result = await service.build("account-1", "brand-1", { primaryObjective: "build-community" });

    expect(result.generatorStatus).toBe("generated");
    expect(result.proposedCount).toBeGreaterThan(0);
    expect(repository.fields.find((field) => field.fieldKey === "goals.objectives")?.state).toBe("confirmed");
  });

  it("uses an explicit setup reference when the Brand has no stored website/profile", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "New Brand" };
    const reader = new FakeReferenceReader();
    const service = new BrandBrainBootstrapService(repository, new FakeGenerator(), reader);

    await service.build("account-1", "brand-1", {
      primaryObjective: "generate-leads",
      publicReferenceUrl: "https://example.com/about",
    });

    expect(reader.calls).toEqual(["https://example.com/about"]);
    expect(repository.sources[0]?.sourceUrl).toBe("https://example.com/about");
  });

  it("tracks a successfully read public PDF as document evidence", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "New Brand", publicSourceUrl: "https://example.com/brand.pdf" };
    const reader: PublicBrandReferenceReader = {
      read: async (url) => ({
        url,
        title: "Brand guide",
        excerpt: "A text-based public Brand guide.",
        retrievedAt: NOW,
        contentType: "application/pdf",
        sizeBytes: 2048,
      }),
    };
    const generator: BrandBrainProposalGenerator = {
      propose: async () => [{ section: "voice", fieldKey: "voice.tone", value: "Clear and practical.", sourceIds: ["source-1"] }],
    };
    const service = new BrandBrainBootstrapService(repository, generator, reader);

    await service.build("account-1", "brand-1", { primaryObjective: "build-authority" });

    expect(repository.sources[0]).toMatchObject({ type: "document", contentType: "application/pdf", sizeBytes: 2048 });
  });

  it("wires Cambridge Satchel extraction into fashion Brand facts, filtering AST signature leaks", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Cambridge Satchel Test", publicSourceUrl: "https://www.cambridgesatchel.example/" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({
      url,
      title: "The Cambridge Satchel Company | Leather Satchels & Handbags",
      excerpt: [
        "Categories: Satchels, Handbags, Leather Bags.",
        "Products: The Mini Satchel; The Tote Bag.",
        "Location: Cambridge, England.",
        "Language: en-GB.",
        "Offer: The Mini Satchel — GBP 185.00 (source channel: website; observed 2026-12-12; https://www.cambridgesatchel.example/products/mini-satchel).",
        "Handmade leather satchels and handbags in full-grain leather, hand-stitched in England since 2008.",
        "Our workshop is based in Cambridge, England and every leather bag is made to last.",
        "Sign up for 10% off your first order by email.",
        '"type" "root" "children" "className" "Made in England"',
      ].join(" "),
      retrievedAt: NOW,
      extraction: {
        language: "en-GB",
        location: "Cambridge, England",
        categories: ["Satchels", "Handbags", "Leather Bags"],
        products: [
          { name: "The Mini Satchel", category: "Satchels", url: "https://www.cambridgesatchel.example/products/mini-satchel?utm_source=newsletter" },
          { name: "The Tote Bag", category: "Handbags" },
        ],
        offers: [{ name: "The Mini Satchel", amount: 185, currency: "GBP", channel: "website", observedAt: NOW, url: "https://www.cambridgesatchel.example/products/mini-satchel?utm_source=newsletter&fbclid=abc" }],
      },
    }) });
    await service.build("account-1", "brand-1", {});
    const byKey = (key: string) => repository.fields.find((field) => field.fieldKey === key);
    expect(byKey("identity.category")?.value).toMatch(/fashion \/ retail — satchels, handbags, leather bags/i);
    expect(byKey("identity.products-services")?.value).toContain("The Mini Satchel");
    // Umbrella category is not duplicated alongside Satchels + Handbags.
    expect(byKey("identity.products-services")?.value).not.toContain("Leather Bags");
    expect(byKey("identity.geography")?.value).toBe("Cambridge, England");
    expect(byKey("identity.language")?.value).toBe("English (UK)");
    expect(byKey("content.terminology")?.value).toMatch(/full-grain leather/);
    expect(byKey("identity.offers")?.value).toContain("GBP 185.00");
    expect(byKey("identity.offers")?.value).toContain("(website ·");
    expect(byKey("identity.offers")?.value).not.toContain("source channel");
    expect(byKey("identity.offers")?.value).toContain("2026-12-12");
    expect(byKey("identity.offers")?.value).toContain("10% off");
    expect(byKey("identity.offers")?.value).not.toMatch(/utm_|fbclid/);
    expect(byKey("voice.vocabulary")?.value).toBe("Made in England");
    expect(repository.fields.map((field) => field.value).join(" ")).not.toMatch(/\btype; root; children\b/);
    expect(byKey("identity.sector-pack-id")?.value).toBe("fashion-retail");
    for (const key of ["identity.category", "identity.products-services", "identity.offers", "content.terminology"]) {
      expect(byKey(key)?.sourceIds).toEqual(["source-1"]);
    }
  });

  it("wires Charles & Ron fashion prints, Malta location and EUR offers", async () => {
    const repository = new FakeRepository();
    repository.brand = { id: "brand-1", workspaceId: "workspace-1", name: "Charles & Ron Test", publicSourceUrl: "https://charlesandron.example/" };
    const service = new BrandBrainBootstrapService(repository, undefined, { read: async (url) => ({
      url,
      title: "Charles & Ron | Maltese Designer Fashion",
      excerpt: "Womenswear and dresses with Maltese tile prints and heritage prints, designed in Valletta, Malta. Resort wear collections for weddings and occasions in Malta. The Tile Print Dress is €240.00 in our Valletta store.",
      retrievedAt: NOW,
      extraction: {
        language: "en-MT",
        location: "Valletta, Malta",
        categories: ["Womenswear", "Dresses", "Resort Wear"],
        products: [{ name: "Tile Print Dress", category: "Dresses", url: "https://charlesandron.example/products/tile-print-dress?utm_campaign=launch" }],
        offers: [{ name: "Tile Print Dress", amount: 240, currency: "EUR", channel: "website", observedAt: NOW, url: "https://charlesandron.example/products/tile-print-dress?utm_campaign=launch" }],
      },
    }) });
    await service.build("account-1", "brand-1", {});
    const byKey = (key: string) => repository.fields.find((field) => field.fieldKey === key);
    expect(byKey("identity.category")?.value).toMatch(/fashion \/ retail/i);
    expect(byKey("identity.products-services")?.value).toContain("Tile Print Dress");
    expect(byKey("identity.geography")?.value).toBe("Valletta, Malta");
    expect(byKey("identity.language")?.value).toBe("English (Malta)");
    expect(byKey("content.terminology")?.value).toMatch(/maltese tile prints/);
    expect(byKey("identity.offers")?.value).toMatch(/EUR 240\.00 \(website · [0-9-]+\)/);
    expect(byKey("identity.sector-pack-id")?.value).toBe("fashion-retail");
  });

  it("keeps Mdina Glass offers channel/date/currency-specific and quote-derived", () => {
    const proposals = deepExtractionProposals([{
      url: "https://www.mdinaglass.example/collections/vases?utm_source=x",
      title: "Mdina Glass Malta | Blown Glass | Handmade Glassware",
      excerpt: "Categories: Vases, Lighting, Jewellery. Handmade blown glass vases and candleholders from Mdina, Malta since 1968. Vases from €25.50 and candleholders from €10.50.",
      retrievedAt: NOW,
      sourceId: "source-1",
      extraction: {
        language: "en",
        location: "Mdina, Malta",
        categories: ["Vases", "Lighting", "Jewellery"],
        products: [{ name: "Bubble Vase", category: "Vases" }],
        offers: [{ name: "Bubble Vase", amount: 45, currency: "EUR", channel: "website", observedAt: NOW, url: "https://www.mdinaglass.example/products/bubble-vase?gclid=abc" }],
      },
    }]);
    const byKey = (key: string) => proposals.find((proposal) => proposal.fieldKey === key);
    expect(byKey("identity.products-services")?.value).toContain("Bubble Vase");
    expect(byKey("identity.geography")?.value).toBe("Mdina, Malta");
    // One canonical provenance format (permanent regression); source URL
    // lives in evidence/sourceIds, parsers still accept the deep form.
    expect(byKey("identity.offers")?.value).toContain("Bubble Vase — EUR 45.00 (website · 2026-08-15)");
    expect(byKey("identity.offers")?.value).toContain("EUR 25.50");
    expect(byKey("identity.offers")?.value).toContain("EUR 10.50");
    expect(byKey("identity.offers")?.value).not.toMatch(/utm_|gclid/);
    expect(byKey("content.terminology")?.value).toMatch(/blown glass/);
    expect(proposals.filter((proposal) => !["goals.objectives","content.visual-direction"].includes(proposal.fieldKey)).every((proposal) => proposal.evidence === "quote-derived")).toBe(true);
  });

  it("rejects AST/code fragments as signature phrases", () => {
    for (const leak of ["type", "root", "children", "className", "__next_f", "div", "swiper-slide-active", "https://example.com"]) {
      expect(isSignaturePhrase(leak)).toBe(false);
    }
    expect(isSignaturePhrase("Made in England")).toBe(true);
    expect(isSignaturePhrase("No two pieces alike")).toBe(true);
  });
});

describe("bootstrap contamination gate + guard", () => {
  const proposal = (fieldKey: string, value: string) => ({
    section: (fieldKey.startsWith("audience") ? "audience" : fieldKey.startsWith("voice") ? "voice" : "identity") as never,
    fieldKey, value, sourceIds: ["s1"],
  });
  it("hotel identity drops dining audience/offer/tone, keeps hotel terms", () => {
    const out = gateBootstrapProposals([
      proposal("identity.sector", "Restaurants and dining"),
      proposal("audience.primary", "Local diners and foodies"),
      proposal("identity.products-services", "Seasonal menus and chef picks"),
      proposal("voice.tone", "Culinary, chef-led and appetising"),
      proposal("identity.offers", "Hotel stays and rooms"),
    ], "Hotel Juliani", ["https://hoteljuliani.com/"]);
    expect(out.map((p) => p.value)).toEqual(["Hotel stays and rooms"]);
  });
  it("restaurant identity drops stay/check-in/traveller suggestions", () => {
    const out = gateBootstrapProposals([
      proposal("identity.sector", "Hotels and accommodation"),
      proposal("audience.primary", "Hotel guests staying with us"),
      proposal("identity.products-services", "Rooms and suites, concierge"),
      proposal("identity.offers", "Restaurant dining and menus"),
    ], "Rubino Restaurant", ["https://rubinorestaurant.com/"]);
    expect(out.map((p) => p.value)).toEqual(["Restaurant dining and menus"]);
  });
  it("timeout rejects instead of hanging", async () => {
    await expect(withBootstrapTimeout(new Promise(() => {}), 10, "test")).rejects.toThrow(/timed out/);
  });
  it("concurrent duplicate bootstrap shares one run", async () => {
    const repo = new FakeRepository();
    repo.brand = { ...repo.brand, name: "Hotel Juliani", publicSourceUrl: "https://hoteljuliani.com/", publicProfileUrl: undefined };
    let reads = 0;
    const reader: PublicBrandReferenceReader = {
      read: async (url: string) => { reads += 1; await new Promise((r) => setTimeout(r, 30));
        return { url, title: "Hotel Juliani", excerpt: "Hotel Juliani rooms and suites in St Julian's, Malta. Book your stay.", retrievedAt: NOW }; },
    };
    const service = new BrandBrainBootstrapService(repo, undefined, reader);
    const [a, b] = await Promise.all([
      service.build("account-1", "brand-1", {}),
      service.build("account-1", "brand-1", {}),
    ]);
    expect(a).toBe(b);
    expect(reads).toBe(1);
  });
});
