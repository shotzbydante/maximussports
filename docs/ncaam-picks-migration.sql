-- NCAAM picks engine v1: closing-line snapshots.
-- Additive only. Safe to run more than once. No existing row is changed.
--
-- Picks, results and daily scorecards use the tables the other sports
-- already use (picks, picks_runs, pick_results, picks_daily_scorecards)
-- with sport = 'ncaam'; nothing is needed for those. This table is only
-- for closing-line value. Until it exists, picks are locked and graded as
-- normal and the closing-line columns stay empty.

create table if not exists public.ncaam_line_snapshots (
  game_id        text primary key,
  start_time     timestamptz,
  captured_at    timestamptz not null default now(),
  spread_home    numeric,
  total          numeric,
  fair_margin    numeric,
  fair_total     numeric,
  fair_home_win  numeric,
  books          integer
);
comment on table public.ncaam_line_snapshots is 'Latest multi-book consensus per NCAAM game, overwritten on each build until tip-off. The last row before tip-off is the closing line.';

-- Server-side only: the service role bypasses RLS; no policy means no client access.
alter table public.ncaam_line_snapshots enable row level security;

create index if not exists picks_ncaam_locked_lookup_idx
  on public.picks (game_id) where sport = 'ncaam' and locked_at is not null;
