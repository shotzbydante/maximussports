-- Daily social numbers for the owner's report. Additive only: two new tables,
-- nothing existing is changed. Written by /api/cron/social/stats (service role).

-- 1. Follower counts, one row per network per Pacific day.
create table if not exists public.social_account_stats (
  platform    text        not null check (platform in ('instagram', 'x')),
  day         date        not null,
  username    text,
  followers   integer,
  following   integer,
  posts_count integer,
  problem     text,
  captured_at timestamptz not null default now(),
  primary key (platform, day)
);

-- 2. How each recent post did, one row per post (refreshed daily while recent).
create table if not exists public.social_post_stats (
  platform    text        not null check (platform in ('instagram', 'x')),
  post_ref    text        not null,
  permalink   text,
  posted_at   timestamptz,
  media_type  text,
  caption     text,
  likes       integer,
  comments    integer,
  saves       integer,
  shares      integer,
  reach       integer,
  views       integer,
  engagement  integer,
  captured_at timestamptz not null default now(),
  primary key (platform, post_ref)
);
create index if not exists social_post_stats_posted_at on public.social_post_stats (posted_at desc);

-- Service role only: no policies, so the public keys can read nothing.
alter table public.social_account_stats enable row level security;
alter table public.social_post_stats enable row level security;
