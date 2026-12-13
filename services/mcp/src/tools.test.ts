import { describe, expect, it, vi } from "vitest";
import { callKairoTool, handleJsonRpc, KAIRO_MCP_TOOLS, type KairoMcpDataPort } from "./tools";
import { snapshotDataPort } from "./server";

const data: KairoMcpDataPort = {
  brandFacts: async () => [{ fieldKey: "offer", value: "Chicken Biryani €10 in store", status: "confirmed" }],
  ideas: async (_brand, limit) => [{ id: "i1", title: "Biryani Friday", status: "new" }].slice(0, limit),
  drafts: async () => [{ id: "d1", title: "Hero dish", format: "post", status: "awaiting-approval" }],
  calendar: async () => [{ id: "c1", title: "Hero dish", scheduledFor: "2026-12-14T10:00:00Z", status: "approved" }],
  createDraft: vi.fn(async () => ({ id: "d2", status: "draft" })),
};

describe("kairo MCP manifest", () => {
  it("is read-only except one approval-gated draft tool; no publish tool exists", () => {
    const writes = KAIRO_MCP_TOOLS.filter((tool) => !tool.annotations.readOnlyHint);
    expect(writes.map((tool) => tool.name)).toEqual(["kairo.draft_create"]);
    expect(writes[0]?.requiresApproval).toBe(true);
    expect(KAIRO_MCP_TOOLS.some((tool) => /publish|schedule|send|post_now/.test(tool.name))).toBe(false);
    for (const tool of KAIRO_MCP_TOOLS) {
      expect(tool.inputSchema).toMatchObject({ type: "object" });
    }
  });
});

describe("kairo MCP tool calls", () => {
  it("serves brand facts, ideas, drafts and calendar read-only", async () => {
    for (const [name, args] of [
      ["kairo.brand_facts", { brandId: "b1" }],
      ["kairo.ideas", { brandId: "b1", limit: 5 }],
      ["kairo.drafts", { brandId: "b1" }],
      ["kairo.calendar", { brandId: "b1", from: "2026-12-14T00:00:00Z", to: "2026-12-15T00:00:00Z" }],
    ] as const) {
      const result = await callKairoTool({ data }, name, { ...args });
      expect(result.isError).toBeUndefined();
      expect(JSON.parse(result.content[0]!.text).brandId).toBe("b1");
    }
    const facts = await callKairoTool({ data }, "kairo.brand_facts", { brandId: "b1" });
    expect(facts.content[0]!.text).toContain("€10");
  });

  it("validates arguments and unknown tools", async () => {
    expect((await callKairoTool({ data }, "kairo.nope", {})).isError).toBe(true);
    expect((await callKairoTool({ data }, "kairo.ideas", {})).isError).toBe(true);
    expect((await callKairoTool({ data }, "kairo.ideas", { brandId: "b", limit: 999 })).isError).toBe(true);
    expect((await callKairoTool({ data }, "kairo.calendar",
      { brandId: "b", from: "2026-12-15T00:00:00Z", to: "2026-12-14T00:00:00Z" })).isError).toBe(true);
  });

  it("approval gate: writes refuse by default, refuse unverified, pass verified", async () => {
    const args = { brandId: "b1", title: "T", caption: "C", format: "post", approvalId: "ap-1" };
    const refused = await callKairoTool({ data }, "kairo.draft_create", args);
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toContain("Writes are disabled");

    const unverified = await callKairoTool(
      { data, allowWrites: true, approvals: { verify: async () => false } },
      "kairo.draft_create", args);
    expect(unverified.isError).toBe(true);
    expect(unverified.content[0]!.text).toContain("Approval not found");
    expect(data.createDraft).not.toHaveBeenCalled();

    const approved = await callKairoTool(
      { data, allowWrites: true, approvals: { verify: async ({ approvalId }) => approvalId === "ap-1" } },
      "kairo.draft_create", args);
    expect(approved.isError).toBeUndefined();
    expect(approved.content[0]!.text).toContain("Nothing was published");
    expect(data.createDraft).toHaveBeenCalledOnce();
  });
});

describe("kairo MCP JSON-RPC", () => {
  it("initializes, lists tools, calls tools, ignores notifications", async () => {
    const options = { data };
    const init = await handleJsonRpc(options, {
      jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" },
    });
    expect(init).toMatchObject({ id: 1, result: { protocolVersion: "2024-11-05", serverInfo: { name: "kairo-mcp" } } });

    const list = await handleJsonRpc(options, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect((list?.result as { tools: unknown[] }).tools).toHaveLength(KAIRO_MCP_TOOLS.length);

    const call = await handleJsonRpc(options, {
      jsonrpc: "2.0", id: 3, method: "tools/call",
      params: { name: "kairo.drafts", arguments: { brandId: "b1" } },
    });
    expect(JSON.stringify(call)).toContain("Hero dish");

    expect(await handleJsonRpc(options, { jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    const unknown = await handleJsonRpc(options, { jsonrpc: "2.0", id: 4, method: "resources/list" });
    expect(unknown).toMatchObject({ error: { code: -32601 } });
  });

  it("snapshot port filters calendar by range", async () => {
    const port = snapshotDataPort({
      brands: { b1: { calendar: [
        { id: "a", title: "A", scheduledFor: "2026-12-14T10:00:00Z", status: "approved" },
        { id: "b", title: "B", scheduledFor: "2026-12-20T10:00:00Z", status: "approved" },
      ] } },
    });
    const entries = await port.calendar("b1", "2026-12-14T00:00:00Z", "2026-12-15T00:00:00Z");
    expect(entries.map((entry) => entry.id)).toEqual(["a"]);
    expect(await port.brandFacts("missing")).toEqual([]);
  });
});
