/**
 * Kairo MCP tools: read-only by default, writes behind an approval gate.
 *
 * Exposed to MCP clients (Claude Code, Cursor, …) over stdio JSON-RPC.
 * Design rules:
 * - Read tools return confirmed brand facts, ideas, drafts and calendar —
 *   the same grounded data the UI shows. No secrets, tokens or raw
 *   credentials are ever in a tool result.
 * - There is deliberately NO publish/schedule/send tool. Publishing stays
 *   behind Kairo's own hash-approval flow in the product UI.
 * - Write tools exist in the manifest but are refused unless the server
 *   was started with writes enabled AND the call carries an approval the
 *   injected verifier accepts (owner approved this exact action in Kairo).
 *   An MCP client cannot self-approve by setting a flag.
 */

export interface KairoMcpDataPort {
  brandFacts(brandId: string): Promise<Array<{ fieldKey: string; value: string; status: string }>>;
  ideas(brandId: string, limit: number): Promise<Array<{ id: string; title: string; hook?: string; status: string }>>;
  drafts(brandId: string, limit: number): Promise<Array<{ id: string; title: string; format: string; status: string; caption?: string }>>;
  calendar(brandId: string, from: string, to: string): Promise<Array<{ id: string; title: string; scheduledFor: string; status: string }>>;
  /** Only reached after the approval gate passes. Creates a DRAFT, never publishes. */
  createDraft?(brandId: string, input: { title: string; caption: string; format: string }): Promise<{ id: string; status: string }>;
}

export interface ApprovalVerifier {
  /** True only if a human approved this exact tool+arguments in Kairo. */
  verify(input: { tool: string; brandId: string; approvalId: string }): Promise<boolean>;
}

export interface KairoMcpOptions {
  data: KairoMcpDataPort;
  allowWrites?: boolean;
  approvals?: ApprovalVerifier;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  /** Kairo extension: write tools need owner approval, enforced server-side. */
  requiresApproval?: boolean;
}

const brandId = { type: "string", description: "Kairo brand id" } as const;
const limit = { type: "integer", minimum: 1, maximum: 50, default: 10 } as const;

export const KAIRO_MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "kairo.brand_facts",
    description: "Confirmed Brand Brain facts for a brand (audience, offers, voice, never-say rules). Read-only.",
    inputSchema: { type: "object", properties: { brandId }, required: ["brandId"] },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: "kairo.ideas",
    description: "Current content ideas/signals for a brand. Read-only.",
    inputSchema: { type: "object", properties: { brandId, limit }, required: ["brandId"] },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: "kairo.drafts",
    description: "Draft posts (post/carousel/Reel) and their review status. Read-only; approving/publishing happens in Kairo, not here.",
    inputSchema: { type: "object", properties: { brandId, limit }, required: ["brandId"] },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: "kairo.calendar",
    description: "Scheduled/approved calendar entries between two ISO dates. Read-only.",
    inputSchema: {
      type: "object",
      properties: { brandId, from: { type: "string", format: "date-time" }, to: { type: "string", format: "date-time" } },
      required: ["brandId", "from", "to"],
    },
    annotations: { readOnlyHint: true, destructiveHint: false },
  },
  {
    name: "kairo.draft_create",
    description: "Create a new DRAFT for owner review. Requires owner approval in Kairo (approvalId) and a write-enabled server. Never publishes.",
    inputSchema: {
      type: "object",
      properties: {
        brandId,
        title: { type: "string", maxLength: 200 },
        caption: { type: "string", maxLength: 2200 },
        format: { type: "string", enum: ["post", "carousel", "reel"] },
        approvalId: { type: "string", description: "Approval issued in Kairo for this exact draft" },
      },
      required: ["brandId", "title", "caption", "format", "approvalId"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    requiresApproval: true,
  },
] as const;

export interface McpToolResult {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
}

export async function callKairoTool(
  options: KairoMcpOptions,
  name: string,
  args: Record<string, unknown>,
): Promise<McpToolResult> {
  const tool = KAIRO_MCP_TOOLS.find((candidate) => candidate.name === name);
  if (!tool) return errorResult(`Unknown tool: ${name}`);
  try {
    const brand = requiredString(args, "brandId");
    switch (name) {
      case "kairo.brand_facts":
        return jsonResult({ brandId: brand, facts: await options.data.brandFacts(brand) });
      case "kairo.ideas":
        return jsonResult({ brandId: brand, ideas: await options.data.ideas(brand, boundedLimit(args.limit)) });
      case "kairo.drafts":
        return jsonResult({ brandId: brand, drafts: await options.data.drafts(brand, boundedLimit(args.limit)) });
      case "kairo.calendar": {
        const from = requiredString(args, "from");
        const to = requiredString(args, "to");
        if (!Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to)) || from > to) {
          return errorResult("from/to must be ISO timestamps with from <= to");
        }
        return jsonResult({ brandId: brand, entries: await options.data.calendar(brand, from, to) });
      }
      case "kairo.draft_create": {
        // Approval gate: server opt-in + human approval verified server-side.
        if (!options.allowWrites || !options.approvals || !options.data.createDraft) {
          return errorResult("Writes are disabled on this MCP server. Create drafts in Kairo, or start the server with writes enabled and owner approval.");
        }
        const approvalId = requiredString(args, "approvalId");
        const approved = await options.approvals.verify({ tool: name, brandId: brand, approvalId });
        if (!approved) return errorResult("Approval not found or does not cover this draft. Ask the owner to approve it in Kairo first.");
        const created = await options.data.createDraft(brand, {
          title: requiredString(args, "title").slice(0, 200),
          caption: requiredString(args, "caption").slice(0, 2200),
          format: oneOf(args.format, ["post", "carousel", "reel"]),
        });
        return jsonResult({ brandId: brand, draft: created, note: "Draft created for owner review. Nothing was published." });
      }
      default:
        return errorResult(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : "Tool call failed");
  }
}

/** Minimal JSON-RPC 2.0 handler for the MCP stdio transport. */
export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const SUPPORTED_PROTOCOLS = ["2025-03-26", "2024-11-05"];

export async function handleJsonRpc(
  options: KairoMcpOptions,
  request: JsonRpcRequest,
): Promise<Record<string, unknown> | null> {
  const isNotification = request.id === undefined;
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: request.id ?? null, result });
  const fail = (code: number, message: string) =>
    ({ jsonrpc: "2.0", id: request.id ?? null, error: { code, message } });
  if (request.jsonrpc !== "2.0" || typeof request.method !== "string") {
    return isNotification ? null : fail(-32600, "Invalid Request");
  }
  switch (request.method) {
    case "initialize": {
      const requested = request.params?.protocolVersion;
      const protocolVersion = typeof requested === "string" && SUPPORTED_PROTOCOLS.includes(requested)
        ? requested : SUPPORTED_PROTOCOLS[0];
      return reply({
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "kairo-mcp", version: "0.1.0" },
        instructions: "Read-only Kairo brand data. Writes need owner approval in Kairo; there is no publish tool.",
      });
    }
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: KAIRO_MCP_TOOLS });
    case "tools/call": {
      const name = request.params?.name;
      if (typeof name !== "string") return fail(-32602, "tools/call requires a tool name");
      const args = (request.params?.arguments ?? {}) as Record<string, unknown>;
      return reply(await callKairoTool(options, name, args));
    }
    default:
      // Notifications (initialized, cancelled, …) get no response.
      return isNotification ? null : fail(-32601, `Method not found: ${request.method}`);
  }
}

function jsonResult(value: unknown): McpToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

function errorResult(message: string): McpToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

function requiredString(args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || !value.trim()) throw new Error(`${name} is required`);
  return value.trim();
}

function boundedLimit(value: unknown): number {
  if (value === undefined) return 10;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 50) {
    throw new Error("limit must be an integer between 1 and 50");
  }
  return value;
}

function oneOf(value: unknown, allowed: string[]): string {
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new Error(`format must be one of ${allowed.join(", ")}`);
  }
  return value;
}
