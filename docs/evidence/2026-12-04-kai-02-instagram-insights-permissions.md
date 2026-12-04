# KAI-02: Instagram Insights permissions must not disconnect publishing

## Failure and change

An Insights-only 401/403 or permission error settled the Insights job as unavailable and also marked the Instagram publishing account reconnect-required. The same mutation happened for a vault lookup failure, an invalid analytics-only token, and a stale job that completed after reconnection.

Insights still settles as unavailable. Only an explicit non-transient Meta token rejection (structured error 190) can affect publishing, and only if the failed credential is still both the live publishing and Insights credential on the exact workspace, brand and destination. Expiration and explicit disconnection retain their existing handling. No schema change or automatic repair of historical disconnects.

## Verification

- Focused Vitest: 17 passed across the Instagram collector, metric runner and performance worker.
- Isolated migrated PostgreSQL: 6 passed in the Instagram worker suite, including missing scope on a shared token, rejected analytics-only token, rejected shared token, and stale rejection after a credential rotation. The real worker/store used a simulated Meta provider; no Instagram post was sent.
- The integration suite used the checked-in migrations excluding the unrelated pgvector migration, which is not supported by the embedded PostgreSQL runtime used for this check.
