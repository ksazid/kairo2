-- Only test-mode billing is supported. Provider identifiers and event receipts
-- are never included in the public workspace summary.
CREATE TABLE workspace_sandbox_subscriptions (
  workspace_id text PRIMARY KEY REFERENCES workspaces(id) ON DELETE RESTRICT,
  provider_customer_id text UNIQUE,
  provider_subscription_id text UNIQUE,
  pending_checkout_id uuid,
  pending_checkout_started_at timestamptz,
  provider_checkout_id text UNIQUE,
  status text NOT NULL DEFAULT 'none' CHECK (status IN
    ('none', 'pending', 'active', 'past_due', 'canceled')),
  plan_code text NOT NULL DEFAULT 'pilot_sandbox' CHECK (plan_code = 'pilot_sandbox'),
  paid_through timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'active' OR (provider_subscription_id IS NOT NULL AND paid_through IS NOT NULL))
);

CREATE TABLE workspace_sandbox_billing_events (
  event_id text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspace_sandbox_subscriptions(workspace_id) ON DELETE CASCADE,
  event_type text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
