import { describe, expect, it } from "vitest";
import { blockedAlternatePaths, blockedIdentityProposals, diagnoseBlocked, robotsAllowedPaths, salvageStructuredEvidence, sectorFromIdentity } from "./blocked-crawler";

const challenge = `<html><head><title>One moment, please...</title><script>setTimeout(()=>window.location.reload(),5000)</script></head><body>Please wait while your request is being verified...</body></html>`;
const prodent = `<html><head><title>Dentist in Malta – ProDent Care</title>
<meta name="description" content="ProDent Care provides dental care at two clinics in San Gwann and Siggiewi, Malta.">
<script type="application/ld+json">{"@type":"Dentist","name":"ProDent Care","addressLocality":"San Gwann"}</script>
<script src="https://cloudflare.example/turnstile.js"></script></head><body><main>${"Dental implants Invisalign whitening treatments. ".repeat(60)}</main></body></html>`;

describe("blocked crawler diagnosis (golden 2026-12-21 proof brands)", () => {
  it("Ta Frenc / Hair Haven reload challenge, D-Square JS shell, ProDent readable", () => {
    expect(diagnoseBlocked(challenge)).toBe("js-challenge");
    expect(diagnoseBlocked(`<html><head><title>D-Square Real Estate</title></head><body><div id="app"></div><script src="flutter.js"></script></body></html>`)).toBe("js-shell");
    expect(diagnoseBlocked(prodent)).toBe("readable");
    expect(diagnoseBlocked("", 403)).toBe("http-403");
    expect(diagnoseBlocked("", 429)).toBe("http-429");
    expect(diagnoseBlocked("", 200, "timeout")).toBe("timeout");
  });
  it("sector from identity: concatenated stems, honest generic", () => {
    expect(sectorFromIdentity("ProDent Care", "https://www.prodentcare.com.mt")).toBe("clinics");
    expect(sectorFromIdentity("Hair Haven", "https://hairhaven.mt")).toBe("salons-spas");
    expect(sectorFromIdentity("D-Square Real Estate Malta", "https://www.dsquare.com.mt")).toBe("real-estate");
    expect(sectorFromIdentity("Ta' Frenc", "https://www.tafrenc.mt")).toBe("generic");
    expect(sectorFromIdentity("Ursulino Valletta", "https://www.ursulinovalletta.com")).toBe("generic");
  });
  it("blocked proposals Suggested sector/cluster-offer/audience/tone, no invented location/price", () => {
    const p = blockedIdentityProposals("ProDent Care", "https://www.prodentcare.com.mt");
    expect(p.map((x) => x.fieldKey)).toEqual(["identity.sector", "identity.sector-pack-id", "identity.products-services", "audience.primary", "voice.tone"]);
    expect(p[2]!.value).toBe("Dental treatments");
    expect(p[1]!.value).toBe("clinics");
    expect(p[0]!.value).toContain("Clinics");
    expect(p.every((x) => x.sourceIds.length === 0 && /owner must confirm/.test(x.evidenceQuote))).toBe(true);
    expect(blockedIdentityProposals("Ta' Frenc", "https://www.tafrenc.mt")).toEqual([]);
  });
  it("robots: disallow honoured, challenge robots unreadable", () => {
    const allowed = robotsAllowedPaths("User-agent: *\nDisallow: /private\nAllow: /private/about\n");
    expect(allowed).not.toBeNull();
    expect(allowed!("/contact")).toBe(true);
    expect(allowed!("/private/x")).toBe(false);
    expect(robotsAllowedPaths(challenge)).toBeNull();
  });
  it("salvage structured evidence, challenge salvages nothing", () => {
    expect(salvageStructuredEvidence(prodent)).toContain("San Gwann");
    expect(salvageStructuredEvidence(challenge)).toBeUndefined();
  });
  it("alternate paths same-host targeted services/treatments, no pricing crawl", () => {
    const paths = blockedAlternatePaths("https://www.prodentcare.com.mt", ["https://www.prodentcare.com.mt/treatments/implants", "https://evil.example/contact"]);
    expect(paths[0]).toContain("/treatments/implants");
    expect(paths.some((p) => p.endsWith("/pricing"))).toBe(false);
    expect(paths.every((p) => p.startsWith("https://www.prodentcare.com.mt"))).toBe(true);
  });
});
