# Sandbox billing release scope

The initial billing flow must use Stripe test mode only. No live API key, card,
production charge, tax configuration or merchant terms are part of this release.
Leave production disabled until the payment integration can be validated on a
private test workspace. Test entitlements must not unlock live product access.
Persist only the identifiers and coverage dates needed to reconcile a workspace
subscription; do not retain raw provider events or card data.

## Verification to complete

- Only an owner of a specifically enabled test workspace can check out or open
  the test billing portal. Repeated starts must not create parallel subscriptions.
- Returning from checkout does not grant access. A timestamped signature over
  the exact webhook request bytes and a reconciled Stripe test subscription are
  needed before storing access with a coverage expiry.
- Renewal extends coverage, failure is visible, and cancellation or coverage
  expiry removes the test entitlement. Repeated or late events must be safe.
- Report clearly whether a test used a controlled fixture or real Stripe test
  mode. A fixture does not establish real provider access or revenue.

Provider references: [Subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks),
[Webhook signatures](https://docs.stripe.com/webhooks/signature),
[Test clocks](https://docs.stripe.com/billing/testing/test-clocks/simulate-subscriptions).

## Private test configuration

Configure the Stripe test price (one recurring price with quantity one) and a
Stripe test-mode customer portal with cancellation. Use the test signing secret
for `/api/v1/sandbox-billing/stripe-events`, with exactly the five supported event
types in `sandbox-billing-event.ts`. API requests use Stripe API version
`2024-06-20`; the event reader accepts subscription invoice references from
the legacy and newer invoice shapes. No secrets go in source control.

Set `KAIRO_SANDBOX_BILLING=true`, `KAIRO_SANDBOX_BILLING_WORKSPACES` (comma-separated
exact workspace IDs), `KAIRO_SANDBOX_BILLING_RETURN_ORIGIN`, `KAIRO_STRIPE_TEST_KEY`,
`KAIRO_STRIPE_TEST_PRICE`, and `KAIRO_STRIPE_TEST_WEBHOOK_SECRET` on an isolated
environment. The application rejects live keys, non-test payloads, and unmapped
workspaces. A failed or uncertain checkout retains its original attempt; after
12 hours without a provider session ID, reconcile before trying again rather
than risking a duplicate. Pending and historic billing records are not removed
by empty-workspace deletion. The portal manages cancellation; Kairo follows
signed provider state and does not schedule a real charge.

Keep all flags off in production. Provider adapter tests use controlled
responses; they do not prove access to any real Stripe sandbox.
