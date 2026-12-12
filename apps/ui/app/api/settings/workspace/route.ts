import { cookies } from "next/headers";
import { NextResponse } from "next/server";

const origin = () => (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
const noStore = { "cache-control": "private, no-store" };
function problem(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: noStore });
}
function id(value: unknown) {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,200}$/.test(value) ? encodeURIComponent(value) : undefined;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const action = params.get("action");
  const workspaceId = id(params.get("workspaceId"));
  if (action === "alerts") return proxy("/account/alert-preferences");
  if (!workspaceId) return problem("Choose a workspace first.");
  if (action === "billing") return proxy(`/workspaces/${workspaceId}/sandbox-billing`);
  if (action === "team") return proxy(`/workspaces/${workspaceId}/team`);
  if (action === "export") return proxy(`/workspaces/${workspaceId}/summary-export`, "GET", undefined, true);
  return problem("Unknown workspace action.");
}

export async function POST(request: Request) {
  const sentOrigin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  // The browser supplies Fetch Metadata; the framework's reconstructed origin can
  // differ from the browser-facing origin behind the app's reverse proxy.
  if ((site && site !== "same-origin") || (!site && sentOrigin && sentOrigin !== new URL(request.url).origin)) {
    return problem("Use Kairo to make this change.", 403);
  }
  const input = await request.json().catch(() => null) as Record<string,unknown> | null;
  if (!input) return problem("Enter workspace details first.");
  if (input.action === "accept") return proxy("/workspace-invitations/accept", "POST", { code: input.code });
  if (input.action === "alerts") return proxy("/account/alert-preferences", "PUT", {
    approvalRequired: input.approvalRequired, publishingFailed: input.publishingFailed, connectionRequired: input.connectionRequired,
  });
  const workspaceId = id(input.workspaceId);
  if (!workspaceId) return problem("Choose a workspace first.");
  const workspace = `/workspaces/${workspaceId}`;
  if (input.action === "billing-checkout") return proxy(`${workspace}/sandbox-billing/checkout`, "POST");
  if (input.action === "billing-portal") return proxy(`${workspace}/sandbox-billing/portal`, "POST");
  if (input.action === "invite") return proxy(`${workspace}/invitations`, "POST", { email: input.email });
  const targetId = id(input.targetId);
  if (input.action === "revoke" && targetId) return proxy(`${workspace}/invitations/${targetId}`, "DELETE");
  if (input.action === "access" && targetId) return proxy(`${workspace}/members/${targetId}`, "PATCH", { change: input.change });
  const brandId = id(input.brandId);
  if (input.action === "archive-brand" && brandId) return proxy(`/brands/${brandId}/archive`, "POST", { confirmation: input.confirmation });
  if (input.action === "delete-brand" && brandId) return proxy(`/brands/${brandId}`, "DELETE", { confirmation: input.confirmation });
  if (input.action === "delete-empty") return proxy(`${workspace}/empty`, "DELETE", { confirmation: input.confirmation });
  return problem("Unknown workspace action.");
}

async function proxy(path: string, method = "GET", body?: unknown, download = false) {
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return problem("Sign in to manage workspace access.", 401);
  try {
    const response = await fetch(`${origin()}/api/v1${path}`, { method, cache: "no-store",
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (response.status === 204) return NextResponse.json({ ok: true }, { headers: noStore });
    const data = await response.json().catch(() => null);
    if (!response.ok) return problem(data?.detail ?? "Kairo could not complete this workspace action.", response.status);
    return NextResponse.json(data, { status: response.status, headers: {
      ...noStore, ...(download ? { "content-disposition": 'attachment; filename="kairo-workspace-summary.json"' } : {}),
    } });
  } catch { return problem("Workspace controls are temporarily unavailable. Try again.", 502); }
}
