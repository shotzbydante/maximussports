# Maximus Sports — Analytics Quick Start

## Overview

Analytics are powered by **GA4** (Google Analytics 4) and **PostHog**. A thin wrapper at `src/analytics/index.js` abstracts both providers with a single consistent API. All tracking is privacy-safe and non-blocking.

**Vercel Analytics** can be enabled separately via the Vercel Dashboard (no code changes needed).

---

## Environment Variables

Set in `.env.local` (local dev) or Vercel project environment variables (production):

| Variable | Required | Description |
|---|---|---|
| `VITE_GA4_ID` | No | GA4 measurement ID, e.g. `G-XXXXXXX`. If absent, GA4 is disabled. |
| `VITE_POSTHOG_KEY` | No | PostHog project key, e.g. `phc_xxxxxxxxx`. |
| `VITE_POSTHOG_HOST` | No | PostHog ingest host. Defaults to `https://app.posthog.com`. Use EU cloud: `https://eu.posthog.com`. |
| `VITE_ANALYTICS_ENABLED` | No | Set to `"false"` to disable all analytics (e.g. staging/QA). Defaults to enabled. |

```
# .env.local
VITE_GA4_ID=G-XXXXXXX
VITE_POSTHOG_KEY=phc_xxxxxxxxxxxxxxxxx
VITE_POSTHOG_HOST=https://app.posthog.com
VITE_ANALYTICS_ENABLED=true
```

---

## Debug Mode

Append `?debugAnalytics=1` to any URL. All events and pageviews are logged to the browser console:

```
[Analytics] ▶ team_view { session_id: "...", vw: 1440, vh: 900, device: "desktop", team_slug: "duke-blue-devils", … }
[Analytics] ▶ $pageview /teams/duke-blue-devils { session_id: "...", pathname: "/teams/duke-blue-devils" }
```

Events still route to GA4 and PostHog in debug mode.

---

## How It Works

1. `initAnalytics()` is called at app start (`main.jsx`) — returns immediately (non-blocking).
2. GA4 script is injected dynamically via `<script async>`.
3. PostHog is loaded via dynamic `import()` during browser idle time (`requestIdleCallback`).
4. `AnalyticsRouteListener` in `App.jsx` fires `pageview()` on every client-side navigation.
5. All events are safe — never throw, never block rendering.

### Privacy Guarantees

- **No IP addresses** are collected or stored in client events.
- **No user-agent fingerprinting.** Context props include only: viewport size, device category (mobile/tablet/desktop), and session ID.
- **Session ID** — generated via `crypto.randomUUID()`, stored in `sessionStorage` (resets when tab closes). Never persisted to `localStorage` as a user identifier.
- PostHog `autocapture` is **disabled** (only named manual events).
- GA4 `send_page_view` is **disabled** at config level (we fire manually).

---

## API Reference

```js
import { track, pageview, identify, setUserProperties } from './analytics/index';

// Track any event
track('event_name', { key: 'value' });

// Pageview (called automatically by AnalyticsRouteListener)
pageview('/teams/duke-blue-devils');

// Identify user (future auth; currently anonymous)
identify('user-123', { plan: 'pro' });
```

---

## Event Taxonomy

### Session / Navigation
| Event | Properties | Fired when |
|---|---|---|
| `session_start` | — | Once per browser session (tab lifetime) |
| `page_view` | `pathname` | Every route change |

### Home
| Event | Properties | Fired when |
|---|---|---|
| `home_view` | — | Home page mounts |
| `scores_view_more_click` | `hidden_count` | "View more" expanded in Today's Scores |
| `preview_team_click` | `team_slug` | Duke preview "View team →" clicked |
| `pinned_team_add` | `team_slug`, `method` | Team pinned (picker/quick_chip) |
| `pinned_team_remove` | `team_slug`, `method` | Team unpinned |

### Team Pages
| Event | Properties | Fired when |
|---|---|---|
| `team_view` | `team_slug`, `team_name`, `conference`, `tier` | Team page loads |
| `team_summary_refresh` | `team_slug` | Insight "Refresh" button clicked |
| `team_debug_panel_view` | `team_slug` | `?debugTeam=1` debug panel visible |

### News / Intel Feed
| Event | Properties | Fired when |
|---|---|---|
| `news_view` | `view` ("all"\|"conference"), `conference` | Feed mounts or conference changes |
| `news_filter_change` | `filter`, `value` | Conference tab changes |
| `intel_item_impression` | `type`, `id`, `position`, `feed` | Item 50% visible (once per session) |
| `intel_item_open` | `type`, `id`, `title`, `source`, `position`, `feed` | Article or video clicked |

### Video
| Event | Properties | Fired when |
|---|---|---|
| `video_play_click` | `video_id`, `title`, `channel` | VideoCard clicked |
| `video_modal_open` | `video_id`, `title`, `source` | Modal opens |
| `video_modal_close` | `source` | Modal dismissed |

### Ask Maximus

All carry `sport: 'nfl'`. Client events come from `src/components/ask/`; server events from `api/ask/chat.js`.

| Event | Where | Properties |
|---|---|---|
| `ask_peek_shown` | client | `page` (home, picks, game, team) |
| `ask_peek_dismissed` | client | |
| `ask_opened` | client | `source` (launcher, peek, pick_card, game_page, team_page, page), `page` |
| `ask_message_sent` | client | `source` (typed, starter, idea, top_call, followup, refresh, or the in-page button), `length`, `page`, `signed_in` |
| `ask_answer_shown` | client | `source`, `page`, `plan`, `cards`, `locked`, `pro_offer`, `duration_ms` |
| `ask_card_opened` | client | `card_type`, `game_id` |
| `ask_upgrade_clicked` | client | `surface` (ask_answer, ask_cap), `reason` |
| `ask_ideas_opened` | client | `page` (a question sent from the ideas list has `source: idea` on `ask_message_sent`) |
| `ask_cleared` | client | |
| `ask_top_call_shown` | client | The week's top call was shown at the top of an empty chat page. `game_id`, `market`, `recommended` |
| `ask_email_prompt_shown` | client | The picks-by-email field was shown under a guest's answer (once per page view) |
| `ask_email_prompt_closed` | client | The guest tapped "Not now" on it |
| `ask_page_ready` | client | Full chat page (`/ask`, `/nfl/ask`) is on screen. `enabled`, `load_ms` (time from page start) |
| `ask_page_dwell` | client | Visitor is still on the full chat page with the tab visible. `seconds` (5, 15, 30, 60; one event each) |
| `ask_error` | client | `code`, `page` |
| `ask_answered` | server | `question`, `answer`, `plan`, `signed_in`, `page`, `page_teams`, `turn`, `channel`, `rollout`, `rounds`, `tools`, `cards`, `card_types`, `corrections`, `fell_back`, `pro_only`, `model`, `duration_ms`, token counts |
| `ask_cap_hit` | server | `question`, `plan`, `signed_in`, `page`, `cap` |
| `ask_failed` | server | `question`, `plan`, `signed_in`, `page`, `code`, `duration_ms` |

**What people ask.** Every server event carries `question` (the text as typed, one line, up to 600 characters); `ask_answered` also carries `answer` (up to 800). To read them: filter events to `ask_answered` and show the `question` column, or break `ask_answered` down by `question`. Server events are filed under the account id when signed in, and under the browser's PostHog id for guests (the page sends it as `visitor`), so a question sits on the same person as their page views and sign-up.

Email given inside chat fires the site's existing email-capture events with `placement` `ask_locked_card`, `ask_cap`, or `ask_answer` (the picks-by-email field under a guest's answer).

The funnel to watch: `ask_peek_shown` → `ask_opened` → `ask_message_sent` → email capture (guests) or `ask_upgrade_clicked` (free accounts). `corrections` and `fell_back` count answers the server sent back because the model wrote a number that was not in the data.

### Errors
| Event | Properties | Fired when |
|---|---|---|
| `ui_error` | `component`, `message`, `stack` | React error boundary, unhandled rejection, window error |

---

## Context Props (Auto-Attached to Every Event)

| Prop | Value |
|---|---|
| `session_id` | `crypto.randomUUID()` — resets per tab close |
| `vw` | Viewport width (pixels) |
| `vh` | Viewport height (pixels) |
| `device` | `"mobile"` / `"tablet"` / `"desktop"` |

---

## Verifying Events

### PostHog — Live Events
1. Open PostHog → **Activity → Live Events**
2. Trigger actions in your app
3. Events appear within seconds

### GA4 — DebugView
1. Open GA4 → **Configure → DebugView**
2. In Chrome, install the [GA Debugger extension](https://chrome.google.com/webstore/detail/google-analytics-debugger/jnkmfdileelhofjcijamephohjechhna)
3. Reload your app — events stream in real time

### Console (no accounts needed)
Append `?debugAnalytics=1` to the URL and open DevTools Console.

---

## PostHog Dashboard Starter

Suggested dashboards and insights to set up after launch:

### DAU / MAU
- **Insight type:** Trends
- **Event:** `page_view`
- **Group by:** Unique users (daily / monthly)

### Top Pages
- **Insight type:** Trends
- **Event:** `page_view`
- **Group by:** `pathname` property

### Team Engagement Funnel
- **Insight type:** Funnel
- **Steps:** `page_view` (home) → `pinned_team_add` → `team_view`

### News Feed Engagement
- **Insight type:** Trends
- **Events:** `intel_item_impression`, `intel_item_open`
- **Conversion:** opens ÷ impressions per session

### Video Engagement
- **Insight type:** Funnel
- **Steps:** `video_play_click` → `video_modal_open` (drop-off = no modal)

### Error Monitoring
- **Insight type:** Trends
- **Event:** `ui_error`
- **Group by:** `component` property

### Retention
- **Insight type:** Retention
- **Starting event:** `session_start`
- **Returning event:** `page_view`

---

## Adding New Events

1. Add a named constant for the event in the relevant component file.
2. Call `track('event_name', { ...props })`.
3. Add it to the Event Taxonomy table above.
4. Update the PostHog dashboard if needed.

**Naming convention:** `noun_verb` or `context_action` — lowercase, underscore-separated.

## Crawlers and AI agents

Crawlers and AI agents do not run JavaScript, so none of the events above see them. `middleware.js` runs in front of the CDN cache on six paths (`/nfl-picks`, `/ask-maximus`, `/about`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`) and on the per-game pages (`/nfl/<away>-vs-<home>-prediction`) and sends one server event per request.

| Event | Source | Properties |
| --- | --- | --- |
| `site_page_fetched` | middleware | `path`, `agent` (GPTBot, ChatGPT-User, ClaudeBot, PerplexityBot, Googlebot, ..., `browser`, `other`), `agent_kind` (`ai_assistant`, `ai_search`, `ai_crawler`, `search`, `link_preview`, `seo_tool`, `other_bot`, `browser`, `unknown`), `user_agent` (first 200 characters), `referrer_host`, `env` (`production` or `preview`; filter to `production` for real traffic) |

- `ai_assistant` is an assistant fetching the page because a person asked it something; `ai_search` and `ai_crawler` are indexing.
- The names come from the User-Agent header, which anyone can set. Treat counts as a guide, not proof.
- No IP address is sent and no person profile is created. Named agents are filed under `agent:<name>`.
- The list of names is in `api/_lib/visitorKind.js`. Other pages of the app are not covered: the middleware runs only on the paths above.

## Checkout reminder

When a Pro checkout is opened and not paid, Stripe expires the session after an hour and the webhook sends one reminder email with a link that reopens it (`api/_lib/checkoutRecovery.js`).

| Event | Sent from | Properties |
|---|---|---|
| `checkout_recovery_sent` | server (Stripe webhook) | `plan`, `placement` (where the upgrade started) |
| `subscription_started` | server (Stripe webhook) | now also `recovered`: true when the paid checkout was opened from a reminder |

`checkout_started` → `checkout_recovery_sent` → `subscription_started` with `recovered: true` is the recovery funnel. Each send is also a row in `email_send_log` with `digest_type = 'checkout_recovery'`.

## MAX HEAT 5 page (`/max-heat`)

The page the MAX HEAT 5 post links to: the week's five picks with live scores and results, one email ask, and links on to each game page and to Ask Maximus. Short links: `/ig/heat` (medium `social`) and `/ads/heat` (medium `paid_social`), both on the current week's campaign (`max_heat_5_wk16` from Dec 27 2026; earlier `max_heat_5` and `max_heat_5_ads`). `max_heat_cta_click { where: hero | bar }` counts taps on the Create free account buttons.

| Event | Sent from | Properties |
|---|---|---|
| `max_heat_viewed` | client | `week`, `published`, `picks`, `live`, `settled` |
| `max_heat_dwell` | client | `seconds` (5, 15, 30, 60), counted only while the tab is showing |
| `max_heat_pick_click` | client | `n` (pick number), `target` (`ask` or `game`), `market`, `state` |
| `max_heat_email_shown` | client | fired once when the email card is at least half on screen |
| `email_capture_submitted` | client | `placement: max_heat` |

The funnel: `max_heat_viewed` → `max_heat_dwell` (15) → `max_heat_pick_click` or `email_capture_submitted` → `auth_account_created`.

### Ask chips

`AskChips` (src/components/ask/AskChips.jsx) puts questions on a page that open Ask Maximus in place and send the question. Every placement has its own `source`, which also rides on `ask_opened` and `ask_message_sent`.

| Event | Sent from | Properties |
|---|---|---|
| `ask_chip_click` | client | `source`, `position` (1 is the first chip), plus placement detail (`n`, `state` on a MAX HEAT pick) |

Sources on the MAX HEAT 5 page: `max_heat_top` (under the logo), `max_heat_pick` (on each pick, questions change with the game's state), `max_heat_more` (the rest of the board).

Sources across the NFL section: `game_page` (top of a game page, questions change with `game_status`), `game_matchup` (under the roster comparison), `picks_top` (top of the picks board), `pick_card` (on each recommended pick, with `market` and `rank`), `home_picks`, `home_brief` and `home_games` (NFL home), `team_page` (with `team`), `record_page`. The questions live in `src/components/ask/askPrompts.js`.

The sign-up wall (`GatedContent`) offers chat as a second way forward on NFL pages: `ask_opened` with `source: signup_wall`. Its heading, button and question come from `src/components/common/wallCopy.js`. To judge the wall, compare `signup_wall_viewed` with `email_capture_submitted` where `placement = gate_wall`.

## Following teams (Dec 2026)

Every follow goes through `useFollowTeam`, so these carry the same properties on every surface.

| Event | When | Properties |
|---|---|---|
| `team_pin_added` | A follow was saved | `sport`, `team_slug`, `surface`, `plan_tier`, `team_count_after`, `after_sign_in` |
| `team_pin_removed` | An unfollow was saved | `sport`, `team_slug`, `surface`, `plan_tier`, `team_count_after` |
| `team_pin_attempt_blocked` | The free limit stopped a follow, in the browser or on the server | `sport`, `team_slug`, `surface`, `reason`, `team_count` |
| `team_follow_guest_tap` | A signed-out visitor tapped Follow and was sent to sign-up | `sport`, `team_slug`, `surface` |
| `team_follow_guest_tap_converted` | Sign-up finished with tapped teams preselected | `teams_tapped`, `teams_kept` |
| `team_picker_opened` | A sport's team picker opened | `sport`, `surface` |
| `ask_follow_shown` | Ask Maximus put a Follow button under an answer | `sport`, `team_slug`, `signed_in`, `first_team` |

`surface` values: `member_home` (signed-in home page), `nfl_home`, `nfl_team_detail`, `nfl_teams`, `nfl_game`, `nba_home`, `nba_team_detail`, `nba_teams`, `team_intel` (college team page), `settings`, `onboarding`, `ask`.

A follow made from chat is `team_pin_added` with `surface = ask`. The server event `ask_answered` carries `follow_offered` (`nfl:chiefs` or null) and `follows` (how many teams the account follows).

Person properties: `favorite_teams`, `favorite_nfl_teams`, `favorite_nba_teams`, `favorite_mlb_teams`, `favorite_ncaam_teams`, `team_count` and one count per sport.

The followed-team card (`FollowedTeamCard`, data from `GET /api/nfl/team/hub`) reports headline taps as `outbound_click` with `destination = team_news` and `surface` of the page it is on.

`user_teams.team_slug` stores NBA teams as `nba:<code>` because NBA codes collide with MLB's. See `src/utils/followSlugs.js`.
