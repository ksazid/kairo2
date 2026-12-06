import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";

const revision = 4;
const now = "2026-12-06T09:00:00Z";
function fixture({ count = 3, approved = false }: { count?: number; approved?: boolean } = {}) {
  const project = { id: "project", revision, workspace_id: "ws", supporting_claim_ids: ["claim-owned"] };
  const makeSlide = (id: string, position: number, role: string) => ({
    id, position, role, headline: "Headline", body: "Body", supporting_claim_ids: ["claim-owned"], revision: 1, updated_at: now
  });
  const slides = Array.from({ length: count }, (_, position) => makeSlide(
    position === count - 1 ? "cta" : `existing-${position}`, position,
    position === 0 ? "hook" : position === count - 1 ? "cta" : "list-item"));
  const staleRender = { id: "stale-render", project_revision: revision, status: "ready" };
  const query = vi.fn(async (sql: string, values: unknown[] = []) => {
    if (sql.includes("join workspace_memberships")) return { rows: [{ workspace_id: "ws" }] };
    if (sql.includes("for update")) return { rows: [project] };
    if (sql.startsWith("select 1 from carousel_rendered_approvals")) return { rowCount: approved ? 1 : 0 };
    if (sql.includes("from carousel_project_slides")) return { rows: [...slides].sort((a, b) => a.position - b.position) };
    if (sql.startsWith("update carousel_project_slides")) {
      slides.find(slide => slide.id === values[1])!.position = Number(values[2]);
    } else if (sql.startsWith("insert into carousel_project_slides")) {
      slides.push({ ...makeSlide(String(values[1]), Number(values[2]), "list-item"), headline: String(values[3]), body: String(values[4]), supporting_claim_ids: JSON.parse(String(values[5])) });
    } else if (sql.startsWith("update carousel_projects")) {
      project.revision++;
    } else if (sql.startsWith("select * from carousel_projects")) {
      return { rows: [project] };
    } else if (sql.includes("from carousel_rendered_asset_versions")) {
      return { rows: [staleRender] };
    } else if (sql.includes("from carousel_rendered_approvals")) {
      return { rows: [] };
    } else if (!["begin", "commit", "rollback"].includes(sql)) {
      throw new Error(`Unexpected SQL: ${sql}`);
    }
    return { rows: [] };
  });
  const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool;
  return { query, store: new PgCarouselStudioStore(pool, () => new Date(now), () => "new") };
}

describe("add carousel slide", () => {
  const copy = { headline: "Pair the detail", body: "Say which side and part you photographed." };
  it("adds a fourth slide before CTA and invalidates the stale preview", async () => {
    const { store, query } = fixture();
    const view = await store.addSlide("account", "brand", "campaign", "asset", revision, copy);
    expect(view).toMatchObject({ assetVersion: revision + 1, renderVersionId: "", status: "draft" });
    expect(view.slides.map(slide => [slide.id, slide.position])).toEqual([["existing-0", 0], ["existing-1", 1], ["slide-new", 2], ["cta", 3]]);
    expect(view.slides[2]).toMatchObject({ ...copy, supportingClaimIds: ["claim-owned"] });
    expect(query).toHaveBeenCalledWith("commit");
  });
  it.each([
    [{ approved: true }, revision, "immutable"],
    [{ count: 10 }, revision, "at most 10"],
    [{}, revision - 1, "version conflict"],
  ] as const)("rejects an invalid edit without moving the CTA", async (options, expected, message) => {
    const { store, query } = fixture(options);
    await expect(store.addSlide("account", "brand", "campaign", "asset", expected, copy)).rejects.toThrow(message);
    expect(query.mock.calls.some(([sql]) => sql.startsWith("update carousel_project_slides"))).toBe(false);
  });
});
