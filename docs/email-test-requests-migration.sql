-- Owner test series requests (api/_lib/emailTestSeries.js).
-- A pending row asks the account-journey cron to send one copy of each email
-- to the owner's address. Only the service role reads or writes this table.
create table if not exists public.email_test_requests (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  result jsonb
);
alter table public.email_test_requests enable row level security;

-- To ask for a test series:
--   insert into public.email_test_requests default values;
