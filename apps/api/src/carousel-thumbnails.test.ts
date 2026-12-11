import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";

function fakePool(rows: unknown[], scoped = true) {
  const query = vi.fn(async (sql: string, _values?: unknown[]) => {
    if (sql.includes("join workspace_memberships")) {
      return { rows: scoped ? [{ workspace_id: "workspace-1" }] : [] };
    }
    return { rows };
  });
  const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool;
  return { pool, query };
}

describe("carousel content-list thumbnails", () => {
  it("signs the rendered thumbnail per asset without leaking object keys", async () => {
    const { pool, query } = fakePool([
      { asset_id: "asset-1", storage_provider: "private", object_key: "renders/a/thumbnail.png", slide_count: 5, approved: true, render_version: 3 },
      // A second row for the same asset (older render) must not win.
      { asset_id: "asset-1", storage_provider: "private", object_key: "renders/a-old/thumbnail.png", slide_count: 4, approved: false, render_version: 2 },
      { asset_id: "asset-2", storage_provider: "private", object_key: "renders/b/slide-0.jpg", slide_count: 3, approved: false, render_version: 1 },
    ]);
    const sign = vi.fn(async ({ objectKey }: { objectKey: string }) => `https://cdn.example.com/${objectKey}?sig=1`);
    const store = new PgCarouselStudioStore(pool, undefined, undefined, { sign });

    const thumbnails = await store.listContentThumbnails("account-1", "brand-1");

    expect(thumbnails).toEqual([
      { assetId: "asset-1", slideCount: 5, previewUrl: "https://cdn.example.com/renders/a/thumbnail.png?sig=1" },
      { assetId: "asset-2", slideCount: 3, previewUrl: "https://cdn.example.com/renders/b/slide-0.jpg?sig=1" },
    ]);
    expect(sign).toHaveBeenCalledTimes(2);
    expect(sign).toHaveBeenCalledWith(expect.objectContaining({ expiresInSeconds: 900 }));
    for (const thumbnail of thumbnails) expect(thumbnail).not.toHaveProperty("objectKey");

    // Tenant scope and render choice are enforced in the query itself:
    // workspace/brand params, current content version, ready renders only,
    // approved render or current project revision.
    const [, values] = query.mock.calls.at(-1)!;
    expect(values).toEqual(["workspace-1", "brand-1"]);
    const sql = String(query.mock.calls.at(-1)![0]);
    expect(sql).toContain("v.version=a.current_version");
    expect(sql).toContain("v.id=p.content_version_id");
    expect(sql).toContain("r.status='ready'");
    expect(sql).toContain("r.id=approval.rendered_version_id");
    expect(sql).toContain("r.project_revision=p.revision");
    expect(sql).toContain("coalesce(r.thumbnail_object_key,first_slide.object_key)");
  });

  it("returns nothing when no signer is configured, after checking scope", async () => {
    const { pool, query } = fakePool([]);
    const store = new PgCarouselStudioStore(pool);
    await expect(store.listContentThumbnails("account-1", "brand-1")).resolves.toEqual([]);
    expect(query).toHaveBeenCalledOnce();
  });

  it("rejects an account without access to the brand", async () => {
    const { pool } = fakePool([], false);
    const sign = vi.fn(async () => "https://cdn.example.com/x");
    const store = new PgCarouselStudioStore(pool, undefined, undefined, { sign });
    await expect(store.listContentThumbnails("outsider", "brand-1")).rejects.toThrow(/Brand not found/);
    expect(sign).not.toHaveBeenCalled();
  });
});
