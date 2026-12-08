begin;
alter table simple_creation_requests add column weekly_instagram boolean not null default false;
alter table simple_creation_requests add column weekly_retry_used boolean not null default false;
alter table simple_creation_requests add constraint weekly_instagram_creation_shape
  check (not weekly_instagram or (content_preference='carousel' and idea_id is not null));
commit;
