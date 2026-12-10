-- Social queue formats (tease, same-night result, explainer). Additive only.
-- 1. Where the per-format automations are kept (all off until the owner turns one on).
alter table public.social_settings add column if not exists formats jsonb not null default '{}'::jsonb;

-- 2. One automatic tease and one automatic night result per sport per slate,
--    so two cron ticks can never line up the same post twice.
create unique index if not exists social_posts_format_once
  on public.social_posts (kind, sport, slate_date)
  where origin = 'daily' and kind in ('tease', 'night');

-- 3. One automatic explainer per day.
create unique index if not exists social_posts_explainer_once
  on public.social_posts (kind, slate_date)
  where origin = 'daily' and kind = 'explainer';
