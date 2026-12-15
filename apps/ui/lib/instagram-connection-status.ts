export type InstagramChannelLike = {
  id: string; channel: string; displayName?: string; accountRef?: string;
  status: string; username?: string;
};
export type InstagramConnectionStatus = {
  state: "connected" | "reconnect-required" | "link-only" | "not-connected";
  label: string;
  connectedHandle?: string;
  expectedHandle?: string;
  mismatch: boolean;
  warning?: string;
  channelId?: string;
};
export const INSTAGRAM_PROFESSIONAL_GUIDANCE =
  "Instagram must be a Professional or Creator account linked to a Facebook Page. Private or personal accounts cannot connect through Meta — switch the account type in Instagram settings, link it to your Facebook Page, then connect again.";
export function instagramHandleFromUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value.trim());
    if (!/(^|\.)instagram\.com$/i.test(url.hostname)) return undefined;
    const handle = url.pathname.split("/").filter(Boolean)[0]?.replace(/^@/, "").toLowerCase();
    return handle && !["p", "reel", "reels", "stories", "explore", "accounts"].includes(handle) ? handle : undefined;
  } catch {
    const m = value.trim().match(/^@?([a-z0-9._]{1,30})$/i);
    return m?.[1]?.toLowerCase();
  }
}
export function normalizeInstagramHandle(value?: string | null): string | undefined {
  if (!value) return undefined;
  const fromUrl = instagramHandleFromUrl(value);
  if (fromUrl) return fromUrl;
  const m = value.trim().match(/@([a-z0-9._]{1,30})/i) ?? value.trim().match(/^([a-z0-9._]{1,30})$/i);
  return m?.[1]?.toLowerCase();
}
/** Single source of truth: channel_accounts rows decide connection;
 *  a pasted Instagram link alone is never "connected". */
export function instagramConnectionStatus(input: {
  channels?: InstagramChannelLike[];
  brandLink?: string | null;
  sourceUrls?: Array<string | undefined>;
}): InstagramConnectionStatus {
  const expectedHandle = instagramHandleFromUrl(input.brandLink)
    ?? input.sourceUrls?.map((u) => instagramHandleFromUrl(u)).find(Boolean);
  const ig = (input.channels ?? []).filter((c) => c.channel === "instagram");
  const active = ig.find((c) => c.status === "connected") ?? ig.find((c) => c.status === "reconnect-required");
  if (active) {
    const connectedHandle = normalizeInstagramHandle(active.username) ?? normalizeInstagramHandle(active.displayName);
    const mismatch = Boolean(expectedHandle && connectedHandle && expectedHandle !== connectedHandle);
    const state = active.status === "connected" ? "connected" : "reconnect-required";
    return {
      state, channelId: active.id, connectedHandle, expectedHandle, mismatch,
      label: state === "connected"
        ? `Connected${connectedHandle ? ` as @${connectedHandle}` : ""}`
        : `Reconnect required${connectedHandle ? ` for @${connectedHandle}` : ""}`,
      ...(mismatch ? { warning: `Wrong account connected: this brand link is @${expectedHandle}, but Kairo is connected as @${connectedHandle}. Disconnect in Settings → Channels, then reconnect with @${expectedHandle}. Publishing would go to @${connectedHandle}.` } : {}),
    };
  }
  if (expectedHandle) return {
    state: "link-only", expectedHandle, mismatch: false,
    label: `Link added (@${expectedHandle}) — not connected`,
  };
  return { state: "not-connected", mismatch: false, label: "Not connected" };
}
export function candidateMismatchWarning(candidateUsername: string | undefined, expectedHandle: string | undefined): string | undefined {
  const handle = normalizeInstagramHandle(candidateUsername);
  if (!handle || !expectedHandle || handle === expectedHandle) return undefined;
  return `This is @${handle}, but the brand link you added is @${expectedHandle}. Connecting it means analysis and publishing use @${handle}, not @${expectedHandle}.`;
}
