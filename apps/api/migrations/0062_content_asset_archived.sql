begin;
alter table content_assets drop constraint if exists content_assets_status_check;
alter table content_assets add constraint content_assets_status_check check(status in ('draft','archived'));
commit;
