begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
alter table publish_commands drop constraint publish_commands_attempt_count_check;
alter table publish_commands add constraint publish_commands_attempt_count_check
  check (attempt_count between 0 and 3 or (attempt_count = 4 and channel = 'instagram' and content_type in ('reel','carousel')));
commit;
