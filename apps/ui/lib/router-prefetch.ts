/**
 * True for Next.js router/RSC prefetch requests. Side-effecting route
 * handlers (for example OAuth starts) must not run for these: a prefetch
 * happens when a link merely becomes visible, not when the user clicks it.
 */
export function isRouterPrefetch(request: { headers: Headers; nextUrl: URL }): boolean {
  return request.headers.get("next-router-prefetch") === "1"
    || request.headers.has("rsc")
    || request.nextUrl.searchParams.has("_rsc")
    || request.headers.get("purpose") === "prefetch"
    || (request.headers.get("sec-purpose")?.includes("prefetch") ?? false);
}
