begin;

create table weekly_instagram_batches (
  id text primary key,
  workspace_id text not null,
  brand_id text not null,
  week_of date not null check (extract(isodow from week_of) = 1),
  time_zone text not null,
  channel_account_id text not null,
  created_by_account_id text not null,
  run_id text not null references hunter_run_records(run_id) on delete cascade,
  degraded_source_count integer not null check (degraded_source_count >= 0),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 2),
  created_at timestamptz not null default now(),
  unique (workspace_id, brand_id, week_of),
  foreign key (workspace_id, brand_id)
    references brands(workspace_id, id) on delete cascade
);

commit;
