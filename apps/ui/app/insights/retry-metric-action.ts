"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

type RetryResult = { message?: string; error?: string };

export async function retryMetricCheck(brandId: string, jobId: string, _previous: RetryResult, _form: FormData): Promise<RetryResult> {
  const token = (await cookies()).get("kairo_access_token")?.value;
  if (!token || !brandId || brandId.length > 200 || !jobId || jobId.length > 240) return { error: "Sign in and select a valid metrics check." };
  const host = (process.env.KAIRO_API_URL ?? "http://127.0.0.1:4000").replace(/\/$/, "");
  try {
    const response = await fetch(`${host}/api/v1/brands/${encodeURIComponent(brandId)}/performance/instagram-insights/${encodeURIComponent(jobId)}/retry`, {
      method: "POST",
      cache: "no-store",
      headers: { authorization: `Bearer ${token}` },
    });
    if (response.status !== 202) return { error: "This metrics check cannot be retried. Refresh Insights to see its current status." };
  } catch {
    return { error: "Kairo could not confirm the retry. Refresh Insights before trying again." };
  }
  revalidatePath("/insights");
  return { message: "Metrics check queued. The Instagram post was not changed." };
}
