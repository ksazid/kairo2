begin;
alter table campaigns add column planned_asset_count integer check (planned_asset_count between 1 and 100);
alter table simple_creation_requests add column planned_asset_count integer check (planned_asset_count between 1 and 100);
comment on column campaigns.planned_asset_count is 'Declared target, independent of actual persisted content assets; NULL means no target recorded.';
commit;
