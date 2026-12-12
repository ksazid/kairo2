export type WeeklyLoopItemState =
  | "planned" | "preparing-caption" | "needs-attention" | "caption-ready"
  | "rendering-slides" | "slides-need-attention" | "media-ready";

export type WeeklyLoopStage = {
  id: "brief" | "approve" | "publish" | "report";
  label: string;
  detail: string;
  state: "done" | "current" | "waiting" | "attention";
};

export type WeeklyLoopSummary = {
  total: number; ready: number; preparing: number; attention: number;
  nextAction: string;
  stages: WeeklyLoopStage[];
};

/** Honest weekly-loop summary from real draft states. No invented metrics:
 * publish/report stay "waiting" until drafts are approved and published. */
export function weeklyLoopSummary(items: Array<{ state: WeeklyLoopItemState }>): WeeklyLoopSummary {
  const total = items.length;
  const ready = items.filter(i => i.state === "media-ready").length;
  const attention = items.filter(i => i.state === "needs-attention" || i.state === "slides-need-attention").length;
  const preparing = total - ready - attention;
  const nextAction = total === 0
    ? "Prepare this week's brief to get source-backed drafts."
    : attention > 0
      ? `Fix ${attention} item${attention === 1 ? "" : "s"} needing attention, then approve the ready drafts.`
      : ready === total
        ? "All drafts are ready. Approve each one in the editor, then schedule or publish."
        : ready > 0
          ? `Approve the ${ready} ready draft${ready === 1 ? "" : "s"} while the rest finish preparing.`
          : "Drafts are preparing. You can leave and return to this page.";
  return {
    total, ready, preparing, attention, nextAction,
    stages: [
      { id: "brief", label: "1 · Brief", detail: total ? `${total} source-backed draft${total === 1 ? "" : "s"} planned` : "No drafts yet", state: total ? "done" : "current" },
      { id: "approve", label: "2 · Approve", detail: `${ready} of ${total} ready to review`, state: attention ? "attention" : ready === total && total ? "current" : total ? "current" : "waiting" },
      { id: "publish", label: "3 · Publish", detail: "Nothing scheduled or published from this page", state: "waiting" },
      { id: "report", label: "4 · Report", detail: "Reach, saves and enquiries after publishing", state: "waiting" },
    ],
  };
}
