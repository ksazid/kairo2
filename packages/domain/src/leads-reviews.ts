/**
 * Leads & reviews v1: manual, human-sent.
 *
 * Kairo classifies a pasted comment/DM/review, drafts a reply grounded only
 * in owner-supplied facts, and prepares a WhatsApp handoff link only from an
 * owner-entered number. Nothing is auto-sent, auto-posted, or invented:
 * no prices, offers, refunds or promises are added by the draft.
 */
export type LeadIntent = "lead" | "question" | "complaint" | "spam" | "praise";

export interface LeadTriage {
  intent: LeadIntent;
  escalate: boolean;
  reason: string;
}

const SPAM = /\b(crypto|forex|followers? for sale|dm me to earn|work from home.*\$\$|free iphone|click (the )?link in bio to win)\b/i;
const COMPLAINT = /\b(refund|complaint|angry|terrible|worst|never again|charged twice|food poisoning|sick|allergic|lawyer|legal|scam|fraud|broken|damaged|late delivery|missing)\b/i;
const LEAD = /\b(price|cost|how much|book|booking|appointment|order|buy|available|availability|quote|enquir|inquir|reserve|table for|delivery to|do you deliver|opening hours|open on|where are you|location)\b/i;
const PRAISE = /\b(love|amazing|excellent|fantastic|best|thank|great|beautiful|delicious|recommend)\b/i;

export function triageLeadMessage(message: string, rating?: number): LeadTriage {
  const text = message.trim();
  if (SPAM.test(text)) return { intent: "spam", escalate: false, reason: "Looks like spam; do not reply." };
  if ((rating !== undefined && rating <= 2) || COMPLAINT.test(text)) {
    return { intent: "complaint", escalate: true, reason: "Complaint or low rating: owner replies personally, never auto-post." };
  }
  if (LEAD.test(text)) return { intent: "lead", escalate: false, reason: "Buying intent: reply fast and offer WhatsApp handoff." };
  if (PRAISE.test(text) || (rating !== undefined && rating >= 4)) {
    return { intent: "praise", escalate: false, reason: "Positive: thank them and invite a return visit." };
  }
  return { intent: "question", escalate: false, reason: "General question: answer from confirmed brand facts only." };
}

export interface ReplyDraftInput {
  brandName: string;
  message: string;
  rating?: number;
  /** Owner-confirmed facts only; the draft never invents beyond these. */
  confirmedFacts?: string[];
  whatsappNumber?: string;
}

export function draftLeadReply(input: ReplyDraftInput): { triage: LeadTriage; draft: string } {
  const triage = triageLeadMessage(input.message, input.rating);
  const brand = input.brandName.trim() || "us";
  const fact = input.confirmedFacts?.find((value) => value.trim())?.trim();
  const whatsapp = whatsappHandoffLink(input.whatsappNumber, `Hi ${brand}, I saw your post and would like to know more.`);
  let draft: string;
  switch (triage.intent) {
    case "spam":
      draft = "";
      break;
    case "complaint":
      draft = `Thank you for telling us, and we are sorry this fell short. Please message us directly so ${brand} can look into it properly and make it right.${whatsapp ? ` You can reach us on WhatsApp: ${whatsapp}` : ""}`;
      break;
    case "lead":
      draft = `Thanks for asking!${fact ? ` ${fact}` : ""} Message ${brand} and we will confirm the details for you.${whatsapp ? ` WhatsApp: ${whatsapp}` : ""}`;
      break;
    case "praise":
      draft = `Thank you so much — that means a lot to the ${brand} team. We hope to see you again soon!`;
      break;
    default:
      draft = `Thanks for your message!${fact ? ` ${fact}` : ` The ${brand} team will get back to you shortly.`}`;
  }
  return { triage, draft };
}

/** Only an owner-entered number; returns undefined rather than inventing one. */
export function whatsappHandoffLink(phone: string | undefined, message: string): string | undefined {
  const digits = (phone ?? "").replace(/[^\d]/g, "");
  if (digits.length < 7 || digits.length > 15) return undefined;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export interface LeadLogEntry {
  at: string;
  source: string;
  intent: LeadIntent;
  message: string;
  draft: string;
}

export function leadLogCsv(entries: LeadLogEntry[]): string {
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  const rows = entries.map((entry) => [entry.at, entry.source, entry.intent, entry.message, entry.draft].map(escape).join(","));
  return ["at,source,intent,message,draft", ...rows].join("\n");
}
