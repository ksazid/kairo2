begin;
create table weekly_instagram_render_attempts (
  batch_id text not null references weekly_instagram_batches(id) on delete cascade,
  item_key uuid not null,
  project_id text not null references carousel_projects(id) on delete cascade,
  project_revision integer not null check (project_revision > 0),
  attempts integer not null check (attempts between 1 and 2),
  lease_id uuid,
  lease_expires_at timestamptz not null,
  primary key (batch_id,item_key,project_id,project_revision)
);
commit;
