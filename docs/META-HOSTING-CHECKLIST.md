# Meta & hosting go-live checklist

Gate list before Kairo sells beyond a hand-held pilot. Nothing here is done by
shipping code: each box needs evidence (screenshot, ticket ID, or log link)
recorded next to it. Until the Meta and billing sections pass, keep the
sandbox billing flags off in production (see `KAI-18-SANDBOX-BILLING.md`),
collect no real card, and publish only to accounts whose owners connected
them with the permissions Meta granted us.

## 1. Meta app & permissions

- [ ] Meta developer app created under the business (not a personal account),
      with the production domain and `/welcome` landing page listed.
- [ ] Business Verification completed for the legal entity that will sell
      Kairo (blocks Advanced Access — start this first, it is the long pole).
- [ ] Advanced Access requested and approved for every permission the product
      actually uses (Instagram/Facebook publishing, insights, comments/DMs if
      enabled). Request only what a shipped feature needs; unused permissions
      get rejected and slow review.
- [ ] App Review screencasts recorded on a real test brand: connect account →
      confirm brand facts → approve draft → publish → insights. Show the
      approve-each step; do not demo autopilot.
- [ ] Privacy policy, terms, and data-deletion instructions published at
      stable public URLs and linked in the app settings.
- [ ] Test users / test Pages and Instagram accounts documented for reviewers,
      with credentials shared through Meta's review fields only — never in git.
- [ ] Webhook subscriptions verified (signature check, idempotent handling,
      replay-safe) for every subscribed field; no raw provider payloads or
      tokens persisted beyond what reconciliation needs.
- [ ] Token lifecycle proven: expiry/refresh, revoked-permission state shown
      to the owner as "reconnect", no silent publish failures.
- [ ] Rate-limit behaviour: queue/backoff on Meta 429s, per-account publish
      spacing, and an owner-visible failure state with retry.
- [ ] Music/audio: only Meta-licensed tracks via the official audio APIs,
      licensed stock, or owner-uploaded audio. Never download or bake in
      trending commercial songs.

## 2. Hosting & reliability

- [ ] Always-on hosting for API + worker (no free-tier cold starts on the
      publish path); UI on the production domain with HTTPS.
- [ ] Database: managed Postgres with automated backups, point-in-time
      recovery tested by an actual restore into a scratch instance.
- [ ] Migrations run as a deploy step with a rollback plan; no manual SQL on
      production without a recorded ticket.
- [ ] Secrets only in the host's secret store (Meta, Stripe test/live, model
      providers, database). Rotate anything ever pasted into chat or logs.
- [ ] Error tracking + uptime alerts wired to a human (publish failures,
      webhook failures, worker queue depth, disk/DB saturation).
- [ ] Health endpoint and a one-page runbook: deploy, rollback, pause
      publishing, replay a failed publish, restore backup.
- [ ] Logs free of tokens, card data, and customer message bodies; retention
      period decided and configured.
- [ ] Staging environment that mirrors production flags, used for every
      Meta/billing change before production.

## 3. Billing go-live (separate human approval)

- [ ] Sandbox quotas enforced server-side (the domain `checkQuota` helper is
      the decision point; UI meters alone are not enforcement) with usage
      counted from recorded events, not owner-typed numbers.
- [ ] Stripe live mode approved by a human: prices, tax handling (VAT/MOSS as
      applicable), invoices, refunds, dunning, cancellation terms.
- [ ] Live keys only in the secret store; test keys rejected in production
      config and live keys rejected everywhere else.
- [ ] Webhook reconciliation proven in test mode first: checkout return does
      not grant access; signed events drive entitlement; repeats are safe.
- [ ] Pricing page (`/welcome`) and Settings copy updated from "indicative /
      sandbox" to final prices and terms in the same release that enables
      charging — never before.

## 4. Pilot readiness

- [ ] One real brand completes: sign in → brand facts confirmed → first week
      approved → published → ROI report filled, without engineer help.
- [ ] Support channel and response expectation stated to pilot customers.
- [ ] Data export (content, lead log, ROI CSV) and account deletion tested.
- [ ] Deposit/paid-pilot terms agreed in writing before onboarding beyond
      friends-and-family testers.

## Status log

| Date | Item | Evidence | Owner |
| --- | --- | --- | --- |
| _yyyy-mm-dd_ | _e.g. Business Verification submitted_ | _ticket/link_ | _name_ |
