-- Pick views and bet slip items (step 2 of the called-it alerts and bet slip plan).
--
-- One identity for a pick in every sport: (sport, pick_key). pick_key is the
-- pick id the boards already use ("401910099-total-over") and the same value
-- public.picks.pick_key stores, so a view or slip item can be joined to the
-- graded result later with no per-sport code.
--
-- Run once in the Supabase SQL editor. Safe to re-run.

create table if not exists public.pick_views (
  user_id         uuid        not null references auth.users (id) on delete cascade,
  sport           text        not null check (sport in ('nfl', 'nba', 'ncaam', 'mlb')),
  pick_key        text        not null,
  game_id         text,
  slate_date      date,
  market_type     text,
  selection_label text,
  tier            text,
  recommended     boolean     not null default false,
  surface         text,
  first_viewed_at timestamptz not null default now(),
  primary key (user_id, sport, pick_key)
);

create index if not exists idx_pick_views_pick on public.pick_views (sport, pick_key);
create index if not exists idx_pick_views_slate on public.pick_views (slate_date);

alter table public.pick_views enable row level security;

drop policy if exists "pick_views: users manage own rows" on public.pick_views;
create policy "pick_views: users manage own rows"
  on public.pick_views
  for all
  using      (user_id = auth.uid())
  with check (user_id = auth.uid());

create table if not exists public.slip_items (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  sport      text        not null check (sport in ('nfl', 'nba', 'ncaam', 'mlb')),
  pick_key   text        not null,
  game_id    text,
  slate_date date,
  -- The pick as the person saw it when they added it: label, line, price,
  -- book, teams, start time and the reasoning. A slip must not change when
  -- the board moves.
  snapshot   jsonb       not null default '{}'::jsonb,
  added_at   timestamptz not null default now(),
  primary key (user_id, sport, pick_key)
);

create index if not exists idx_slip_items_pick on public.slip_items (sport, pick_key);

alter table public.slip_items enable row level security;

drop policy if exists "slip_items: users manage own rows" on public.slip_items;
create policy "slip_items: users manage own rows"
  on public.slip_items
  for all
  using      (user_id = auth.uid())
  with check (user_id = auth.uid());
