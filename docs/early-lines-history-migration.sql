-- Early lines bought from The Odds API's historical snapshots (api/_lib/oddsBackfill.js).
-- One row per game: the first number we could find for it, 2022 to now.
-- Run once in Supabase. Safe to run again.

create table if not exists public.early_lines_history (
  sport             text        not null,
  event_id          text        not null,
  snapshot          timestamptz not null,
  commence          timestamptz not null,
  date_et           date        not null,
  home              text        not null,
  away              text        not null,
  spread_home       numeric,
  total             numeric,
  books             integer,
  sharp_spread_home numeric,
  sharp_total       numeric,
  primary key (sport, event_id)
);
create index if not exists early_lines_history_sport_date_idx on public.early_lines_history (sport, date_et);

-- Where the job is, one row per sport. Read by the job and by anyone checking on it.
create table if not exists public.odds_backfill_state (
  sport      text primary key,
  idx        integer     not null default 0,   -- snapshots done
  total      integer     not null default 0,   -- snapshots planned
  spent      integer     not null default 0,   -- credits this job has used
  remaining  integer,                          -- credits left on the key after the last call
  status     text        not null default 'running',  -- running | done | refused | low_quota | cost_higher | over_budget | error
  note       text,
  updated_at timestamptz not null default now()
);

alter table public.early_lines_history enable row level security;
alter table public.odds_backfill_state enable row level security;
-- No policies: only the service role reads and writes these.
