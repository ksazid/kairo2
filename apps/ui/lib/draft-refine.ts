/**
 * Draft tools ("Add call to action" / "Keep first sentence").
 *
 * Honesty rule: a tool that changed nothing must never claim the caption
 * was updated, and a placeholder CTA ("Not specified", the old invented
 * "Learn more" fallback, a display-truncated CTA ending in "…") must
 * never be appended to real copy.
 */
export type DraftRefineResult = {
  caption: string;
  changed: boolean;
  message: string;
};

const PLACEHOLDER_CTA =
  /^(?:not specified|none|no cta|n\/a|na|tbd|learn more|general audience|everyone)[.!]?$/i;

export function isUsableCta(cta: string | null | undefined): cta is string {
  const text = cta?.replace(/\s+/g, " ").trim() ?? "";
  // A trailing ellipsis means display truncation cut the real CTA; appending
  // the fragment would publish incomplete copy.
  return Boolean(text) && !PLACEHOLDER_CTA.test(text) && !text.endsWith("…");
}

export function refineDraftCaption(
  caption: string,
  action: "add-cta" | "first-sentence",
  cta?: string | null,
): DraftRefineResult {
  const current = caption.trim();
  if (action === "add-cta") {
    if (!isUsableCta(cta)) {
      return {
        caption,
        changed: false,
        message:
          "No call to action is set for this draft (it is not specified), so nothing was added. Write the next step at the end of the caption, then save.",
      };
    }
    const cleanCta = cta.replace(/\s+/g, " ").trim();
    if (current.toLowerCase().endsWith(cleanCta.toLowerCase())) {
      return {
        caption,
        changed: false,
        message: "The caption already ends with this call to action, so nothing changed.",
      };
    }
    return {
      caption: current ? `${current}\n\n${cleanCta}` : cleanCta,
      changed: true,
      message: "Call to action added in the editor. Save version to keep the change.",
    };
  }
  const firstSentence = current.match(/^.+?[.!?](?=\s|$)/u)?.[0] ?? current;
  if (!firstSentence || firstSentence === current) {
    return {
      caption,
      changed: false,
      message: "The caption is already a single sentence, so nothing changed.",
    };
  }
  return {
    caption: firstSentence,
    changed: true,
    message: "Caption trimmed to its first sentence in the editor. Save version to keep the change.",
  };
}
