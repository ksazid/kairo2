export type BrandAccessAccount = {
  id: string;
  email?: string;
  displayName?: string;
};

export type BrandAccessWorkspace = {
  id: string;
  name: string;
  role: "owner" | "member";
};

export type AccessibleBrand = {
  id: string;
  workspaceId: string;
  name: string;
};

export type AccessibleBrandDirectory = {
  authenticated: boolean;
  account?: BrandAccessAccount;
  workspaces: BrandAccessWorkspace[];
  brands: AccessibleBrand[];
};

type FetchLike = typeof fetch;

export class BrandDirectoryUnavailable extends Error {
  constructor() {
    super("Kairo could not load your workspace. Try again shortly.");
    this.name = "BrandDirectoryUnavailable";
  }
}

async function readDirectoryResponse(fetcher: FetchLike, url: string, headers: HeadersInit, signal: AbortSignal) {
  try {
    return await fetcher(url, { cache: "no-store", headers, signal });
  } catch {
    throw new BrandDirectoryUnavailable();
  }
}

async function readDirectoryJson<T>(response: Response): Promise<T> {
  try {
    return await response.json() as T;
  } catch {
    throw new BrandDirectoryUnavailable();
  }
}

type SessionWorkspace = {
  id?: string;
  name?: string;
  role?: "owner" | "member";
};

export async function loadAccessibleBrandDirectory(input: {
  token: string;
  apiBase: string;
  fetcher?: FetchLike;
}): Promise<AccessibleBrandDirectory> {
  const fetcher = input.fetcher ?? fetch;
  const base = input.apiBase.replace(/\/$/, "");
  const headers = { authorization: `Bearer ${input.token}` };
  // Share the deadline so a slow session does not get a fresh timeout for each workspace.
  const signal = AbortSignal.timeout(10_000);
  const sessionResponse = await readDirectoryResponse(fetcher, `${base}/api/v1/session`, headers, signal);
  if (sessionResponse.status === 401 || sessionResponse.status === 403) {
    return { authenticated: false, workspaces: [], brands: [] };
  }
  if (!sessionResponse.ok) throw new BrandDirectoryUnavailable();

  const session = await readDirectoryJson<{ account?: BrandAccessAccount; workspaces?: SessionWorkspace[] }>(sessionResponse);
  if (!session || !Array.isArray(session.workspaces)) throw new BrandDirectoryUnavailable();
  const workspaces = session.workspaces
    .filter((workspace): workspace is SessionWorkspace & { id: string } => workspace != null && typeof workspace.id === "string" && workspace.id.length > 0)
    .map((workspace): BrandAccessWorkspace => ({
      id: workspace.id,
      name: typeof workspace.name === "string" && workspace.name.trim() ? workspace.name : "Workspace",
      role: workspace.role === "owner" ? "owner" : "member",
    }));

  const brandsByWorkspace = await Promise.all(workspaces.map(async (workspace) => {
    const response = await readDirectoryResponse(fetcher, `${base}/api/v1/workspaces/${encodeURIComponent(workspace.id)}/brands`, headers, signal);
    if (response.status === 403 || response.status === 404) return [];
    if (!response.ok) throw new BrandDirectoryUnavailable();
    const brands = await readDirectoryJson<Array<{ id?: string; name?: string }>>(response);
    if (!Array.isArray(brands)) throw new BrandDirectoryUnavailable();
    return brands
      .filter((brand): brand is { id: string; name: string } => brand != null && typeof brand.id === "string" && brand.id.length > 0 && typeof brand.name === "string" && brand.name.trim().length > 0)
      .map((brand) => ({ id: brand.id, workspaceId: workspace.id, name: brand.name }));
  }));

  const seen = new Set<string>();
  const brands = brandsByWorkspace.flat().filter((brand) => {
    if (seen.has(brand.id)) return false;
    seen.add(brand.id);
    return true;
  });

  return {
    authenticated: true,
    ...(session.account ? { account: session.account } : {}),
    workspaces,
    brands,
  };
}

export function resolveAccessibleBrand(brands: AccessibleBrand[], requestedBrandId?: string): AccessibleBrand | null {
  if (requestedBrandId) return brands.find((brand) => brand.id === requestedBrandId) ?? null;
  return brands[0] ?? null;
}

export function workspaceForBrand(workspaces: BrandAccessWorkspace[], brand: AccessibleBrand | null): BrandAccessWorkspace | null {
  if (!brand) return null;
  return workspaces.find((workspace) => workspace.id === brand.workspaceId) ?? null;
}
