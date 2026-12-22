import { deglueBrandName, repairTextEncoding } from "./extraction-quality-gate";
import { hasTestShaLabel, stripTestShaLabel } from "./brand-brain-wiring";

/** Public copy boundary. Lineage remains in supportingClaimIds, never in captions.
 *  Proof/workspace TEST labels, glued brand names and town encoding
 *  are cleaned here too (fresh f069237: TEST <sha> Sector - Name
 *  leaked into captions because only display names were stripped).
 *  OLD PATH DISABLED 2026-12-22: claim/markdown cleanup only. */
export function normalizePublishableCopy(value: string): string {
  return stripTestShaLabel(deglueBrandName(repairTextEncoding(value))).replace(/\r\n?/g, "\n")
    .replace(/【[^】]*(?:claim|evidence)-[^】]*】/gi, "")
    .replace(/\[(?:[^\]\n]*:)?(?:claim|evidence)-[^\]\n]+\]/gi, "")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1 ($2)")
    .replace(/[ \t]+\n/g, "\n").replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n").trim();
}
/** Extract only public caption text from versioned content JSON ({caption, reelPlan, altText, ...}). Internal fields must never be sent to a channel. Structured content without a caption yields "" so publishers fail closed instead of leaking JSON. */
function rawCaption(content: string): string {
  try {
    const parsed = JSON.parse(content) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const key = ["caption", "copy", "text", "body", "description"].find(key => typeof record[key] === "string");
      return key ? record[key] as string : "";
    }
  } catch {}
  return content;
}
export function publishableCaption(content: string): string {
  return normalizePublishableCopy(rawCaption(content));
}
export function publicCopyFindings(channel: string, content: string): Array<{code:string;severity:"revision";message:string}> {
  const caption = rawCaption(content);
  const findings: Array<{code:string;severity:"revision";message:string}> = [];
  if (!caption) findings.push({code:"missing-public-caption",severity:"revision",message:"Add a public caption and save a new version before approval."});
  if (hasTestShaLabel(caption)) findings.push({code:"test-label-caption",severity:"revision",message:"Remove the TEST workspace label from the caption and save a new version before approval."});
  if (/\bTEST DRAFT\b|\bdo not publish\b|\bnot for publish(?:ing)?\b/i.test(caption)) findings.push({code:"test-draft-caption",severity:"revision",message:"Remove the TEST DRAFT / do-not-publish note from the caption and save a new version before approval."});
  if (/^(?:Draft generation pending\.|Creative brief:)(?:\s|$)/i.test(caption.trim())) findings.push({code:"draft-placeholder",severity:"revision",message:"Replace the draft placeholder with your caption and save a new version before approval."});
  const limit = channel === "instagram" ? 2200 : channel === "linkedin" ? 3000 : channel === "facebook" ? 5000 : undefined;
  if (limit && caption.length > limit) findings.push({code:"channel-copy-limit",severity:"revision",message:`Shorten the caption to ${limit} characters or fewer before approval.`});
  if (normalizePublishableCopy(caption) !== caption.trim()) findings.push({code:"public-copy-format",severity:"revision",message:"Remove internal claim references and Markdown from the public caption, save a new version, then review again."});
  return findings;
}
