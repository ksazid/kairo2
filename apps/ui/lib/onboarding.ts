/** Five-minute first-post guide: steps derived from real workspace state. */

export type FirstPostStep = {
  id: "brand" | "ideas" | "draft" | "review" | "publish";
  title: string;
  detail: string;
  href: string;
  action: string;
  done: boolean;
};

export type FirstPostInput = {
  brandId?: string;
  /** Brand voice & facts are ready enough to find ideas. */
  brandReady: boolean;
  ideaCount: number;
  /** Unfinished drafts/campaigns already exist. */
  hasDraft: boolean;
  /** Queue status labels (Approved / Ready to approve / Scheduled / Live…). */
  queueStatuses?: readonly string[];
};

export function firstPostSteps(input: FirstPostInput): FirstPostStep[] {
  const brand = input.brandId ? `?brand=${encodeURIComponent(input.brandId)}` : "";
  const content = (bucket: string) => `/content${brand ? `${brand}&` : "?"}bucket=${bucket}`;
  return [
    {
      id: "brand",
      title: "Check your brand voice & facts",
      detail: "Kairo writes from what you approve here — nothing is invented.",
      href: `/brand${brand}`,
      action: "Review brand",
      done: input.brandReady,
    },
    {
      id: "ideas",
      title: "Pick an idea",
      detail: "Choose one real, evidence-backed idea to turn into a post.",
      href: `/discover${brand}`,
      action: "See ideas",
      done: input.ideaCount > 0 || input.hasDraft,
    },
    {
      id: "draft",
      title: "Create your first draft",
      detail: "Start from an idea or write your own. Drafts stay private.",
      href: input.hasDraft ? content("needs-you") : `/${brand}`,
      action: input.hasDraft ? "Open drafts" : "Create a draft",
      done: input.hasDraft,
    },
    {
      id: "review",
      title: "Review and approve",
      detail: "Check the caption, add alt text, then approve the exact version.",
      href: content("needs-you"),
      action: "Review drafts",
      done: (input.queueStatuses ?? []).some((status) => /approved|scheduled|live|published/i.test(status)),
    },
    {
      id: "publish",
      title: "Schedule or publish",
      detail: "Nothing goes live without your approval. Pick a time in your time zone.",
      href: content("ready"),
      action: "See ready posts",
      done: (input.queueStatuses ?? []).some((status) => /scheduled|live|published/i.test(status)),
    },
  ];
}

/** Show the guide to new workspaces (or on demand), not established ones. */
export function shouldShowFirstPostGuide(input: FirstPostInput & {
  authenticated: boolean;
  loadError?: string;
  force?: boolean;
}): boolean {
  if (!input.authenticated || !input.brandId || input.loadError) return false;
  if (input.force) return true;
  return !input.hasDraft || !input.brandReady;
}

export function firstPostProgress(steps: FirstPostStep[]): { done: number; total: number; next?: FirstPostStep } {
  const done = steps.filter((step) => step.done).length;
  return { done, total: steps.length, next: steps.find((step) => !step.done) };
}

export function firstPostDismissedKey(brandId: string): string {
  return `kairo:first-post-guide:dismissed:${brandId}`;
}
