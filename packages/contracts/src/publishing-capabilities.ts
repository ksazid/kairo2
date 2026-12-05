export type PublishingTransport = "instagram" | "facebook" | "linkedin" | "manual";
export type PublishingFormat = "text" | "image" | "carousel" | "reel" | "video";

export const META_PUBLISHING_CHANNELS = ["instagram", "facebook"] as const;
const formats: Record<PublishingTransport, readonly PublishingFormat[]> = {
  instagram: ["image", "carousel", "reel"],
  facebook: ["text", "image"],
  linkedin: [],
  manual: [],
};
const channelNames: Record<PublishingTransport, string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", manual: "Manual" };

export function publishingTypeForFormat(format: string): PublishingFormat | undefined {
  const value = format.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (/\bcarousel\b/.test(value)) return "carousel";
  if (/\breels?\b|\bshort(?: form)?\b/.test(value)) return "reel";
  if (/\bvideo\b/.test(value)) return "video";
  if (/\b(?:image|static|photo|post)\b/.test(value)) return "image";
  if (/\b(?:text|article|blog)\b/.test(value)) return "text";
  return undefined;
}

export function publishingCapabilityFor(type: PublishingFormat) {
  return `publish-${type}` as const;
}

export function automaticPublishingBlock(channel: PublishingTransport, type?: PublishingFormat, workerEnabled = true): string | undefined {
  if (channel === "linkedin") return "Automatic publishing to LinkedIn is not enabled in Kairo.";
  if (channel === "manual") return "This draft is for manual use. Kairo will not send or schedule it.";
  if (!type || !formats[channel].includes(type)) {
    const supported = channel === "instagram" ? "images, image carousels, and Reels" : "text and single images";
    return `Kairo supports ${supported} for ${channelNames[channel]} publishing, not this format.`;
  }
  if (!workerEnabled) return "Automatic publishing is unavailable right now. Your draft has not been queued.";
}
