# Resume an Instagram Reel without creating another upload

A workspace owner can resume the same approved Reel once after all three
attempts ended in Instagram media processing. The app requires the latest
approval, the connected destination and the saved provider container.
It refuses if a prior attempt could have called publish, if another
publish is unresolved, or if a live post is already linked or recorded.

The worker makes a read-only status check first. It sends a final publish
only for the existing container in Instagram's FINISHED state. It never
uploads a replacement container, never retries the fourth attempt and
does not assume success for PUBLISHED without a verified receipt.
A still-processing, expired or unknown outcome cannot create a new post.

Apply additive migration 0055 with the exact certified API deployment.
It permits a fourth attempt for this recovery path without changing the
ordinary three-attempt limit. Earlier attempt rows and approval remain
untouched; the owner request adds an audit event.
