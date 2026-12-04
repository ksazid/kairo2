import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";

describe("carousel review text edits", () => {
  it.each([0, 1])("updates rendered cover copy only when slide position %s is the cover", async (position) => {
    const project = { id: "project", revision: 1, content_asset_id: "asset", style: {} };
    const queries = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("select b.workspace_id")) return { rows: [{ workspace_id: "workspace" }] };
      if (sql.includes("returning position")) return { rowCount: 1, rows: [{ position }] };
      if (sql.includes("select * from carousel_projects")) return { rows: [project] };
      return { rowCount: 0, rows: [] };
    });
    const pool = {
      connect: async () => ({ query: queries, release() {} }),
    } as unknown as Pool;
    const store = new PgCarouselStudioStore(pool);
    await store.editText("owner", "brand", "campaign", "asset", "slide", 1, {
      headline: "Will the Duke fit you?",
      body: "Check at the dealer.",
    });

    const coverEdit = queries.mock.calls.findIndex(([sql]) => sql.includes("set cover_hook"));
    const slideEdit = queries.mock.calls.findIndex(([sql]) => sql.includes("returning position"));
    const commit = queries.mock.calls.findIndex(([sql]) => sql === "commit");
    if (position === 0) {
      expect(queries.mock.calls[coverEdit]?.[1]).toEqual(["project", "Will the Duke fit you?"]);
      expect(coverEdit).toBeGreaterThan(slideEdit);
      expect(coverEdit).toBeLessThan(commit);
    } else {
      expect(coverEdit).toBe(-1);
    }
  });
});
