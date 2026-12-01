-- Security hardening applied to production on 2026-12-01.
-- Record of the Supabase migrations; safe to re-run.
-- Trigger: Supabase advisor email (rls_disabled_in_public) plus follow-up audit.

-- ── 1. lock_down_email_logs_and_social_posts ────────────────────────────────
alter table public.email_send_log enable row level security;
alter table public.email_job_runs enable row level security;
revoke all on table public.email_send_log from anon, authenticated;
revoke all on table public.email_job_runs from anon, authenticated;

drop policy if exists "service role full access" on public.social_posts;
revoke insert, update, delete, truncate on table public.social_posts from anon, authenticated;

-- ── 2. harden_function_permissions ──────────────────────────────────────────
-- Trigger functions: not callable over the API. Triggers keep firing.
revoke execute on function public.handle_follow_insert() from public, anon, authenticated;
revoke execute on function public.handle_follow_delete() from public, anon, authenticated;
revoke execute on function public.handle_new_follower_notification() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;
revoke execute on function public.update_social_posts_updated_at() from public, anon, authenticated;
revoke execute on function public.update_user_brackets_updated_at() from public, anon, authenticated;

alter function public.set_updated_at() set search_path = '';
alter function public.update_social_posts_updated_at() set search_path = '';
alter function public.update_user_brackets_updated_at() set search_path = '';

-- Server-only.
revoke execute on function public.picks_persistence_inventory() from public, anon, authenticated;
revoke execute on function public.get_suggested_users(uuid, integer) from public, anon, authenticated;
grant execute on function public.picks_persistence_inventory() to service_role;
grant execute on function public.get_suggested_users(uuid, integer) to service_role;

-- Signed-in users only (called by the API with the user's token).
revoke execute on function public.follow_user(uuid) from public, anon;
revoke execute on function public.unfollow_user(uuid) from public, anon;
revoke execute on function public.get_followers() from public, anon;
revoke execute on function public.get_following() from public, anon;
revoke execute on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.follow_user(uuid) to authenticated, service_role;
grant execute on function public.unfollow_user(uuid) to authenticated, service_role;
grant execute on function public.get_followers() to authenticated, service_role;
grant execute on function public.get_following() to authenticated, service_role;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated, service_role;

-- Username availability: true/false only, so the browser never reads other
-- users' profile rows. Used by src/pages/Settings.jsx.
create or replace function public.username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles p
    where p.username = p_username
      and p.id is distinct from auth.uid()
  );
$$;
revoke execute on function public.username_available(text) from public, anon;
grant execute on function public.username_available(text) to authenticated, service_role;

-- ── 3. protect_profile_billing_columns_and_storage ──────────────────────────
-- Billing and counter columns on profiles are server-managed. Without this, the
-- owner UPDATE policy let a signed-in user set their own plan_tier to 'pro'.
create or replace function public.protect_profile_server_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.plan_tier              := 'free';
      new.subscription_status    := 'inactive';
      new.stripe_customer_id     := null;
      new.stripe_subscription_id := null;
      new.stripe_price_id        := null;
      new.current_period_end     := null;
      new.cancel_at_period_end   := false;
      new.payment_method_last4   := null;
      new.payment_method_brand   := null;
      new.followers_count        := 0;
      new.following_count        := 0;
    else
      new.plan_tier              := old.plan_tier;
      new.subscription_status    := old.subscription_status;
      new.stripe_customer_id     := old.stripe_customer_id;
      new.stripe_subscription_id := old.stripe_subscription_id;
      new.stripe_price_id        := old.stripe_price_id;
      new.current_period_end     := old.current_period_end;
      new.cancel_at_period_end   := old.cancel_at_period_end;
      new.payment_method_last4   := old.payment_method_last4;
      new.payment_method_brand   := old.payment_method_brand;
      new.followers_count        := old.followers_count;
      new.following_count        := old.following_count;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.protect_profile_server_columns() from public, anon, authenticated;

drop trigger if exists trg_protect_profile_server_columns on public.profiles;
create trigger trg_protect_profile_server_columns
  before insert or update on public.profiles
  for each row execute function public.protect_profile_server_columns();

drop policy if exists "service role storage full access" on storage.objects;

-- ── 4. profiles_owner_read_only ─────────────────────────────────────────────
-- Apply only once the Settings change that calls username_available() is live.
-- After this, a signed-in user can read only their own profile row; everything
-- that shows other users goes through the server (service role) or the
-- SECURITY DEFINER follower RPCs.
drop policy if exists profiles_select_authenticated on public.profiles;

-- New tables: always `enable row level security`, and never create a policy
-- named for the service role without `TO service_role` (it needs none at all).
