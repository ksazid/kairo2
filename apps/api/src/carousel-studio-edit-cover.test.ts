import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";

describe("carousel review text edits", () => {
  it.each([0, 1])("updates rendered cover copy only when slide position %s is the cover", async (position) => {
    const project = { id: "project", revision: 1, content_asset_id: "asset", style: {} };
    const queries = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("select b.workspace_id")) return { rows: [{ workspace_id: "workspace" }] };
      if (sql.includes("returning slide.position")) return { rowCount: 1, rows: [{ position }] };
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
    const slideEdit = queries.mock.calls.findIndex(([sql]) => sql.includes("returning slide.position"));
    const commit = queries.mock.calls.findIndex(([sql]) => sql === "commit");
    if (position === 0) {
      expect(queries.mock.calls[coverEdit]?.[1]).toEqual(["project", "Will the Duke fit you?"]);
      expect(coverEdit).toBeGreaterThan(slideEdit);
      expect(coverEdit).toBeLessThan(commit);
    } else {
      expect(coverEdit).toBe(-1);
    }
  });

  it.each([
    ["  TRY   THE OLD ACTION.  ", "Try the old action.", "Next step", "Try the new action."],
    ["Next step", "Context stays editable.", "Next step", "A different heading"],
    ["Distinct separately authored instruction.", "Try the old action.", "Next step", null],
  ])("keeps a mirrored CTA aligned without replacing distinct project copy", async (cta, previousBody, previousHeadline, expectedCta) => {
    const project = { id: "project", revision: 1, content_asset_id: "asset", style: {}, cta };
    const queries = vi.fn(async (sql: string, _values?: unknown[]) => {
      if (sql.includes("select b.workspace_id")) return { rows: [{ workspace_id: "workspace" }] };
      if (sql.includes("returning slide.position")) return { rows: [{ position: 2, role: "cta", previousBody, previousHeadline }] };
      if (sql.includes("select * from carousel_projects")) return { rows: [project] };
      return { rows: [] };
    });
    const pool = { connect: async () => ({ query: queries, release() {} }) } as unknown as Pool;
    await new PgCarouselStudioStore(pool).editText("owner", "brand", "campaign", "asset", "cta", 1,
      { headline: "A different heading", body: "Try the new action." });
    const edits = queries.mock.calls.filter(([sql]) => sql.includes("set cta=$2"));
    if (expectedCta) expect(edits.map(([,values])=>values)).toEqual([["project",expectedCta]]);
    else expect(edits).toHaveLength(0);
  });
});
