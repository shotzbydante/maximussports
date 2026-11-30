/**
 * NcaamEveryGame — a call on every featured game, four ways, the same
 * control the NFL picks page uses.
 *
 *   Overall     the single strongest call on each game, whichever market
 *   Spreads     a side for every game
 *   Moneyline   only the moneylines where a price beats fair
 *   Over/under  over or under for every game
 *
 * Each tab ranks the games from the strongest call to the weakest and gives
 * one line of reasoning from the engine. The tabs can be clicked, or the
 * panels swiped on a touch screen; the two stay in sync.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NcaamLogo, Matchup, TeamText } from './NcaamTeamTag';
import { SectionHead, ScoreRing } from '../nfl/home/HomeParts';
import { fmtOdds, tipShort, teamsOf } from './ncaamFormat';
import {
  HELD_BACK, MARKET_NAME, bestPerGame, closestMoneyline, evText, isRecommended, pickedTeam,
  rankMarket, rankMoneylineValue, score, whyOf,
} from '../../features/ncaam/picks/pickHelpers';
import { trackFilterChange } from '../../analytics/sportEvents';
import h from '../nfl/home/home.module.css';

const TABS = [
  { key: 'overall', label: 'Overall' },
  { key: 'runline', label: 'Spreads' },
  { key: 'moneyline', label: 'Moneyline' },
  { key: 'total', label: 'Over/under' },
];

const NOTE = {
  overall: 'Our strongest call on each game, whichever market it is in.',
  runline: 'A side against the spread, ranked by conviction. A recommended side is a book’s price that beats the market; a lean is the side Maximus ratings prefer against the line.',
  moneyline: 'A moneyline is judged on value alone: it is listed only when a book pays more than the market’s fair price. Ranked by value, not by chance of winning.',
  total: 'Over or under, ranked by conviction. A lean is Maximus ratings’ projected score against the posted total.',
};

function Row({ pick, rank, showMarket }) {
  const m = pick.matchup || {};
  const team = pickedTeam(pick);
  const recommended = isRecommended(pick);
  const held = HELD_BACK[pick.lowSignalReason];
  const thin = pick.lowSignalReason === 'thin_value';
  const why = whyOf(pick);
  const price = pick.lock?.price ?? pick.market?.priceAmerican;
  const book = pick.lock?.book || pick.book?.title;
  const priceText = price != null && book ? `${fmtOdds(price)} at ${book}` : '';
  return (
    <li className={h.evRow}>
      <span className={`${h.rank} ${h.evRank} ${recommended ? '' : h.rankQuiet}`} aria-label={`Rank ${rank}`}>{rank}</span>
      <div className={h.evPick}>
        <span className={h.evLabel}>
          {team && <NcaamLogo src={team.logo} size={22} />}
          {pick.selection?.label}
        </span>
        <span className={h.chipRow}>
          {showMarket && <span className={h.chip}>{MARKET_NAME[pick.market?.type] || 'Pick'}</span>}
          {recommended && <span className={`${h.chip} ${h.chipUp}`}>Recommended{pick.displayMetrics?.edgeValue ? ` ${pick.displayMetrics.edgeValue}` : ''}</span>}
          {!recommended && thin && <span className={`${h.chip} ${h.chipUp}`}>Thin value {evText(pick.ev)}</span>}
          {!recommended && !thin && <span className={h.chip}>Lean</span>}
          {!recommended && held && <span className={`${h.chip} ${h.chipWarn}`}>{held}</span>}
        </span>
      </div>
      <div className={h.evMeta}>
        <Matchup away={m.awayTeam} home={m.homeTeam} size={16} neutral={m.neutralSite} />
        <span>{[tipShort(m.startTime), priceText].filter(Boolean).join(', ')}</span>
      </div>
      {why && <p className={h.evWhy}><TeamText text={why} teams={teamsOf(pick)} /></p>}
      <div className={h.evScore}><ScoreRing value={score(pick)} small /></div>
    </li>
  );
}

export default function NcaamEveryGame({ picks, valueFloor }) {
  const [active, setActive] = useState(0);
  const scroller = useRef(null);
  const tabRefs = useRef([]);
  const panelRefs = useRef([]);
  const [height, setHeight] = useState(null);
  const frame = useRef(0);

  const lists = useMemo(() => ({
    overall: bestPerGame(picks, valueFloor),
    runline: rankMarket(picks, 'runline'),
    moneyline: rankMoneylineValue(picks, valueFloor),
    total: rankMarket(picks, 'total'),
  }), [picks, valueFloor]);
  const closest = useMemo(() => closestMoneyline(picks), [picks]);

  const select = useCallback((i, { focus = false } = {}) => {
    const el = scroller.current;
    if (!el) return;
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: reduce ? 'auto' : 'smooth' });
    setActive(i);
    if (focus) tabRefs.current[i]?.focus();
  }, []);

  // Swiping the panels moves the tab.
  const onScroll = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = scroller.current;
      if (!el || !el.clientWidth) return;
      const i = Math.max(0, Math.min(TABS.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
      setActive((cur) => (cur === i ? cur : i));
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    const onResize = () => { const el = scroller.current; if (el) el.scrollLeft = active * el.clientWidth; };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active]);

  // The panels sit side by side; size the row to the open one.
  useLayoutEffect(() => {
    const panel = panelRefs.current[active];
    if (!panel) return undefined;
    const measure = () => setHeight(panel.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(panel);
    return () => ro.disconnect();
  }, [active, lists]);

  const tracked = useRef(0);
  useEffect(() => {
    if (tracked.current === active) return;
    tracked.current = active;
    trackFilterChange({ sport: 'ncaam', page: 'ncaam_picks', filter: 'every_game_view', value: TABS[active].key });
  }, [active]);

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); select((active + 1) % TABS.length, { focus: true }); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); select((active + TABS.length - 1) % TABS.length, { focus: true }); }
  };

  return (
    <section className={h.section} aria-label="Every game">
      <SectionHead title="Every game" />
      <p className={h.sectionNote}>
        A call on every featured game still to tip off: games with a ranked team or a team we cover. Ranked from
        our strongest to our weakest. Recommended picks are a price that beats the market. Everything else is a
        lean: saved and graded, not a recommended bet.
      </p>

      <div className={h.evTabs} role="tablist" aria-label="Every game, by market" onKeyDown={onKeyDown}>
        {TABS.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => { tabRefs.current[i] = el; }}
            type="button"
            role="tab"
            id={`ncaam-every-game-tab-${t.key}`}
            aria-selected={active === i}
            aria-controls={`ncaam-every-game-panel-${t.key}`}
            tabIndex={active === i ? 0 : -1}
            className={`${h.evTab} ${active === i ? h.evTabOn : ''}`}
            onClick={() => select(i)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={h.evScroller} ref={scroller} onScroll={onScroll} style={height ? { height } : undefined}>
        {TABS.map((t, i) => {
          const rows = lists[t.key];
          return (
            <div
              key={t.key}
              role="tabpanel"
              id={`ncaam-every-game-panel-${t.key}`}
              aria-labelledby={`ncaam-every-game-tab-${t.key}`}
              className={h.evPanel}
              ref={(el) => { panelRefs.current[i] = el; }}
              inert={active !== i}
            >
              <p className={h.evNote}>{NOTE[t.key]}</p>
              {rows.length === 0 ? (
                <div className={h.empty}>
                  <b>{t.key === 'moneyline' ? 'No moneyline has value right now' : 'Nothing posted in this market yet'}</b>
                  {t.key === 'moneyline'
                    ? (closest
                      ? `The closest is ${closest.selection?.label}${closest.book?.title ? ` at ${closest.book.title}` : ''}, at ${evText(closest.ev)} against the fair price.`
                      : 'No book is paying more than the market’s fair price on either side of any featured game.')
                    : 'Calls appear here as books post lines for the games.'}
                </div>
              ) : (
                <ol className={`${h.card} ${h.cardFlush} ${h.evList}`}>
                  {rows.map((p, n) => <Row key={p.id} pick={p} rank={n + 1} showMarket={t.key === 'overall'} />)}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
