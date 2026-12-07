import { normalizeCanonicalUrl } from "@kairo/agent-contracts";
import type { HomeLinkAnalysis } from "@kairo/contracts";
import { DomainValidationError } from "@kairo/domain";
import type { PublicBrandReferenceReader } from "@kairo/domain/brand-brain-bootstrap";

interface SocialTarget {
  label: "Instagram" | "TikTok" | "YouTube" | "Facebook" | "LinkedIn";
  id: string;
  format: "carousel" | "reel";
}

export class HomeLinkAnalyzer {
  constructor(private readonly reader: PublicBrandReferenceReader) {}

  async analyze(input: unknown): Promise<HomeLinkAnalysis> {
    const url = analysisUrl(input);
    const target = socialTarget(url);
    if (target && !target.id) return { status: "unavailable", message: `Paste a direct ${target.label} post or video link, not a profile or home page.` };
    try {
      const result = await this.reader.read(url.toString());
      const final = analysisUrl(result.url);
      const finalTarget = socialTarget(final);
      if (target || finalTarget) {
        const post = target ?? finalTarget!;
        if (!samePost(post, finalTarget)) return unreadable(post.label);
        const metadata = result.publicPageMetadata;
        if (!metadata?.url || !samePost(post, socialTarget(analysisUrl(metadata.url)))) return unreadable(post.label);
        const description = sourceText(metadata.description);
        const title = sourceText(metadata.title);
        const publicText = description || (post.label === "YouTube" ? title : "");
        if (!publicText || !usable(publicText) || blockedPage(title)) return unreadable(post.label);
        const kind = post.label === "YouTube" ? (description ? "video-description" : "video-title") : "post-description";
        return {
          status: "read", source: { url: withoutSocialTracking(final), label: post.label, retrievedAt: result.retrievedAt },
          evidence: { kind, excerpt: publicText },
          suggestion: {
            format: post.format,
            title: "Explain one useful idea from this source in your Brand’s voice",
            reason: "Use the text shown above as a starting point. Kairo hasn’t watched the video or inspected its visuals.",
          },
        };
      }
      const excerpt = sourceText(result.excerpt);
      if (!usable(excerpt) || blockedPage(sourceText(result.title))) return unreadable();
      return {
        status: "read", source: { url: final.toString(), label: final.hostname.replace(/^www\./, ""), retrievedAt: result.retrievedAt },
        evidence: { kind: "page-text", excerpt },
        suggestion: {
          format: "carousel",
          title: "Turn one takeaway from this page into a Brand checklist",
          reason: "Build around a specific point from the page text, not just its URL.",
        },
      };
    } catch { return unreadable(target?.label); }
  }
}

function samePost(a: SocialTarget, b: SocialTarget | undefined): boolean {
  return !!a.id && a.label === b?.label && a.id === b?.id;
}

function analysisUrl(value: unknown): URL {
  if (typeof value !== "string" || !value.trim() || value.length > 2000) throw new DomainValidationError("Enter a public link up to 2,000 characters.");
  try {
    const url = new URL(normalizeCanonicalUrl(value));
    if (url.port || !url.hostname.includes(".")) throw new Error("not a public web URL");
    return url;
  } catch { throw new DomainValidationError("Use a public http(s) link without credentials."); }
}

function socialTarget(url: URL): SocialTarget | undefined {
  const host = url.hostname.replace(/^(www\.|m\.)/, "").toLowerCase();
  const hostIs = (value: string) => host === value || host.endsWith(`.${value}`);
  const path = url.pathname;
  if (hostIs("instagram.com")) {
    const m = path.match(/^\/(p|reels?|tv)\/([A-Za-z0-9_-]+)\/?$/);
    return { label: "Instagram", id: m?.[2] ?? "", format: m?.[1] === "p" ? "carousel" : "reel" };
  }
  if (hostIs("tiktok.com")) {
    const m = path.match(/^\/@[^/]+\/(video|photo)\/(\d+)\/?$/);
    return { label: "TikTok", id: m?.[2] ?? "", format: m?.[1] === "photo" ? "carousel" : "reel" };
  }
  if (hostIs("youtube.com") || host === "youtu.be") {
    const candidate = host === "youtu.be" ? path.slice(1) : path === "/watch" ? url.searchParams.get("v") ?? "" : path.match(/^\/(?:shorts|live)\/([A-Za-z0-9_-]+)\/?$/)?.[1] ?? "";
    return { label: "YouTube", id: /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : "", format: "reel" };
  }
  if (hostIs("facebook.com") || host === "fb.watch") {
    const m = path.match(/\/(reel|videos?|posts)\/([A-Za-z0-9_.-]+)\/?$/);
    return { label: "Facebook", id: m?.[2] ?? "", format: m?.[1] === "posts" ? "carousel" : "reel" };
  }
  if (hostIs("linkedin.com")) {
    const m = path.match(/^\/(?:posts|feed\/update)\/([^/]+)\/?$/);
    return { label: "LinkedIn", id: m?.[1] ?? "", format: "carousel" };
  }
  return undefined;
}

function withoutSocialTracking(url: URL) {
  const clean = new URL(url);
  for (const key of [...clean.searchParams.keys()]) if (key !== "v") clean.searchParams.delete(key);
  return clean.toString();
}

function sourceText(value: string | undefined) {
  const text = (value ?? "").replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();
  if (text.length <= 420) return text;
  const truncated = text.slice(0, 418);
  return truncated.slice(0, truncated.lastIndexOf(" ") > 340 ? truncated.lastIndexOf(" ") : 417) + "…";
}

function usable(text: string) {
  return (text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) >= 4 && !blockedPage(text);
}
function blockedPage(text: string) {
  return /(?:^\s*(?:(?:please )?(?:log in|sign in)|not found|page not available|access denied|just a moment|verify you|video unavailable|page unavailable|too many requests)\b|before you continue to youtube|this page isn.t available|enable javascript to continue|this content isn.t available|see instagram photos and videos from)/iu.test(text);
}

function unreadable(label?: SocialTarget["label"]): HomeLinkAnalysis {
  return {
    status: "unavailable",
    message: label ? `Kairo couldn’t read this ${label} post. It may be private, removed, or unavailable without signing in. Use a publicly readable source or start from your own idea.`
      : "Kairo couldn’t read usable text from that page. Try a publicly readable link or start from your own idea.",
  };
}
