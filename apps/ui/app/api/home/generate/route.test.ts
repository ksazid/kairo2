import { beforeEach, describe, expect, it, vi } from "vitest";

const { startHomeCreation, getHomeCreation } = vi.hoisted(() => ({
  startHomeCreation: vi.fn(),
  getHomeCreation: vi.fn(),
}));

vi.mock("../../../../lib/api", () => ({ startHomeCreation, getHomeCreation }));

import { POST } from "./route";

describe("home generation route", () => {
  beforeEach(() => {
    startHomeCreation.mockReset();
    getHomeCreation.mockReset();
  });

  it("starts opportunity development before asking for any optional visual asset", async () => {
    startHomeCreation.mockResolvedValue({ id: "creation-1", status: "queued" });

    const response = await POST(new Request("http://localhost/api/home/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ brandId: "brand-1", opportunityId: "opportunity-1", format: "carousel" }),
    }));

    expect(response.status).toBe(202);
    await expect(response.json()).resolves.toEqual({ creationId: "creation-1", status: "queued" });
    expect(startHomeCreation).toHaveBeenCalledWith({ brandId: "brand-1", opportunityId: "opportunity-1", format: "carousel" });
  });

  it("passes a bounded brief and public source through the original creation route", async () => {
    startHomeCreation.mockResolvedValue({ id: "creation-2", status: "queued" });
    const input = {
      brandId: "brand-duke",
      format: "carousel",
      title: "Will the 390 Duke fit me?",
      editorialBrief: { theme: "Duke 390 Owner Lab", audience: "First-time buyers", useCase: "Check fit before a test ride", callToAction: "Save this checklist" },
    };
    const post = (body: object) => POST(new Request("http://localhost/api/home/generate", { method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify(body) }));
    expect((await post(input)).status).toBe(400);
    expect(startHomeCreation).not.toHaveBeenCalled();
    const source = "https://www.ktm.com/en-gb/models/naked-bike/2026-ktm-390-duke/technical-specifications.html";
    expect((await post({ ...input, source })).status).toBe(202);
    expect(startHomeCreation).toHaveBeenCalledWith({
      brandId: input.brandId, format: "carousel", title: input.title, source,
      direction: "Editorial brief:\nTheme: Duke 390 Owner Lab\nAudience: First-time buyers\nReader task: Check fit before a test ride\nCall to action: Save this checklist",
    });
    expect((await post({ ...input, source, supportingSource: source + "#fit" })).status).toBe(400);
    expect((await post({ ...input, source, supportingSource: "ftp://example.com/guide" })).status).toBe(400);
    expect((await post({ ...input, source, supportingSource: "https://example.com/other-guide#section" })).status).toBe(202);
    expect(startHomeCreation).toHaveBeenCalledTimes(2);
    expect(startHomeCreation).toHaveBeenLastCalledWith(expect.objectContaining({
      source,
      direction: expect.stringContaining("\n\nSecond evidence link: https://example.com/other-guide"),
    }));
  });

});
