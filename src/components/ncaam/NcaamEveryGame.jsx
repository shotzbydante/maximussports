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

import { liveNumberShort } from '../../features/picks/liveNumber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NcaamLogo, Matchup, TeamText } from './NcaamTeamTag';
import { SectionHead, ScoreRing } from '../nfl/home/HomeParts';
import { fmtOdds, tipShort, teamsOf } from './ncaamFormat';
import {
  HELD_BACK, MARKET_NAME, bestPerGame, evText, isRecommended, pickedTeam,
  rankMarket, score, whyOf,
} from '../../features/ncaam/picks/pickHelpers';
import { trackFilterChange } from '../../analytics/sportEvents';
import { NcaamEvidenceFold } from './NcaamEvidence';
import ev from '../picks/pickEvidence.module.css';
import SlipButton from '../slip/SlipButton';
import InjuryNote from '../game/InjuryNote';
import SlipIntro from '../slip/SlipIntro';
import h from '../nfl/home/home.module.css';

const TABS = [
  { key: 'overall', label: 'Overall' },
  { key: 'runline', label: 'Spreads' },
  { key: 'moneyline', label: 'Moneyline' },
  { key: 'total', label: 'Over/under' },
];

const NOTE = {
  overall: 'Our strongest call on each game, whichever market it is in.',
  runline: 'A side against the spread, ranked by conviction. A recommended side wins more often than not at the number one book is hanging; a lean is the side Maximus ratings prefer against the line.',
  moneyline: 'The team most likely to win each game, from every book with the vig removed, likeliest first. Called for the record, never recommended: a better price does not make a team likelier to win. Where no book has a moneyline yet, the call comes from Maximus ratings, and a call our ratings would make the other way is marked.',
  total: 'Over or under, ranked by conviction. A recommended total wins more often than not at the number one book is hanging; a lean is Maximus ratings’ projected score against the posted total.',
};

function Row({ pick, rank, showMarket, liveOf = null }) {
  const m = pick.matchup || {};
  const team = pickedTeam(pick);
  const recommended = isRecommended(pick);
  const held = HELD_BACK[pick.lowSignalReason];
  const thin = pick.lowSignalReason === 'thin_value';
  // A winner call: the market's team, or our ratings' team when no book has the game (v2.3.0).
  const ours = pick.lowSignalReason === 'model_winner';
  const winner = pick.lowSignalReason === 'winner_only' || ours;
  const disagrees = pick.market?.type === 'moneyline' && pick.betScore?.components?.winModel?.disagrees === true;
  const why = whyOf(pick);
  const price = pick.lock?.price ?? pick.market?.priceAmerican;
  const book = pick.lock?.book || pick.book?.title;
  // A locked pick: its price is the one we took. What is on offer now is said beside it when it has moved.
  const live = recommended && liveOf ? liveOf(pick) : null;
  const moved = liveNumberShort(pick, live);
  const priceText = price != null && book ? `${live ? 'locked ' : ''}${fmtOdds(price)} at ${book}` : '';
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
          {recommended && live?.status !== 'gone' && <span className={`${h.chip} ${h.chipUp}`}>Recommended{pick.displayMetrics?.hitProbabilityValue ? `, ${pick.displayMetrics.hitProbabilityValue} to win${live ? ' at the locked number' : ''}` : ''}</span>}
          {recommended && live?.status === 'gone' && <span className={h.chip}>Locked pick</span>}
          {moved && <span className={`${h.chip} ${h.chipWarn}`}>{live.status === 'gone' ? 'Number gone' : 'Line moved'}</span>}
          {!recommended && thin && <span className={`${h.chip} ${h.chipUp}`}>Thin value {evText(pick.ev)}</span>}
          {!recommended && winner && <span className={h.chip}>{pick.displayMetrics?.hitProbabilityValue ? `${ours && pick.modelProb > 0.99 ? '99%+' : pick.displayMetrics.hitProbabilityValue} to win` : 'Most likely winner'}</span>}
          {!recommended && !thin && !winner && <span className={h.chip}>Lean</span>}
          {!recommended && disagrees && <span className={`${h.chip} ${h.chipWarn}`}>Maximus disagrees</span>}
          {!recommended && ours && <span className={h.chip}>Our ratings, no moneyline yet</span>}
          {!recommended && held && <span className={`${h.chip} ${h.chipWarn}`}>{held}</span>}
        </span>
      </div>
      <div className={h.evMeta}>
        <Matchup away={m.awayTeam} home={m.homeTeam} size={16} neutral={m.neutralSite} />
        <span>{[tipShort(m.startTime), priceText].filter(Boolean).join(', ')}</span>
      </div>
      <div className={h.evWhy}>
        {moved && <p className={ev.rowWhy}><b>{moved}.</b> The reason below is from when we locked it.</p>}
        {why && <p className={ev.rowWhy}><TeamText text={why} teams={teamsOf(pick)} /></p>}
        <NcaamEvidenceFold pick={pick} withStats label="The numbers behind it" className={ev.rowMore} />
        <InjuryNote row sport="ncaam" away={m.awayTeam} home={m.homeTeam} gameId={pick.gameId} surface="ncaam_every_game" />
      </div>
      <div className={h.evSlip}>{!ours && <SlipButton pick={pick} sport="ncaam" surface="ncaam_every_game" lean={!recommended} live={live} />}</div>
      <div className={h.evScore}><ScoreRing value={score(pick)} small /></div>
    </li>
  );
}

export default function NcaamEveryGame({ picks, valueFloor, liveOf = null }) {
  const [active, setActive] = useState(0);
  const scroller = useRef(null);
  const tabRefs = useRef([]);
  const panelRefs = useRef([]);
  const [height, setHeight] = useState(null);
  const frame = useRef(0);

  const lists = useMemo(() => ({
    overall: bestPerGame(picks, valueFloor),
    runline: rankMarket(picks, 'runline'),
    // Most likely winners (ncaam-picks-v2): ranked by chance to win, not by price.
    moneyline: (picks || []).filter((p) => p?.market?.type === 'moneyline' && typeof p.modelProb === 'number')
      .sort((a, b) => b.modelProb - a.modelProb),
    total: rankMarket(picks, 'total'),
  }), [picks, valueFloor]);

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
        our strongest to our weakest. Recommended picks are numbers that win more often than not. Everything else is a
        lean: saved and graded, not a recommended bet.
      </p>

      <SlipIntro sport="ncaam" />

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
                  <b>Nothing posted in this market yet</b>
                  Calls appear here as books post lines for the games.
                </div>
              ) : (
                <ol className={`${h.card} ${h.cardFlush} ${h.evList}`}>
                  {rows.map((p, n) => <Row key={p.id} pick={p} rank={n + 1} showMarket={t.key === 'overall'} liveOf={liveOf} />)}
                </ol>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
