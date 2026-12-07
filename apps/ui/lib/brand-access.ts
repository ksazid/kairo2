import { setTimeout as delay } from "node:timers/promises";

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
  constructor(readonly sessionTimeout = false) {
    super("Kairo could not load your workspace. Try again shortly.");
    this.name = "BrandDirectoryUnavailable";
  }
}

const DIRECTORY_DEADLINE_MS = 14_000;
const READ_ATTEMPT_MS = 8_000;
const RETRY_DELAY_MS = 300;
const RETRYABLE_STATUS = new Set([502, 503, 504]);

type ReadStage = "session" | "brands";
type ReadFailure = { kind: "timeout" | "network" | "http" | "invalid-response"; status?: number };

function reportDirectoryRead(
  event: "workspace_directory_unavailable" | "workspace_directory_recovered",
  stage: ReadStage, failure: ReadFailure, startedAt: number, attempts: number,
) {
  // Deliberately exclude request URLs, headers, IDs, response bodies and raw errors.
  const diagnostic = {
    event, stage, kind: failure.kind,
    ...(failure.status === undefined ? {} : { status: failure.status }),
    attempts, elapsedMs: Math.round(performance.now() - startedAt),
  };
  if (event === "workspace_directory_recovered") console.info(diagnostic);
  else console.warn(diagnostic);
}

async function readDirectory<T>(
  fetcher: FetchLike, url: string, headers: HeadersInit, deadline: AbortSignal,
  stage: ReadStage, bypassStatus: readonly number[], isValid: (body: T) => boolean,
): Promise<{ status: number; data?: T }> {
  const startedAt = performance.now();
  let firstFailure: ReadFailure | undefined;
  let attempt = 0;
  let failure: ReadFailure = { kind: "timeout" };
  while (attempt < 2 && !deadline.aborted) {
    attempt++;
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(READ_ATTEMPT_MS)]);
    let response: Response | undefined;
    try {
      response = await fetcher(url, { method: "GET", cache: "no-store", headers, signal });
    } catch (error) {
      failure = { kind: signal.aborted ? "timeout" : "network" };
      if (!signal.aborted && !(error instanceof TypeError)) break;
    }
    if (response) {
      if (bypassStatus.includes(response.status)) return { status: response.status };
      if (!response.ok) {
        failure = { kind: "http", status: response.status };
        // Do not wait on or log the response body of a failed upstream request.
        void response.body?.cancel().catch(() => undefined);
        if (!RETRYABLE_STATUS.has(response.status)) break;
      } else {
        try {
          const data = await response.json() as T;
          if (!isValid(data)) throw new Error("Invalid directory shape");
          if (firstFailure) reportDirectoryRead("workspace_directory_recovered", stage, firstFailure, startedAt, attempt);
          return { status: response.status, data };
        } catch {
          failure = { kind: signal.aborted ? "timeout" : "invalid-response", status: response.status };
          if (!signal.aborted) break;
        }
      }
    }
    if (attempt === 2 || deadline.aborted) break;
    firstFailure = failure;
    await delay(RETRY_DELAY_MS, undefined, { signal: deadline }).catch(() => undefined);
  }
  reportDirectoryRead("workspace_directory_unavailable", stage, failure, startedAt, attempt);
  throw new BrandDirectoryUnavailable(stage === "session" && failure.kind === "timeout" && attempt > 0);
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
  // Session, directory reads and all retries share one overall deadline.
  const deadline = AbortSignal.timeout(DIRECTORY_DEADLINE_MS);
  type Session = { account?: BrandAccessAccount; workspaces: SessionWorkspace[] };
  const sessionResult = await readDirectory<Session>(
    fetcher, `${base}/api/v1/session`, headers, deadline, "session", [401, 403],
    data => Boolean(data && Array.isArray(data.workspaces)),
  );
  const session = sessionResult.data;
  if (!session) return { authenticated: false, workspaces: [], brands: [] };
  const workspaces = session.workspaces
    .filter((workspace): workspace is SessionWorkspace & { id: string } => workspace != null && typeof workspace.id === "string" && workspace.id.length > 0)
    .map((workspace): BrandAccessWorkspace => ({
      id: workspace.id,
      name: typeof workspace.name === "string" && workspace.name.trim() ? workspace.name : "Workspace",
      role: workspace.role === "owner" ? "owner" : "member",
    }));

  const brandsByWorkspace = await Promise.all(workspaces.map(async (workspace) => {
    const result = await readDirectory<Array<{ id?: string; name?: string }>>(
      fetcher, `${base}/api/v1/workspaces/${encodeURIComponent(workspace.id)}/brands`,
      headers, deadline, "brands", [403, 404], Array.isArray,
    );
    const brands = result.data ?? [];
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
