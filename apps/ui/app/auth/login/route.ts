import { NextRequest, NextResponse } from "next/server";
import { oidcAudience, oidcClient, oidcClientSecret, oidcConfiguration, oidcFailureDiagnostic } from "../../../lib/auth";
import { encodeOidcTransaction, OIDC_TRANSACTION_COOKIE, OIDC_TRANSACTION_MAX_AGE_SECONDS } from "../../../lib/auth-session";
import { authenticationRetry, safeSignInDestination } from "../../../lib/auth-retry";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const returnTo = safeSignInDestination(request.nextUrl.searchParams.get("returnTo"));
  try {
    const oidc = oidcClient();
    const configuration = await oidcConfiguration();
    const codeVerifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    const parameters = {
      redirect_uri: new URL("/auth/callback", request.url).href,
      scope: "openid profile email",
      audience: oidcAudience(),
      code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
      code_challenge_method: "S256",
      state,
    };
    const response = NextResponse.redirect(oidc.buildAuthorizationUrl(configuration, parameters));
    response.cookies.set(OIDC_TRANSACTION_COOKIE, encodeOidcTransaction({ state, codeVerifier, returnTo, createdAt: Date.now() }, oidcClientSecret()), {
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      sameSite: "lax",
      path: "/auth",
      maxAge: OIDC_TRANSACTION_MAX_AGE_SECONDS,
    });
    return response;
  } catch {
    console.error("OIDC authentication failure", oidcFailureDiagnostic("login"));
    return authenticationRetry(request, "unavailable", returnTo);
  }
}
