import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { DomainValidationError, ResourceNotFoundError } from "@kairo/domain";
import {
  privateMediaObjectKey,
  S3PrivateUploadSigner,
  S3TemporaryObjectSigner,
} from "./private-object-storage";

export type HomeMediaKind = "image" | "video";
export type HomeMediaSource = "uploaded" | "generated" | "brand-asset";

export interface HomeMediaAssetView {
  id: string;
  name: string;
  kind: HomeMediaKind;
  source: HomeMediaSource;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationMs?: number;
  previewUrl: string;
  createdAt: string;
}

export interface BeginHomeMediaUploadInput {
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface HomeMediaReference {
  id: string;
  libraryId: string;
  name: string;
  kind: HomeMediaKind;
  /** uploaded/brand-asset = genuine owner media; generated =
   *  template artwork, never owner-labelled (QA B.1). */
  source: HomeMediaSource;
  mimeType: string;
  sizeBytes: number;
  indexedAt: string;
}

interface StoredMediaAsset {
  id: string;
  accountId: string;
  workspaceId: string;
  brandId: string;
  source: HomeMediaSource;
  objectKey: string;
  fileName: string;
  kind: HomeMediaKind;
  mimeType: string;
  sizeBytes: number;
  status: "uploading" | "processing" | "ready" | "failed";
  uploadExpiresAt?: string;
  libraryAssetId?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  createdAt: string;
  updatedAt: string;
  readyAt?: string;
}

export interface HomeMediaRepository {
  createUploading(value: StoredMediaAsset): Promise<void>;
  createGeneratedReady(value: StoredMediaAsset, readyAt: string): Promise<StoredMediaAsset>;
  getUploadingForCompletion(accountId: string, brandId: string, assetId: string): Promise<StoredMediaAsset | null>;
  markReady(asset: StoredMediaAsset, readyAt: string): Promise<StoredMediaAsset>;
  listReady(accountId: string, brandId: string, ids?: string[]): Promise<StoredMediaAsset[]>;
  requireAssets(accountId: string, brandId: string, ids: string[]): Promise<HomeMediaReference[]>;
}

const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_MIME = new Set(["video/mp4", "video/quicktime", "video/webm"]);
const IMAGE_MAX_BYTES = 25 * 1024 * 1024;
const VIDEO_MAX_BYTES = 512 * 1024 * 1024;
const SIGNED_URL_SECONDS = 600;
const MAX_CREATION_MEDIA = 12;

export class PgHomeMediaRepository implements HomeMediaRepository {
  constructor(private readonly pool: Pool) {}

  async createUploading(value: StoredMediaAsset) {
    await this.pool.query(
      `insert into media_assets(
        id,account_id,workspace_id,brand_id,source,object_key,original_filename,kind,mime_type,size_bytes,status,upload_expires_at,created_at,updated_at
      ) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'uploading',$11,$12,$12)`,
      [
        value.id,
        value.accountId,
        value.workspaceId,
        value.brandId,
        value.source,
        value.objectKey,
        value.fileName,
        value.kind,
        value.mimeType,
        value.sizeBytes,
        value.uploadExpiresAt ?? null,
        value.createdAt,
      ],
    );
  }

  async createGeneratedReady(value: StoredMediaAsset, readyAt: string) {
    if (value.source !== "generated" || value.status !== "ready") throw new DomainValidationError("Generated media must be ready and Brand scoped");
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const membership = await client.query(
        `select 1 from workspace_memberships where workspace_id=$1 and account_id=$2 and active=true`,
        [value.workspaceId, value.accountId],
      );
      if (!membership.rowCount) throw new ResourceNotFoundError("Brand not found");
      const libraryId = await ensureKairoMediaLibrary(client, value.workspaceId, value.brandId, readyAt);
      // media_assets.library_asset_id is an immediate foreign key; index the
      // parent first. Both writes still commit or roll back together.
      await client.query(
        `insert into content_library_assets(
          id,workspace_id,brand_id,library_id,external_id,name,kind,mime_type,size_bytes,modified_at,provider_ref,preview_ref,indexed_at
        ) values($1,$2,$3,$4,$1,$5,'image',$6,$7,$8,null,null,$8)`,
        [value.id,value.workspaceId,value.brandId,libraryId,value.fileName,value.mimeType,value.sizeBytes,readyAt],
      );
      await client.query(
        `insert into media_assets(
          id,account_id,workspace_id,brand_id,source,object_key,original_filename,kind,mime_type,size_bytes,status,ready_at,library_asset_id,created_at,updated_at
        ) values($1,$2,$3,$4,'generated',$5,$6,'image',$7,$8,'ready',$9,$1,$9,$9)`,
        [value.id,value.accountId,value.workspaceId,value.brandId,value.objectKey,value.fileName,value.mimeType,value.sizeBytes,readyAt],
      );
      await client.query("commit");
      return { ...value, readyAt, libraryAssetId: value.id };
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally { client.release(); }
  }

  async getUploadingForCompletion(accountId: string, brandId: string, assetId: string) {
    const result = await this.pool.query(
      `select a.*
         from media_assets a
         join workspace_memberships m on m.workspace_id=a.workspace_id and m.account_id=$1 and m.active=true
        where a.id=$2 and a.brand_id=$3 and a.account_id=$1 and a.status='uploading'`,
      [accountId, assetId, brandId],
    );
    return result.rows[0] ? mapAsset(result.rows[0]) : null;
  }

  async markReady(asset: StoredMediaAsset, readyAt: string) {
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      const libraryId = await ensureKairoMediaLibrary(client, asset.workspaceId, asset.brandId, readyAt);
      await client.query(
        `insert into content_library_assets(
          id,workspace_id,brand_id,library_id,external_id,name,kind,mime_type,size_bytes,modified_at,provider_ref,preview_ref,indexed_at
        ) values($1,$2,$3,$4,$1,$5,$6,$7,$8,$9,null,null,$9)
        on conflict(id) do update set
          name=excluded.name,
          kind=excluded.kind,
          mime_type=excluded.mime_type,
          size_bytes=excluded.size_bytes,
          modified_at=excluded.modified_at,
          provider_ref=null,
          preview_ref=null,
          indexed_at=excluded.indexed_at`,
        [asset.id, asset.workspaceId, asset.brandId, libraryId, asset.fileName, asset.kind, asset.mimeType, asset.sizeBytes, readyAt],
      );
      const updated = await client.query(
        `update media_assets
            set status='ready', ready_at=$4, updated_at=$4, upload_expires_at=null, library_asset_id=$1
          where id=$1 and workspace_id=$2 and brand_id=$3 and status='uploading'
          returning *`,
        [asset.id, asset.workspaceId, asset.brandId, readyAt],
      );
      if (!updated.rows[0]) throw new Error("Media upload completion changed concurrently");
      await client.query("commit");
      return mapAsset(updated.rows[0]);
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  async listReady(accountId: string, brandId: string, ids?: string[]) {
    const result = await this.pool.query(
      `select a.*
         from media_assets a
         join workspace_memberships m on m.workspace_id=a.workspace_id and m.account_id=$1 and m.active=true
        where a.brand_id=$2 and a.status='ready' and ($3::text[] is null or a.id=any($3::text[]))
        order by a.ready_at desc nulls last,a.created_at desc`,
      [accountId, brandId, ids ?? null],
    );
    return result.rows.map(mapAsset);
  }

  async requireAssets(accountId: string, brandId: string, ids: string[]): Promise<HomeMediaReference[]> {
    const normalized = normalizeIds(ids);
    if (!normalized.length) return [];
    const result = await this.pool.query(
      `select a.*, l.library_id
         from media_assets a
         join workspace_memberships m on m.workspace_id=a.workspace_id and m.account_id=$1 and m.active=true
         left join content_library_assets l on l.id=a.library_asset_id and l.brand_id=a.brand_id
        where a.brand_id=$2 and a.status='ready' and a.id=any($3::text[])`,
      [accountId, brandId, normalized],
    );
    const byId = new Map(result.rows.map((row) => [String(row.id), row]));
    if (byId.size !== normalized.length) throw new ResourceNotFoundError("One or more media assets are unavailable for this Brand");
    return normalized.map((id) => {
      const row = byId.get(id)!;
      const item = mapAsset(row);
      const libraryId = typeof row.library_id === "string" ? row.library_id : "";
      if (!libraryId) throw new ResourceNotFoundError("Media library metadata is unavailable");
      return {
        id: item.id,
        libraryId,
        name: item.fileName,
        kind: item.kind,
        source: item.source,
        mimeType: item.mimeType,
        sizeBytes: item.sizeBytes,
        indexedAt: item.readyAt ?? item.updatedAt,
      };
    });
  }
}

export class HomeMediaService {
  constructor(
    private readonly repository: HomeMediaRepository,
    private readonly uploadSigner: S3PrivateUploadSigner,
    private readonly deliverySigner: S3TemporaryObjectSigner,
    private readonly storageProvider: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async begin(accountId: string, workspaceId: string, brandId: string, raw: BeginHomeMediaUploadInput) {
    const input = validateUpload(raw);
    const id = randomUUID();
    const createdAt = this.now();
    const expiresAt = new Date(createdAt.getTime() + SIGNED_URL_SECONDS * 1000);
    const objectKey = privateMediaObjectKey(workspaceId, brandId, id);
    const value: StoredMediaAsset = {
      id,
      accountId,
      workspaceId,
      brandId,
      source: "uploaded",
      objectKey,
      fileName: input.name,
      kind: input.kind,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      status: "uploading",
      uploadExpiresAt: expiresAt.toISOString(),
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
    };
    await this.repository.createUploading(value);
    const uploadUrl = await this.uploadSigner.signPut({
      objectKey,
      contentType: input.mimeType,
      expiresInSeconds: SIGNED_URL_SECONDS,
    });
    return {
      mediaAssetId: id,
      uploadUrl,
      expiresInSeconds: SIGNED_URL_SECONDS,
      headers: { "content-type": input.mimeType },
    };
  }

  async complete(accountId: string, brandId: string, assetId: string) {
    const id = identifier(assetId, "mediaAssetId");
    const pending = await this.repository.getUploadingForCompletion(accountId, brandId, id);
    if (!pending) throw new ResourceNotFoundError("Media upload was not found");
    const now = this.now();
    if (!pending.uploadExpiresAt || new Date(pending.uploadExpiresAt).getTime() < now.getTime()) {
      throw new DomainValidationError("Media upload has expired. Upload the file again.");
    }
    await this.verifyObject(pending);
    const completed = await this.repository.markReady(pending, now.toISOString());
    return this.toView(completed);
  }

  async list(accountId: string, brandId: string): Promise<HomeMediaAssetView[]> {
    const items = await this.repository.listReady(accountId, brandId);
    return Promise.all(items.map((item) => this.toView(item)));
  }

  requireAssets(accountId: string, brandId: string, ids: string[]) {
    return this.repository.requireAssets(accountId, brandId, ids);
  }

  async requireCarouselPhoto(accountId: string, brandId: string, assetId: string) {
    const id = identifier(assetId, "mediaAssetId");
    const [photo] = await this.repository.requireAssets(accountId, brandId, [id]);
    if (photo?.id !== id || photo.kind !== "image" || !IMAGE_MIME.has(photo.mimeType)) {
      throw new DomainValidationError("Choose a JPEG, PNG or WebP photo from this Brand's media library.");
    }
  }

  /** Recovery only for the exact generated first-week artwork identity.
   * If metadata exists but object bytes cannot be verified, fail closed;
   * never silently replace a previously rendered artifact.
   */
  async readReadyFirstWeekArtwork(accountId:string,brandId:string,workspaceId:string,id:string):Promise<boolean>{
    const [item]=await this.repository.listReady(accountId,brandId,[id]);
    if(!item)return false;
    if(item.id!==id||item.workspaceId!==workspaceId||item.brandId!==brandId||item.source!=="generated"||item.kind!=="image"||item.mimeType!=="image/jpeg"||item.objectKey!==privateMediaObjectKey(workspaceId,brandId,id))
      throw new DomainValidationError("Saved first-week artwork does not match this preview");
    const result=await this.readCarouselPhoto(accountId,brandId,id,workspaceId);
    if(result.mimeType!=="image/jpeg"||result.bytes[0]!==0xff||result.bytes[1]!==0xd8)throw new DomainValidationError("Saved first-week artwork is not a JPEG");
    return true;
  }
  async readCarouselPhoto(accountId: string, brandId: string, assetId: string, workspaceId: string) {
    const id = identifier(assetId, "mediaAssetId");
    await this.requireCarouselPhoto(accountId, brandId, id);
    const [photo] = await this.repository.listReady(accountId, brandId, [id]);
    if (!photo || photo.id !== id || photo.brandId !== brandId || photo.workspaceId !== workspaceId ||
        photo.objectKey !== privateMediaObjectKey(workspaceId, brandId, id) ||
        !Number.isSafeInteger(photo.sizeBytes) || photo.sizeBytes < 1 || photo.sizeBytes > IMAGE_MAX_BYTES) {
      throw new DomainValidationError("This slide photo is unavailable.");
    }
    const url = await this.deliverySigner.sign({ storageProvider: this.storageProvider, objectKey: photo.objectKey, expiresInSeconds: 120 });
    const error = "This slide photo could not be read. Re-select a valid Brand photo.";
    try {
      const response = await this.fetcher(url, { redirect: "error", signal: AbortSignal.timeout(8000) });
      const length = sizeFromHeaders(response.headers);
      const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
      if (!response.ok || !response.body || contentType !== photo.mimeType ||
          (length !== undefined && length !== photo.sizeBytes)) {
        await response.body?.cancel().catch(() => undefined);
        throw new Error(error);
      }
      const reader = response.body.getReader();
      const bytes = new Uint8Array(photo.sizeBytes);
      let offset = 0;
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          if (offset + chunk.value.byteLength > bytes.byteLength) throw new Error(error);
          bytes.set(chunk.value, offset);
          offset += chunk.value.byteLength;
        }
      } finally { await reader.cancel().catch(() => undefined); }
      if (offset !== bytes.byteLength) throw new Error(error);
      return { bytes, mimeType: photo.mimeType };
    } catch { throw new DomainValidationError(error); }
  }

  async saveGeneratedImage(accountId: string, workspaceId: string, brandId: string, input: { name: string; mimeType: string; bytes: Uint8Array; id?: string }) {
    const fileName = typeof input?.name === "string" ? input.name.trim().slice(0, 240) : "";
    const mimeType = typeof input?.mimeType === "string" ? input.mimeType.trim().toLowerCase() : "";
    const bytes = input?.bytes;
    if (!fileName) throw new DomainValidationError("Generated image name is required");
    if (!IMAGE_MIME.has(mimeType)) throw new DomainValidationError("Generated image must be JPEG, PNG, or WebP");
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > IMAGE_MAX_BYTES) throw new DomainValidationError("Generated image must be 25 MiB or smaller");
    const createdAt = this.now();
    const id = input.id ? identifier(input.id, "mediaAssetId") : randomUUID();
    if (input.id) { const existing = await this.repository.listReady(accountId, brandId, [id]); if (existing[0]?.id === id) return this.toView(existing[0]); }
    const objectKey = privateMediaObjectKey(workspaceId, brandId, id);
    const uploadUrl = await this.uploadSigner.signPut({ objectKey, contentType: mimeType, expiresInSeconds: 300 });
    const response = await this.fetcher(uploadUrl, { method: "PUT", headers: { "content-type": mimeType }, body: Buffer.from(bytes), signal: AbortSignal.timeout(8_000) } as never);
    if (!response.ok) throw new Error("Generated image could not be saved to private Brand media");
    const asset = await this.repository.createGeneratedReady({
      id, accountId, workspaceId, brandId, source: "generated", objectKey, fileName, kind: "image", mimeType,
      sizeBytes: bytes.byteLength, status: "ready", createdAt: createdAt.toISOString(), updatedAt: createdAt.toISOString(),
    }, createdAt.toISOString());
    return this.toView(asset);
  }

  private async verifyObject(upload: StoredMediaAsset) {
    const previewUrl = await this.deliverySigner.sign({
      storageProvider: this.storageProvider,
      objectKey: upload.objectKey,
      expiresInSeconds: 120,
    });
    const response = await this.fetcher(previewUrl, { headers: { range: "bytes=0-0" } });
    try {
      if (!(response.ok || response.status === 206)) throw new DomainValidationError("Uploaded media could not be verified");
      const contentType = (response.headers.get("content-type") ?? "").split(";", 1)[0]!.trim().toLowerCase();
      if (contentType && contentType !== upload.mimeType) throw new DomainValidationError("Uploaded media type does not match the requested file type");
      const actualSize = sizeFromHeaders(response.headers);
      if (actualSize !== undefined && actualSize !== upload.sizeBytes) throw new DomainValidationError("Uploaded media size does not match the requested file size");
    } finally {
      await response.body?.cancel().catch(() => undefined);
    }
  }

  private async toView(item: StoredMediaAsset): Promise<HomeMediaAssetView> {
    const previewUrl = await this.deliverySigner.sign({
      storageProvider: this.storageProvider,
      objectKey: item.objectKey,
      expiresInSeconds: SIGNED_URL_SECONDS,
    });
    return {
      id: item.id,
      name: item.fileName,
      kind: item.kind,
      source: item.source,
      mimeType: item.mimeType,
      sizeBytes: item.sizeBytes,
      ...(item.width ? { width: item.width } : {}),
      ...(item.height ? { height: item.height } : {}),
      ...(item.durationMs !== undefined ? { durationMs: item.durationMs } : {}),
      previewUrl,
      createdAt: item.readyAt ?? item.createdAt,
    };
  }
}

async function ensureKairoMediaLibrary(client: PoolClient, workspaceId: string, brandId: string, at: string) {
  const existing = await client.query(
    `select id from content_asset_libraries where workspace_id=$1 and brand_id=$2 and lower(name)='kairo media' limit 1`,
    [workspaceId, brandId],
  );
  if (existing.rows[0]) return String(existing.rows[0].id);
  const id = `kairo-media-${brandId}`;
  await client.query(
    `insert into content_asset_libraries(id,workspace_id,brand_id,name,provider,status,provider_label,created_at,updated_at)
     values($1,$2,$3,'Kairo Media','manual','connected','Private media',$4,$4)
     on conflict do nothing`,
    [id, workspaceId, brandId, at],
  );
  const resolved = await client.query(
    `select id from content_asset_libraries where workspace_id=$1 and brand_id=$2 and lower(name)='kairo media' limit 1`,
    [workspaceId, brandId],
  );
  if (!resolved.rows[0]) throw new Error("Unable to create Kairo Media library");
  return String(resolved.rows[0].id);
}

function validateUpload(raw: BeginHomeMediaUploadInput) {
  const name = typeof raw?.name === "string" ? raw.name.trim() : "";
  if (!name || name.length > 240) throw new DomainValidationError("Media file name must be between 1 and 240 characters");
  const mimeType = typeof raw?.mimeType === "string" ? raw.mimeType.trim().toLowerCase() : "";
  const sizeBytes = Number(raw?.sizeBytes);
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) throw new DomainValidationError("Media file size is invalid");
  if (IMAGE_MIME.has(mimeType)) {
    if (sizeBytes > IMAGE_MAX_BYTES) throw new DomainValidationError("Image must be 25 MiB or smaller");
    return { name, mimeType, sizeBytes, kind: "image" as const };
  }
  if (VIDEO_MIME.has(mimeType)) {
    if (sizeBytes > VIDEO_MAX_BYTES) throw new DomainValidationError("Video must be 512 MiB or smaller");
    return { name, mimeType, sizeBytes, kind: "video" as const };
  }
  throw new DomainValidationError("Unsupported media type. Use JPEG, PNG, WebP, MP4, MOV, or WebM.");
}

export function normalizeHomeMediaIds(input: unknown) {
  if (input == null) return [];
  if (!Array.isArray(input)) throw new DomainValidationError("mediaAssetIds must be an array");
  const unique = [...new Set(input.map((value) => identifier(value, "mediaAssetId")))];
  if (unique.length > MAX_CREATION_MEDIA) throw new DomainValidationError(`A creation can use at most ${MAX_CREATION_MEDIA} media assets`);
  return unique;
}

function normalizeIds(input: string[]) { return normalizeHomeMediaIds(input); }
function identifier(value: unknown, field: string) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized || normalized.length > 200 || !/^[A-Za-z0-9._-]+$/.test(normalized)) throw new DomainValidationError(`${field} is invalid`);
  return normalized;
}
function sizeFromHeaders(headers: Headers) {
  const contentRange = headers.get("content-range");
  const match = contentRange?.match(/\/(\d+)$/);
  if (match) return Number(match[1]);
  const contentLength = headers.get("content-length");
  if (contentLength && /^\d+$/.test(contentLength)) return Number(contentLength);
  return undefined;
}
function mapAsset(row: any): StoredMediaAsset {
  return {
    id: String(row.id),
    accountId: String(row.account_id),
    workspaceId: String(row.workspace_id),
    brandId: String(row.brand_id),
    source: row.source,
    objectKey: String(row.object_key),
    fileName: String(row.original_filename),
    kind: row.kind,
    mimeType: String(row.mime_type),
    sizeBytes: Number(row.size_bytes),
    status: row.status,
    ...(row.upload_expires_at ? { uploadExpiresAt: new Date(row.upload_expires_at).toISOString() } : {}),
    ...(row.library_asset_id ? { libraryAssetId: String(row.library_asset_id) } : {}),
    ...(row.width ? { width: Number(row.width) } : {}),
    ...(row.height ? { height: Number(row.height) } : {}),
    ...(row.duration_ms != null ? { durationMs: Number(row.duration_ms) } : {}),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    ...(row.ready_at ? { readyAt: new Date(row.ready_at).toISOString() } : {}),
  };
}
