import { automaticPublishingBlock } from "@kairo/contracts";
import type { PublishMediaItem } from "@kairo/domain/publishing";
import { INSTAGRAM_REEL_PENDING, type PublishingAdapter, type PublishingJob, type ProviderPublishResult } from "./publishing";
import { channelContentFits } from "./content-channel-adapters";
import { publishableCaption, publicCopyFindings } from "@kairo/domain/publishable-copy";

function publicCaption(job: PublishingJob): string { return publishableCaption(job.content); }
function blockedCopy(job: PublishingJob): boolean { return publicCopyFindings(job.channel, job.content).length > 0; }
type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface PublishingSecretResolver {
  resolve(credentialRef: string): Promise<string>;
}

export interface InstagramProcessingPolicy {
  maxChecks: number;
  intervalMs: number;
  sleep(ms: number): Promise<void>;
  carouselBudgetMs: number;
}

const defaultProcessing: InstagramProcessingPolicy = {
  maxChecks: 10,
  intervalMs: 2000,
  carouselBudgetMs: 25_000,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

const INSTAGRAM_RATE_LIMIT_RETRY_SECONDS = 60;
const INSTAGRAM_TRANSIENT_RETRY_SECONDS = 30;
const INSTAGRAM_PERMALINK_LOOKUP_TIMEOUT_MS = 1500;
const INSTAGRAM_RATE_LIMIT_CODES = new Set([4, 17, 613]);

export class LinkedInOrganizationAdapter implements PublishingAdapter {
  readonly channel = "linkedin" as const;

  constructor(
    private secrets: PublishingSecretResolver,
    private apiVersion: string,
    private fetchImpl: FetchLike = fetch,
  ) {}

  supports(job: PublishingJob) {
    return (
      job.contentType === "text" &&
      channelContentFits("linkedin", job.contentType, publicCaption(job)) && !blockedCopy(job) &&
      /^urn:li:organization:\d+$/.test(job.accountRef)
    );
  }

  async publish(job: PublishingJob): Promise<ProviderPublishResult> {
    if (blockedCopy(job)) return { status: "failed", failureCode: "caption-not-publishable", retryable: false };
    const token = await credential(this.secrets, job.credentialRef);
    if (!token) return { status: "failed", failureCode: "credential-unavailable", retryable: false };

    try {
      const response = await this.fetchImpl("https://api.linkedin.com/rest/posts", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          "linkedin-version": requiredVersion(this.apiVersion),
          "x-restli-protocol-version": "2.0.0",
        },
        body: JSON.stringify({
          author: job.accountRef,
          commentary: publicCaption(job),
          visibility: "PUBLIC",
          distribution: {
            feedDistribution: "MAIN_FEED",
            targetEntities: [],
            thirdPartyDistributionChannels: [],
          },
          lifecycleState: "PUBLISHED",
          isReshareDisabledByAuthor: false,
        }),
      });
      if (response.status === 201) {
        const id = response.headers.get("x-restli-id");
        return id ? { status: "published", externalPostId: id } : { status: "unknown" };
      }
      return failure(response);
    } catch {
      return { status: "unknown" };
    }
  }
}

export class InstagramProfessionalAdapter implements PublishingAdapter {
  readonly channel = "instagram" as const;
  private processing: InstagramProcessingPolicy;

  constructor(
    private secrets: PublishingSecretResolver,
    private graphVersion: string,
    private fetchImpl: FetchLike = fetch,
    processing?: Partial<InstagramProcessingPolicy>,
    private authMethod: "facebook-login" | "instagram-login" = "facebook-login",
  ) {
    this.processing = {
      ...defaultProcessing,
      ...processing,
      sleep: processing?.sleep ?? defaultProcessing.sleep,
    };
  }

  supports(job: PublishingJob) {
    if (automaticPublishingBlock("instagram", job.contentType) || (job.authMethod ?? "facebook-login") !== this.authMethod) return false;
    if (blockedCopy(job) || !channelContentFits("instagram", job.contentType, publicCaption(job)) || !/^\d+$/.test(job.accountRef)) return false;
    const items = media(job);
    if (job.contentType === "image") {
      return items.length === 1 && items[0]?.kind === "image" && safeMedia(items[0].url);
    }
    if (job.contentType === "reel") {
      return items.length === 1 && items[0]?.kind === "video" && safeMedia(items[0].url);
    }
    if (job.contentType === "carousel") {
      return items.length >= 2 && items.length <= 10 && items.every((item) => item.kind === "image" && safeMedia(item.url));
    }
    return false;
  }

  async publish(job: PublishingJob): Promise<ProviderPublishResult> {
    if (blockedCopy(job)) return { status: "failed", failureCode: "caption-not-publishable", retryable: false };
    const token = await credential(this.secrets, job.credentialRef);
    if (!token) return { status: "failed", failureCode: "credential-unavailable", retryable: false };
    const host = this.authMethod === "instagram-login" ? "graph.instagram.com" : "graph.facebook.com";
    const base = `https://${host}/${requiredGraph(this.graphVersion)}`;

    try {
      if (job.contentType === "image") return this.publishImage(base, token, job);
      if (job.contentType === "reel") return this.publishReel(base, token, job);
      if (job.contentType === "carousel") return this.publishCarousel(base, token, job);
      return { status: "manual-required", reason: `instagram ${job.contentType} publishing is unavailable` };
    } catch {
      return { status: "unknown" };
    }
  }

  private async publishImage(base: string, token: string, job: PublishingJob): Promise<ProviderPublishResult> {
    let container: string | undefined;
    try {
      const item = media(job)[0];
      const create = await this.post(base, token, job.accountRef, "media", { image_url: item?.url, caption: publicCaption(job) });
      if (!create.ok) return instagramFailure(create);
      container = (await create.json() as { id?: string }).id;
      if (!container) return { status: "unknown" };
      return this.publishContainer(base, token, job.accountRef, container);
    } catch {
      return { status: "unknown", ...(container ? { providerCorrelationId: container } : {}) };
    }
  }

  private async publishReel(base: string, token: string, job: PublishingJob): Promise<ProviderPublishResult> {
    let container = job.reelProcessingContainerId;
    let publishStarted = false;
    const signal = AbortSignal.timeout(25_000);
    const pending = (id: string, retryAfterSeconds = 60): ProviderPublishResult => ({
      status: "failed", failureCode: INSTAGRAM_REEL_PENDING, retryable: true,
      providerCorrelationId: id, retryAfterSeconds: Math.max(60, retryAfterSeconds),
    });
    try {
      if (!container) {
        const item = media(job)[0];
        const create = await this.post(base, token, job.accountRef, "media", {
          media_type: "REELS", video_url: item?.url, caption: publicCaption(job),
          share_to_feed: job.options?.instagram?.shareToFeed ?? false,
        }, signal);
        if (!create.ok) return instagramFailure(create);
        container = (await create.json() as { id?: string }).id;
        if (typeof container !== "string" || !container) return { status: "unknown" };
      }

      // Leave long waits to durable queue scheduling. A resumed command only
      // reads its original Meta container and never uploads another video.
      const checks = job.reelProcessingContainerId ? 1 : Math.min(this.processing.maxChecks, 3);
      for (let check = 0; check < checks; check += 1) {
        const status = await this.fetchImpl(
          `${base}/${encodeURIComponent(container)}?fields=${encodeURIComponent("status_code,status")}`,
          { headers: { authorization: `Bearer ${token}` }, signal },
        );
        if (!status.ok) {
          const outcome = await instagramFailure(status, container);
          return outcome.status === "failed" && outcome.retryable
            ? pending(container, outcome.retryAfterSeconds) : outcome;
        }
        const data = await status.json() as { status_code?: string };
        if (data.status_code === "FINISHED") {
          publishStarted = true;
          const outcome = await this.publishContainer(base, token, job.accountRef, container, signal);
          return (outcome.status === "failed" && outcome.retryable) || outcome.status === "unknown"
            ? { status: "unknown", failureCode: "instagram-reel-publish-unconfirmed", providerCorrelationId: container }
            : outcome;
        }
        if (data.status_code === "PUBLISHED")
          return { status: "unknown", failureCode: "instagram-reel-already-published-unconfirmed", providerCorrelationId: container };
        if (data.status_code === "ERROR" || data.status_code === "EXPIRED")
          return { status: "failed", failureCode: data.status_code === "ERROR" ? "provider-media-processing-error" : "instagram-reel-container-expired", retryable: false, providerCorrelationId: container };
        if (data.status_code !== "IN_PROGRESS")
          return { status: "unknown", failureCode: "instagram-reel-container-status-unconfirmed", providerCorrelationId: container };
        if (check < checks - 1) await this.processing.sleep(this.processing.intervalMs);
      }
      return pending(container);
    } catch {
      return container && !publishStarted
        ? pending(container)
        : { status: "unknown", ...(container ? { providerCorrelationId: container, failureCode: "instagram-reel-publish-unconfirmed" } : {}) };
    }
  }

  private async publishCarousel(base: string, token: string, job: PublishingJob): Promise<ProviderPublishResult> {
    let parent: string | undefined;
    let stage: CarouselStage = "child";
    const signal = AbortSignal.timeout(this.processing.carouselBudgetMs);
    try {
      const children: string[] = [];
      for (const item of media(job)) {
        const create = await this.post(base, token, job.accountRef, "media", {
          image_url: item.url,
          is_carousel_item: true,
        }, signal);
        if (!create.ok) return await instagramFailure(create, undefined, stage, true);
        const id = (await create.json() as { id?: string }).id;
        if (typeof id !== "string" || !id) return { status: "failed", failureCode: "instagram-carousel-child-no-id", retryable: false };
        children.push(id);
      }

      stage = "parent";
      const createParent = await this.post(base, token, job.accountRef, "media", {
        media_type: "CAROUSEL",
        children: children.join(","),
        caption: publicCaption(job),
      }, signal);
      if (!createParent.ok) return await instagramFailure(createParent, undefined, stage, true);
      parent = (await createParent.json() as { id?: string }).id;
      if (typeof parent !== "string" || !parent) return { status: "failed", failureCode: "instagram-carousel-parent-no-id", retryable: false };
      stage = "readiness";
      for (let check = 0; check < this.processing.maxChecks; check += 1) {
        const status = await this.fetchImpl(`${base}/${encodeURIComponent(parent)}?fields=status_code`, {
          headers: { authorization: `Bearer ${token}` }, signal,
        });
        if (!status.ok) return await instagramFailure(status, parent, stage, true);
        const data = await status.json() as { status_code?: string };
        if (data.status_code === "FINISHED") {
          stage = "publish";
          return await this.publishContainer(base, token, job.accountRef, parent, signal, true);
        }
        if (data.status_code === "PUBLISHED")
          return { status: "unknown", providerCorrelationId: parent, failureCode: "instagram-carousel-already-published-unconfirmed" };
        if (data.status_code === "ERROR" || data.status_code === "EXPIRED")
          return { status: "failed", failureCode: data.status_code === "ERROR" ? "instagram-carousel-processing-error" : "instagram-carousel-container-expired", retryable: false, providerCorrelationId: parent };
        if (data.status_code !== "IN_PROGRESS")
          return { status: "failed", failureCode: "instagram-carousel-readiness-unrecognized", retryable: false, providerCorrelationId: parent };
        if (check < this.processing.maxChecks - 1) await this.processing.sleep(this.processing.intervalMs);
      }
      return { status: "failed", failureCode: "instagram-carousel-processing-pending", retryable: true, providerCorrelationId: parent };
    } catch {
      const correlation = parent ? { providerCorrelationId: parent } : {};
      if (stage === "publish") return { status: "unknown", failureCode: "instagram-carousel-publish-unconfirmed", ...correlation };
      return { status: "failed", failureCode: `instagram-carousel-${stage}-unavailable`, retryable: true, ...correlation };
    }
  }

  private post(base: string, token: string, accountRef: string, path: string, body: unknown, signal?: AbortSignal) {
    return this.fetchImpl(`${base}/${accountRef}/${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  }

  private async publishContainer(
    base: string,
    token: string,
    accountRef: string,
    container: string,
    signal?: AbortSignal,
    carousel = false,
  ): Promise<ProviderPublishResult> {
    const publish = await this.post(base, token, accountRef, "media_publish", { creation_id: container }, signal);
    if (!publish.ok) return instagramFailure(publish, container, "publish", carousel);
    const id = (await publish.json() as { id?: string }).id;
    if(!id)return { status: "unknown", providerCorrelationId: container, ...(carousel ? { failureCode: "instagram-carousel-publish-unconfirmed" } : {}) };
    const publishedUrl = await this.lookupPermalink(base, token, id, signal);
    return { status: "published", externalPostId: id, providerCorrelationId: container, ...(publishedUrl ? { publishedUrl } : {}) };
  }

  private async lookupPermalink(base: string, token: string, id: string, signal?: AbortSignal): Promise<string | undefined> {
    const url = `${base}/${encodeURIComponent(id)}?fields=permalink`;
    // A provider media ID already confirms publication. Only this read may be retried.
    for (let attempt = 0; attempt < 2 && !signal?.aborted; attempt += 1) {
      const deadline = AbortSignal.timeout(INSTAGRAM_PERMALINK_LOOKUP_TIMEOUT_MS);
      try {
        const response = await this.fetchImpl(url, {
          method: "GET", headers: { authorization: `Bearer ${token}` },
          signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        });
        if (response.ok) {
          const data = await response.json() as { permalink?: unknown };
          return typeof data.permalink === "string" && data.permalink.startsWith("https://") ? data.permalink : undefined;
        }
        await response.body?.cancel().catch(() => undefined);
        if (response.headers.has("retry-after") || (response.status !== 408 && response.status < 500)) return undefined;
      } catch {
        // A transport failure can use the one remaining read within the caller's deadline.
      }
    }
    return undefined;
  }
}

export class FacebookPageAdapter implements PublishingAdapter {
  readonly channel = "facebook" as const;
  constructor(private secrets: PublishingSecretResolver, private graphVersion: string, private fetchImpl: FetchLike = fetch) {}
  supports(job: PublishingJob) {
    if (automaticPublishingBlock("facebook", job.contentType) || job.authMethod !== "facebook-login" || !/^\d+$/.test(job.accountRef) || blockedCopy(job) || !channelContentFits("facebook", job.contentType, publicCaption(job))) return false;
    if (job.contentType === "text") return true;
    const items = media(job);
    return job.contentType === "image" && items.length === 1 && items[0]?.kind === "image" && safeMedia(items[0].url);
  }
  async publish(job: PublishingJob): Promise<ProviderPublishResult> {
    if (blockedCopy(job)) return { status: "failed", failureCode: "caption-not-publishable", retryable: false };
    const token = await credential(this.secrets, job.credentialRef);
    if (!token) return { status: "failed", failureCode: "credential-unavailable", retryable: false };
    const base = `https://graph.facebook.com/${requiredGraph(this.graphVersion)}/${job.accountRef}`;
    try {
      const image = job.contentType === "image" ? media(job)[0] : undefined;
      const response = await this.fetchImpl(`${base}/${image ? "photos" : "feed"}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(image ? { url: image.url, caption: publicCaption(job), published: true } : { message: publicCaption(job) }) });
      if (!response.ok) { const outcome = await instagramFailure(response, undefined, "publish"); return outcome.status === "failed" && outcome.retryable ? { status: "unknown", failureCode: outcome.failureCode } : outcome; }
      const result = await response.json() as { id?: unknown; post_id?: unknown };
      const id = typeof result.post_id === "string" ? result.post_id : typeof result.id === "string" ? result.id : undefined;
      return id ? { status: "published", externalPostId: id } : { status: "unknown" };
    } catch { return { status: "unknown" }; }
  }
}

function media(job: PublishingJob): PublishMediaItem[] {
  if (Array.isArray(job.mediaItems) && job.mediaItems.length) return job.mediaItems;
  const kind = job.contentType === "image" || job.contentType === "carousel" ? "image" : "video";
  return (job.mediaUrls ?? []).map((url) => ({ kind, url }));
}

function failure(response: Response, correlation?: string): ProviderPublishResult {
  const retryable = response.status === 429 || response.status >= 500;
  const retry = Number(response.headers.get("retry-after"));
  return {
    status: "failed",
    failureCode: `provider-http-${response.status}`,
    retryable,
    ...(Number.isFinite(retry) && retry >= 0 ? { retryAfterSeconds: retry } : {}),
    ...(correlation ? { providerCorrelationId: correlation } : {}),
  };
}

type CarouselStage = "child" | "parent" | "readiness" | "publish";

async function instagramFailure(response: Response, correlation?: string, stage?: CarouselStage, carousel = false): Promise<ProviderPublishResult> {
  const providerError = await instagramProviderError(response);
  const rateLimited = response.status === 429 || (providerError?.code !== undefined && INSTAGRAM_RATE_LIMIT_CODES.has(providerError.code));
  const transient = rateLimited || response.status >= 500 || providerError?.is_transient === true;
  const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
  const codeSuffix = providerError?.code === undefined ? "" : `-meta-${providerError.code}${providerError.subcode === undefined ? "" : `-${providerError.subcode}`}`;
  // Keep Meta's numeric code/subcode for every format, not only carousels:
  // "provider-http-400" alone cannot tell a JPEG rejection from an expired
  // token. Only numbers are kept, never Meta's free-text message.
  const failureCode = stage && carousel ? `instagram-carousel-${stage}-http-${response.status}${codeSuffix}` : `provider-http-${response.status}${codeSuffix}`;
  // A transient or server-side failure at the final write cannot prove that
  // Instagram did not publish. Only retry before making the final write.
  if (stage === "publish" && transient)
    return { status: "unknown", failureCode, ...(correlation ? { providerCorrelationId: correlation } : {}) };
  const fallback = rateLimited
    ? INSTAGRAM_RATE_LIMIT_RETRY_SECONDS
    : transient
      ? INSTAGRAM_TRANSIENT_RETRY_SECONDS
      : undefined;

  return {
    status: "failed",
    failureCode,
    retryable: transient,
    ...(retryAfter !== undefined ? { retryAfterSeconds: retryAfter } : fallback !== undefined ? { retryAfterSeconds: fallback } : {}),
    ...(correlation ? { providerCorrelationId: correlation } : {}),
  };
}

async function instagramProviderError(response: Response): Promise<{ code?: number; subcode?: number; is_transient?: boolean } | null> {
  try {
    const body = await response.clone().json() as { error?: { code?: unknown; error_subcode?: unknown; is_transient?: unknown } };
    if (!body?.error || typeof body.error !== "object") return null;
    return {
      ...(safeProviderNumber(body.error.code) ? { code: body.error.code } : {}),
      ...(safeProviderNumber(body.error.error_subcode) ? { subcode: body.error.error_subcode } : {}),
      ...(typeof body.error.is_transient === "boolean" ? { is_transient: body.error.is_transient } : {}),
    };
  } catch {
    return null;
  }
}

function safeProviderNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 99_999_999;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value?.trim()) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function requiredVersion(value: string) {
  if (!/^\d{6}$/.test(value)) throw new Error("LinkedIn API version must use YYYYMM");
  return value;
}

function requiredGraph(value: string) {
  if (!/^v\d+\.\d+$/.test(value)) throw new Error("Instagram Graph version is invalid");
  return value;
}

function safeMedia(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && !url.username && !url.password && !isPrivate(host);
  } catch {
    return false;
  }
}

function isPrivate(host: string) {
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "[::1]" ||
    host === "0.0.0.0" ||
    host.startsWith("[fc") ||
    host.startsWith("[fd") ||
    host.startsWith("[fe8") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

async function credential(resolver: PublishingSecretResolver, ref: string) {
  try {
    const value = (await resolver.resolve(ref)).trim();
    return value || null;
  } catch {
    return null;
  }
}
