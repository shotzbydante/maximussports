/**
 * NCAAM Games — today's slate with live scores, lines and our call on each
 * game. The same page as the NFL and NBA games pages, with one more
 * control: college has up to 150 games a day, so the page opens on the
 * featured games (a ranked team, or a team we cover) and "All Division I"
 * shows the rest.
 */

import { useState, useEffect, useMemo } from 'react';
import NcaamGameCard from '../../components/ncaam/NcaamGameCard';
import NcaamSectionTabs from '../../components/ncaam/NcaamSectionTabs';
import SEOHead, { buildOgImageUrl } from '../../components/seo/SEOHead';
import { fetchNcaamGames, fetchNcaamAllGames, fetchNcaamPicks } from '../../api/ncaam';
import { bestPerGame } from '../../features/ncaam/picks/pickHelpers';
import { trackFilterChange } from '../../analytics/sportEvents';
import s from '../../components/nfl/nfl.module.css';

const REFRESH_MS = 60_000;

const TABS = [
  { key: 'all', label: 'All games' },
  { key: 'live', label: 'Live' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'final', label: 'Final' },
];
const SCOPES = [
  { key: 'featured', label: 'Featured' },
  { key: 'all', label: 'All Division I' },
];
const PAGE = 30;

export default function NcaamGames() {
  const [scope, setScope] = useState('featured');
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('all');
  const [board, setBoard] = useState(null);
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    let cancelled = false;
    const load = (force) => (scope === 'all' ? fetchNcaamAllGames : fetchNcaamGames)({ force }).then((d) => { if (!cancelled && d) setData(d); });
    load(false);
    const iv = setInterval(() => load(true), REFRESH_MS);
    return () => { cancelled = true; clearInterval(iv); };
  }, [scope]);

  useEffect(() => {
    let cancelled = false;
    fetchNcaamPicks().then((d) => { if (!cancelled) setBoard(d || null); });
    return () => { cancelled = true; };
  }, []);

  const games = useMemo(() => data?.games || [], [data]);
  const counts = data?.counts || { live: 0, upcoming: 0, final: 0 };
  const visible = useMemo(() => (tab === 'all' ? games : games.filter((g) => g.status === tab)), [games, tab]);
  // The strongest call on each game, so a card can say what we think and why.
  const callByGame = useMemo(() => new Map(bestPerGame(board?.fullSlatePicks || []).map((p) => [String(p.gameId), p])), [board]);
  const today = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const total = data?.totalGames || 0;
  const featured = data?.featuredGames || 0;

  return (
    <div className={s.page}>
      <SEOHead
        title="College Basketball Games Today: Scores, Spreads, Totals & Moneylines"
        description="Every Division I men’s college basketball game today with live scores, consensus spreads, totals and moneylines, and the Maximus call on the featured games."
        canonicalPath="/ncaam/games"
        ogImage={buildOgImageUrl({ title: 'College Basketball Games', subtitle: 'Live scores, lines and our call', type: 'Odds Insight' })}
      />
      <header className={s.pageHeader}>
        <span className={s.eyebrow}>{today}</span>
        <h1 className={s.pageTitle}>College basketball games</h1>
        <p className={s.pageSubtitle}>
          Scores, consensus lines and our call for today’s games. Live games refresh every minute.
          {total > 0 ? ` ${featured} featured ${featured === 1 ? 'game' : 'games'} of ${total} in Division I.` : ''}
        </p>
      </header>

      <NcaamSectionTabs />

      <div className={s.controls}>
        <div className={s.tabs} role="tablist" aria-label="Filter games">
          {TABS.map((t) => {
            const count = t.key === 'all' ? games.length : counts[t.key];
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                className={`${s.tab} ${tab === t.key ? s.tabActive : ''}`}
                onClick={() => { setTab(t.key); setLimit(PAGE); trackFilterChange({ sport: 'ncaam', page: 'games', filter: 'status', value: t.key }); }}
              >
                {t.label}
                {count > 0 && <span className={s.tabCount}>{count}</span>}
              </button>
            );
          })}
        </div>
        <div className={s.sortRow}>
          <span>Show</span>
          {SCOPES.map((o) => (
            <button
              key={o.key}
              type="button"
              className={`${s.sortBtn} ${scope === o.key ? s.sortBtnActive : ''}`}
              onClick={() => { setScope(o.key); setLimit(PAGE); trackFilterChange({ sport: 'ncaam', page: 'games', filter: 'scope', value: o.key }); }}
              aria-pressed={scope === o.key}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {!data ? (
        <div className={s.gridGames}>{Array.from({ length: 6 }, (_, i) => <div key={i} className={s.skeleton} />)}</div>
      ) : visible.length === 0 ? (
        <div className={s.empty}>
          <span className={s.emptyTitle}>
            {tab === 'live' ? 'No games in progress' : tab === 'upcoming' ? 'No games left today' : tab === 'final' ? 'No finals yet today' : 'No games today'}
          </span>
          {tab === 'all' ? 'The next slate appears here once it is the day’s schedule.' : 'Try another tab.'}
        </div>
      ) : (
        <>
          <div className={s.gridGames}>
            {visible.slice(0, limit).map((g) => <NcaamGameCard key={g.gameId} game={g} call={callByGame.get(String(g.gameId))} />)}
          </div>
          {visible.length > limit && (
            <p style={{ textAlign: 'center' }}>
              <button type="button" className={s.sortBtn} onClick={() => setLimit((n) => n + PAGE)}>
                Show {Math.min(PAGE, visible.length - limit)} more of {visible.length}
              </button>
            </p>
          )}
        </>
      )}

      <p className={s.note}>
        Lines are the consensus across sportsbooks. A call marked “Maximus’s pick” is a sportsbook’s number that wins
        more often than not, by the consensus of every book; a “lean” is the side Maximus ratings prefer, tracked and graded but not a recommended bet. The
        ratings know nothing about injuries, so check the lineup before acting on a lean.
      </p>
    </div>
  );
}
