/**
 * NbaPickCard — one of Maximus's NBA picks, laid out like a ticket, the
 * same shape as the NFL one.
 *
 * Top to bottom: the two teams as rows (away first, home marked) with the
 * spread, moneyline and over/under beside them; one line for where the
 * game is and where the lines come from; the pick; and one sentence on why,
 * built from the engine's own numbers.
 *
 * The NBA feed carries a consensus across books, not each book's price, so
 * the ticket cites the consensus and when it was read.
 */

import SlipButton from '../../slip/SlipButton';
import slip from '../../slip/slip.module.css';
import { usePickView } from '../../../features/slip/usePickView';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import InjuryNote from '../../game/InjuryNote';
import { NbaLogo } from './NbaTeamTag';
import { fmtLine, fmtOdds, nbaNickname, tipLong, tipShort } from './nbaFormat';
import { MARKET_NAME, isLowerConviction, linesFor, hasEvidence, nbaPickSummary, score, totalSample } from './nbaPickHelpers';
import { trackPickOpen } from '../../../analytics/sportEvents';
import { NbaEvidenceFold, NbaKeyNumbers } from './NbaEvidence';
import ev from '../../picks/pickEvidence.module.css';
import h from '../../nfl/home/home.module.css';

/** Why a lean is a lean, in a chip. */
const LEAN_CHIP = {
  signal_probation: 'Lean, on probation',
  gap_too_wide: 'Lean, gap too wide',
  injury_watch: 'Lean, injury watch',
};

function Check() {
  return (
    <span className={h.callCheck} aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
        <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function TeamCell({ team, role }) {
  return (
    <span className={h.tTeam}>
      <NbaLogo slug={team?.slug} src={team?.logo} size={26} />
      <span className={h.tTeamText}>
        <span className={h.tName}>{nbaNickname(team?.slug) || team?.name || 'TBD'}</span>
        <span className={`${h.tSub} ${role === 'home' ? h.tSubHome : ''}`}>
          {role === 'home' && (
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M1.5 5.5 6 1.75l4.5 3.75V10.5h-3V7.5h-3v3h-3z" fill="currentColor" />
            </svg>
          )}
          <span className={h.tRole}>{role === 'home' ? 'Home' : 'Away'}</span>
          {team?.record && <span>{team.record}</span>}
        </span>
      </span>
    </span>
  );
}

function Board({ pick, q, away, home }) {
  const on = pick.market?.type;
  const side = pick.selection?.side;
  const cell = (type, rowSide) => {
    const picked = on === type && (type === 'total' ? (rowSide === 'away' ? side === 'over' : side === 'under') : side === rowSide);
    return `${h.tCell} ${picked ? h.tCellOn : ''}`;
  };
  const spread = (rowSide) => (q?.spreadHome == null ? '–' : fmtLine(rowSide === 'home' ? q.spreadHome : -q.spreadHome));
  const ml = (rowSide) => (q?.moneyline ? fmtOdds(q.moneyline[rowSide]) || '–' : '–');
  const total = (rowSide) => (q?.total == null ? '–' : `${rowSide === 'away' ? 'O' : 'U'} ${q.total}`);
  return (
    <div className={h.tBoard} style={{ gridTemplateColumns: 'minmax(0, 1fr) repeat(3, 64px)' }}>
      <span />
      <span className={h.tHead}>Spread</span>
      <span className={h.tHead}>Moneyline</span>
      <span className={h.tHead}>Total</span>
      {[['away', away], ['home', home]].map(([rowSide, team]) => (
        <Fragment key={rowSide}>
          <TeamCell team={team} role={rowSide} />
          <span className={cell('runline', rowSide)}>{spread(rowSide)}</span>
          <span className={cell('moneyline', rowSide)}>{ml(rowSide)}</span>
          <span className={cell('total', rowSide)}>{total(rowSide)}</span>
        </Fragment>
      ))}
    </div>
  );
}

/** The long-form reasoning: charts and every sentence, or the plain list for boards saved before the keyed lines. */
function Reasoning({ pick, summary, open }) {
  if (hasEvidence(pick)) return <NbaEvidenceFold pick={pick} open={open} className={ev.foldInCard} />;
  const rows = (pick.rationale?.bullets || []).filter((b) => b && b !== summary);
  if (rows.length < 2) return null;
  return (
    <details className={`${h.why} ${h.whyInCard}`} open={open || undefined}>
      <summary>The full reasoning</summary>
      <ul>{rows.map((r) => <li key={r}>{r}</li>)}</ul>
    </details>
  );
}

export default function NbaPickCard({ pick, game, rank, to, asOf, lean = false, reasoning = false, reasoningOpen = false, injuryNote = true, children }) {
  const viewRef = usePickView(pick, 'nba', { rank, lean });
  const m = pick.matchup || {};
  // The games feed knows each team's record; the pick only knows who is playing.
  const away = { ...m.awayTeam, ...(game?.teams?.away || {}) };
  const home = { ...m.homeTeam, ...(game?.teams?.home || {}) };
  const venue = game?.venue || {};
  const place = [venue.name, [venue.city, venue.state].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  const side = pick.selection?.side;
  const pickedTeam = side === 'home' ? home : side === 'away' ? away : null;
  const q = linesFor(pick, game);
  const stamp = tipLong(asOf);
  const source = q ? (q.books ? `the consensus of ${q.books} books` : 'the market consensus') : null;
  const summary = nbaPickSummary(pick);
  const sample = pick.market?.type === 'total' ? totalSample(pick) : null;
  const px = pick.market?.priceAmerican;
  const priceText = pick.market?.type === 'moneyline' ? 'at the consensus price'
    : typeof px === 'number' ? `${fmtOdds(px) || px} at the consensus line` : 'at the consensus line';
  const lower = isLowerConviction(pick);
  const onRatings = pick.market?.type === 'runline' && !!pick.spreadDebug?.homeRating;

  return (
    <article className={h.pick} role="listitem" ref={viewRef}>
      <div className={h.pickHead}>
        <span className={h.chipRow}>
          {rank != null && <span className={h.rank} aria-label={`Pick ${rank}`}>{rank}</span>}
          <span className={h.chip}>{MARKET_NAME[pick.market?.type] || 'Pick'}</span>
          {rank === 1 && !lean && <span className={`${h.chip} ${h.chipUp}`}>Tonight’s top play</span>}
          {rank !== 1 && !lean && pick.tier === 'tier1' && <span className={`${h.chip} ${h.chipUp}`}>Top Play</span>}
          {lean && <span className={`${h.chip} ${h.chipWarn}`}>{LEAN_CHIP[pick.lowSignalReason] || 'Lean, not a pick'}</span>}
          {lower && <span className={`${h.chip} ${h.chipWarn}`}>Lower conviction</span>}
        </span>
        <span>{[tipShort(m.startTime || game?.startTime), game?.broadcast?.network].filter(Boolean).join(', ')}</span>
      </div>

      <Board pick={pick} q={q} away={away} home={home} />

      <p className={h.tMeta}>
        {place}
        {place && source ? '. ' : ''}
        {source ? `Lines are ${source}${stamp ? `, as of ${stamp}` : ''}.` : ''}
      </p>

      <div className={h.call}>
        <Check />
        <div className={h.callMain}>
          <span className={h.callLabel}>
            {pickedTeam && <NbaLogo slug={pickedTeam.slug} src={pickedTeam.logo} size={26} />}
            {pick.selection?.label}
          </span>
          <span className={h.callPrice}>{priceText}</span>
        </div>
        <div className={h.callScore} role="img" aria-label={`Conviction ${score(pick)} out of 100`}>
          <b>{score(pick)}</b>
          <span>conviction</span>
        </div>
      </div>

      <NbaKeyNumbers pick={pick} />
      {summary && <p className={h.logic}>{summary}</p>}
      {reasoning && <Reasoning pick={pick} summary={summary} open={reasoningOpen} />}
      {children}
      {injuryNote && <InjuryNote sport="nba" away={away} home={home} surface={lean ? 'nba_lean_ticket' : 'nba_ticket'} />}

      <div className={h.pickFoot}>
        <span className={h.footFacts}>
          {sample != null && <span>Small sample: {sample === 1 ? '1 recent game' : `${sample} recent games`}</span>}
          {onRatings && <span>Season margins only: no injuries or rest in the model</span>}
        </span>
        <span className={slip.footActions}>
          <SlipButton pick={pick} sport="nba" surface={'nba_ticket'} lean={lean} />
          {to && (
            <Link to={to} className={h.footLink} onClick={() => trackPickOpen({ sport: 'nba', surface: 'nba_home', pick, rank })}>
              Full breakdown
            </Link>
          )}
        </span>
      </div>
    </article>
  );
}
