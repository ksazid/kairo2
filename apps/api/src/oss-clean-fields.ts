import { convert } from "html-to-text";
import { franc } from "franc-all";
import parseCurrency from "parsecurrency";
import { z } from "zod";
import { isNavActionItem } from "@kairo/domain/brand-field-cleanup";

/**
 * Adopt-now OSS clean-fields stack (tested 2026-12-12, Render-Free safe):
 * html-to-text after Cheerio pruning, wink-nlp gazetteer, franc-all
 * restricted + cld3-asm language vote with abstention, parsecurrency,
 * zod evidence gate. Defuddle runs shadow-only: it never replaces the
 * pruned-Cheerio evidence (it drops menu prices), it only reports whether
 * its text would retain prices/terms.
 */

export function htmlToCleanText(html: string): string {
  try {
    return convert(html, {
      wordwrap: false,
      selectors: [
        { selector: "a", options: { ignoreHref: true } },
        { selector: "img", format: "skip" },
      ],
    }).replace(/\s+/g, " ").trim();
  } catch {
    return "";
  }
}

const LANGUAGE_CANDIDATES = ["eng", "mlt", "ita", "fra", "deu", "spa"] as const;
const FRANC_TO_ISO: Record<string, string> = { eng: "en", mlt: "mt", ita: "it", fra: "fr", deu: "de", spa: "es" };

/** Restricted franc vote; abstains on short text instead of guessing. */
export function detectLanguageFranc(text: string): string | undefined {
  const sample = text.trim();
  if (sample.length < 60) return undefined;
  const code = franc(sample, { only: [...LANGUAGE_CANDIDATES] });
  return FRANC_TO_ISO[code];
}

let cld3Promise: Promise<{ findLanguage: (t: string) => { language: string; probability: number; is_reliable: boolean } }> | undefined;

/** franc + cld3 vote: agreement or reliable cld3 wins, else abstain. */
export async function detectLanguageVote(text: string): Promise<string | undefined> {
  const francVote = detectLanguageFranc(text);
  try {
    cld3Promise ??= (async () => {
      const mod = await import("cld3-asm");
      const factory = await mod.loadModule();
      return factory.create(0, 1000);
    })();
    const cld3 = await cld3Promise;
    const result = cld3.findLanguage(text.slice(0, 1000));
    const cldVote = result.is_reliable && result.probability >= 0.8 ? result.language : undefined;
    if (francVote && cldVote) return francVote === cldVote ? francVote : undefined;
    return cldVote ?? francVote;
  } catch {
    return francVote;
  }
}

/** Locale-safe amount via parsecurrency (14,95 € -> 14.95, 1.200,50 -> 1200.5). */
export function parsePriceAmount(raw: string): number | undefined {
  const parsed = parseCurrency(raw);
  const value = parsed?.value;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

export const offerEvidenceSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  amount: z.number().positive().max(1_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  channel: z.string().trim().min(2),
  observedAt: z.string().min(10),
  url: z.string().url().optional(),
}).refine((offer) => (!offer.name || !isNavActionItem(offer.name))
  && !/verified buyer|new in|add to (cart|wishlist)|cookie/i.test(offer.name ?? "")
  && !/\(\s*0\s*\)/.test(offer.name ?? "")
  && !/^(?:niet|geen)\b/i.test((offer.name ?? "").trim())
  && !/\bNIET\s*$/.test((offer.name ?? "").trim())
  && !/(?:…|\.\.\.)\s*$/.test((offer.name ?? "").trim())
  && !/\b(?:and|or|the|of|to|with|for|en|met|van|voor|een|het|de)\s*$/i.test((offer.name ?? "").trim()), {
  message: "junk offer name",
});

export type OfferEvidence = z.infer<typeof offerEvidenceSchema>;

/** Zod gate: offers without channel+date+evidence or with junk names drop. */
export function validateOffers<T extends OfferEvidence>(offers: T[]): T[] {
  return offers.filter((offer) => offerEvidenceSchema.safeParse(offer).success);
}

const MALTA_LOCALITIES = [
  "Valletta", "Birkirkara", "Sliema", "St Julian's", "San Gwann", "San Ġwann",
  "Mellieha", "Mellieħa", "Mdina", "Ta' Qali", "Attard", "Zejtun", "Żejtun",
  "Burmarrad", "Qawra", "Bugibba", "Buġibba", "Marsaskala", "Mosta", "Naxxar",
  "Swieqi", "Pembroke", "Gzira", "Gżira", "Msida", "Hamrun", "Ħamrun", "Paola",
  "Fgura", "Zabbar", "Żabbar", "Rabat", "Dingli", "Mgarr", "Mġarr", "Gozo",
  "Victoria", "Xaghra", "Xagħra", "Marsalforn", "Birgu", "Senglea", "Cospicua",
];

function fold(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ħ/g, "h").replace(/Ħ/g, "H").toLowerCase();
}

/** Wink tokenisation + diacritic-folded Malta gazetteer locality matches. */
export async function findLocalities(text: string): Promise<string[]> {
  const folded = ` ${fold(text)} `;
  const found: string[] = [];
  try {
    const wink = (await import("wink-nlp")).default;
    const model = (await import("wink-eng-lite-web-model")).default;
    const nlp = wink(model as never);
    const tokens = new Set(nlp.readDoc(fold(text)).tokens().out().map((t: string) => t.toLowerCase()));
    for (const locality of MALTA_LOCALITIES) {
      const key = fold(locality);
      const hit = key.includes(" ") || key.includes("'")
        ? folded.includes(` ${key} `) || folded.includes(` ${key},`)
        : tokens.has(key);
      if (hit && !found.some((f) => fold(f) === key)) found.push(locality);
    }
  } catch {
    for (const locality of MALTA_LOCALITIES) {
      if (folded.includes(` ${fold(locality)} `)) found.push(locality);
    }
  }
  return found;
}

export interface DefuddleShadow {
  textLength: number;
  priceRetention: number;
  usableAsFallback: boolean;
  /** Cleaned Defuddle text, only for thin-page fallback (never prices). */
  text?: string;
}

/**
 * Defuddle shadow pass: measures retention only. usableAsFallback is true
 * only when the main extraction is thin and Defuddle keeps >=80% of prices;
 * callers must never let it replace price evidence.
 */
export async function defuddleShadow(html: string, url: string, mainText: string, mainPriceCount: number): Promise<DefuddleShadow> {
  try {
    const { parseHTML } = await import("linkedom");
    const Defuddle = (await import("defuddle/node")).default as unknown as new (doc: unknown, opts: { url: string }) => { parseAsync: () => Promise<{ content?: string }> };
    const { document } = parseHTML(html);
    const result = await new Defuddle(document, { url }).parseAsync();
    const text = (result?.content ?? "").replace(/<[^>]+>/g, " ");
    const prices = (text.match(/[€$£]\s?\d|\d\s?(€|EUR|GBP|USD)/g) ?? []).length;
    const priceRetention = mainPriceCount > 0 ? Math.min(1, prices / mainPriceCount) : 1;
    const cleaned = stripJunkSegments(text.replace(/\s+/g, " ").trim());
    return {
      textLength: cleaned.length,
      priceRetention,
      usableAsFallback: mainText.trim().length < 200 && cleaned.length > mainText.trim().length && priceRetention >= 0.8,
      ...(cleaned ? { text: cleaned } : {}),
    };
  } catch {
    return { textLength: 0, priceRetention: 0, usableAsFallback: false };
  }
}

/**
 * Nav / cookie-consent / recruitment segments are never brand facts.
 * Sentence-level gate applied to extracted body text before it can write
 * any Brand field (Frank Salt Test8: "JOIN OUR TEAM", cookie-consent
 * why-choose, recruitment voice).
 */
export const JUNK_SEGMENT = /\b(?:join (?:our|the) team|join us|careers?|vacanc(?:y|ies)|we(?:'re| are) hiring|work with us|cookie(?:s| consent| settings| preferences| policy)?|accept (?:all )?cookies|consent (?:to|preferences)|privacy (?:policy|notice)|terms (?:and|&) conditions|see all (?:properties|products|listings)|skip to (?:main )?content|log ?in|sign ?in|sign ?up|my account|shopping (?:cart|bag)|add to (?:cart|bag|wishlist)|subscribe to (?:our )?newsletter)\b|\(\s*0\s*\)|^\s*(?:niet|geen)\b|\bNIET\s*$/i;

export function isJunkSegment(value: string): boolean {
  return JUNK_SEGMENT.test(value);
}

/** Drop junk sentences/clauses, keep the rest verbatim. */
export function stripJunkSegments(text: string): string {
  const segments = text.split(/(?<=[.!?])\s+|\s*[|·]\s*/);
  return segments.filter((segment) => segment.trim() && !isJunkSegment(segment))
    .join(" ").replace(/\s+/g, " ").trim();
}

/**
 * Synchronous Malta gazetteer (diacritic-folded), ranked by address-context
 * score so a passing mention (Valletta in a menu) loses to the locality
 * next to an address. Wired into location/language field writing; the
 * async wink-nlp variant above remains for token-level checks.
 */
export function findLocalitiesSync(text: string): string[] {
  const folded = ` ${fold(text)} `;
  const scored: Array<{ locality: string; score: number; first: number }> = [];
  const seen = new Set<string>();
  for (const locality of MALTA_LOCALITIES) {
    const key = fold(locality);
    if (seen.has(key)) continue;
    let score = 0; let first = -1; let from = 0;
    for (;;) {
      const index = folded.indexOf(` ${key}`, from);
      if (index < 0) break;
      if (first < 0) first = index;
      const before = folded.slice(Math.max(0, index - 45), index);
      const after = folded.slice(index + key.length, index + key.length + 18);
      score += /\b(?:road|street|triq|avenue|address|located|visit us|based in|office in)\b[^.]*$/.test(before)
        || /^\s*,\s*malta\b/.test(after) ? 3 : 1;
      from = index + key.length;
      if (score > 30) break;
    }
    if (score > 0) { seen.add(key); scored.push({ locality, score, first }); }
  }
  return scored.sort((a, b) => b.score - a.score || a.first - b.first).map((x) => x.locality);
}
