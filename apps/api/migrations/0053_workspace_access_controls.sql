begin;
create table workspace_invites (
  id text primary key,
  workspace_id text not null references workspaces(id) on delete cascade,
  email text not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by text references accounts(id) on delete set null,
  accepted_by text references accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  check (expires_at > created_at),
  check (accepted_at is null or revoked_at is null)
);
create unique index workspace_invites_one_pending on workspace_invites(workspace_id,email)
  where accepted_at is null and revoked_at is null;
create table account_alert_preferences (
  account_id text primary key references accounts(id) on delete cascade,
  approval_required boolean not null default true,
  publishing_failed boolean not null default true,
  connection_required boolean not null default true
);
commit;
