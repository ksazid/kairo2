import { formatEditorialBrief } from "@kairo/contracts";
import { describe, expect, it, vi } from "vitest";
import type { ExternalIdentity } from "@kairo/contracts";
import type { IdentityVerifier } from "./auth";
import { buildApp } from "./app";
import { MemoryKairoRepository } from "./store";
import { MemoryResearchRepository } from "./research-store";
import { MemoryCampaignRepository } from "./campaign-store";
import { MemoryReviewRepository } from "./review-store";

class Verifier implements IdentityVerifier {
  async verify(value: string | undefined): Promise<ExternalIdentity | null> {
    return value?.startsWith("Bearer test:") ? { provider: "test", subject: value.slice(12) } : null;
  }
}

describe("VS-06 Review API", () => {
  it("reviews and binds human approval to the current version", async () => {
    const store = new MemoryKairoRepository();
    const research = new MemoryResearchRepository(store);
    const campaigns = new MemoryCampaignRepository(store);
    const reviews = new MemoryReviewRepository(store);
    const app = buildApp({
      store,
      researchStore: research,
      campaignStore: campaigns,
      reviewStore: reviews,
      criticEvaluator: { async evaluate() { return { passed: true, score: 90, findings: [] }; } },
      identityVerifier: new Verifier(),
    });
    const headers = { authorization: "Bearer test:alice" };
    const setup = await app.inject({ method: "POST", url: "/api/v1/workspaces", headers, payload: { workspaceName: "Studio", brandName: "Kairo" } });
    const brand = setup.json().brand.id;
    const idea = await app.inject({ method: "POST", url: `/api/v1/brands/${brand}/ideas`, headers, payload: { title: "Evidence", premise: "Explain" } });
    await research.seedReadyBundle(idea.json().id);
    await app.inject({ method: "POST", url: `/api/v1/brands/${brand}/ideas/${idea.json().id}/angles/angle-1/select`, headers, payload: { expectedVersion: 1 } });
    const campaign = await app.inject({ method: "POST", url: `/api/v1/brands/${brand}/campaigns`, headers, payload: { ideaId: idea.json().id, name: "Campaign", objective: "Educate" } });
    const made = await app.inject({
      method: "POST",
      url: `/api/v1/brands/${brand}/campaigns/${campaign.json().id}/assets`,
      headers,
      payload: { channel: "linkedin", format: "text", audience: "Founders", topic: "Evidence", hookType: "data", cta: "Read", content: "Supported" },
    });
    const asset = made.json().assets[0].asset;
    const reviewed = await app.inject({
      method: "POST",
      url: `/api/v1/brands/${brand}/campaigns/${campaign.json().id}/assets/${asset.id}/review`,
      headers,
      payload: { expectedVersion: 1, brandContextVersion: `${brand}@1`, revisionCycle: 0 },
    });
    expect(reviewed.statusCode).toBe(201);
    expect(reviewed.json().status).toBe("passed");
    const approved = await app.inject({
      method: "POST",
      url: `/api/v1/brands/${brand}/campaigns/${campaign.json().id}/assets/${asset.id}/approve`,
      headers,
      payload: { expectedVersion: 1, destination: { channel: "linkedin", accountRef: "company-page" } },
    });
    expect(approved.statusCode).toBe(201);
    expect(approved.json()).toMatchObject({ version: 1, destination: { channel: "linkedin" } });
    const approvedStatus = await app.inject({ method: "GET", url: `/api/v1/brands/${brand}/assets/${asset.id}/review-status`, headers });
    expect(approvedStatus.json()).toMatchObject({ approval: { version: 1 }, approvals: [{ version: 1 }] });

    const edited = await app.inject({
      method: "POST",
      url: `/api/v1/brands/${brand}/campaigns/${campaign.json().id}/assets/${asset.id}/versions`,
      headers,
      payload: { expectedVersion: 1, content: "Supported revision" },
    });
    expect(edited.statusCode).toBe(201);
    const reviewedV2 = await app.inject({
      method: "POST",
      url: `/api/v1/brands/${brand}/campaigns/${campaign.json().id}/assets/${asset.id}/review`,
      headers,
      payload: { expectedVersion: 2, brandContextVersion: `${brand}@1`, revisionCycle: 0 },
    });
    expect(reviewedV2.statusCode).toBe(201);
    const currentStatus = await app.inject({ method: "GET", url: `/api/v1/brands/${brand}/assets/${asset.id}/review-status`, headers });
    expect(currentStatus.json()).toMatchObject({ review: { version: 2 }, approval: null, approvals: [] });
    await app.close();
  });
  it("recovers a stale claim on a fresh version without mutating its research or approval", async () => {
    const store = new MemoryKairoRepository();
    const research = new MemoryResearchRepository(store);
    const campaigns = new MemoryCampaignRepository(store);
    const reviews = new MemoryReviewRepository(store);
    const critic = vi.fn(async () => ({ passed: true, score: 90, findings: [] }));
    const app = buildApp({ store, researchStore: research, campaignStore: campaigns, reviewStore: reviews, criticEvaluator: { evaluate: critic }, identityVerifier: new Verifier() });
    try {
      const headers = { authorization: "Bearer test:alice" };
      async function post(url: string, payload: object) { return app.inject({ method: "POST", url, headers, payload }); }
      const brand = (await post("/api/v1/workspaces", { workspaceName: "Studio", brandName: "Kairo" })).json().brand.id;
      const base = `/api/v1/brands/${brand}`;
      const idea = (await post(`${base}/ideas`, { title: "Evidence", premise: "Explain" })).json().id;
      await research.seedReadyBundle(idea);
      const realRead = research.getIdeaBundle.bind(research);
      vi.spyOn(research, "getIdeaBundle").mockImplementation(async (...args) => {
        const bundle = await realRead(...args);
        if (!bundle?.research) return bundle;
        const archive = bundle.research.claims[0]!;
        bundle.research.claims = [
          { ...archive, freshness: "stale", text: "The service costs ten euros." },
          { ...archive, id: "fresh-claim", text: "The current price list separates labour from parts.", evidenceIds: ["fresh-evidence"] },
        ];
        bundle.research.evidence.push({ id: "fresh-evidence", sourceUrl: "https://example.com/current", sourceTitle: "Current price list", retrievedAt: "2026-09-10T08:00:00Z" });
        bundle.angles = bundle.angles.map((angle) => ({ ...angle, supportingClaimIds: [archive.id, "fresh-claim"] }));
        return bundle;
      });
      expect((await post(`${base}/ideas/${idea}/angles/angle-1/select`, { expectedVersion: 1 })).statusCode).toBe(200);
      const campaign = (await post(`${base}/campaigns`, { ideaId: idea, name: "Campaign", objective: "Educate" })).json();
      const asset = (await post(`${base}/campaigns/${campaign.id}/assets`, { channel: "linkedin", format: "text", audience: "Owners", topic: "Price lists", hookType: "question", cta: "Save this", content: "The service costs ten euros." })).json().assets[0].asset;
      const path = `${base}/campaigns/${campaign.id}/assets/${asset.id}`;
      const review = (version: number) => post(`${path}/review`, { expectedVersion: version, brandContextVersion: `${brand}@1`, revisionCycle: 0 });
      const approve = (version: number) => post(`${path}/approve`, { expectedVersion: version, destination: { channel: "linkedin", accountRef: "company-page" } });
      const rejected = await review(1);
      expect(rejected.statusCode).toBe(201);
      expect(rejected.json()).toMatchObject({ status: "revision-required", truth: { findings: [expect.objectContaining({ code: "stale-evidence", evidence: { text: "The service costs ten euros.", freshness: "stale", sources: [expect.objectContaining({ sourceTitle: "Report" })] } })] } });
      expect(critic).not.toHaveBeenCalled();
      expect((await approve(1)).statusCode).toBeGreaterThanOrEqual(400);
      const options = await app.inject({ url: `${path}/claim-recovery?expectedVersion=1`, headers });
      expect(options.json()).toMatchObject({ version: 1, replacements: [{ id: "fresh-claim" }] });
      const foreign = await app.inject({ method: "POST", url: `${path}/claim-recovery`, headers: { authorization: "Bearer test:other" }, payload: { expectedVersion: 1, mode: "remove" } });
      expect(foreign.statusCode).toBe(404);
      expect((await post(`${path}/claim-recovery`, { expectedVersion: 1, mode: "replace", claimId: "claim-1" })).statusCode).toBeGreaterThanOrEqual(400);
      const recovery = await post(`${path}/claim-recovery`, { expectedVersion: 1, mode: "replace", claimId: "fresh-claim" });
      expect(recovery.statusCode).toBe(201);
      const [old, next] = recovery.json().assets[0].versions;
      expect(old).toMatchObject({ version: 1, content: "The service costs ten euros." });
      expect(next).toMatchObject({ version: 2, parentVersionId: old.id, supportingClaimIds: ["fresh-claim"], libraryAssetRefs: [] });
      expect(next.content).not.toMatch(/ten euros/);
      expect((await post(`${path}/claim-recovery`, { expectedVersion: 1, mode: "remove" })).statusCode).toBe(409);
      expect((await approve(2)).statusCode).toBeGreaterThanOrEqual(400);
      expect((await review(2)).json()).toMatchObject({ version: 2, status: "passed" });
      expect((await approve(2)).json()).toMatchObject({ version: 2, versionId: next.id });
    } finally { await app.close(); }
  });
  it("blocks editorial violations added later and records sourced claims for the exact compliant version", async () => {
    const store = new MemoryKairoRepository();
    const research = new MemoryResearchRepository(store);
    const campaigns = new MemoryCampaignRepository(store);
    const reviews = new MemoryReviewRepository(store);
    const evaluate = vi.fn(async () => ({ passed: true, score: 90, findings: [] }));
    const app = buildApp({ store, researchStore: research, campaignStore: campaigns, reviewStore: reviews, criticEvaluator: { evaluate }, identityVerifier: new Verifier() });
    try {
      const headers = { authorization: "Bearer test:editor" };
      async function post(url: string, payload: object) { return app.inject({ method: "POST", url, headers, payload }); }
      const brand = (await post("/api/v1/workspaces", { workspaceName: "Studio", brandName: "Kairo" })).json().brand.id;
      const base = `/api/v1/brands/${brand}`;
      const brief = { theme: "Product literacy", audience: "Product managers", useCase: "Read a changelog entry", callToAction: "Bookmark the checklist", restrictions: { omitDates: true, omitAnnouncements: true, excludedTerms: ["BYOK"] } };
      const idea = (await post(`${base}/ideas`, { title: "Read a changelog", premise: `Create useful Brand content

Input: Read a changelog

${formatEditorialBrief(brief)}

Source: https://example.com/report` })).json().id;
      await research.seedReadyBundle(idea);
      expect((await post(`${base}/ideas/${idea}/angles/angle-1/select`, { expectedVersion: 1 })).statusCode).toBe(200);
      const campaign = (await post(`${base}/campaigns`, { ideaId: idea, name: "Changelog", objective: "Educate" })).json();
      const made = await post(`${base}/campaigns/${campaign.id}/assets`, { channel: "linkedin", format: "text", audience: brief.audience, topic: "Read a changelog", hookType: "question", cta: brief.callToAction, content: "The November 12 update added BYOK." });
      expect(made.statusCode).toBe(201);
      const asset = made.json().assets[0].asset;
      const path = `${base}/campaigns/${campaign.id}/assets/${asset.id}`;
      const check = (version: number) => post(`${path}/review`, { expectedVersion: version, brandContextVersion: `${brand}@1`, revisionCycle: 0 });
      const approve = (version: number) => post(`${path}/approve`, { expectedVersion: version, destination: { channel: "linkedin", accountRef: "company-page" } });
      const blocked = await check(1);
      expect(blocked.statusCode).toBe(201);
      expect(blocked.json()).toMatchObject({ status: "revision-required", critic: { findings: expect.arrayContaining([expect.objectContaining({ code: "editorial-announcement-excluded", severity: "revision" }), expect.objectContaining({ code: "editorial-date-excluded", severity: "revision" }), expect.objectContaining({ code: "editorial-term-excluded", severity: "revision" })]) } });
      expect(evaluate).not.toHaveBeenCalled();
      expect((await approve(1)).statusCode).toBeGreaterThanOrEqual(400);
      expect((await post(`${path}/versions`, { expectedVersion: 1, content: "Open the report and compare the title with the change described. Bookmark the checklist." })).statusCode).toBe(201);
      const passed = await check(2);
      expect(passed.json()).toMatchObject({ version: 2, status: "passed", truth: { editorialClaims: [expect.objectContaining({ claimId: "claim-1", sources: [expect.objectContaining({ sourceUrl: "https://example.com/report" })] })] } });
      expect(evaluate).toHaveBeenCalledWith(expect.objectContaining({ editorial: expect.objectContaining({ brief }) }));
      expect((await approve(2)).json()).toMatchObject({ version: 2, versionId: passed.json().versionId });
    } finally { await app.close(); }
  });
});
