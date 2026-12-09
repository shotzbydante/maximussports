# Social engine: Instagram + X queue and daily "Called It" recaps

Modeled on Politique's content engine. Dashboard: `/dashboard/social` (admin only). API: `/api/social/engine`.
Job: `/api/cron/social/run` every 10 minutes. Code: `api/_lib/social/`.

## What it does

- **One queue** (`social_posts`, `content_studio_section = 'called-it'`): draft -> scheduled -> publishing -> posted / failed / skipped.
  A post goes to Instagram and, when "Also send to X" is on, to X. Each destination at most once.
- **Daily "Called It"**: from 3 AM Pacific, the job grades yesterday's slate for NBA, NCAAM and NFL
  (Supabase `picks` + `pick_results`, one pick per game and market) and draws a carousel when at least
  one market (spreads, totals, moneylines) has a winning record with 3+ wins and positive units. Losing
  markets are left out everywhere; misses inside a winning market are shown dimmed. Top Play and
  Over/Under splits are added only when they are winning too (Top Play only when every Top Play market wins).
  - NBA and NCAAM: recommended picks (tier1 + tier2). NFL: tier1-3 (the engine recommends 0-3 a week, so the
    board's leans count, as on the Week 13 recap).
  - A sport turned **on**: the recap is scheduled for its time (defaults NBA 10:00, NCAAM 11:30, NFL 9:00 Pacific).
    Turned **off** (the default): it waits as a draft.
  - No winning market: a "skipped" row records why. Most picks still ungraded: it waits for the next run.
- Slides (1080x1350 JPEG) are HTML drawn with headless Chromium, in the look of the hand-made recaps:
  cover, results (up to 2 pages), up to 2 spotlights, closing slide. Team names, colors and logos come from
  ESPN's game summary. Files go to the public `social-assets` bucket under `called-it/`.
- Every caption passes the voice check (`findVoiceIssues`) and carries the 21+ line.
- A scheduled post more than 6 hours late is not sent.

## Setup

1. Run `docs/social-engine-migration.sql` in Supabase (additive).
2. Vercel env (Production): `SOCIAL_SEAL_KEY` (any long random string; seals the X tokens).
3. X: an app in the X Developer Console with OAuth 2.0 on (type "Web App"), Callback URI
   `https://maximussports.ai/api/social/x/callback`. Put `X_CLIENT_ID` and `X_CLIENT_SECRET` in Vercel, redeploy,
   then press **Connect with X** on the dashboard while signed in to the Maximus X account. Scopes:
   `tweet.read tweet.write users.read media.write offline.access`.
4. Instagram uses the existing `INSTAGRAM_ACCOUNT_ID` / `INSTAGRAM_ACCESS_TOKEN` (renewed weekly by the existing cron).

## X details

- Up to 4 slides per post (cover, results, spotlights), sent as the full 4:5 slides so they fill the screen when opened (padding to a square letterboxed them).
- Text under 250 characters, with a link tagged `utm_source=x&utm_campaign=called_it_<sport>_<yyyymmdd>`.
- Access tokens last 2 hours; every refresh returns a new refresh token, saved sealed in `social_settings`. The job
  refreshes at least weekly. X has no "did that go through?" call, so a send is never retried automatically.
- Pay-per-use: about $0.20 per post with a link. Below $0.20 balance the send is refused. Never turn on auto-recharge
  without the owner.

## To stop everything

Untick every sport and press Save, then Skip anything scheduled.

## Windows, looks and destinations (Dec 2026)

- **Window:** a recap covers one slate (`days: 1`) or the 7 slates ending on the chosen date (`days: 7`, picks deduped by game and market across the week). Set per sport for the daily recap, or per draft in "Make a recap" / "Rebuild".
- **Look:** `deck.style = { theme, mascot }`. Themes in Maximus colours live in `src/features/social/calledItStyle.js` (Midnight, Metro blue, Max Heat, Dune, Ice, or any hex; pale themes switch to navy text and `logo-navy.png`). Mascot: 3D, flat (2D) or none. "Apply new look" (`restyle`) redraws the slides from the stored deck without regrading; text and schedule stay.
- **Send to:** `deck.sendInstagram` (default true) plus `x_enabled`. Unticking Instagram makes an X-only post; it counts as posted only when X takes it. `sendClaimedPost` in `store.js` is used by both Post now and the scheduled job.

## Daily recaps (Dec 2026)

- Window `auto` (daily default): yesterday's slate; when no market clears the bar it tries the last 2, then 3 days. A slate that is not graded yet is never stretched.
- Background `rotate` (daily default): `rotationTheme(sport, slate)` in `src/features/social/calledItStyle.js`. Each sport starts at its own place in a 5-colour cycle and moves one step a day, so two sports never match on one day, NBA and college hoops always pair a dark and a pale look, and a sport never repeats yesterday's colour. Rotating looks use their paired text colour.
- Headline: `headlineFor(sport, slate)` rotates "Called it." / "Called it again." / "We called it." / "Called that." / "Called it. Cashed it."; the cover carries a one-line subtitle on the slate (`subtitleFor`).
- "Where they stand" slide (`teams`, also on X): for the highlighted teams (picked side of each spotlight, both sides of a total, up to 4), record + standing + seed (NBA/NFL) or AP rank (college) from ESPN's team page, and season ATS graded against the closing spread on each completed game's ESPN pickcenter (DraftKings). ATS is left off when under 70% of games have a closing line. Best effort: a failure never blocks the post.
