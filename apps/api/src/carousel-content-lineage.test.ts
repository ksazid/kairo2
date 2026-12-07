import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";
import { PgPublishingRepository } from "./publishing-postgres-store";

const priorProject = {
  id: "prior", revision: 3, content_asset_id: "asset", content_version_id: "v1",
  template_id: "kairo-brand", structure: "listicle", cover_hook: "Saved cover",
  caption: "Old caption", cta: "Save this", supporting_claim_ids: ["claim"], style: { styleId: "owner" },
};
const slides = ["hook", "list-item", "cta"].map((role, i) => ({
  id: `slide-${i}`, role, position: i, headline: i === 0 ? "Saved cover" : `Saved slide ${i}`,
  body: "Reviewed slide body", supporting_claim_ids: ["claim"], updated_at: "2026-12-04T05:30:00Z",
}));
const nextProject = { ...priorProject, id: "carousel-next", revision: 1, caption: "Current caption", content_version_id: "v2" };
function fixture(options: { currentId?: string; hasCurrentDraft?: boolean } = {}) {
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    if (sql.includes("select b.workspace_id")) return { rows: [{ workspace_id: "workspace" }] };
    if (sql.includes("c.supporting_claim_ids campaign_claim_ids")) {
      return { rows: [{ content_version_id: "v2", content: "Current caption", format: "carousel", supporting_claim_ids: ["claim"] }] };
    }
    if (sql.includes("select id,template_id")) return { rows: [priorProject] };
    if (sql.includes("select * from carousel_projects") && sql.includes("id=$3") && values?.[2] === "prior") return { rows: [priorProject] };
    if (sql.includes("max(version)")) return { rows: [{ version: 4 }] };
    if (sql.includes("for update of a")) return { rows: [{ id: options.currentId ?? "v2" }] };
    if (sql.includes("content_version_id=$5") && sql.includes("select *")) return { rows: options.hasCurrentDraft ? [nextProject] : [] };
    if (sql.includes("select * from carousel_projects where id=$1")) return { rows: [nextProject] };
    if (sql.includes("select * from carousel_project_slides")) return { rows: slides };
    return { rows: [] };
  });
  const pool = { connect: async () => ({ query, release() {} }) } as unknown as Pool;
  return { query, store: new PgCarouselStudioStore(pool, undefined, () => "next"), pool };
}

describe("carousel projects follow the exact caption version", () => {
  it("copies the edited slides into a new draft without moving or copying prior approvals", async () => {
    const { query, store } = fixture();
    const result = await store.bootstrap("owner", "brand", "campaign", "asset");
    expect(result).toMatchObject({ id: "carousel-next", status: "draft", renderVersionId: "", slides: expect.arrayContaining([expect.objectContaining({ headline: "Saved cover" })]) });
    const insert = query.mock.calls.find(([sql]) => sql.includes("insert into carousel_projects"));
    expect(insert?.[1]?.slice(0, 5)).toEqual(["carousel-next", "workspace", "brand", "campaign", "asset"]);
    expect(insert?.[1]?.slice(5, 10)).toEqual(["v2", "listicle", "Saved cover", "Current caption", "Save this"]);
    expect(query.mock.calls.filter(([sql]) => sql.includes("insert into carousel_project_slides"))).toHaveLength(3);
    expect(query.mock.calls.some(([sql]) => /update carousel_projects|insert into carousel_rendered_approvals/.test(sql))).toBe(false);
  });

  it("does not apply an opt-in to a draft that inherits an earlier slide project", async () => {
    const { query, store } = fixture();
    await store.bootstrap("owner", "brand", "campaign", "asset", "kairo-editorial-v1");
    const insert = query.mock.calls.find(([sql]) => sql.includes("insert into carousel_projects"));
    expect(insert?.[1]?.[11]).toBe("kairo-brand");
  });

  it("keeps an existing current draft on repeated bootstrap", async () => {
    const { query, store } = fixture({ hasCurrentDraft: true });
    expect(await store.bootstrap("owner", "brand", "campaign", "asset")).toMatchObject({ id: "carousel-next" });
    expect(query.mock.calls.some(([sql]) => /insert into carousel_projects|delete from carousel_project_slides/.test(sql))).toBe(false);
  });

  it("rejects a caption changed concurrently instead of inserting a stale project", async () => {
    const { query, store } = fixture({ currentId: "v3" });
    await expect(store.bootstrap("owner", "brand", "campaign", "asset")).rejects.toThrow("current Content Version");
    expect(query.mock.calls.some(([sql]) => sql.includes("insert into carousel_projects"))).toBe(false);
  });

  it("requires the current version when looking up a publishable approval", async () => {
    const { query, pool } = fixture();
    await expect(new PgPublishingRepository(pool).getRenderedMediaApproval("owner", "brand", "asset")).resolves.toBeNull();
    const [sql, params] = query.mock.calls.find(([statement]) => statement.includes("from carousel_rendered_approvals")) ?? [];
    expect(params).toEqual(["workspace", "brand", "asset"]);
    expect(sql).toContain("cv.version=ca.current_version and cv.id=p.content_version_id");
  });
});
