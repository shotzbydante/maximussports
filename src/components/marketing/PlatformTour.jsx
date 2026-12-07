/**
 * PlatformTour — the rest of Maximus Sports, for a signed-out visitor who
 * came in from an ad.
 *
 * The ad pages (/nfl/insights, /max-heat, /ask) answer the ad at the top:
 * the picks, the five, the chat. Below that, a visitor from Instagram had no
 * way to learn what else the app does, because the logged-out home page,
 * which explains it, is a page they never see. This block carries the home
 * page's tour in one card: each part of the app in a line, the team pages,
 * the other sports, and a way in. The row for the page it sits on is left out.
 *
 * Signed out only. The caller decides that.
 *
 * Events: platform_tour_viewed { page } once, when half of it is on screen;
 * platform_tour_clicked { page, item }.
 */

import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { track } from '../../analytics/index';
import { useAsk } from '../ask/askState';
import NflTeamStrip from '../nfl/NflTeamStrip';
import { MASCOTS } from '../../brand/mascots';
import { SITE } from '../../seo/siteCopy';
import t from './PlatformTour.module.css';

/** Each part of the app, in the order a new reader needs it. `page` is where the row is hidden. */
const PARTS = [
  { id: 'picks', page: 'nfl_insights', icon: '📋', to: '/nfl/insights', title: 'A call on every NFL game', body: 'Spread, over/under and moneyline on all of this week’s games, ranked strongest to weakest, with one line on why.' },
  { id: 'max_heat', page: 'max_heat', icon: '🔥', to: '/max-heat', title: 'MAX HEAT 5', body: 'Our five favorite picks of the week, tracked live while the games are on.' },
  { id: 'ask', page: 'ask', icon: '💬', to: '/ask', title: 'Ask Maximus', body: 'An AI assistant for any game: the line, the matchup, who is out, with the price and the reason.' },
  { id: 'games', icon: '🏈', to: '/nfl/games', title: 'Game pages', body: 'Every matchup broken down to the position group, with the forecast at the stadium.' },
  { id: 'record', icon: '📈', to: '/record', title: 'Graded in public', body: 'Every pick is locked at a real sportsbook price and graded against the final score, win or lose.' },
];

const SPORTS = [
  { badge: 'NFL', sport: 'football', to: '/nfl', label: 'Football' },
  { badge: 'NBA', sport: 'basketball', to: '/nba', label: 'Basketball' },
  { badge: 'MLB', sport: 'baseball', to: '/mlb', label: 'Baseball' },
  { badge: 'NCAA', sport: 'basketball', to: '/ncaam', label: 'College hoops' },
];

function Arrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

/**
 * @param {object} props
 * @param {'nfl_insights'|'max_heat'|'ask'} props.page  the page it sits on
 * @param {string} props.next  where sign-up returns to
 */
export default function PlatformTour({ page, next }) {
  const ref = useRef(null);
  const { enabled: askEnabled, openAsk } = useAsk();
  const clicked = (item) => () => track('platform_tour_clicked', { page, item });
  const signup = `/settings?next=${encodeURIComponent(next || '/nfl/insights')}`;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      track('platform_tour_viewed', { page });
    }, { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, [page]);

  return (
    <section className={t.tour} ref={ref} id="whats-inside" aria-labelledby="whats-inside-title" data-launcher-clear="">
      <img className={t.mascot} src="/brand/mascots/football-3d.webp" alt="" aria-hidden="true" width="487" height="900" loading="lazy" decoding="async" />
      <p className={t.kicker}>New to Maximus Sports?</p>
      <h2 className={t.h2} id="whats-inside-title">There’s a whole app behind this page.</h2>
      <p className={t.lede}>{SITE.tagline}. Free to use, no account needed to look around.</p>

      <ul className={t.parts}>
        {PARTS.filter((p) => p.page !== page).map((p) => (
          <li key={p.id}>
            <Link
              to={p.to}
              className={t.part}
              onClick={(e) => {
                clicked(p.id)();
                // The chat opens in place where it can, as it does on the home page.
                if (p.id === 'ask' && askEnabled) { e.preventDefault(); openAsk({ source: 'platform_tour' }); }
              }}
            >
              <span className={t.icon} aria-hidden="true">{p.icon}</span>
              <span className={t.text}>
                <span className={t.title}>{p.title}</span>
                <span className={t.body}>{p.body}</span>
              </span>
              <span className={t.go}><Arrow /></span>
            </Link>
          </li>
        ))}
      </ul>

      <div className={t.block}>
        <h3 className={t.h3}>Every NFL team, on one page</h3>
        <p className={t.small}>Record and playoff odds, the power rating, this week’s line, injuries and the schedule. Tap a team.</p>
        <NflTeamStrip surface={`tour_${page}`} tone="dark" />
      </div>

      <div className={t.block}>
        <h3 className={t.h3}>Not just football</h3>
        <ul className={t.sports}>
          {SPORTS.map((s) => (
            <li key={s.to}>
              <Link to={s.to} className={t.sport} onClick={clicked(`sport_${s.badge.toLowerCase()}`)}>
                <img src={MASCOTS[s.sport].render} alt="" aria-hidden="true" className={t.sportMascot} loading="lazy" decoding="async" />
                <span className={t.badge}>{s.badge}</span>
                <span className={t.sportLabel}>{s.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className={t.ctas}>
        <Link to={signup} className={t.primary} onClick={clicked('get_started_free')}>
          Get started free <Arrow />
        </Link>
        <Link to="/" className={t.ghost} onClick={clicked('full_tour')}>
          Take the full tour
        </Link>
      </div>
      <p className={t.fine}>A free account opens every game and sends the picks by email on Thursday and Sunday.</p>
    </section>
  );
}
