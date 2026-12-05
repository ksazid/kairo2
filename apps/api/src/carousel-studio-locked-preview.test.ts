import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";

describe("approved carousel previews", () => {
  it("signs only an approved render, and not a newer draft or unknown render ID", async () => {
    const query = vi.fn(async (sql: string, values: string[]) => {
      if (sql.includes("join workspace_memberships")) return { rows: [{ workspace_id: "workspace" }] };
      if (sql.includes("join content_assets")) return { rows: [{ id: "project", content_asset_id: "asset", content_version_id: "version-3", revision: 6 }] };
      if (sql.includes("from carousel_project_slides")) return { rows: [{ id: "slide", position: 0, headline: "Approved card", updated_at: "2026-12-05T12:00:00Z", supporting_claim_ids: [] }] };
      if (sql.includes("from carousel_rendered_asset_versions")) return { rows: [
        { id: "newer-draft", status: "ready", storage_provider: "private" },
        { id: "approved", status: "ready", storage_provider: "private" },
      ] };
      if (sql.includes("from carousel_rendered_approvals")) return { rows: [{ rendered_version_id: "approved", approved_at: "2026-12-05T12:00:00Z" }] };
      if (sql.includes("from carousel_rendered_slide_assets")) return { rows: [{ slide_id: "slide", object_key: `${values[0]}/slide.jpg` }] };
      throw new Error("Unexpected query");
    });
    const sign = vi.fn(async ({ objectKey }: { objectKey: string }) => `https://cdn.example.com/${objectKey}`);
    const pool = { connect: async () => ({ query, release: vi.fn() }) } as unknown as Pool;
    const store = new PgCarouselStudioStore(pool, undefined, undefined, { sign });
    const view = await store.getReview("account", "brand", "campaign", "asset", "approved");
    expect(view).toMatchObject({ contentVersionId: "version-3", renderVersionId: "approved", status: "approved",
      slides: [{ renderedUrl: "https://cdn.example.com/approved/slide.jpg" }] });
    expect(sign).toHaveBeenCalledOnce();
    const wrong = await store.getReview("account", "brand", "campaign", "asset", "newer-draft");
    expect(wrong).toMatchObject({ renderVersionId: "", status: "draft" });
    expect(wrong.slides[0]).not.toHaveProperty("renderedUrl");
    expect(sign).toHaveBeenCalledOnce();
  });
});
