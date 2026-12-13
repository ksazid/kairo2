/**
 * Kairo MCP server — stdio JSON-RPC (newline-delimited).
 *
 * Run:  node --experimental-strip-types services/mcp/src/server.ts
 *   or via the built bundle once wired into the API deployment.
 *
 * Env:
 *   KAIRO_MCP_DATA_FILE   JSON snapshot { brands: { [brandId]: { facts,
 *                         ideas, drafts, calendar } } } for local/dev use.
 *                         Production wiring injects an API-backed port.
 *   KAIRO_MCP_ALLOW_WRITES=1  enables approval-gated write tools. Without
 *                         an approval verifier wired in, writes still
 *                         refuse — this entrypoint ships read-only.
 *
 * stdout is the protocol channel: logs go to stderr only.
 */
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { handleJsonRpc, type JsonRpcRequest, type KairoMcpDataPort } from "./tools.ts";

interface SnapshotBrand {
  facts?: Array<{ fieldKey: string; value: string; status: string }>;
  ideas?: Array<{ id: string; title: string; hook?: string; status: string }>;
  drafts?: Array<{ id: string; title: string; format: string; status: string; caption?: string }>;
  calendar?: Array<{ id: string; title: string; scheduledFor: string; status: string }>;
}

export function snapshotDataPort(snapshot: { brands?: Record<string, SnapshotBrand> }): KairoMcpDataPort {
  const brand = (brandId: string): SnapshotBrand => snapshot.brands?.[brandId] ?? {};
  return {
    brandFacts: async (brandId) => brand(brandId).facts ?? [],
    ideas: async (brandId, limit) => (brand(brandId).ideas ?? []).slice(0, limit),
    drafts: async (brandId, limit) => (brand(brandId).drafts ?? []).slice(0, limit),
    calendar: async (brandId, from, to) =>
      (brand(brandId).calendar ?? []).filter((entry) => entry.scheduledFor >= from && entry.scheduledFor <= to),
  };
}

async function main(): Promise<void> {
  let snapshot: { brands?: Record<string, SnapshotBrand> } = {};
  const dataFile = process.env.KAIRO_MCP_DATA_FILE?.trim();
  if (dataFile) {
    snapshot = JSON.parse(await readFile(dataFile, "utf8")) as typeof snapshot;
  } else {
    process.stderr.write("kairo-mcp: no KAIRO_MCP_DATA_FILE set; serving empty read-only data\n");
  }
  const options = {
    data: snapshotDataPort(snapshot),
    // Read-only entrypoint: no approval verifier is wired here, so the
    // write gate in tools.ts refuses even if this flag is set.
    allowWrites: process.env.KAIRO_MCP_ALLOW_WRITES === "1",
  };
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let request: JsonRpcRequest;
    try {
      request = JSON.parse(line) as JsonRpcRequest;
    } catch {
      process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`);
      continue;
    }
    const response = await handleJsonRpc(options, request);
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error: unknown) => {
    process.stderr.write(`kairo-mcp fatal: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
