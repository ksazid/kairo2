import { createHash } from "node:crypto";
import sharp from "sharp";

type DraftBinding = Readonly<{
  workspaceId: string; brandId: string; contentVersionId: string;
  projectId: string; projectRevision: number; channelAccountId: string;
}>;
type TrustedImport = Readonly<{
  draft: DraftBinding;
  slides: ReadonlyArray<Readonly<{ slideId: string; sha256: string }>>;
}>;
type CandidateSlide = Readonly<{ slideId: string; bytes: Buffer }>;

const MAX_SLIDES = 10;
const MAX_SLIDE_BYTES = 2_000_000;
const MAX_BATCH_BYTES = 12_000_000;
const WIDTH = 1080;
const HEIGHT = 1350;
const keys = ["workspaceId", "brandId", "contentVersionId", "projectId", "projectRevision", "channelAccountId"] as const;
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

// Private preflight only. The caller must load the trusted binding and slide hashes
// server-side. This function never writes objects, approves a draft, or publishes.
export async function preflightCarouselImport(
  trusted: TrustedImport, current: DraftBinding, input: readonly CandidateSlide[],
) {
  if (
    !Number.isSafeInteger(trusted.draft.projectRevision) || trusted.draft.projectRevision < 1 ||
    keys.some(key => trusted.draft[key] !== current[key] || current[key] === "")
  ) throw new Error("The draft or Instagram destination changed.");
  if (input.length < 2 || input.length > MAX_SLIDES || input.length !== trusted.slides.length) {
    throw new Error("The slide count changed.");
  }
  if (new Set(trusted.slides.map(slide => slide.slideId)).size !== input.length ||
    input.some((slide, i) => slide.slideId !== trusted.slides[i]?.slideId ||
      !Buffer.isBuffer(slide.bytes) || !slide.bytes.length || slide.bytes.length > MAX_SLIDE_BYTES) ||
    input.reduce((total, slide) => total + slide.bytes.length, 0) > MAX_BATCH_BYTES) {
    throw new Error("The slide order or file size changed.");
  }

  // Snapshot before the first await so checked bytes cannot change during decoding.
  const snapshot = input.map(slide => ({ slideId: slide.slideId, bytes: Buffer.from(slide.bytes) }));
  const slides = [];
  for (const [index, slide] of snapshot.entries()) {
    const sha256 = hash(slide.bytes);
    if (sha256 !== trusted.slides[index]?.sha256) throw new Error("The slide bytes changed.");
    try {
      const decoder = sharp(slide.bytes, { failOn: "warning", limitInputPixels: WIDTH * HEIGHT });
      const { format, width, height, orientation } = await decoder.metadata();
      if (format !== "jpeg" || width !== WIDTH || height !== HEIGHT ||
          (orientation !== undefined && orientation !== 1)) throw new Error("Unsupported slide format");
      await decoder.raw().toBuffer();
    } catch {
      throw new Error("Each slide must be a readable 1080 × 1350 JPEG with no rotation metadata.");
    }
    slides.push({ ...slide, position: index, sha256, width: WIDTH, height: HEIGHT, mimeType: "image/jpeg" as const });
  }
  return slides;
}
