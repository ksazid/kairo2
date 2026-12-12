alter table brands add column if not exists archived_at timestamptz;
create index if not exists idx_brands_workspace_active on brands(workspace_id) where archived_at is null;
