begin;

create table campaign_bookmarks (
  account_id text not null references accounts(id) on delete cascade,
  workspace_id text not null,
  brand_id text not null,
  campaign_id text not null,
  created_at timestamptz not null default now(),
  primary key (account_id, campaign_id),
  foreign key (workspace_id, brand_id, campaign_id)
    references campaigns(workspace_id, brand_id, id) on delete cascade
);

create index ix_campaign_bookmarks_scope on campaign_bookmarks(workspace_id, brand_id, campaign_id);

commit;
