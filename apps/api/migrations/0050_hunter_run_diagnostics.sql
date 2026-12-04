begin;
alter table hunter_run_records add column if not exists diagnostics jsonb;
comment on column hunter_run_records.diagnostics is 'Optional structured stage counts for new Hunter runs; no provider messages, search text, or source URLs.';
commit;
