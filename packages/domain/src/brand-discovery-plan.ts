import { ConcurrencyConflictError, DomainValidationError, ResourceNotFoundError } from "./index";
import type { BrandIntelligenceSnapshot } from "./brand-intelligence-snapshot";
import { SECTOR_INTELLIGENCE_PACKS } from "./sector-packs";

export const BRAND_DISCOVERY_PLAN_SCHEMA_VERSION = "1" as const;

export interface BrandDiscoveryTopic {
  id: string;
  name: string;
  priority: "High" | "Medium";
  audience: string;
  /** Missing on legacy customized topics; do not assume they can be changed. */
  audienceOrigin?: "brand" | "topic";
  entities: string[];
  sourceClasses: string[];
}

export type BrandDiscoveryPlanState = "initial" | "customized";

export interface BrandDiscoveryPlan {
  schemaVersion: typeof BRAND_DISCOVERY_PLAN_SCHEMA_VERSION;
  workspaceId: string;
  brandId: string;
  revision: number;
  planVersion: string;
  snapshotVersion: string;
  state: BrandDiscoveryPlanState;
  topics: BrandDiscoveryTopic[];
  excludedTopics: string[];
  updatedAt: string | null;
}

export interface BrandDiscoveryPlanRepository {
  getLatest(accountId: string, brandId: string): Promise<BrandDiscoveryPlan | undefined>;
  append(accountId: string, plan: BrandDiscoveryPlan): Promise<BrandDiscoveryPlan>;
}

export interface UpdateBrandDiscoveryTopicInput {
  expectedRevision: number;
  name?: string;
  audience?: string;
  entities?: string[];
  sourceClasses?: string[];
}

export class BrandDiscoveryPlanService {
  constructor(private readonly repository: BrandDiscoveryPlanRepository) {}

  async ensure(accountId: string, snapshot: BrandIntelligenceSnapshot): Promise<BrandDiscoveryPlan> {
    const current = await this.repository.getLatest(accountId, snapshot.brandId);
    if (!current) return this.repository.append(accountId, projectInitialBrandDiscoveryPlan(snapshot, 1));
    if (current.snapshotVersion === snapshot.snapshotVersion) return current;
    if (current.state === "customized") {
      const confirmedAudience = snapshot.fields.find(field => field.fieldKey === "audience.primary" && field.state === "confirmed");
      const audience = confirmedAudience ? discoveryAudienceText(confirmedAudience.value) : undefined;
      // Correction invalidates derived topics: after a sector/category
      // correction, topics from the old (contaminated) sector are
      // replaced with freshly projected ones; owner topics that still
      // fit the corrected sector are kept (Luzzu handmade topics).
      const sectorText = snapshotSectorText(snapshot);
      const kept = current.topics.filter(topic => !isContaminatedTopic(topic.name, sectorText));
      const audienceChanged = Boolean(audience) && kept.some(topic => topic.audienceOrigin === "brand" && topic.audience !== audience);
      if (kept.length === current.topics.length && !audienceChanged) return current;
      const fresh = projectInitialBrandDiscoveryPlan(snapshot, current.revision + 1);
      const keptNames = new Set(kept.map(topic => topic.name.toLowerCase()));
      const replacements = fresh.topics.filter(topic => !keptNames.has(topic.name.toLowerCase()));
      const topics = [...kept, ...replacements].slice(0, 6)
        .map(topic => audience && topic.audienceOrigin === "brand" ? { ...topic, audience } : topic);
      const revision = current.revision + 1;
      return this.repository.append(accountId, {
        ...current,
        revision,
        planVersion: planVersion(snapshot.snapshotVersion, revision),
        snapshotVersion: snapshot.snapshotVersion,
        topics: topics.length ? topics : fresh.topics,
        updatedAt: snapshot.updatedAt,
      });
    }
    return this.repository.append(accountId, projectInitialBrandDiscoveryPlan(snapshot, current.revision + 1));
  }

  async get(accountId: string, brandId: string): Promise<BrandDiscoveryPlan | undefined> {
    return this.repository.getLatest(accountId, brandId);
  }

  async updateTopic(accountId: string, brandId: string, topicId: string, input: UpdateBrandDiscoveryTopicInput): Promise<BrandDiscoveryPlan> {
    const current = await this.repository.getLatest(accountId, brandId);
    if (!current) throw new ResourceNotFoundError("Discovery Plan not found");
    const expectedRevision = positiveRevision(input.expectedRevision);
    if (current.revision !== expectedRevision) throw new ConcurrencyConflictError("Discovery Plan changed; refresh before editing this topic");
    const index = current.topics.findIndex((topic) => topic.id === topicId);
    if (index < 0) throw new ResourceNotFoundError("Discovery topic not found");

    const topic = current.topics[index]!;
    const next: BrandDiscoveryTopic = {
      ...topic,
      ...(input.name !== undefined ? { name: requiredText(input.name, "topic name", 180) } : {}),
      ...(input.audience !== undefined ? { audience: requiredText(input.audience, "target audience", 240), audienceOrigin: "topic" as const } : {}),
      ...(input.entities !== undefined ? { entities: normalizeEntities(input.entities) } : {}),
      ...(input.sourceClasses !== undefined ? { sourceClasses: normalizeSourceClasses(input.sourceClasses) } : {}),
    };
    const topics = current.topics.map((item, itemIndex) => itemIndex === index ? next : item);
    const revision = current.revision + 1;
    return this.repository.append(accountId, {
      ...current,
      revision,
      planVersion: planVersion(current.snapshotVersion, revision),
      state: "customized",
      topics,
      updatedAt: new Date().toISOString(),
    });
  }
}

const GENERIC_TOPIC = /^(?:what the brand offers|customer questions|useful advice|relevant updates|brand story|products or services|practical guidance|customer value|brand-relevant topics.*|topics and themes.*|services people book|products people buy|experiences people (?:join|book)|people nearby|visitors to the area|families|general|industry developments|audience needs)$/i;

/** Scraper chrome must never become a search topic/entity. */
export function isJunkSearchTopic(value: string): boolean {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length < 3) return true;
  if (/\(\s*0\s*\)/.test(text)) return true;
  if (/^(?:niet|geen)\b/i.test(text) || /\bNIET\s*$/.test(text)) return true;
  if (/(?:…|\.\.\.)\s*$/.test(text)) return true;
  if (/\b(?:and|or|the|of|to|with|for|en|met|van|voor|een|het|de)\s*$/i.test(text) && text.split(" ").length >= 2) return true;
  if (/^(?:home|contact(?: us)?|about(?: us)?|menu|search|cart|bag|basket|account|log ?in|sign ?in|sign ?up|reviews?|ratings?|cookie.*|newsletter|subscribe.*|privacy.*|terms.*|checkout|wishlist|new in|sale|shop(?: all| now)?)$/i.test(text)) return true;
  if (/[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/|www\.|^#{1,6}\s|\breviews?,\s*ratings?\b|\b(?:join (?:our|the) team|careers?|vacanc|hiring|cookie consent)\b/i.test(text)) return true;
  if (GENERIC_TOPIC.test(text)) return true;
  return false;
}

/**
 * Creates the first persistent-shape Discovery Plan from canonical Brand intelligence.
 * Hunter later consumes the exact planVersion + snapshotVersion pair. Onboarding never
 * invents run results to make Discovery Intelligence useful.
 */
export function projectInitialBrandDiscoveryPlan(snapshot: BrandIntelligenceSnapshot, revision = 1): BrandDiscoveryPlan {
  const field = (key: string) => snapshot.fields.find((item) => item.fieldKey === key && item.state !== "stale")?.value.trim() ?? "";
  const audience = discoveryAudienceText(field("audience.primary")) ?? "Audience not yet confirmed";
  const geographyRaw = field("identity.geography").split(/[;(]/)[0]!.trim();
  // Service area only (city, country) — never a full postal address entity.
  const geography = geographyRaw.length > 40
    ? geographyRaw.split(",").map((x) => x.trim()).filter((x) => /^[A-Z][a-z]+(?:\s[A-Z][a-z]+)?$/.test(x) || /^(?:UK|Malta|Gozo)$/.test(x)).slice(-2).join(", ")
    : geographyRaw.replace(/\s*—\s*online store$/i, "");
  const sector = (field("identity.sector") || field("identity.category")).split("—")[0]!.trim();
  const brandEntities = unique([
    snapshot.brandName.replace(/\s+Test(?:\s*\d+)?$/i, ""),
    ...splitList(field("identity.products-services")).slice(0, 3),
    ...splitList(field("content.terminology")).slice(0, 2),
    field("positioning.differentiation").match(/\b(?:handcrafted|handmade) in (?:the )?(?:UK|England|Malta)\b/i)?.[0] ?? "",
  ]).filter((entity) => entity && !isJunkSearchTopic(entity));
  const sectorText = `${field("identity.sector")} ${field("identity.category")} ${field("identity.subsector")}`;
  const topics = unique([
    ...splitList(field("content.preferred-topics")),
    ...splitList(field("content.core-topics")),
    ...splitList(field("content.pillars")),
    ...splitList(field("content.authority-areas")),
    ...splitList(field("content.related-topics")),
  ]).filter((topic) => !isJunkSearchTopic(topic) && !isContaminatedTopic(topic, sectorText)).slice(0, 6);

  // Anchored topics: confirmed sector-pack pillars first, then a
  // specific (non-generic) offer. Generic tap wording ("Services
  // people book", "People nearby") must never become a search topic:
  // it produced generic evidence and Hunter 0 in fresh proof.
  const packId = field("identity.sector-pack-id");
  const pack = (SECTOR_INTELLIGENCE_PACKS as Record<string, { topics: readonly string[] }>)[packId];
  const fallbackTopics = unique([
    ...(pack?.topics ?? []),
    ...splitList(field("identity.products-services")),
    sector,
  ]).filter((topic) => topic && !isJunkSearchTopic(topic) && !isContaminatedTopic(topic, sectorText)).slice(0, 4);
  const chosen = topics.length ? unique([...topics, ...fallbackTopics]).slice(0, 6) : fallbackTopics;
  const channelClasses = sourceClasses(splitList(field("content.channels")));

  return {
    schemaVersion: BRAND_DISCOVERY_PLAN_SCHEMA_VERSION,
    workspaceId: snapshot.workspaceId,
    brandId: snapshot.brandId,
    revision: positiveRevision(revision),
    planVersion: planVersion(snapshot.snapshotVersion, revision),
    snapshotVersion: snapshot.snapshotVersion,
    state: "initial",
    topics: chosen.map((name, index) => ({
      id: slug(name, index),
      name,
      priority: index < 3 ? "High" : "Medium",
      audience,
      audienceOrigin: "brand",
      entities: unique([name, ...brandEntities, geography && !isJunkSearchTopic(geography) ? `${name} ${geography}` : ""])
        .filter((entity) => entity && !/\(\s*0\s*\)/.test(entity)).slice(0, 6),
      sourceClasses: channelClasses,
    })),
    excludedTopics: unique([
      ...splitExcludedTopics(field("boundaries.excluded-topics")),
      ...splitExcludedTopics(field("boundaries.prohibited-subjects")),
      ...splitExcludedTopics(field("boundaries.claims-to-avoid")),
      ...splitExcludedTopics(field("boundaries.owner-directive")),
    ]).slice(0, 20),
    updatedAt: snapshot.updatedAt,
  };
}

/**
 * Cross-sector topic contamination guard. A topic whose terms belong to
 * a different sector cluster than the brand's sector/category is a
 * template leak (handmade/gifting topics on boat tours, facials on a
 * hotel), never a search topic. Unknown sector keeps topics: the owner
 * question, not deletion, resolves ambiguity.
 */
const TOPIC_CLUSTERS: ReadonlyArray<readonly [string, RegExp, RegExp]> = [
  // [cluster, sector/category evidence, topic terms]
  ["craft-fashion", /\b(?:fashion|retail|craft|handmade|jewellery|jewelry|clothing|boutique)\b/i,
    /\b(?:handmade|maker process|gifting|gift buyers?|collections?|styling|product care|choosing (?:handmade|pieces)|new collections?)\b/i],
  ["beauty", /\b(?:salon|spa|beauty|hair|barber|aesthetic)\b/i,
    /\b(?:facials?|hair (?:styling|colour|color)|manicures?|pedicures?|waxing|beauty treatments?)\b/i],
  ["education", /\b(?:education|school|college|university|language|tutoring|academy)\b/i,
    /\b(?:students?|learners?|courses?|lessons?|exam preparation|study tips?)\b/i],
  ["hotel", /\b(?:hotels?|accommodation|suites?|guest ?house|resort|hospitality)\b/i,
    /\b(?:hotel stays?|guest rooms?|check[- ]?in|book (?:your|a) stay|suite stays?)\b/i],
  ["boat", /\b(?:boat|cruises?|catamaran|ferries|sailing|tours?|experiences?)\b/i,
    /\b(?:boat (?:tours?|trips?)|cruises?|swim stops?|harbour trips?)\b/i],
];

export function isContaminatedTopic(topic: string, sectorText: string): boolean {
  const own = TOPIC_CLUSTERS.filter(([, sectorPattern]) => sectorPattern.test(sectorText));
  if (!own.length) return false;
  return TOPIC_CLUSTERS.some(([cluster, , topicPattern]) =>
    topicPattern.test(topic) && !own.some(([ownCluster]) => ownCluster === cluster));
}

function snapshotSectorText(snapshot: BrandIntelligenceSnapshot): string {
  const field = (key: string) => snapshot.fields.find((item) => item.fieldKey === key && item.state !== "stale")?.value ?? "";
  return `${field("identity.sector")} ${field("identity.category")} ${field("identity.subsector")}`;
}

export function discoveryAudienceText(value: string): string | undefined {
  const clean = value.trim();
  return clean && !/to be confirmed|not yet confirmed|could not be identified|customers seeking .+ products or services/i.test(clean)
    ? clean : undefined;
}

function planVersion(snapshotVersion: string, revision: number): string {
  return `${snapshotVersion}:discovery:${positiveRevision(revision)}`;
}

function positiveRevision(value: unknown): number {
  if (!Number.isInteger(value) || (value as number) < 1) throw new DomainValidationError("revision must be a positive integer");
  return value as number;
}

function requiredText(value: unknown, field: string, max: number): string {
  if (typeof value !== "string") throw new DomainValidationError(`${field} is required`);
  const normalized = value.trim();
  if (!normalized) throw new DomainValidationError(`${field} is required`);
  if (normalized.length > max) throw new DomainValidationError(`${field} is too long`);
  return normalized;
}

function normalizeEntities(values: unknown): string[] {
  if (!Array.isArray(values)) throw new DomainValidationError("entities must be a list");
  const normalized = unique(values.map((value) => requiredText(value, "entity", 180))).slice(0, 12);
  if (!normalized.length) throw new DomainValidationError("at least one search entity is required");
  return normalized;
}

function normalizeSourceClasses(values: unknown): string[] {
  if (!Array.isArray(values)) throw new DomainValidationError("sourceClasses must be a list");
  return unique(values.map((value) => requiredText(value, "source class", 120))).slice(0, 20);
}

function sourceClasses(channels: string[]): string[] {
  const values = new Set<string>(["Official sources", "Industry news"]);
  for (const channel of channels.map((value) => value.toLowerCase())) {
    if (channel.includes("linkedin")) values.add("LinkedIn");
    if (channel.includes("youtube")) values.add("YouTube");
    if (channel.includes("instagram")) values.add("Instagram");
    if (channel.includes("reddit")) values.add("Community discussions");
  }
  return [...values];
}

function splitExcludedTopics(value: string): string[] {
  return splitList(value).filter((item) => !/^(?:none|nothing|no\s+(?:explicit\s+)?(?:excluded\s+)?topics?|no\s+exclusions?|no\s+topics?\s+to\s+avoid)\.?$/i.test(item));
}

function splitList(value: string): string[] {
  return value
    .split(/[\n,;|·•]+/)
    .map((item) => item.replace(/^[-*\d.)\s]+/, "").replace(/^(?:collections?|categories|products?|services?)\s*:\s*/i, "").trim())
    .filter((item) => item.length >= 2 && item.length <= 180);
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values.map((item) => item.trim()).filter(Boolean)) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function slug(value: string, index: number): string {
  const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 72);
  return normalized || `topic-${index + 1}`;
}
