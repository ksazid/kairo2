/**
 * Flow B — guided setup, value first (chosen 2026-12-13).
 * Paste link → confirm 2 things → first week → connect last.
 * A front door over existing engines; no existing page is removed.
 */
import { freePosts, yesRightSteps } from "./value-first";

export type FlowBStepId = "link" | "confirm" | "week" | "connect";
export interface FlowBStep { id: FlowBStepId; label: string; hint: string; state: "done" | "current" | "next"; href: string }
export interface FlowBField { fieldKey: string; value: string; state: string }

export function flowBSteps(input: { brandId?: string; fields: FlowBField[] }): FlowBStep[] {
  const brand = input.brandId ? `?brand=${encodeURIComponent(input.brandId)}` : "";
  const hasBrand = Boolean(input.brandId);
  const yes = yesRightSteps(input.fields);
  const confirmed = yes.length > 0 && yes.every((s) => s.confirmed);
  const hasPosts = freePosts("brand", input.fields).length > 0;
  const done: Record<FlowBStepId, boolean> = {
    link: hasBrand,
    confirm: hasBrand && confirmed,
    week: hasBrand && confirmed && hasPosts,
    connect: false, // connecting is always the owner's last, explicit step
  };
  const order: Array<[FlowBStepId, string, string, string]> = [
    ["link", "Link + Instagram (optional)", "Website link, or connect Instagram to analyse your recent and best-performing posts", "/brands/new"],
    ["confirm", "Confirm 2 things", "Audience and offer — “Yes, that’s right”", `/setup${brand}`],
    ["week", "Your first week", "3 free posts, template inside each post", `/setup${brand}`],
    ["connect", "Connect to publish", "Only if you did not connect at step 1 — required only to publish", input.brandId ? `/channels/instagram/start?brand=${encodeURIComponent(input.brandId)}&returnTo=${encodeURIComponent(`/setup?brand=${input.brandId}`)}` : "/brands/new?connect=instagram"],
  ];
  const current = order.find(([id]) => !done[id])?.[0] ?? "connect";
  return order.map(([id, label, hint, href]) => ({
    id, label, hint, href,
    state: done[id] ? "done" : id === current ? "current" : "next",
  }));
}

/** Why Continue is disabled, in plain words — never a silent dead button. */
export function flowBBlockedReason(input: { brandId?: string; fields: FlowBField[] }): string | undefined {
  if (!input.brandId) return "Add your brand link first — it takes about a minute.";
  const yes = yesRightSteps(input.fields);
  if (yes.some((s) => s.value.startsWith("Not known yet")) || yes.length < 2) return "Kairo could not find an audience or offer yet. Answer the one audience question above, or review the source link.";
  if (!yes.every((s) => s.confirmed)) return "Confirm the audience and offer above to see your 3 free posts.";
  if (!freePosts("brand", input.fields).length) return "Confirm one product or offer so the free posts use real facts, nothing invented.";
  return undefined;
}
