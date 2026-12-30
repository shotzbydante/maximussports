-- Line history and early calls (Dec 30, 2026 audit, roadmap item 4).
-- Run once in the Supabase SQL editor. Safe to run again.
--
--   line_history   one row each time a game's spread, total or moneyline changes
--   early_calls    the side our projection takes at the first number we see; a
--                  shadow test, never shown, graded by /api/cron/picks/early-calls
--
-- Both are written only by the server (service role). Row level security is
-- on with no policies, so the public API keys cannot read or write them.

create table if not exists public.line_history (
  id bigint generated always as identity primary key,
  sport text not null,
  game_id text not null,
  start_time timestamptz,
  captured_at timestamptz not null default now(),
  spread_home numeric,
  total numeric,
  ml_home integer,
  ml_away integer,
  sharp_spread_home numeric,
  sharp_total numeric,
  first_seen boolean not null default false
);
create index if not exists line_history_game_idx on public.line_history (sport, game_id, captured_at);
alter table public.line_history enable row level security;

create table if not exists public.early_calls (
  id bigint generated always as identity primary key,
  sport text not null,
  game_id text not null,
  market text not null check (market in ('runline', 'total')),
  home text,
  away text,
  start_time timestamptz,
  created_at timestamptz not null default now(),
  side text not null,
  open_line numeric not null,
  proj numeric not null,
  gap numeric not null,
  hours_out numeric,
  model_version text,
  close_line numeric,
  clv numeric,
  final_home integer,
  final_away integer,
  status text not null default 'pending',
  close_status text,
  graded_at timestamptz,
  unique (sport, game_id, market)
);
create index if not exists early_calls_pending_idx on public.early_calls (status, start_time);
alter table public.early_calls enable row level security;
