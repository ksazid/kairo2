import { createRemoteJWKSet, jwtVerify } from "jose";
import type { ExternalIdentity } from "@kairo/contracts";

export interface IdentityVerifier {
  verify(authorizationHeader: string | undefined): Promise<ExternalIdentity | null>;
  verifiedEmail?(authorizationHeader: string | undefined, identity: ExternalIdentity): Promise<string | undefined>;
}

export interface OidcJwtVerifierOptions {
  issuer: string;
  audience: string;
  jwksUri: string;
}

export function normalizeOidcIssuer(value: string): string {
  const issuer = value.trim();
  return issuer.endsWith("/") ? issuer : `${issuer}/`;
}

function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token) return null;
  return token;
}

export class OidcJwtVerifier implements IdentityVerifier {
  private readonly jwks;
  private readonly options: OidcJwtVerifierOptions;

  constructor(options: OidcJwtVerifierOptions) {
    this.options = { ...options, issuer: normalizeOidcIssuer(options.issuer) };
    this.jwks = createRemoteJWKSet(new URL(options.jwksUri));
  }

  async verify(authorizationHeader: string | undefined): Promise<ExternalIdentity | null> {
    const token = bearerToken(authorizationHeader);
    if (!token) return null;

    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: this.options.issuer,
        audience: this.options.audience,
      });
      if (!payload.sub) return null;
      return {
        provider: this.options.issuer,
        subject: payload.sub,
        ...(typeof payload.email === "string" ? { email: payload.email } : {}),
        ...(payload.email_verified === true ? { emailVerified: true } : {}),
        ...(typeof payload.name === "string" ? { displayName: payload.name } : {}),
      };
    } catch (error) {
      if (process.env.KAIRO_AUTH_DIAGNOSTICS === "true") {
        const reason = error instanceof Error ? error.name : "unknown";
        console.warn(JSON.stringify({ event: "KAIRO_OIDC_TOKEN_REJECTED", reason, issuer: this.options.issuer, audience: this.options.audience }));
      }
      return null;
    }
  }
  async verifiedEmail(authorizationHeader: string | undefined, identity: ExternalIdentity): Promise<string | undefined> {
    if (identity.provider !== this.options.issuer) return;
    if (identity.emailVerified === true && identity.email) return identity.email;
    const token = bearerToken(authorizationHeader);
    const endpoint = new URL("userinfo", this.options.issuer);
    if (!token || endpoint.protocol !== "https:" || endpoint.username || endpoint.password) return;
    try {
      const response = await fetch(endpoint, { headers: { authorization: `Bearer ${token}`, accept: "application/json" },
        redirect: "error", signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) return;
      const body = await response.json() as { sub?: unknown; email?: unknown; email_verified?: unknown };
      if (body.sub === identity.subject && body.email_verified === true && typeof body.email === "string") return body.email;
    } catch { /* Missing verification must never grant membership. */ }
  }

}
