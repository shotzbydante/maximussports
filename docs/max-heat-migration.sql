-- MAX HEAT: the week's published card.
-- One row per sport and week. `picks` is the frozen list, in order:
--   [{ "pick_id": "<picks.id>", "short": "one short line", "why": "the reason shown on the page" }, ...]
-- The page reads prices, lines and results from the picks table and the live
-- scoreboard; this row only fixes WHICH picks are the week's card, so the page
-- always matches what was posted.
-- Read and written by the server with the service role only.

create table if not exists public.max_heat_cards (
  sport        text        not null,
  season_year  integer     not null,
  season_type  integer     not null default 2,
  week         integer     not null,
  picks        jsonb       not null,
  published_at timestamptz not null default now(),
  primary key (sport, season_year, season_type, week)
);

alter table public.max_heat_cards enable row level security;
