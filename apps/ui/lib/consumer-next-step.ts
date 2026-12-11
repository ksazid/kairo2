export type NextStepInput = {
  approved: boolean;
  publishStatus?: string;
  copyChanged: boolean;
  reviewStatus: string | null;
  hasAccount: boolean;
  publishingBlock?: string;
  missingMedia: boolean;
  blockingFindings: number;
  channel: string;
  destinationName?: string;
};

export type NextStep = { message: string; action?: string };

/** The single thing the consumer should do next, in plain words. */
export function nextStepFor(input: NextStepInput): NextStep {
  if (input.publishStatus === "published") return { message: `Live on ${input.channel}. Nothing else to do.` };
  if (input.publishStatus === "unknown") {
    return {
      message: `We can’t confirm yet whether this posted. Check ${input.channel} before retrying, so you don’t post twice.`,
      action: `Check ${input.channel}`,
    };
  }
  if (input.publishStatus === "failed" || input.publishStatus === "manual-required") {
    return { message: "Publishing needs attention. Check the message below before trying again." };
  }
  if (input.publishStatus === "scheduled" || input.publishStatus === "dispatching") {
    return { message: "Scheduled. Kairo will send it at the time below — it is not live yet." };
  }
  if (input.copyChanged) return { message: "Save your caption, then check readiness again.", action: "Save version" };
  if (input.missingMedia) return { message: "Add the photo or video for this post.", action: "Choose media" };
  if (!input.hasAccount) return { message: `Connect ${input.channel} in Settings before approving.`, action: "Connect account" };
  if (input.publishingBlock) return { message: input.publishingBlock };
  if (!input.approved && input.blockingFindings > 0) {
    return { message: "Fix the item marked “Blocks approval” below, then check again.", action: "Check again" };
  }
  if (!input.approved && input.reviewStatus !== "passed") {
    return { message: "Check readiness — Kairo will tell you if anything blocks approval.", action: "Check readiness" };
  }
  if (!input.approved) {
    return { message: `Approve this exact version for ${input.destinationName ?? input.channel}.`, action: "Approve & Lock" };
  }
  return {
    message: `Publish now, or schedule it for ${input.destinationName ?? input.channel}.`,
    action: "Publish now",
  };
}

export function scheduleConfirmation(input: { destinationName: string; channel: string; localTime: string; zone: string }): string {
  return `Schedule this post to ${input.destinationName} on ${input.channel} at ${input.localTime} (${input.zone})? It will not be live until then.`;
}
