import { createHash } from "node:crypto";

export type PrivatePublishingAssetRow = {
  id: string;
  library_asset_id: string;
  object_key: string;
  kind: "image" | "video";
  mime_type: string;
  size_bytes: string | number;
  checksum: string | null;
};

export function privatePublishingFingerprint(row: PrivatePublishingAssetRow) {
  return createHash("sha256").update(JSON.stringify([
    "private-publishing-v1", row.id, row.library_asset_id, row.object_key,
    row.kind, row.mime_type, String(row.size_bytes), row.checksum ?? null,
  ])).digest("hex");
}
