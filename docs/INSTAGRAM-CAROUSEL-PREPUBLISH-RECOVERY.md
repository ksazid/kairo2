# Recovering an approved Instagram carousel
Production uses a shared Meta deadline capped at 75 seconds and shorter than
its configured lease. This avoids spending the entire 25-second deadline
uploading children and reaching the parent step with no time left.

A workspace owner can retry one exact approved carousel once, only if all
three previous attempts ended at the pre-publish parent step with no known
parent or external post ID. The normal worker issues fresh media links for the
same approved JPEGs. Existing versions and attempt history are kept. Any
potential final write, confirmed post, stale version or conflicting command
blocks that recovery. No older command is automatically resumed.

Apply migration 0056 with the exact certified API deploy before exposing the
web action. It extends the existing fourth-attempt rule to this specific
carousel recovery, without changing ordinary retry limits.
