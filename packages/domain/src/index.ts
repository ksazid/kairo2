import { canonicalizeHttpUrl } from "./brand-brain-evidence-sanitizer";
import type {
  AccountDto,
  BrandBrainFieldDto,
  BrandBrainSection,
  BrandDto,
  CreateKnowledgeSourceRequest,
  CreateWorkspaceWithBrandRequest,
  CreateWorkspaceWithBrandResponse,
  ExternalIdentity,
  KnowledgeSourceDto,
  KnowledgeSourceStatus,
  KnowledgeSourceType,
  PutBrandBrainFieldRequest,
  WorkspaceDto,
} from "@kairo/contracts";
import { BRAND_SECTOR_FIELD_KEY, isCanonicalSectorPackId } from "./brand-sector";
import { projectBrainFields } from "./shadow-core";
import { typedFactFromField } from "./typed-fact";
import { evaluateAdmission } from "./admission-eval";
import {
  BRAND_WEBSITE_FIELD_KEY, confirmedWebsiteDomain, identityWebsiteField,
  RESIDUAL_SKIPPED_FIELD, skippedResidualSlots,
} from "./brand-brain-wiring";
export * from "./admission-eval";
/* Phase 1 server truth gateway (additive, flag-gated): wraps the
   existing admission eval / owner-tap confirmation below. Flag
   OFF = byte-identical old path (rollback). Server-only module:
   UI imports light subpaths, never this index. */
import {
  evidenceFirstConfigFromEnv, semanticEvidenceConfigFromEnv,
  semanticSectorFromPack,
} from "./semantic-evidence-config";
import {
  routeSemanticEvidence, semanticConfirmationDecision,
} from "./semantic-evidence";
/* ADR-001 central gateway (flag default OFF): evidence/relationship
   verifier is admission authority when ON; classifier untouched. */
import {
  evidenceFirstConfirmationDecision, evidenceFirstInferredBlock,
} from "./evidence-first";
import { genericConfirmationDecision } from "./confirmation-candidates";
import { dangerousText } from "./danger-classifier";
import {
  piiShapePresent, qualifierShape, scrubPiiShape,
} from "./shape-gate";
export {
  genericConfirmationDecision, issueConfirmationCandidates,
  splitRestrictedOffer,
} from "./confirmation-candidates";
export {
  cleanServiceNounPhrase, cleanServiceValue, piiShapePresent,
  qualifierShape, scrubPiiShape,
} from "./shape-gate";

export class DomainValidationError extends Error {
  readonly code = "validation_error";
}

export class ResourceNotFoundError extends Error {
  readonly code = "resource_not_found";
}

export class ConcurrencyConflictError extends Error {
  readonly code = "concurrency_conflict";
}

export interface RecordInferredBrandBrainFieldInput {
  section: BrandBrainSection;
  fieldKey: string;
  value: string;
  sourceIds: string[];
  evidenceQuote?: string;
  confidence?: "high" | "medium" | "low";
  expectedVersion?: number;
}

export interface PreparedKnowledgeSourceInput {
  type: KnowledgeSourceType;
  status: "active" | "quarantined";
  title?: string;
  sourceUrl?: string;
  rawContent?: string;
  contentType?: string;
  sizeBytes?: number;
  contentHash?: string;
}

export interface PrivateObjectStoragePort {
  deletePrivateObject(objectKey: string): Promise<void>;
}

export interface MalwareScannerPort {
  scanPrivateObject(objectKey: string): Promise<"clean" | "infected" | "failed">;
}

export interface KairoRepository {
  resolveAccount(identity: ExternalIdentity): Promise<AccountDto>;
  createWorkspaceWithBrand(
    accountId: string,
    input: CreateWorkspaceWithBrandRequest,
  ): Promise<CreateWorkspaceWithBrandResponse>;
  listWorkspacesForAccount(accountId: string): Promise<WorkspaceDto[]>;
  hasWorkspaceAccess(accountId: string, workspaceId: string): Promise<boolean>;
  listBrandsForAccount(accountId: string, workspaceId: string): Promise<BrandDto[]>;
  getBrandForAccount(accountId: string, brandId: string): Promise<BrandDto | null>;
  deleteBrand?(accountId: string, brandId: string, confirmation?: unknown): Promise<void>;
  archiveBrand?(accountId: string, brandId: string): Promise<BrandDto>;

  listBrandBrainFields(accountId: string, brandId: string): Promise<BrandBrainFieldDto[]>;
  putConfirmedBrandBrainField(
    accountId: string,
    brandId: string,
    fieldKey: string,
    input: PutBrandBrainFieldRequest,
  ): Promise<BrandBrainFieldDto>;
  recordInferredBrandBrainField(
    accountId: string,
    brandId: string,
    input: RecordInferredBrandBrainFieldInput,
  ): Promise<BrandBrainFieldDto>;

  listKnowledgeSources(accountId: string, brandId: string): Promise<KnowledgeSourceDto[]>;
  listActiveKnowledgeExtractsForBrandBrain?(
    accountId: string,
    brandId: string,
  ): Promise<Array<{ sourceId: string; title?: string; sourceUrl?: string; excerpt: string; contentType?: string; updatedAt: string }>>;
  createKnowledgeSource(
    accountId: string,
    brandId: string,
    input: PreparedKnowledgeSourceInput,
  ): Promise<KnowledgeSourceDto>;
  setKnowledgeSourceStatus(
    accountId: string,
    brandId: string,
    sourceId: string,
    status: "active" | "disabled",
  ): Promise<KnowledgeSourceDto>;
  removeKnowledgeSource(accountId: string, brandId: string, sourceId: string): Promise<KnowledgeSourceDto>;
}

const BRAIN_SECTIONS = new Set<BrandBrainSection>([
  "identity",
  "positioning",
  "audience",
  "voice",
  "content-strategy",
  "goals",
  "boundaries",
]);
const SOURCE_TYPES = new Set<KnowledgeSourceType>(["url", "website", "document", "note", "pasted", "research", "product"]);
const TEXT_SOURCE_TYPES = new Set<KnowledgeSourceType>(["note", "pasted", "research", "product"]);
const DOCUMENT_CONTENT_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const FIELD_KEY = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const SHA256 = /^[a-f0-9]{64}$/i;
const MAX_BRAIN_VALUE = 10_000;
const MAX_PRIVATE_TEXT = 100_000;
const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

function requiredText(value: unknown, field: string, maxLength = 10_000): string {
  if (typeof value !== "string") throw new DomainValidationError(`${field} is required`);
  const normalized = value.trim();
  if (!normalized) throw new DomainValidationError(`${field} is required`);
  if (normalized.length > maxLength) throw new DomainValidationError(`${field} is too long`);
  return normalized;
}

function optionalText(value: unknown, field: string, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new DomainValidationError(`${field} must be text`);
  const normalized = value.trim();
  if (!normalized) return undefined;
  if (normalized.length > maxLength) throw new DomainValidationError(`${field} is too long`);
  return normalized;
}

function optionalHttpUrl(value: unknown, field: string): string | undefined {
  const text = optionalText(value, field, 2_048);
  if (!text) return undefined;
  return normalizePublicHttpUrl(text, field);
}

function normalizePublicHttpUrl(value: string, field: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new DomainValidationError(`${field} must be a valid HTTP(S) URL`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new DomainValidationError(`${field} must be a valid HTTP(S) URL`);
  }
  if (url.username || url.password) throw new DomainValidationError(`${field} must not contain credentials`);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || isUnsafeIpLiteral(host)) {
    throw new DomainValidationError(`${field} must use a public host`);
  }
  return url.toString();
}

function isUnsafeIpLiteral(host: string): boolean {
  if (host.includes(":")) return true; // IPv6 literals stay fail-closed until the ingestion worker performs network-range checks.
  const parts = host.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return false;
  const octets = parts.map(Number);
  if (octets.some((octet) => octet < 0 || octet > 255)) return false;
  const [a = 0, b = 0] = octets;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

function normalizeFieldKey(value: unknown): string {
  const fieldKey = requiredText(value, "fieldKey", 80).toLowerCase();
  if (!FIELD_KEY.test(fieldKey)) throw new DomainValidationError("fieldKey contains unsupported characters");
  return fieldKey;
}

function normalizeSection(value: unknown): BrandBrainSection {
  if (typeof value !== "string" || !BRAIN_SECTIONS.has(value as BrandBrainSection)) {
    throw new DomainValidationError("section is not supported");
  }
  return value as BrandBrainSection;
}

function normalizeExpectedVersion(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value) || (value as number) < 1) throw new DomainValidationError("expectedVersion must be a positive integer");
  return value as number;
}

function normalizeSourceType(value: unknown): KnowledgeSourceType {
  if (typeof value !== "string" || !SOURCE_TYPES.has(value as KnowledgeSourceType)) {
    throw new DomainValidationError("source type is not supported");
  }
  return value as KnowledgeSourceType;
}

function prepareKnowledgeSource(input: CreateKnowledgeSourceRequest): PreparedKnowledgeSourceInput {
  const type = normalizeSourceType(input.type);
  const title = optionalText(input.title, "title", 200);

  if (type === "url" || type === "website") {
    const sourceUrl = canonicalizeHttpUrl(normalizePublicHttpUrl(requiredText(input.url, "url", 2_048), "url"))!;
    if (input.content !== undefined) throw new DomainValidationError("URL source content is fetched only by an approved ingestion worker");
    return { type, status: "active", ...(title ? { title } : {}), sourceUrl };
  }

  if (type === "document") {
    if (input.content !== undefined) throw new DomainValidationError("document bytes cannot be submitted through the metadata API");
    const contentType = requiredText(input.contentType, "contentType", 160).toLowerCase();
    if (!DOCUMENT_CONTENT_TYPES.has(contentType)) throw new DomainValidationError("document contentType is not supported");
    if (!Number.isInteger(input.sizeBytes) || (input.sizeBytes ?? 0) < 1 || (input.sizeBytes ?? 0) > MAX_DOCUMENT_BYTES) {
      throw new DomainValidationError("document sizeBytes must be between 1 byte and 25 MiB");
    }
    const contentHash = requiredText(input.contentHash, "contentHash", 64).toLowerCase();
    if (!SHA256.test(contentHash)) throw new DomainValidationError("contentHash must be a SHA-256 hex digest");
    return {
      type,
      status: "quarantined",
      ...(title ? { title } : {}),
      contentType,
      sizeBytes: input.sizeBytes as number,
      contentHash,
    };
  }

  if (TEXT_SOURCE_TYPES.has(type)) {
    const rawContent = requiredText(input.content, "content", MAX_PRIVATE_TEXT);
    if (input.url !== undefined) throw new DomainValidationError(`${type} sources do not accept a URL`);
    return { type, status: "active", ...(title ? { title } : {}), rawContent };
  }

  throw new DomainValidationError("source type is not supported");
}

export class KairoService {
  constructor(private readonly repository: KairoRepository) {}

  async establishSession(identity: ExternalIdentity): Promise<AccountDto> {
    const provider = requiredText(identity.provider, "identity provider", 500);
    const subject = requiredText(identity.subject, "identity subject", 500);
    return this.repository.resolveAccount({
      provider,
      subject,
      ...(identity.email?.trim() ? { email: identity.email.trim() } : {}),
      ...(identity.displayName?.trim() ? { displayName: identity.displayName.trim() } : {}),
    });
  }

  async createInitialWorkspace(
    accountId: string,
    input: CreateWorkspaceWithBrandRequest,
  ): Promise<CreateWorkspaceWithBrandResponse> {
    const workspaceName = requiredText(input.workspaceName, "workspaceName", 120);
    const brandName = requiredText(input.brandName, "brandName", 120);
    const publicSourceUrl = optionalHttpUrl(input.publicSourceUrl, "publicSourceUrl");
    const publicProfileUrl = optionalHttpUrl(input.publicProfileUrl, "publicProfileUrl");
    return this.repository.createWorkspaceWithBrand(accountId, {
      workspaceName,
      brandName,
      ...(publicSourceUrl ? { publicSourceUrl } : {}),
      ...(publicProfileUrl ? { publicProfileUrl } : {}),
    });
  }

  listWorkspaces(accountId: string): Promise<WorkspaceDto[]> {
    return this.repository.listWorkspacesForAccount(accountId);
  }

  async listBrands(accountId: string, workspaceId: string): Promise<BrandDto[]> {
    if (!(await this.repository.hasWorkspaceAccess(accountId, workspaceId))) throw new ResourceNotFoundError("Workspace not found");
    return this.repository.listBrandsForAccount(accountId, workspaceId);
  }

  async getBrand(accountId: string, brandId: string): Promise<BrandDto> {
    const brand = await this.repository.getBrandForAccount(accountId, brandId);
    if (!brand) throw new ResourceNotFoundError("Brand not found");
    return brand;
  }

  async archiveBrand(accountId: string, brandId: string, confirmation?: unknown): Promise<BrandDto> {
    const brand = await this.getBrand(accountId, brandId);
    if (confirmation !== brand.name) throw new DomainValidationError("Type the Brand name to confirm archiving");
    if (!this.repository.archiveBrand) throw new DomainValidationError("Brand archiving is not configured");
    return this.repository.archiveBrand(accountId, brandId);
  }

  async deleteBrand(accountId: string, brandId: string, confirmation?: unknown): Promise<void> {
    // Archived Brands are hidden from getBrand, so confirmation is checked
    // against the stored name inside the repository owner gate when needed.
    const brand = await this.repository.getBrandForAccount(accountId, brandId);
    if (brand && confirmation !== undefined && confirmation !== brand.name) throw new DomainValidationError("Type the Brand name to confirm deletion");
    if (!this.repository.deleteBrand) throw new DomainValidationError("Brand deletion is not configured");
    return this.repository.deleteBrand(accountId, brandId, confirmation);
  }

  async listBrandBrain(accountId: string, brandId: string): Promise<BrandBrainFieldDto[]> {
    await this.getBrand(accountId, brandId);
    // Shadow-core read projection: stored junk never reaches chips,
    // Hunter/writer, readiness or templates. Typed fact binding is
    // attached on read (slot/item/value/provenance/confirmedBy) so
    // attribution/match/town survive reload without a DB migration.
    return projectBrainFields(await this.repository.listBrandBrainFields(accountId, brandId))
      .map((field) => ({ ...field, typedFact: typedFactFromField(field) }));
  }

  async putBrandBrainField(
    accountId: string,
    brandId: string,
    fieldKeyInput: string,
    input: PutBrandBrainFieldRequest,
  ): Promise<BrandBrainFieldDto> {
    await this.getBrand(accountId, brandId);
    const fieldKey = normalizeFieldKey(fieldKeyInput);
    const section = normalizeSection(input.section);
    const value = requiredText(input.value, "value", MAX_BRAIN_VALUE);
    if (fieldKey === BRAND_SECTOR_FIELD_KEY && (section !== "identity" || !isCanonicalSectorPackId(value))) {
      throw new DomainValidationError("Choose a supported Brand sector");
    }
    const expectedVersion = input.expectedVersion === 0 ? 0 : normalizeExpectedVersion(input.expectedVersion);
    /* Identity website save (QA 8a72518 Slice B.2): the owner
       editing identity.website is a structured confirmed
       website write — normalize through the same writer
       contract bootstrap uses (single domain, no prose /
       multi-URL / credentials / shared CDN/social host), so
       the persisted row is exactly the host authority
       template-media reads for "Your photo". Free-text fields
       never certify a host; only this dedicated field does.
       OLD PATH DISABLED: identity.website saved verbatim via
       generic admission, prose/CDN values persisted as
       confirmed host authority. */
    if (fieldKey === BRAND_WEBSITE_FIELD_KEY) {
      const writerField = section === "identity"
        ? identityWebsiteField([], { websiteUrl: value, websiteConfirmed: true })
        : undefined;
      if (!writerField || !confirmedWebsiteDomain(value)) {
        throw new DomainValidationError(
          "Enter your single public website domain (for example https://yourbrand.mt). Social, shared CDN and free-text links cannot certify your photo host.");
      }
      /* Repair path (QA 4e9ec08): a confirmed-but-invalid
         stored website (shared platform/prose) is replaceable
         by the owner's valid save — a stale expectedVersion
         from the invalid row must not block repair forever.
         A valid stored website keeps concurrency protection. */
      const stored = await this.repository
        .listBrandBrainFields(accountId, brandId).catch(() => []);
      const storedWebsite = stored.find(
        (f) => f.fieldKey === BRAND_WEBSITE_FIELD_KEY && f.state === "confirmed");
      const replaceable = Boolean(storedWebsite
        && !confirmedWebsiteDomain(storedWebsite.value));
      return this.repository.putConfirmedBrandBrainField(accountId, brandId, fieldKey, {
        section, value: writerField.value,
        ...(expectedVersion !== undefined && !replaceable
          ? { expectedVersion } : {}),
      });
    }
    /* Residual-skip writes are monotonic union merges (fresh proof
       Thames/Vincent/TaMarija/Pillars/Prestige: contact skip returned
       after reload 4/5). The panel's fields snapshot never refreshes
       after a skip write, and rapid skip taps race: a stale snapshot
       value landing last overwrote the contact (ctaContact) skip.
       Server unions incoming slots with the stored set, so no
       ordering of skip writes can un-skip a slot. Both sides read
       through skippedResidualSlots, which unions every non-stale
       row and expands price/service pack aliases (fresh 5abb322:
       clinic "consultation" skip re-asked as another pack's price
       alias after reload), so the stored value is the canonical
       expanded union and the returned DTO carries it for the ack.
       OLD PATH DISABLED: incoming value replaced stored set verbatim;
       literal pack-specific slot names, first stored row only. */
    if (fieldKey === RESIDUAL_SKIPPED_FIELD) {
      const existing = await this.repository.listBrandBrainFields(accountId, brandId).catch(() => []);
      const slots = skippedResidualSlots(existing);
      for (const slot of skippedResidualSlots([{ fieldKey, value, state: "confirmed" }])) slots.add(slot);
      return this.repository.putConfirmedBrandBrainField(accountId, brandId, fieldKey, {
        section, value: [...slots].join(","),
        ...(expectedVersion !== undefined ? { expectedVersion } : {}),
      });
    }
    /* Pre-save admission eval (fresh f069237): junk never saves as
       Confirmed. Deterministic repairs save repaired; block
       downgrades to Suggested (inferred + receipt) or Unknown
       (rejected when no source can carry the suggestion);
       ask-owner is resolved by this owner tap itself.
       OLD PATH DISABLED 2026-12-22: owner tap confirmed any value,
       including nav/tagline/garble junk. Owner-state fields
       (residual skips, preview selection, palette, prohibited
       wording) are not facts and are exempt. */
    if ((semanticEvidenceConfigFromEnv(process.env).enabled
        || evidenceFirstConfigFromEnv(process.env).enabled)
      && !/^(?:content\.(?:residual-skipped|preview-media|color-direction)|boundaries\.|voice\.prohibited-wording)/.test(fieldKey)) {
      /* ADR-001: generic tap (value = stored Suggested) cannot
         confirm Rejected/Ask-restricted; owner correction (typed
         value differs) is a separate candidate. Sector comes from
         the persisted sector-pack field, never from the value. */
      const decision = evidenceFirstConfigFromEnv(process.env).enabled
        ? await (async () => {
            const fields = await this.repository
              .listBrandBrainFields(accountId, brandId).catch(() => []);
            const existing = fields.find((f) => f.fieldKey === fieldKey
              && f.state !== "confirmed" && f.state !== "stale");
            return evidenceFirstConfirmationDecision({
              fieldKey, value,
              sector: semanticSectorFromPack(fields.find(
                (f) => f.fieldKey === "identity.sector-pack-id")?.value),
              ...(existing ? { existingSuggestedValue: existing.value, revisionSeed: String(existing.version) } : {}),
              ...(input.confirmationCandidateId ? { confirmationCandidateId: input.confirmationCandidateId } : {}),
              ...(input.confirmationCandidateRevision ? { confirmationCandidateRevision: input.confirmationCandidateRevision } : {}),
              ...(input.confirmationChannel ? { confirmationChannel: input.confirmationChannel } : {}),
              ...(input.explicitApproval ? { explicitApproval: true } : {}),
              ...(input.provenance ? { provenance: input.provenance } : {}),
              ...(input.substantiation ? { substantiation: input.substantiation } : {}),
            });
          })()
        : semanticConfirmationDecision({ fieldKey, value });
      if (decision.action === "reject") {
        throw new DomainValidationError(
          `That value was blocked by the truth gateway (${decision.reason}) and was not saved.`);
      }
      if (decision.action === "downgrade") {
        const sources = await this.repository.listKnowledgeSources(accountId, brandId).catch(() => []);
        if (sources[0]?.id) {
          return this.repository.recordInferredBrandBrainField(accountId, brandId, {
            section, fieldKey, value,
            sourceIds: [sources[0].id],
            evidenceQuote: `${evidenceFirstConfigFromEnv(process.env).enabled ? "Evidence-first" : "Semantic evidence"}: ${decision.reason} · Suggested/residual — owner must confirm`.slice(0, 320),
            confidence: "low",
            ...(expectedVersion ? { expectedVersion } : {}),
          });
        }
        throw new DomainValidationError(
          `That value needs owner review (${decision.reason}), so it was not saved as confirmed.`);
      }
      if (decision.value !== value) {
        return this.repository.putConfirmedBrandBrainField(accountId, brandId, fieldKey, {
          section, value: decision.value,
          ...(expectedVersion !== undefined ? { expectedVersion } : {}),
        });
      }
    }
    /* Stored-danger closure (flag-independent): dangerous value
       or stored-derived dangerous text never confirms on any
       channel/flag, for any fact field. Owner-state/boundaries
       exempt. Evidence-first ON already applied the same
       classifier in evidenceFirstConfirmationDecision above. */
    if (!evidenceFirstConfigFromEnv(process.env).enabled
      && !/^(?:content\.(?:residual-skipped|preview-media|color-direction)|boundaries\.|voice\.prohibited-wording)/.test(fieldKey)) {
      const fields = await this.repository
        .listBrandBrainFields(accountId, brandId).catch(() => []);
      const existing = fields.find((f) => f.fieldKey === fieldKey
        && f.state !== "confirmed" && f.state !== "stale");
      const storedDangerous = existing && (dangerousText(existing.value)
        || qualifierShape(existing.value)
        || piiShapePresent(existing.value));
      const derived = storedDangerous && (() => {
        const norm = (v: string) => v.toLowerCase()
          .replace(/[^a-z0-9]+/g, " ").trim();
        const storedKey = norm(existing.value);
        const valueKey = norm(value);
        const storedTokens = new Set(storedKey.split(" ").filter(Boolean));
        const valueTokens = valueKey.split(" ").filter(Boolean);
        const overlap = valueTokens.length
          ? valueTokens.filter((t) => storedTokens.has(t)).length
            / valueTokens.length
          : 0;
        const channel = input.confirmationChannel ?? "legacy";
        return (valueKey.length > 0 && storedKey.includes(valueKey))
          || Boolean(input.confirmationCandidateId
            || input.confirmationCandidateRevision)
          || (["generic", "bulk", "residual", "legacy"].includes(channel)
            && overlap >= 0.5);
      })();
      const structuredIdentity = /^identity\.(?:name|contact|geography|sector-pack-id|sector|website|language|branch-options|address)$/
        .test(fieldKey);
      if (dangerousText(value) || derived
        || (!structuredIdentity && (qualifierShape(value)
          || (piiShapePresent(value)
            && !/^private (?:dining|room|hire|event|party|function)\b/i.test(value))))) {
        throw new DomainValidationError(
          "That value was blocked by the truth gateway (stored-future-or-mention-not-confirmable) and was not saved.");
      }
    }
    /* Confirmation-bypass closure (flag-independent safety, the
       one deliberate flag-OFF exception): combined service+price/
       claim text never confirms as a unit on any channel, forged/
       stale candidate IDs reject, price needs provenance, claim
       needs substantiation and is stored labelled. Clean exact
       stored taps and owner-authored clean/price edits keep the
       legacy flow. When evidence-first/semantic is ON the gateway
       above already applied the same split. */
    if (!(semanticEvidenceConfigFromEnv(process.env).enabled
        || evidenceFirstConfigFromEnv(process.env).enabled)
      && (fieldKey === "identity.offers"
        || fieldKey === "identity.products-services")) {
      const fields = await Promise.resolve()
        .then(() => this.repository.listBrandBrainFields(accountId, brandId))
        .catch(() => []);
      const existing = fields.find((f) => f.fieldKey === fieldKey
        && f.state !== "confirmed" && f.state !== "stale");
      const split = genericConfirmationDecision({
        fieldKey, value,
        channel: input.confirmationChannel ?? "legacy",
        ...(input.confirmationCandidateId ? { candidateId: input.confirmationCandidateId } : {}),
        ...(input.confirmationCandidateRevision ? { candidateRevision: input.confirmationCandidateRevision } : {}),
        ...(existing ? { storedSuggestedValue: existing.value, revisionSeed: String(existing.version) } : {}),
        ...(input.explicitApproval ? { explicitApproval: true } : {}),
        ...(input.provenance ? { provenance: input.provenance } : {}),
        ...(input.substantiation ? { substantiation: input.substantiation } : {}),
      });
      if (split.action === "reject") {
        throw new DomainValidationError(
          `That value was blocked by the truth gateway (${split.reason}) and was not saved.`);
      }
      if (split.action === "downgrade") {
        const sources = await this.repository.listKnowledgeSources(accountId, brandId).catch(() => []);
        if (sources[0]?.id) {
          return this.repository.recordInferredBrandBrainField(accountId, brandId, {
            section, fieldKey, value,
            sourceIds: [sources[0].id],
            evidenceQuote: `Confirmation split: ${split.reason} · Suggested/residual — owner must approve separately`.slice(0, 320),
            confidence: "low",
            ...(expectedVersion ? { expectedVersion } : {}),
          });
        }
        throw new DomainValidationError(
          `That value needs separate owner approval (${split.reason}), so it was not saved as confirmed.`);
      }
      if (split.value !== value) {
        return this.repository.putConfirmedBrandBrainField(accountId, brandId, fieldKey, {
          section, value: split.value,
          ...(expectedVersion !== undefined ? { expectedVersion } : {}),
        });
      }
    }
    const admissionExempt = /^(?:content\.(?:residual-skipped|preview-media|color-direction)|boundaries\.|voice\.prohibited-wording)/.test(fieldKey);
    if (!admissionExempt) {
      const admission = evaluateAdmission([{ fieldKey, value }], { brandId });
      const slot = admission.slots[0]!;
      if (slot.verdict === "block" || (slot.verdict === "repair" && !slot.repairedValue?.trim())) {
        const sources = await this.repository.listKnowledgeSources(accountId, brandId).catch(() => []);
        if (sources[0]?.id) {
          return this.repository.recordInferredBrandBrainField(accountId, brandId, {
            section, fieldKey, value,
            sourceIds: [sources[0].id],
            evidenceQuote: `${admission.receipt} · downgraded: junk never saved Confirmed`.slice(0, 320),
            confidence: "low",
            ...(expectedVersion ? { expectedVersion } : {}),
          });
        }
        throw new DomainValidationError(
          `That value looks like junk (${slot.reasons.join(", ") || "low admission score"}), so it was not saved as confirmed. Edit it or leave it unknown.`);
      }
      if (slot.verdict === "repair" && slot.repairedValue) {
        return this.repository.putConfirmedBrandBrainField(accountId, brandId, fieldKey, {
          section,
          value: slot.repairedValue,
          ...(expectedVersion !== undefined ? { expectedVersion } : {}),
        });
      }
    }
    return this.repository.putConfirmedBrandBrainField(accountId, brandId, fieldKey, {
      section,
      value,
      ...(expectedVersion !== undefined ? { expectedVersion } : {}),
    });
  }

  async recordInferredBrandBrainField(
    accountId: string,
    brandId: string,
    input: RecordInferredBrandBrainFieldInput,
  ): Promise<BrandBrainFieldDto> {
    await this.getBrand(accountId, brandId);
    const section = normalizeSection(input.section);
    const fieldKey = normalizeFieldKey(input.fieldKey);
    const value = requiredText(input.value, "value", MAX_BRAIN_VALUE);
    const expectedVersion = normalizeExpectedVersion(input.expectedVersion);
    const sourceIds = [...new Set(input.sourceIds.map((sourceId) => requiredText(sourceId, "sourceId", 200)))];
    // Owner-state fields (preview selection, residual skips) are
    // not facts and need no knowledge source: requiring one made
    // preview-media persistence silently skip on brands with no
    // source row, so reload re-searched and showed placeholder.
    // OLD PATH DISABLED: every inferred field required a source.
    const ownerState = /^content\.(?:preview-media|residual-skipped)$/.test(fieldKey);
    if (!sourceIds.length && !ownerState) throw new DomainValidationError("inferred Brand Brain fields require at least one source");
    if (!ownerState) {
      /* Inferred block = same shared danger classifier as the
         resolver, flag-independent: dangerous text never persists
         as a Suggested fact value (Ask residual field exempt in
         the classifier gate). */
      const fields = await this.repository
        .listBrandBrainFields(accountId, brandId).catch(() => []);
      const blocked = evidenceFirstInferredBlock({
        fieldKey, value,
        sector: semanticSectorFromPack(fields.find(
          (f) => f.fieldKey === "identity.sector-pack-id")?.value),
      });
      if (blocked) {
        throw new DomainValidationError(
          `That value was blocked by the truth gateway (${blocked}) and was not saved.`);
      }
    }
    if (!ownerState && !evidenceFirstConfigFromEnv(process.env).enabled
      && semanticEvidenceConfigFromEnv(process.env).enabled) {
      const route = routeSemanticEvidence({ text: value });
      if (route.disposition === "blocked" || route.disposition === "scrub"
        || route.routeClass === "governance") {
        throw new DomainValidationError(
          `That value was blocked by the truth gateway (${route.reason}) and was not saved.`);
      }
    }
    return this.repository.recordInferredBrandBrainField(accountId, brandId, {
      section,
      fieldKey,
      value,
      sourceIds,
      // Receipt (incl. admission eval) persists in evidence_quote.
      // OLD PATH DISABLED 2026-12-22: evidenceQuote dropped here.
      ...(input.evidenceQuote
        ? { evidenceQuote: scrubPiiShape(input.evidenceQuote).slice(0, 320) }
        : {}),
      ...(input.confidence ? { confidence: input.confidence } : {}),
      ...(expectedVersion ? { expectedVersion } : {}),
    });
  }

  async listKnowledgeSources(accountId: string, brandId: string): Promise<KnowledgeSourceDto[]> {
    await this.getBrand(accountId, brandId);
    return this.repository.listKnowledgeSources(accountId, brandId);
  }

  async createKnowledgeSource(
    accountId: string,
    brandId: string,
    input: CreateKnowledgeSourceRequest,
  ): Promise<KnowledgeSourceDto> {
    await this.getBrand(accountId, brandId);
    return this.repository.createKnowledgeSource(accountId, brandId, prepareKnowledgeSource(input));
  }

  async setKnowledgeSourceStatus(
    accountId: string,
    brandId: string,
    sourceIdInput: string,
    status: "active" | "disabled",
  ): Promise<KnowledgeSourceDto> {
    await this.getBrand(accountId, brandId);
    const sourceId = requiredText(sourceIdInput, "sourceId", 200);
    return this.repository.setKnowledgeSourceStatus(accountId, brandId, sourceId, status);
  }

  async removeKnowledgeSource(accountId: string, brandId: string, sourceIdInput: string): Promise<KnowledgeSourceDto> {
    await this.getBrand(accountId, brandId);
    const sourceId = requiredText(sourceIdInput, "sourceId", 200);
    return this.repository.removeKnowledgeSource(accountId, brandId, sourceId);
  }
}

export type {
  AccountDto,
  BrandBrainFieldDto,
  BrandBrainSection,
  BrandDto,
  CreateKnowledgeSourceRequest,
  CreateWorkspaceWithBrandRequest,
  CreateWorkspaceWithBrandResponse,
  ExternalIdentity,
  KnowledgeSourceDto,
  KnowledgeSourceStatus,
  KnowledgeSourceType,
  PutBrandBrainFieldRequest,
  WorkspaceDto,
};

export { evaluateBrandDnaReadiness, type BrandDnaReadinessOptions } from "./brand-dna-readiness";
export * from "./reel-render-job";
export * from "./competitor-analysis";
export * from "./sector-brand-brain";
export * from "./brand-brain-wiring";
export * from "./price-provenance";

export * from "./targeted-field-contract";
export * from "./typed-fact";
