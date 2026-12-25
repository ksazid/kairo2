import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ConcurrencyConflictError, DomainValidationError, KairoService, ResourceNotFoundError, type KairoRepository } from "@kairo/domain";
import { ContentAssetSelectionService, type CampaignRepository } from "@kairo/domain/campaign-service";
import { mediaSourceFromPersistedRecord, resolveMediaSource, stockAttributionFromCaption } from "@kairo/domain/media-source";
import type { ContentAssetLibraryRepository } from "@kairo/domain/content-asset-library";
import type { IdentityVerifier } from "./auth";
import type { HomeMediaService } from "./home-media";
import { imagePrompt, ImageProviderFailure, type ImageGenerationPort } from "./image-generator";

export function registerContentImageGenerationRoutes(app: FastifyInstance, deps: {
  coreStore: KairoRepository;
  campaignStore: CampaignRepository;
  libraryStore: ContentAssetLibraryRepository;
  identityVerifier: IdentityVerifier;
  homeMedia?: HomeMediaService;
  imageGenerator?: ImageGenerationPort;
}) {
  const core = new KairoService(deps.coreStore);
  const selection = new ContentAssetSelectionService(deps.campaignStore, deps.libraryStore);
  app.post<{ Params: { brandId: string; campaignId: string; assetId: string }; Body: { expectedVersion: number } }>(
    "/api/v1/brands/:brandId/campaigns/:campaignId/assets/:assetId/generate-image",
    async (request, reply) => {
      const account = await authenticate(request, reply, core, deps.identityVerifier);
      if (!account) return;
      if (!deps.homeMedia || !deps.imageGenerator) {
        return reply.status(503).send({ type: "about:blank", title: "Image generation unavailable", status: 503, detail: "AI image generation needs provider credentials and private Brand media storage.", code: "image_generation_unavailable", correlationId: request.id });
      }
      const expectedVersion = request.body?.expectedVersion;
      if (!Number.isInteger(expectedVersion) || expectedVersion < 1) throw new DomainValidationError("expectedVersion must be a positive integer");
      const brand = await core.getBrand(account.id, request.params.brandId);
      const detail = await deps.campaignStore.getCampaign(account.id, brand.id, request.params.campaignId);
      if (!detail) throw new ResourceNotFoundError("Campaign not found");
      const entry = detail.assets.find((item) => item.asset.id === request.params.assetId);
      if (!entry) throw new ResourceNotFoundError("Content Asset not found");
      if (entry.asset.currentVersion !== expectedVersion) throw new ConcurrencyConflictError("Content Version is stale");
      if (entry.asset.format.toLowerCase() !== "image") throw new DomainValidationError("AI image generation is currently available for single-image Posts");
      if (!["instagram", "facebook"].includes(entry.asset.channel)) throw new DomainValidationError("AI image generation is available for Instagram and Facebook Posts");
      const parent = entry.versions.at(-1);
      if (!parent || parent.version !== expectedVersion) throw new ResourceNotFoundError("Content Version not found");
      /* Loop24 Slice D: explicit "Generate AI" may replace
         labelled stock only. Provenance is resolved server-side
         from the persisted refs/structured source/caption —
         owner/brand/AI/unknown production media is never
         overwritten by generation (unknown is never treated as
         stock or as "Your photo"). Generation runs first and
         the selection swap happens only after the generated
         image is saved, so a provider failure leaves the stock
         photo untouched. OLD PATH DISABLED: any production
         media blocked generation, so the stock prompt could
         not offer Generate AI without first stripping stock. */
      const parentRefs = parent.libraryAssetRefs ?? [];
      const mediaRefs = parentRefs.filter((item) => item.kind === "image" || item.kind === "video");
      const currentSource = resolveMediaSource({
        mediaSource: parent.mediaSource, mediaAttribution: parent.mediaAttribution,
        content: parent.content, refs: parentRefs,
      });
      /* Loop24 B/D integration: Slice B's stock default is
         a DISPLAY label for unknown provenance ("Sample
         imagery", never "Your photo") — it is not proof
         the media is replaceable stock. Overwrite needs
         positive stock evidence: every media ref from a
         stock source/provider, a stock attribution line
         in the caption, or structured stock with a
         persisted attribution. Unknown media (no source,
         no label) therefore refuses before the provider
         is called, exactly like owner/AI refs, whose
         presence blocks replacement even beside a stale
         stock caption. A bare structured "stock" claim
         with no attribution/label is not proof either. */
      const canonicalRefField = (value: string | undefined) =>
        (value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
      const STOCK_REF_FIELDS = new Set(["stock", "licensedstock",
        "sample", "unsplash", "pexels", "pixabay", "shutterstock",
        "getty", "gettyimages", "istock", "istockphoto",
        "dreamstime", "depositphotos", "adobestock", "envato",
        "alamy", "123rf", "bigstock", "canstock", "colourbox",
        "offset", "stocksy", "westend61"]);
      const hasOwnerOrAiRef = mediaRefs.some((item) => {
        const refClass = mediaSourceFromPersistedRecord(item);
        return refClass === "owner" || refClass === "ai";
      });
      const provenStockRefs = mediaRefs.length > 0
        && mediaRefs.every((item) =>
          STOCK_REF_FIELDS.has(canonicalRefField(item.source))
          || STOCK_REF_FIELDS.has(canonicalRefField(item.provider)));
      const labelledStock = Boolean(
        stockAttributionFromCaption(captionFrom(parent.content))
        || (parent.mediaSource === "stock"
          && parent.mediaAttribution?.trim()));
      const replacingStock = mediaRefs.length > 0
        && currentSource.mediaSource === "stock"
        && !hasOwnerOrAiRef
        && (provenStockRefs || labelledStock);
      if (mediaRefs.length > 0 && !replacingStock) throw new DomainValidationError("This Post already has production media. Remove or replace it before generating another image.");
      const brandKit = await core.listBrandBrain(account.id, brand.id);
      let generated;
      try {
        generated = await deps.imageGenerator.generate(imagePrompt({
          brand: brand.name,
          topic: entry.asset.topic,
          audience: entry.asset.audience,
          objective: detail.campaign.objective,
          caption: captionFrom(parent.content),
          brandKit,
        }));
      } catch (error) {
        const provider = error instanceof ImageProviderFailure ? error : undefined;
        // Never log provider payloads, transport errors or credential-bearing request headers.
        request.log.warn({ imageGenerationFailure: provider?.kind ?? "unclassified", providerStatus: provider?.providerStatus,
          imageProvider: provider?.provider }, "Image generation failed");
        return reply.status(502).send({ type: "about:blank", title: "Image generation failed", status: 502,
          detail: provider?.message ?? "Kairo could not generate the image. Try again.",
          code: provider ? `image_generation_${provider.kind.replace("-", "_")}` : "image_generation_failed", correlationId: request.id });
      }
      const media = await deps.homeMedia.saveGeneratedImage(account.id, detail.campaign.workspaceId, brand.id, {
        name: generatedName(entry.asset.topic, generated.mimeType), mimeType: generated.mimeType, bytes: generated.bytes,
      });
      /* Replacing stock drops only the image/video refs; any
         non-media attachments (e.g. documents) stay. The
         selection service recomputes provenance from the
         remaining refs, so the generated ref labels the new
         version "ai" ("AI image") and strips the stock line. */
      const keptIds = parentRefs
        .filter((reference) => reference.kind !== "image" && reference.kind !== "video")
        .map((reference) => reference.libraryAssetId);
      await selection.select(account.id, brand.id, request.params.campaignId, entry.asset.id, {
        expectedVersion, libraryAssetIds: [...keptIds, media.id],
      });
      return reply.status(201).send({ mediaAssetId: media.id, source: media.source, mimeType: media.mimeType, contentVersion: expectedVersion + 1, replacedStock: replacingStock });
    },
  );
}

function captionFrom(content: string) {
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    for (const key of ["caption", "copy", "text", "body", "description"]) if (typeof parsed[key] === "string") return (parsed[key] as string).slice(0, 900);
  } catch {}
  return content.slice(0, 900);
}

function generatedName(topic: string, mimeType: "image/jpeg" | "image/png") {
  const clean = topic.replace(/[\u0000-\u001f<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Social post";
  return `AI generated — ${clean}.${mimeType === "image/jpeg" ? "jpg" : "png"}`;
}

async function authenticate(request: FastifyRequest, reply: FastifyReply, service: KairoService, verifier: IdentityVerifier) {
  const identity = await verifier.verify(request.headers.authorization);
  if (!identity) {
    await reply.status(401).send({ type: "about:blank", title: "Unauthorized", status: 401, detail: "Authentication is required", code: "unauthorized", correlationId: request.id });
    return null;
  }
  return service.establishSession(identity);
}
