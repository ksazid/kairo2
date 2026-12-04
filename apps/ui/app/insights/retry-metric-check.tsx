"use client";

import { useActionState } from "react";
import { retryMetricCheck } from "./retry-metric-action";

export function RetryMetricCheck({ brandId, jobId }: { brandId: string; jobId: string }) {
  const [state, action, pending] = useActionState(retryMetricCheck.bind(null, brandId, jobId), {});
  return <form action={action}>
    <button type="submit" disabled={pending || Boolean(state.message)}>{pending ? "Requesting…" : "Retry this metrics check"}</button>
    {state.error ? <p role="alert">{state.error}</p> : null}
    {state.message ? <p role="status">{state.message}</p> : null}
  </form>;
}
