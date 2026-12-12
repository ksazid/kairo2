-- Per-field evidence quote + confidence, kept apart from the clean value.
alter table brand_brain_fields
  add column if not exists evidence_quote text,
  add column if not exists confidence_level text
    check (confidence_level is null or confidence_level in ('high', 'medium', 'low'));
