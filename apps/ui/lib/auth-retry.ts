import { NextResponse, type NextRequest } from "next/server";
import { OIDC_TRANSACTION_COOKIE, safeReturnTo } from "./auth-session";

type SignInFailure = "unavailable" | "expired" | "failed";

export function safeSignInDestination(input: string | null | undefined) {
  const destination = safeReturnTo(input);
  const { pathname } = new URL(destination, "https://kairo.invalid");
  return /^\/(?:auth|api)(?:\/|$)/.test(pathname) ? "/" : destination;
}

export function authenticationRetry(request: NextRequest, reason: SignInFailure, returnTo?: string | null) {
  const target = new URL("/auth/retry", request.url);
  target.searchParams.set("reason", reason);
  target.searchParams.set("returnTo", safeSignInDestination(returnTo));
  const response = NextResponse.redirect(target);
  response.headers.set("cache-control", "no-store");
  response.cookies.set(OIDC_TRANSACTION_COOKIE, "", {
    httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: "/auth", maxAge: 0,
  });
  return response;
}
