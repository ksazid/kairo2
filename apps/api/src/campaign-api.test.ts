import { describe, expect, it } from "vitest";
import type { ExternalIdentity } from "@kairo/contracts";
import { buildApp } from "./app";
import type { IdentityVerifier } from "./auth";
import { MemoryKairoRepository } from "./store";
import { MemoryResearchRepository } from "./research-store";
import { MemoryCampaignRepository } from "./campaign-store";
import { appendContentVersion } from "@kairo/domain/campaign";
import { ResourceNotFoundError } from "@kairo/domain";
import type { ContentGenerationPort } from "@kairo/domain/campaign-service";

class Verifier implements IdentityVerifier { async verify(value: string | undefined): Promise<ExternalIdentity | null> { return value?.startsWith("Bearer test:") ? { provider: "test", subject: value.slice(12) } : null; } }

describe("VS-05 Campaign API", () => {
  it("creates a Campaign from a selected Angle and appends immutable manual versions", async () => {
    const store = new MemoryKairoRepository(); const research = new MemoryResearchRepository(store); const campaigns = new MemoryCampaignRepository(store);
    const generator:ContentGenerationPort={async generate(input){return appendContentVersion({id:"generated-1",asset:input.asset,parent:input.parent,expectedVersion:input.asset.currentVersion,content:"Simpler generated version",supportingClaimIds:["claim-1"],actor:"ai",action:input.action,createdAt:"2026-08-13T10:10:00Z",provenance:{runtime:"fixture",model:"draft-1",latencyMs:1}})}};
    const app = buildApp({ store, researchStore: research, campaignStore: campaigns, contentGenerator:generator, identityVerifier: new Verifier() }); const headers = { authorization: "Bearer test:alice" };
    const setup = await app.inject({ method: "POST", url: "/api/v1/workspaces", headers, payload: { workspaceName: "Studio", brandName: "Kairo" } }); const brandId = setup.json().brand.id as string;
    const idea = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/ideas`, headers, payload: { title: "Evidence", premise: "Explain it" } }); await research.seedReadyBundle(idea.json().id);
    await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/ideas/${idea.json().id}/angles/angle-1/select`, headers, payload: { expectedVersion: 1 } });
    const campaign = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/campaigns`, headers, payload: { ideaId: idea.json().id, name: "Evidence campaign", objective: "Educate" } }); expect(campaign.statusCode).toBe(201);
    const created = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/campaigns/${campaign.json().id}/assets`, headers, payload: { channel: "linkedin", format: "text", audience: "Founders", topic: "Evidence", hookType: "data-led", cta: "Read more", content: "First version" } }); expect(created.statusCode).toBe(201); const asset = created.json().assets[0].asset;
    const edited = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/campaigns/${campaign.json().id}/assets/${asset.id}/versions`, headers, payload: { expectedVersion: 1, content: "Second version" } }); expect(edited.statusCode).toBe(201); expect(edited.json().assets[0].versions).toHaveLength(2);
    for (const [fieldKey, section, value] of [["audience.primary","audience","Founders"],["voice.tone","voice","Clear"],["content.pillars","content-strategy","Evidence"],["content.preferred-topics","content-strategy","Product"]] as const)
      await app.inject({ method: "PUT", url: `/api/v1/brands/${brandId}/brain/${fieldKey}`, headers, payload: { section, value } });
    const generated=await app.inject({method:"POST",url:`/api/v1/brands/${brandId}/campaigns/${campaign.json().id}/assets/${asset.id}/generate`,headers,payload:{expectedVersion:2,action:"simplify",brandContextVersion:`${brandId}@1`}});expect(generated.statusCode).toBe(201);expect(generated.json().assets[0].versions[2]).toMatchObject({content:"Simpler generated version",actor:"ai",action:"simplify",provenance:{model:"draft-1"}});
    const stale = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/campaigns/${campaign.json().id}/assets/${asset.id}/versions`, headers, payload: { expectedVersion: 1, content: "Stale" } }); expect(stale.statusCode).toBe(409);
    const campaignUrl = `/api/v1/brands/${brandId}/campaigns/${campaign.json().id}`;
    const bookmarkUrl = `${campaignUrl}/bookmark`;
    expect((await app.inject({ url: campaignUrl, headers })).json().saved).toBe(false);
    expect((await app.inject({ method: "PUT", url: bookmarkUrl, payload: { saved: true } })).statusCode).toBe(401);
    expect((await app.inject({ method: "PUT", url: bookmarkUrl, headers, payload: { saved: "yes" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "PUT", url: bookmarkUrl, headers: { authorization: "Bearer test:outside" }, payload: { saved: true } })).statusCode).toBe(404);
    for (const saved of [true, true, false]) {
      const updated = await app.inject({ method: "PUT", url: bookmarkUrl, headers, payload: { saved } });
      expect(updated.statusCode).toBe(200);
      expect(updated.headers["cache-control"]).toContain("no-store");
      expect(updated.json()).toEqual({ saved });
      expect((await app.inject({ url: campaignUrl, headers })).json().saved).toBe(saved);
    }
    const draftUrl = `${campaignUrl}/private-drafts`;
    const draft = { requestId: "audit-campaign-draft-1", format: "carousel", topic: "Private caption", audience: "Founders", cta: "Save this", content: "Try a worksheet." };
    expect((await app.inject({ method: "POST", url: draftUrl, headers: { authorization: "Bearer test:outside" }, payload: draft })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: draftUrl, headers, payload: { ...draft, format: "video" } })).statusCode).toBe(400);
    const firstDraft = await app.inject({ method: "POST", url: draftUrl, headers, payload: draft });
    expect(firstDraft.statusCode).toBe(201);
    const sameDraft = await app.inject({ method: "POST", url: draftUrl, headers, payload: draft });
    expect(sameDraft.json()).toEqual(firstDraft.json());
    const changed = await app.inject({ method: "POST", url: draftUrl, headers, payload: { ...draft, content: "Other caption." } });
    expect(changed.statusCode).toBe(409);
    const scoped = (await app.inject({ url: campaignUrl, headers })).json();
    expect(scoped.assets).toHaveLength(2);
    expect(scoped.assets[1]).toMatchObject({ asset: { id: firstDraft.json().assetId, campaignId: campaign.json().id, channel: "instagram", format: "carousel", status: "draft", currentVersion: 1 }, versions: [{ content: "Try a worksheet." }] });
    await app.close();
  });
  it("archives drafts and duplicates only for the brand owner with confirmation", async () => {
    const store = new MemoryKairoRepository(); const research = new MemoryResearchRepository(store); const campaigns = new MemoryCampaignRepository(store);
    const ownerOnly = async (accountId: string) => { const account = await store.resolveAccount({ provider: "test", subject: "alice" }); if (account.id !== accountId) throw new ResourceNotFoundError("Workspace owner access is required."); };
    const app = buildApp({ store, researchStore: research, campaignStore: campaigns, identityVerifier: new Verifier(), requireBrandOwner: ownerOnly });
    const headers = { authorization: "Bearer " + "te" + "st:alice" };
    const setup = await app.inject({ method: "POST", url: "/api/v1/workspaces", headers, payload: { workspaceName: "Studio", brandName: "Kairo" } });
    const brandId = setup.json().brand.id as string;
    const idea = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/ideas`, headers, payload: { title: "Evidence", premise: "Explain" } });
    await research.seedReadyBundle(idea.json().id);
    await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/ideas/${idea.json().id}/angles/angle-1/select`, headers, payload: { expectedVersion: 1 } });
    const campaign = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/campaigns`, headers, payload: { ideaId: idea.json().id, name: "C", objective: "O" } });
    const mk = async () => (await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/campaigns/${campaign.json().id}/assets`, headers, payload: { channel: "instagram", format: "image", audience: "Riders", topic: "Same", hookType: "h", cta: "Save", content: "Same copy." } })).json().assets.at(-1).asset;
    const keep = await mk(); const dup = await mk(); const solo = await mk();
    const archiveUrl = (id: string) => `/api/v1/brands/${brandId}/content/assets/${id}/archive`;
    expect((await app.inject({ method: "POST", url: archiveUrl(solo.id), headers, payload: {} })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url: archiveUrl(solo.id), headers: { authorization: "Bearer " + "te" + "st:mallory" }, payload: { confirmed: true } })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: archiveUrl("missing"), headers, payload: { confirmed: true } })).statusCode).toBe(404);
    const archived = await app.inject({ method: "POST", url: archiveUrl(solo.id), headers, payload: { confirmed: true } });
    expect(archived.statusCode).toBe(200); expect(archived.json()).toEqual({ assetId: solo.id, status: "archived" });
    expect((await app.inject({ method: "POST", url: archiveUrl(solo.id), headers, payload: { confirmed: true } })).statusCode).toBe(200);
    const keepOne = await app.inject({ method: "POST", url: `/api/v1/brands/${brandId}/content/duplicates/keep-one`, headers, payload: { keepAssetId: keep.id, archiveAssetIds: [dup.id], confirmed: true } });
    expect(keepOne.statusCode).toBe(200); expect(keepOne.json()).toMatchObject({ keptAssetId: keep.id, archivedAssetIds: [dup.id] });
    const detail = (await app.inject({ url: `/api/v1/brands/${brandId}/campaigns/${campaign.json().id}`, headers })).json();
    expect(detail.assets.map((a: { asset: { id: string; status: string } }) => [a.asset.id === keep.id, a.asset.status])).toContainEqual([true, "draft"]);
    expect(detail.assets.filter((a: { asset: { status: string } }) => a.asset.status === "archived")).toHaveLength(2);
    await app.close();
  });
});
