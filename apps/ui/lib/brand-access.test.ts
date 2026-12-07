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

  it.each([429, 502, 503, 504])("keeps a persistent session failure (%s) distinct from signed out", async (status) => {
    const fetcher = vi.fn(async () => json({ detail: "internal fixture" }, status));
    await expect(loadUsing(fetcher)).rejects.toBeInstanceOf(BrandDirectoryUnavailable);
    expect(fetcher).toHaveBeenCalledTimes(status === 429 ? 1 : 2);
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
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://api.example/api/v1/session", "https://api.example/api/v1/workspaces/a/brands",
      "https://api.example/api/v1/workspaces/b/brands", "https://api.example/api/v1/workspaces/b/brands",
    ]);
  });

  it("retries a transient session failure once without retrying a successful directory read", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ detail: "private response" }, 503))
      .mockResolvedValueOnce(json({ workspaces: [{ id: "workspace-a" }] }))
      .mockResolvedValueOnce(json([{ id: "brand-a", name: "Alpha" }]));
    const recovered = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await expect(loadUsing(fetcher)).resolves.toMatchObject({ authenticated: true, brands: [{ id: "brand-a" }] });
      expect(fetcher.mock.calls.map(([path, init]) => [path, init.method])).toEqual([
        ["https://api.example/api/v1/session", "GET"],
        ["https://api.example/api/v1/session", "GET"],
        ["https://api.example/api/v1/workspaces/workspace-a/brands", "GET"],
      ]);
      expect(recovered.mock.calls).toEqual([[{
        event: "workspace_directory_recovered", stage: "session", kind: "http", status: 503,
        attempts: 2, elapsedMs: expect.any(Number),
      }]]);
    } finally { recovered.mockRestore(); }
  });

  it("retries only the Brand list after a transient socket failure", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(json({ workspaces: [{ id: "workspace-a" }] }))
      .mockRejectedValueOnce(new TypeError("private connection detail"))
      .mockResolvedValueOnce(json([{ id: "brand-a", name: "Alpha" }]));
    await expect(loadUsing(fetcher)).resolves.toMatchObject({ brands: [{ id: "brand-a" }] });
    expect(fetcher.mock.calls[1]?.[0]).toBe(fetcher.mock.calls[2]?.[0]);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it.each([400, 429, 500])("does not retry HTTP %s", async status => {
    const fetcher = vi.fn().mockResolvedValue(json({}, status));
    await expect(loadUsing(fetcher)).rejects.toBeInstanceOf(BrandDirectoryUnavailable);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("can recover from an individual read timeout while the shared deadline remains live", async () => {
    const overall = new AbortController();
    const firstRead = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout")
      .mockReturnValueOnce(overall.signal)
      .mockReturnValueOnce(firstRead.signal);
    try {
      const fetcher = vi.fn().mockImplementationOnce(async () => {
        firstRead.abort();
        throw new DOMException("aborted", "TimeoutError");
      }).mockResolvedValueOnce(json({ workspaces: [] }));
      await expect(loadUsing(fetcher)).resolves.toMatchObject({ authenticated: true });
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(overall.signal.aborted).toBe(false);
    } finally { timeout.mockRestore(); }
  });

  it("does not retry when the shared deadline aborts during the first read", async () => {
    const overall = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(overall.signal);
    try {
      const fetcher = vi.fn().mockImplementationOnce(async () => {
        overall.abort();
        throw new DOMException("aborted", "AbortError");
      });
      await expect(loadUsing(fetcher)).rejects.toBeInstanceOf(BrandDirectoryUnavailable);
      expect(fetcher).toHaveBeenCalledTimes(1);
    } finally { timeout.mockRestore(); }
  });

  it("never retries malformed data or exposes the response in diagnostics", async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ internals: "do not log" }));
    const failed = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(loadUsing(fetcher)).rejects.toBeInstanceOf(BrandDirectoryUnavailable);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(failed.mock.calls).toEqual([[{
        event: "workspace_directory_unavailable", stage: "session", kind: "invalid-response", status: 200,
        attempts: 1, elapsedMs: expect.any(Number),
      }]]);
    } finally { failed.mockRestore(); }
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
