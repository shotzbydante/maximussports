/**
 * NcaamPickCard — one of Maximus's college basketball calls, laid out like
 * a ticket, the same shape as the NFL one.
 *
 * Top to bottom: the two teams as rows (away first, home marked) with the
 * spread, moneyline and over/under beside them, as quoted by the book the
 * pick is at; one line for where the game is and where the lines come
 * from; the call with its price and book; and one sentence on why, from the
 * picks engine. A lean is marked as one.
 *
 * `ask` is the signed-out email box, as on the NFL card: straight under the
 * call and its key numbers, with the venue line moved below it.
 */

import SlipButton from '../slip/SlipButton';
import InjuryNote from '../game/InjuryNote';
import slip from '../slip/slip.module.css';
import { usePickView } from '../../features/slip/usePickView';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { NcaamLogo, TeamText } from './NcaamTeamTag';
import { fmtLine, fmtOdds, stampShort, tipShort, teamsOf } from './ncaamFormat';
import { HELD_BACK, MARKET_NAME, isRecommended, ncaamLiveNumber, quoteFor, score, whyOf } from '../../features/ncaam/picks/pickHelpers';
import { trackPickOpen } from '../../analytics/sportEvents';
import YourBookLine from '../picks/YourBookLine';
import LiveNumber from '../picks/LiveNumber';
import { NcaamKeyNumbers } from './NcaamEvidence';
import h from '../nfl/home/home.module.css';

function Check() {
  return (
    <span className={h.callCheck} aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function TeamCell({ team, role, neutral }) {
  return (
    <span className={h.tTeam}>
      <NcaamLogo src={team?.logo} size={26} />
      <span className={h.tTeamText}>
        <span className={h.tName}>{team?.rank ? <span className={h.small}>{team.rank} </span> : null}{team?.name || 'TBD'}</span>
        <span className={`${h.tSub} ${role === 'home' && !neutral ? h.tSubHome : ''}`}>
          {role === 'home' && !neutral && (
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M1.5 5.5 6 1.75l4.5 3.75V10.5h-3V7.5h-3v3h-3z" fill="currentColor" />
            </svg>
          )}
          <span className={h.tRole}>{neutral ? 'Neutral' : role === 'home' ? 'Home' : 'Away'}</span>
          {team?.record && <span>{team.record}</span>}
        </span>
      </span>
    </span>
  );
}

/** Two team rows against three columns of lines. The one cell the call is on is outlined. */
function Board({ pick, q, away, home, neutral }) {
  const on = pick.market?.type;
  const side = pick.selection?.side;
  const cell = (type, rowSide) => {
    const picked = on === type && (type === 'total' ? (rowSide === 'away' ? side === 'over' : side === 'under') : side === rowSide);
    return `${h.tCell} ${picked ? h.tCellOn : ''}`;
  };
  // The cell the call sits in shows the number the call is at, which can differ from the quote beside it.
  // Not for a locked call: its number was taken earlier, and this grid is the book's lines now.
  const own = pick.lock ? null : pick.market?.line;
  const spread = (rowSide) => {
    if (on === 'runline' && side === rowSide && own != null) return fmtLine(own);
    if (on === 'runline' && own != null) return fmtLine(-own);
    return q?.spreadHome == null ? '–' : fmtLine(rowSide === 'home' ? q.spreadHome : -q.spreadHome);
  };
  const ml = (rowSide) => (q?.moneyline ? fmtOdds(q.moneyline[rowSide]) || '–' : '–');
  const totalNum = on === 'total' && own != null ? own : q?.total;
  const total = (rowSide) => (totalNum == null ? '–' : `${rowSide === 'away' ? 'O' : 'U'} ${totalNum}`);
  return (
    <div className={h.tBoard}>
      <span />
      <span className={h.tHead}>Spread</span>
      <span className={h.tHead}>Moneyline</span>
      <span className={h.tHead}>Total</span>
      {[['away', away], ['home', home]].map(([rowSide, team]) => (
        <Fragment key={rowSide}>
          <TeamCell team={team} role={rowSide} neutral={neutral} />
          <span className={cell('runline', rowSide)}>{spread(rowSide)}</span>
          <span className={cell('moneyline', rowSide)}>{ml(rowSide)}</span>
          <span className={cell('total', rowSide)}>{total(rowSide)}</span>
        </Fragment>
      ))}
    </div>
  );
}

function lockStamp(iso) {
  try { return new Date(iso).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }).replace(',', ''); } catch { return ''; }
}

/**
 * @param {object} props
 * @param {object} props.pick     a call from the board
 * @param {object} [props.detail] the board's entry for the game (books, consensus)
 * @param {object} [props.game]   the game from the live feed (records, venue)
 * @param {boolean} [props.compact] the home page's shorter ticket: no venue, shorter footer
 * @param {import('react').ReactNode} [props.ask] the signed-out email box
 */
export default function NcaamPickCard({ pick, detail, game, rank, to, asOf, surface = 'ncaam_home', compact = false, ask = null, children }) {
  const viewRef = usePickView(pick, 'ncaam', { surface, rank });
  const m = pick.matchup || {};
  const away = { ...m.awayTeam, ...(game ? { record: game.teams.away.record, rank: game.teams.away.rank } : {}) };
  const home = { ...m.homeTeam, ...(game ? { record: game.teams.home.record, rank: game.teams.home.rank } : {}) };
  const neutral = !!(m.neutralSite || game?.venue?.neutralSite);
  const venue = game?.venue || detail?.venue || {};
  const place = [venue.name || m.venue, [venue.city, venue.state].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  const recommended = isRecommended(pick);
  const side = pick.selection?.side;
  const pickedTeam = side === 'home' ? home : side === 'away' ? away : null;
  const price = pick.lock?.price ?? pick.market?.priceAmerican;
  const book = pick.lock?.book || pick.book?.title;
  const lock = pick.lock || null;
  // A locked call is the ticket we took, at its time. What a reader can bet now is the line below it.
  const live = recommended ? ncaamLiveNumber(pick, detail) : null;
  const gone = live?.status === 'gone';
  const lockedAt = live && lock?.lockedAt ? lockStamp(lock.lockedAt) : '';
  const priceText = [
    lockedAt ? `Locked ${lockedAt}:` : '',
    pick.market?.type === 'moneyline' ? '' : fmtOdds(price),
    book ? `at ${book}` : '',
  ].filter(Boolean).join(' ');
  const q = quoteFor(pick, detail, game);
  const stamp = stampShort(q?.at || asOf);
  const held = HELD_BACK[pick.lowSignalReason];
  const why = whyOf(pick);
  const meta = (
    <p className={h.tMeta}>
      {compact ? '' : place}
      {!compact && place && q ? '. ' : ''}
      {q ? `Lines from ${q.source}${stamp ? `, ${compact ? '' : q.at ? 'updated ' : 'as of '}${stamp}` : ''}.` : ''}
    </p>
  );

  return (
    <article className={h.pick} role="listitem" ref={viewRef}>
      <div className={h.pickHead}>
        <span className={h.chipRow}>
          {rank != null && <span className={`${h.rank} ${recommended ? '' : h.rankQuiet}`} aria-label={`Call ${rank}`}>{rank}</span>}
          <span className={h.chip}>{MARKET_NAME[pick.market?.type] || 'Pick'}</span>
          {!recommended && <span className={`${h.chip} ${h.chipWarn}`}>Lean</span>}
          {!recommended && held && <span className={h.chip}>{held}</span>}
        </span>
        <span>{[tipShort(m.startTime), m.network || game?.broadcast?.network].filter(Boolean).join(', ')}</span>
      </div>

      <Board pick={pick} q={q} away={away} home={home} neutral={neutral} />

      {ask ? <div className={h.boardGap} /> : meta}

      <div className={`${h.call} ${gone ? h.callGone : ''}`}>
        <Check />
        <div className={h.callMain}>
          <span className={h.callLabel}>
            {pickedTeam && <NcaamLogo src={pickedTeam.logo} size={26} />}
            {pick.selection?.label}
          </span>
          {priceText && <span className={h.callPrice}>{priceText}</span>}
        </div>
        <div className={h.callScore} role="img" aria-label={`Conviction ${score(pick)} out of 100`}>
          <b>{score(pick)}</b>
          <span>conviction</span>
        </div>
      </div>

      <LiveNumber pick={pick} live={live} />
      <NcaamKeyNumbers pick={pick} detail={detail} />
      {ask}
      {ask && meta}
      {why && <p className={h.logic}>{live && live.status !== 'open' ? <b>When we locked it: </b> : null}<TeamText text={why} teams={teamsOf(pick)} /></p>}
      {recommended && <YourBookLine pick={pick} books={detail?.books} sport="ncaam" surface={surface} rank={rank} />}
      {children}
      {surface !== 'ncaam_game_page' && <InjuryNote sport="ncaam" away={away} home={home} gameId={pick.gameId} surface={surface} />}

      <div className={h.pickFoot}>
        <span className={h.footFacts}>
          {recommended && pick.displayMetrics?.hitProbabilityValue && <b>{pick.displayMetrics.hitProbabilityValue} to win at {lock ? 'the locked number' : 'this number'}</b>}
          {recommended && lock?.lockedAt && <span>{gone ? 'Graded at the locked number' : `Locked ${lockStamp(lock.lockedAt)}`}</span>}
          {!recommended && <span>{compact ? 'A lean, still graded.' : 'Lower conviction. Tracked and graded, not a recommended bet.'}</span>}
        </span>
        <span className={slip.footActions}>
          <SlipButton pick={pick} sport="ncaam" surface={surface} live={live} />
          {to && (
            <Link to={to} className={h.footLink} onClick={() => trackPickOpen({ sport: 'ncaam', surface, pick, rank })}>
              Full breakdown
            </Link>
          )}
        </span>
      </div>
    </article>
  );
}
