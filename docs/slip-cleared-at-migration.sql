-- Bet slip: clearing the slip must stick (Dec 2026).
--
-- "Clear slip" used to empty only the device's copy. A signed-in person's
-- picks stayed in slip_items, and the next page load merged them back. The
-- rows can't simply be deleted because My record grades every pick a person
-- saved, so a cleared pick is marked instead and the slip reads only open rows.
--
-- Run once in the Supabase SQL editor. Safe to re-run.

alter table public.slip_items add column if not exists cleared_at timestamptz;

create index if not exists idx_slip_items_open
  on public.slip_items (user_id, added_at)
  where cleared_at is null;
