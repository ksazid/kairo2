begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
alter table publish_commands drop constraint publish_commands_attempt_count_check;
alter table publish_commands add constraint publish_commands_attempt_count_check
  check (attempt_count between 0 and 3 or (attempt_count = 4 and channel = 'instagram' and content_type = 'reel'));
alter table publish_attempts drop constraint publish_attempts_attempt_number_check;
alter table publish_attempts add constraint publish_attempts_attempt_number_check check (attempt_number between 1 and 4);
commit;
