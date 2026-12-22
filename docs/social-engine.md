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

## More formats: tease, same-night result, explainer, scorecard (Dec 2026)

The queue (`/dashboard/social`) has one tab per format. Each tab has its own Make button, its own automation switches and its own queue and history. Every format makes an Instagram carousel and an X post together; either can be turned off per post.

| Tab | What it makes | Instagram | X | Link tag |
|---|---|---|---|---|
| Called It | The morning recap of winning markets (unchanged) | Full carousel | Up to 4 slides + text | `called_it_<sport>_<date>` |
| Tonight's top play | The highest-rated recommended pick of the day, spelled out with its conviction (Top Play, Recommended), plus our call on the game's other market (a lean is labelled Lean, or "No call"). Win chance, break-even and fair price. The best price and book stay on the board. | 4 slides | The same 4 slides + text | `tease_<sport>_<date>` |
| Final tonight | The same recap, the night the games end. Graded in the engine from ESPN finals because the settle crons run hours later. Same bar: winning markets only, nothing on a losing night. | 4 to 5 slides | Up to 4 slides + text | `night_<sport>_<date>` |
| Explainers | How the picks are priced and graded (`api/_lib/social/explainers.js`). One topic a week, in rotation. | 5 to 6 slides | A thread, slides on the first post | `explainer_<topic>` |
| The Top 5 | Today's recommended picks across every sport on one ranked board (see the last section). | 4 slides | Up to 4 slides + text | `board_<date>` |
| Game preview | One marquee NFL game: calls, projection vs market, records, unit grades, position groups, conditions. | 7 slides | 4 slides + text | `preview_<away>_<home>_<date>` |
| Scorecard | Visitors, emails and sign-ups per format and per campaign, from PostHog | | | |

- Result posts on X carry `21+ · Problem? 1-800-GAMBLER`. Instagram captions already carry the help line.
- Automations (`social_settings.formats`) are all off by default. Tease: made from 10 minutes before its time to an hour after, skipped when there is no recommended pick. Night: checked from 5 PM to 3 AM Pacific, posts once every game on the slate is final, records a skip when no market wins. Explainer: one weekday and time.
- Format colours rotate with the Called It colours but are shifted, so two posts for the same sport on the same day do not match.
- Migration: `docs/social-formats-migration.sql` (one new settings column and two unique indexes). The tabs and Make buttons work without it; saving an automation needs it.
- Scorecard needs `POSTHOG_PERSONAL_API_KEY` in Vercel (a PostHog personal API key with the Query Read scope). Optional `POSTHOG_PROJECT_ID`, `POSTHOG_API_HOST`. Without the key it shows what was sent only.
- A night result and the next morning's Called It cover the same slate. Run one or the other for a sport on Instagram, or keep the night result to X.

## The daily slate after the Dec 18 content analysis

Organic reach and follows came from forward-looking, multi-game, named posts (the MNF preview, the themed bundles). Daily receipts and the single-game Top Play did not: 58 to 181 organic views and no follows. So the feed is at most two posts a day:

| When (PT) | Post | Tab |
|---|---|---|
| 6:00 AM, Mon + Thu | One merged receipts post, every league | Called It, "All sports (merged)" |
| 10:00 AM, daily | **The Top 5**: today's board, ranked | The Top 5 |
| 10:00 AM, marquee NFL days | **Game preview** in place of The Top 5 (when its automation is on) | Game preview |
| 1:00 PM, Tue | Beat the Close | Beat the Close |

- **The Top 5** (`kind: 'board'`, `api/_lib/social/board.js`): recommended picks (Top Play and tier 2) on games that start today and have not started (45 minutes clear of the posting time), one a game, ranked by tier and then by our win chance. No sport takes more than three places when two sports are playing. Four slides: cover (the No. 1 call, the rest of the list, last week's record when it is a winning one), the full board, why No. 1 leads, the closing slide. Fewer than 3 picks is not a board: the daily job then lines up the single top play in its place (`createBoardPost` with `fallback`), and with none nothing posts. An NBA pick's `slate_date` can be the day before its game, so the board reads both slates and goes by start time. Link tag `board_<date>`. Automation: `social_settings.formats.board { enabled, hour, minute }`.
- **The merged recap** (`sport: 'all'`, `buildAllDeck` in `calledIt.js`): each league is graded by its own rules, the ones with a winning market share one deck, and a league with none is left out. The lead line is the single best record across them; the misses of every shown market are on slide 2. It waits while any league is still being graded. Setting: `social_settings.daily.all` (same fields as a sport). While it is on, the per-sport recaps are not drawn. Link tag `called_it_all_<date>`.
- **Game preview** (`kind: 'preview'`, `api/_lib/social/preview.js`): one NFL game broken down from its entry in the board's `byGame` (`buildNflPicksBoard`), so every number is the one on the game page when the post is made. Seven slides: Face-off cover with our calls on the spread and the total, our projection against the market, straight-up vs against-the-spread records, unit grades with league ranks, position groups, conditions and injuries, the closing slide. A lean (the board's tracking tier) is labelled a lean on every slide and in the caption and never shows a win chance. A marquee game is one with no other kickoff within 100 minutes (Thursday, Sunday and Monday night, Saturday and holiday games); the latest one of the day is taken. Automation: `social_settings.formats.preview { enabled }`. When on, the hero slot (`heroPost` in `job.js`, at The Top 5's time) makes the preview on a marquee day and The Top 5 otherwise, or when the preview cannot be made. Link goes to the game page, tag `preview_<away>_<home>_<date>`. The dashboard's picker (`view=preview_games`) can preview any game of the week by hand.
- The single-game tease stays as a tab for hand-made posts and as the thin-day fallback; its daily automations are off.
- Copy rules that did not change: a lock is a time and a price, never a promise; no "price beats the market" hook (the engines pick the most likely outcome); live leagues only (NFL, NBA, men's college hoops while MLB is out of season).

## Daily stats (follower counts and post engagement)

`/api/cron/social/stats` runs once a day at 12:20 UTC (4:20 AM Pacific) and
only reads. It saves each network's follower count to `social_account_stats`
(one row per network per day) and likes, comments, saves, shares, reach and
views for the newest 25 Instagram posts and 10 X posts to `social_post_stats`
(one row per post). Tables: `docs/social-stats-migration.sql`.

- Instagram reach, saves, shares and views need the token to carry the
  insights permission (`instagram_business_manage_insights`). Without it the
  follower count, likes and comments are still saved and the day's
  `problem` column says why the rest is empty.
- X bills reads: about 2 cents a day (one profile read, ten own-post reads).
  Reads pause when the saved credit balance is under $1 so posting keeps working.
