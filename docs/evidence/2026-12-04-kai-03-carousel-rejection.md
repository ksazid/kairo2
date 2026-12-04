# KAI-03: Scheduled Instagram carousel rejection

## Confirmed production evidence

The earlier scheduled Dukeman carousel remains rejected with Kairo's generic provider-http-400 and no published receipt. Its provider stage and original Meta error envelope were not retained, so the exact historical failure is not established. The prior command has not been resent. Three different immediate image posts previously published successfully.

## Code findings

1. Carousel Studio renders and stores PNG originals as the approved slide set. The [Meta content-publishing guide](https://developers.facebook.com/documentation/instagram-platform/content-publishing) supports JPEG images only. The worker signs and sends those same original objects; changing the URL extension or Content-Type without converting bytes is not a fix.
2. The Instagram adapter receives child and parent IDs and then immediately calls media_publish without checking parent readiness. The parent status endpoint distinguishes in-progress, finished and unsuccessful containers. Treat an ambiguous final write as unknown, never as an ordinary retry.
3. PgApprovedMediaDelivery already generates fresh signed URLs at execution. The worker compares returned version and fingerprint. Harden the join to resolve the current command's exact version, approval and ordered slide objects. Report a safe, actionable error for non-JPEG legacy assets, rather than silently swapping the approved media.

## Acceptance checks

- Re-rendered slides are validated JPEGs and remain pinned by their actual byte hash, MIME type and order. The preview thumbnail can remain a PNG. A version/hash change requires the existing exact-version approval flow.
- Test off-network with an isolated migrated PostgreSQL worker and mock storage/Meta before considering any production send. Prove signed media reachability and expiry handling, ordered child/parent creation, readiness, permalink settlement, and no retry on ambiguous publication. Verify safe provider-stage/status/code/subcode diagnostics without verbatim messages, URLs or access tokens.
- Ship via the exact-commit certification and production gate. Run a private, non-posting smoke check. Do not equate simulated provider verification with a confirmed live Instagram carousel.

## Local evidence for this change

- Focused Vitest: 22 passed across carousel encoding, provider handling, and worker contract.
- Isolated migrated PostgreSQL: 8 passed. A real Carousel Studio render/approval flowed through ordered dispatch-time signing, simulated Meta readiness/publishing, and permalink settlement. Stale draft URLs were replaced at dispatch, old PNG approvals were blocked, and an ambiguous final write was not reclaimed. Meta calls and private object delivery were simulated; no public post.
- The unrelated pgvector migration was omitted in the embedded PostgreSQL runtime used for this check.
