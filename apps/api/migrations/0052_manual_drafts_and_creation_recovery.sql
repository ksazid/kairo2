begin;
alter table campaigns
  alter column idea_id drop not null,
  alter column research_id drop not null,
  alter column angle_id drop not null,
  add column manual_request_fingerprint text,
  add constraint campaign_lineage_or_manual check (
    (idea_id is not null and research_id is not null and angle_id is not null and manual_request_fingerprint is null)
    or (idea_id is null and research_id is null and angle_id is null and manual_request_fingerprint is not null and supporting_claim_ids = '[]'::jsonb)
  );
alter table simple_creation_requests add column retry_after timestamptz, add column request_fingerprint text;
commit;
