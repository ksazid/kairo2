import { cookies } from "next/headers";
import { BrandDirectoryUnavailable, loadAccessibleBrandDirectory } from "./brand-access";

export type ShellBrandOption = {
  id: string;
  name: string;
};

const apiBase = () => (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");

const emptyShell = { brands: [] as ShellBrandOption[], accountName: "Account" };

export async function getShellContext(): Promise<{ brands: ShellBrandOption[]; accountName: string }> {
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token) return emptyShell;

  try {
    const directory = await loadAccessibleBrandDirectory({ token, apiBase: apiBase() });
    if (!directory.authenticated) return emptyShell;
    return {
      brands: directory.brands.map(({ id, name }) => ({ id, name })),
      accountName: directory.account?.displayName?.trim() || emptyShell.accountName,
    };
  } catch (error) {
    // A second directory read must not replace an already rendered authenticated page.
    if (error instanceof BrandDirectoryUnavailable) return emptyShell;
    throw error;
  }
}
