import { describe, expect, it, vi } from "vitest";
import { BrandDirectoryUnavailable, loadAccessibleBrandDirectory, resolveAccessibleBrand, workspaceForBrand } from "./brand-access";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("Kairo UI v2 Brand access", () => {
  it("loads Brands from every workspace in the authenticated session", async () => {
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const path = String(url);
      if (path.endsWith("/api/v1/session")) {
        return json({
          account: { id: "account-1", displayName: "Member" },
          workspaces: [
            { id: "workspace-a", name: "A", role: "owner" },
            { id: "workspace-b", name: "B", role: "member" },
          ],
        });
      }
      if (path.endsWith("/workspaces/workspace-a/brands")) return json([{ id: "brand-a", name: "Alpha" }]);
      if (path.endsWith("/workspaces/workspace-b/brands")) return json([{ id: "brand-b", name: "Beta" }]);
      return json({}, 404);
    });

    const directory = await loadAccessibleBrandDirectory({ token: "token", apiBase: "https://api.example", fetcher: fetcher as typeof fetch });

    expect(directory.authenticated).toBe(true);
    expect(directory.brands).toEqual([
      { id: "brand-a", workspaceId: "workspace-a", name: "Alpha" },
      { id: "brand-b", workspaceId: "workspace-b", name: "Beta" },
    ]);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  const loadUsing = (fetcher: ReturnType<typeof vi.fn>) =>
    loadAccessibleBrandDirectory({ token: "token", apiBase: "https://api.example", fetcher: fetcher as typeof fetch });

  it.each([401, 403])("signs out only when the session response is %s", async (status) => {
    const fetcher = vi.fn().mockResolvedValue(json({}, status));
    await expect(loadUsing(fetcher)).resolves.toEqual({ authenticated: false, workspaces: [], brands: [] });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([429, 502, 503, 504])("keeps a temporary session failure (%s) distinct from signed out", async (status) => {
    await expect(loadUsing(vi.fn().mockResolvedValue(json({ detail: "internal fixture" }, status))))
      .rejects.toBeInstanceOf(BrandDirectoryUnavailable);
  });

  it("handles a rejected read without leaking the underlying error", async () => {
    await expect(loadUsing(vi.fn().mockRejectedValue(new Error("internal connection detail"))))
      .rejects.toThrow("Kairo could not load your workspace. Try again shortly.");
  });

  it("preserves a genuinely empty authenticated account", async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ account: { id: "acct" }, workspaces: [] }));
    await expect(loadUsing(fetcher)).resolves.toMatchObject({ authenticated: true, brands: [], workspaces: [] });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("fails closed if any workspace list is unavailable rather than selecting another Brand", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith("/session")) return json({ workspaces: [{ id: "a" }, { id: "b" }] });
      return url.includes("/a/") ? json([{ id: "first", name: "First" }]) : json({}, 503);
    });
    await expect(loadUsing(fetcher)).rejects.toBeInstanceOf(BrandDirectoryUnavailable);
    const signals = fetcher.mock.calls.map((call) => (call as unknown as [string, RequestInit])[1].signal);
    expect(new Set(signals).size).toBe(1);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });

  it("resolves a selected Brand in a non-primary workspace", () => {
    const brands = [
      { id: "brand-a", workspaceId: "workspace-a", name: "Alpha" },
      { id: "brand-b", workspaceId: "workspace-b", name: "Beta" },
    ];
    const workspaces = [
      { id: "workspace-a", name: "A", role: "owner" as const },
      { id: "workspace-b", name: "B", role: "member" as const },
    ];

    const selected = resolveAccessibleBrand(brands, "brand-b");
    expect(selected?.name).toBe("Beta");
    expect(workspaceForBrand(workspaces, selected)?.id).toBe("workspace-b");
  });

  it("does not silently replace an inaccessible requested Brand with the first Brand", () => {
    const brands = [{ id: "brand-a", workspaceId: "workspace-a", name: "Alpha" }];
    expect(resolveAccessibleBrand(brands, "brand-missing")).toBeNull();
    expect(resolveAccessibleBrand(brands)?.id).toBe("brand-a");
  });
});
