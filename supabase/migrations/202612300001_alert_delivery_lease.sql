-- The immediate sender and scheduled worker compete for the same unsent row.
-- A crashed worker releases its claim automatically after one minute.
alter table public.commit_alerts
  add column if not exists sending_until timestamptz not null default '-infinity';
