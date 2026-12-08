type ActionClaim = {
  id: string;
  text: string;
  verificationState: string;
  freshness: string;
  evidenceIds: readonly string[];
};

// Reuse an actionable, selected claim verbatim. Don't infer a new instruction
// from a factual statement or send another provider request to fill this field.
export function weeklyCarouselAction(topic: string, claims: readonly ActionClaim[], selectedIds: readonly string[]) {
  for (const id of selectedIds) {
    const claim = claims.find(candidate => candidate.id === id);
    if (!claim || claim.verificationState !== "supported" || claim.freshness === "stale" || !claim.evidenceIds.length) continue;
    const action = claim.text.trim();
    if (action.length > 12 && action.length <= 95 &&
        /^(?:check|compare|choose|clean|keep|look|move|pick|record|review|save|take|write)\s+(?!(?:this|it|here|more)\b)[\p{L}\p{N}][^.!?\n\r]*[.!]?$/iu.test(action)) {
      return action;
    }
  }
  const compact = topic.replace(/\s+/gu, " ").trim();
  const characters = Array.from(compact);
  const title = characters.length > 65 ? characters.slice(0, 64).join("").trimEnd() + "…" : compact;
  return `Save this guide for later: ${title}`;
}
