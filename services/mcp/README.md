# Kairo MCP server

Read-only Kairo brand data for MCP clients over stdio JSON-RPC, with one
approval-gated draft-creation tool and deliberately no publish tool.
See `docs/ORACLE-WORKER-MCP-COMPETITOR.md` for the full contract.

```bash
KAIRO_MCP_DATA_FILE=/path/to/snapshot.json npm start   # read-only
npm test && npm run typecheck
```

Client config example: `mcp.json`.
