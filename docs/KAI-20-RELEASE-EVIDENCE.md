# Exact release evidence

A protected Release gate accepts one full commit SHA. It verifies that the
workflow dispatch, checkout of main, and requested SHA all match. Then it
requires the newest successful main-push run for each of PES CI, Security,
Certification, and Browser fixtures. The certification, Chromium JSON report,
and WebKit JSON report must exist, be unexpired, and be attached to the selected
build and run. The gate never starts a deployment.

A failing or missing check blocks a release; do not borrow another SHA’s report.
Read the run and its failure evidence, correct the defect, and certify the
resulting revision. A transient public-source fetch may get one unchanged retry;
keep the same live source quality standards. Each browser job uploads traces,
screenshots, and any available reports on failure. Browser reports generated here
are against a controlled fixture API.

| Evidence | What it proves | What it does not prove |
| --- | --- | --- |
| 12-site certification | Public sources worked against the exact release checks at run time | Live provider posting |
| Chromium and WebKit fixtures | Calendar writes, approval versions, receipt states, metric zero versus unavailable, and phone-size layouts | Real iOS/Android, Meta delivery or billing |
| Controlled worker provider fixtures | Approved channel/payload combinations and bounded provider-state handling | Delivery to a real Meta account |
| Private production smoke after deployment | Exact deploy is healthy and specified pages or historical receipts load | A new delivery or charge |

Real provider testing requires a separate private, approved account and a
provider receipt with a verified permalink. An ambiguous publish remains
unconfirmed, not successful, and is never retried blindly. Live provider and
physical device evidence remain separate tasks; this release does not create
posts, upload identity media, or accept payments.
