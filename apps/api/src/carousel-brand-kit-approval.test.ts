import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PgCarouselStudioStore } from "./carousel-studio-postgres";

describe("new Carousel Brand Kit style", () => {
  it.each(["inferred", "confirmed"])("treats a %s palette according to its approval state", async (paletteState) => {
    const query = vi.fn(async (sql: string) => {
      if (sql.includes("select b.workspace_id")) return { rows: [{ workspace_id: "workspace" }] };
      if (sql.includes("c.supporting_claim_ids campaign_claim_ids")) {
        return { rows: [{
          format: "carousel", topic: "Everyday routines", audience: "New riders", hook_type: "Checklist",
          cta: "Save this guide", content: "Check the owner’s manual first.",
          supporting_claim_ids: ["claim"], content_version_id: "v1",
        }] };
      }
      return { rows: [] };
    });
    const pool = { connect: async () => ({ query, release() {} }) } as unknown as Pool;
    const brandBrain = vi.fn(async () => [
      { fieldKey: "content.color-direction", state: paletteState, value: "Sampled palette #112233, #445566, #778899" },
      { fieldKey: "content.imagery-direction", state: "stale", value: "Do not apply this" },
      { fieldKey: "content.visual-direction", state: "confirmed", value: "Natural daylight and clear separation" },
    ]);
    const store = new PgCarouselStudioStore(pool, undefined, undefined, undefined, brandBrain);
    const upsert = vi.spyOn(store, "upsert").mockImplementation(async () => ({} as Awaited<ReturnType<typeof store.upsert>>));

    await store.bootstrap("owner", "brand", "campaign", "asset");

    expect(brandBrain).toHaveBeenCalledWith("owner", "brand");
    const style = upsert.mock.calls[0]?.[4].style;
    expect(style).toMatchObject({ styleId: "brand-brain", visualDirection: "Natural daylight and clear separation" });
    expect(style).not.toHaveProperty("imageryDirection");
    if (paletteState === "confirmed") {
      expect(style).toMatchObject({ background: [17, 34, 51], foreground: [68, 85, 102], accent: [119, 136, 153] });
    } else {
      for (const key of ["background", "foreground", "accent"]) expect(style).not.toHaveProperty(key);
    }
  });
});
