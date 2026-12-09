import { redirect } from "next/navigation";
import { BrandDirectoryUnavailable } from "./brand-access";
import { loginPath } from "./route-auth";

type AuthenticationState = { authenticated: boolean };

export function requirePageAuthentication<T extends AuthenticationState>(data: T, returnTo: string): T {
  if (!data.authenticated) redirect(loginPath(returnTo));
  return data;
}

export { BrandDirectoryUnavailable };

export async function readAuthenticatedPage<T extends AuthenticationState>(read: Promise<T>, returnTo: string): Promise<T | BrandDirectoryUnavailable> {
  let data: T;
  try {
    data = await read;
  } catch (error) {
    if (error instanceof BrandDirectoryUnavailable) return error;
    throw error;
  }
  return requirePageAuthentication(data, returnTo);
}
