begin;
create table weekly_instagram_briefs (
  id uuid primary key,
  workspace_id text not null,
  brand_id text not null,
  account_id text not null references accounts(id) on delete cascade,
  week_of date not null check (extract(isodow from week_of) = 1),
  time_zone text not null,
  channel_account_id text not null,
  stage text not null check (stage in ('queued','researching','preparing','review-ready','needs-attention')),
  note text,
  lease_id uuid,
  lease_expires_at timestamptz not null default now(),
  next_check_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  working_since timestamptz not null default now(),
  unique (workspace_id, brand_id, week_of),
  foreign key (workspace_id, brand_id) references brands(workspace_id,id) on delete cascade
);
create index weekly_instagram_briefs_pending on weekly_instagram_briefs(next_check_at)
  where stage in ('queued','researching','preparing');
commit;
