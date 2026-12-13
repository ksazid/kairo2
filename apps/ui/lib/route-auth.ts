export function protectedReturnTo(pathname: string, search = ""): string {
  const path = pathname.startsWith("/") ? pathname : "/";
  const query = search.startsWith("?") ? search : search ? `?${search}` : "";
  return `${path}${query}`;
}

export function loginPath(returnTo: string): string {
  return `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}

// Exact in-repository illustrations only. Next's image optimizer fetches
// these without an account cookie. Never wildcard user files or upload paths.
const bundledIllustrations = new Set([
  "/malta-car.webp", "/malta-drive.webp", "/malta-harbour.webp", "/car-keys.webp",
]);

export function isPublicRoute(pathname: string): boolean {
  return bundledIllustrations.has(pathname) || pathname === "/auth" || pathname.startsWith("/auth/") || pathname.startsWith("/_next/") || pathname === "/welcome" || pathname === "/favicon.ico" || pathname === "/robots.txt" || pathname === "/sitemap.xml";
}
