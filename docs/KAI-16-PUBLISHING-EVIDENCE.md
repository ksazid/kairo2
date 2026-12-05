# Publishing format coverage

This table describes Kairo's current automatic-publishing implementation, **not** everything the providers expose and **not** a claim of live certification. An account must still be connected, capable of the selected format, and bound to the exact approved content. Live posts require provider receipts. The test matrix never calls a real provider.

| Destination | Image | Image carousel | Reel | Text | Generic video |
| --- | --- | --- | --- | --- | --- |
| Instagram professional account | Implemented | Implemented, exact approved render, 2–10 images | Implemented, native Reel and one approved video | Blocked | Blocked; use an explicit Reel |
| Facebook Page | Implemented, one image | Blocked | Blocked | Implemented | Blocked |
| LinkedIn | Not enabled | Not enabled | Not enabled | Not enabled in the production worker | Not enabled |
| Manual | No automatic dispatch | No automatic dispatch | No automatic dispatch | No automatic dispatch | No automatic dispatch |

- **Immediate and scheduled:** both use the same format/capability check. Tests assert exact type, correct timestamps, no queued jobs for blocked combinations, and that supported dispatches call their mocked final write once. Private direct media uses the current short-lived signed URL path, which limits future scheduling to roughly 45 minutes. This does not certify every time zone or destination credential.
- **Multi-destination:** evaluates destinations separately and returns the status/reason per destination. Test evidence is not a live multi-destination receipt.
- **Link existing Reel:** records the permalink without a publishing command; the database also blocks native dispatch of an already-linked asset. This is separate from verifying post ownership or syncing metrics.
- **Link-based idea:** Home labels this as a suggestion based on the URL type. It does not import, retrieve, watch, or verify the source post. Brand source intake and Hunter's public-source adapters are separate pathways and must show their own evidence and failures.
- **Live evidence remains incomplete:** use exact saved receipts for existing approved test posts; an earlier rejected scheduled carousel is not a pass. Native Reels, Facebook posts, external customer accounts, and multi-destination delivery must not be called live-certified without real authorized test-account receipts. No new public posts are needed to run the automated matrix.

Provider references: [Meta Instagram content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) and [LinkedIn Posts API](https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/posts-api).
