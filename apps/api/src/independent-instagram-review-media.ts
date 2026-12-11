import { createHash } from "node:crypto";

const MAX_REVIEW_BYTES = 8 * 1024 * 1024;
const SHA256 = /^[a-f0-9]{64}$/;

/**
 * Check the exact bytes against a trusted independent review, not storage metadata.
 * The caller must supply its server-selected private object stream and timeout.
 * A match doesn't freeze the object; the delivery path must consume a pinned version.
 */
export async function matchesIndependentlyReviewedMedia(
  body: ReadableStream<Uint8Array>,
  expected: { sizeBytes: number; sha256: string },
  signal: AbortSignal,
): Promise<boolean> {
  const { sizeBytes, sha256 } = expected;
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_REVIEW_BYTES ||
      typeof sha256 !== "string" || !SHA256.test(sha256)) {
    await body.cancel().catch(() => undefined);
    return false;
  }
  const hash = createHash("sha256");
  let length = 0;
  try {
    const sink = new WritableStream<Uint8Array>({
      write(chunk) {
        if (!(chunk instanceof Uint8Array) || length + chunk.byteLength > sizeBytes) {
          throw new Error("Media did not match the reviewed byte count");
        }
        length += chunk.byteLength;
        hash.update(chunk);
      },
    });
    await body.pipeTo(sink, { signal });
    return length === sizeBytes && hash.digest("hex") === sha256;
  } catch {
    return false;
  }
}
