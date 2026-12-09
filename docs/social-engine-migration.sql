-- Social engine (Dec 2026): one queue for Instagram and X, a settings row, and
-- the daily "We Called It" carousels. Modeled on Politique's content engine.
--
-- social_posts keeps every existing column and row (Post History still reads
-- them). New posts from the engine add: a schedule, the sport and slate they
-- recap, the slide files, the deck they were drawn from, and X fields.
--
-- Additive and safe to run more than once. Service-role only: the table
-- already has RLS on and no anon/authenticated write grants.

alter table public.social_posts
  drop constraint if exists social_posts_lifecycle_status_check;
alter table public.social_posts
  add constraint social_posts_lifecycle_status_check
  check (lifecycle_status = any (array['draft', 'pending', 'scheduled', 'publishing', 'posted', 'failed', 'skipped']));

alter table public.social_posts
  add column if not exists scheduled_for timestamptz,
  -- manual: made in the dashboard. daily: lined up by the social job.
  add column if not exists origin text not null default 'manual',
  -- called_it for the daily win recaps; null for older studio posts.
  add column if not exists kind text,
  add column if not exists sport text,
  add column if not exists slate_date date,
  -- Public slide URLs in order (social-assets bucket), JPEG.
  add column if not exists slide_urls jsonb not null default '[]'::jsonb,
  add column if not exists deck jsonb,
  add column if not exists ig_permalink text,
  -- Send to X too when it goes out (set from x_daily_enabled for daily posts).
  add column if not exists x_enabled boolean not null default false,
  add column if not exists x_text text not null default '',
  add column if not exists x_status text,
  add column if not exists x_post_id text,
  add column if not exists x_posted_at timestamptz,
  add column if not exists x_error text;

alter table public.social_posts drop constraint if exists social_posts_x_status_check;
alter table public.social_posts
  add constraint social_posts_x_status_check check (x_status is null or x_status in ('posting', 'posted', 'failed'));

create index if not exists social_posts_due on public.social_posts (scheduled_for) where lifecycle_status = 'scheduled';
-- One daily recap per sport and slate.
create unique index if not exists social_posts_called_it_once
  on public.social_posts (sport, slate_date) where kind = 'called_it' and origin = 'daily';

-- One row of settings. X tokens are stored sealed (api/_lib/social/seal.js), never in the clear.
create table if not exists public.social_settings (
  id boolean primary key default true check (id),
  -- Per sport: { "nba": { "enabled": false, "hour": 10, "minute": 0 }, ... } in time_zone.
  daily jsonb not null default '{"nba":{"enabled":false,"hour":10,"minute":0},"ncaam":{"enabled":false,"hour":11,"minute":30},"nfl":{"enabled":false,"hour":9,"minute":0}}'::jsonb,
  time_zone text not null default 'America/Los_Angeles',
  x_daily_enabled boolean not null default false,
  x_access_sealed text,
  x_refresh_sealed text,
  x_access_expires_at timestamptz,
  x_refreshed_at timestamptz,
  x_user_id text,
  x_username text,
  x_scopes text,
  x_balance numeric(10, 3),
  x_balance_at timestamptz,
  -- "Connect with X" in progress: state and PKCE verifier, sealed, for 10 minutes.
  x_pending_sealed text,
  x_pending_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.social_settings (id) values (true) on conflict do nothing;
alter table public.social_settings enable row level security;
revoke all on public.social_settings from anon, authenticated;

-- Claims one due post for sending, so two ticks can never publish the same post twice.
create or replace function public.claim_due_social_post(p_now timestamptz)
returns setof public.social_posts
language sql
set search_path = ''
as $$
  update public.social_posts p
     set lifecycle_status = 'publishing', updated_at = now()
   where p.id = (
     select id from public.social_posts
      where lifecycle_status = 'scheduled' and scheduled_for <= p_now
      order by scheduled_for
      limit 1
      for update skip locked)
  returning p.*;
$$;
revoke all on function public.claim_due_social_post(timestamptz) from public, anon, authenticated;
grant execute on function public.claim_due_social_post(timestamptz) to service_role;
