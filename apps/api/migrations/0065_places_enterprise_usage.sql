-- Shared persistent Google Places Enterprise usage counter
-- (2026-12-22 cost guard): one row per UTC day; the month count
-- is the sum over the UTC month. Replaces the in-memory
-- Enterprise counter that reset on restart (33/day x 31 = 1023
-- exceeded the 1000/month free tier). Hard caps 900/month and
-- 32/day are enforced in PgPlacesEnterpriseCounter.reserve()
-- under an advisory lock before any Enterprise call; this table
-- is global (not per workspace) because the Google quota is.
create table if not exists places_enterprise_daily_usage (
  day date primary key,
  calls integer not null default 0 check (calls >= 0),
  updated_at timestamptz not null default now()
);
