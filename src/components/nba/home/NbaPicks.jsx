/**
 * NbaPicks — Maximus's picks for tonight.
 *
 * The section shows the engine's highest-conviction calls as tickets (see
 * NbaPickCard), up to five on the home page, always with the team picks
 * (spreads) among them. It never pads the list: if the engine has two
 * picks, two are shown. Everything else on the board is a
 * lean: tracked and graded, not a pick.
 *
 *   variant="home"  up to five tickets, picks already in play, the record
 *   variant="full"  every pick with its numbers, then a call on every game
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../../../workspaces/WorkspaceContext';
import { fetchNbaGames, fetchNbaPicks } from '../../../api/nba';
import NbaPickCard from './NbaPickCard';
import NbaInPlay from './NbaInPlay';
import NbaEveryGame from './NbaEveryGame';
import { NbaLogo, Matchup, TeamText } from './NbaTeamTag';
import { SectionHead, Rail, ScoreRing } from '../../nfl/home/HomeParts';
import { tipShort } from './nbaFormat';
import { HELD_BACK, MARKET, leanPicks, nbaPickSummary, pickedTeam, score, splitByStart, topPicksWithTeams } from './nbaPickHelpers';
import { trackPicksBoardView } from '../../../analytics/sportEvents';
import EmailCapture from '../../common/EmailCapture';
import JoinProof from '../../marketing/JoinProof';
import { GateStart } from '../../common/GatedContent';
import { useAuth } from '../../../context/AuthContext';
import useGuestPass from '../../../hooks/useGuestPass';
import h from '../../nfl/home/home.module.css';
import ev from '../../picks/pickEvidence.module.css';
import { NbaTileNumbers } from './NbaEvidence';
import { GroupHead, WeekRecord, WhyList, LeanHits, EarlyPicks, ExploreLinks } from '../../picks/PicksFirst';
import useRecent from '../../../features/picks/useRecent';
import { nbaNickname } from './nbaFormat';

const HOME_MAX = 5;
const LEAN_MAX = 6;

/** Boards cached before the long-form reasoning shipped fall back to the numbers list. */
const hasReasoning = (p) => (p?.rationale?.bullets?.length || 0) > 2;

/** The engine's own numbers behind a pick, opened on demand on the picks page. */
function Numbers({ pick }) {
  const rows = [];
  const t = pick.totalDebug;
  if (pick.market?.type === 'total' && t) {
    if (t.fairTotal != null) rows.push(`Projected total ${Math.round(t.fairTotal * 10) / 10}, against ${t.marketTotal}.`);
    for (const [form, side] of [[pick.awayTeamForm, pick.matchup?.awayTeam], [pick.homeTeamForm, pick.matchup?.homeTeam]]) {
      if (form?.sample > 0) {
        rows.push(`${side?.shortName || ''}: last ${form.sample} ${form.sample === 1 ? 'game' : 'games'}, ${Math.round(form.recentScoringAvg)} scored and ${Math.round(form.recentAllowedAvg)} allowed a game.`);
      }
    }
  }
  if (pick.model?.dataQuality != null) rows.push(`Data quality ${Math.round(pick.model.dataQuality * 100)} out of 100. The model does not adjust for injuries.`);
  if (rows.length === 0) return null;
  return (
    <details className={`${h.why} ${h.whyInCard}`}>
      <summary>The numbers behind it</summary>
      <ul>{rows.map((r) => <li key={r}><TeamText text={r} abbrev size={14} /></li>)}</ul>
    </details>
  );
}

/** A lean, shown on the home page only when there are no picks. */
function LeanTile({ pick, to }) {
  const m = pick.matchup || {};
  const team = pickedTeam(pick);
  const why = nbaPickSummary(pick);
  return (
    <Link to={to} className={h.tile} role="listitem">
      <div className={h.pickTop}>
        <span className={h.chipRow}>
          <span className={h.chip}>{MARKET[pick.market?.type] || 'Pick'}</span>
          <span className={h.chip}>{pick.lowSignalReason === 'winner_only' ? 'Most likely winner' : 'Lean'}</span>
          {HELD_BACK[pick.lowSignalReason] && <span className={`${h.chip} ${h.chipWarn}`}>{HELD_BACK[pick.lowSignalReason]}</span>}
        </span>
        <ScoreRing value={score(pick)} small />
      </div>
      <div>
        <div className={h.team}>
          {team && <NbaLogo slug={team.slug} src={team.logo} size={24} />}
          <span className={h.pickLabel}>{pick.selection?.label}</span>
        </div>
        <div className={h.pickGame}>
          <Matchup away={m.awayTeam} home={m.homeTeam} size={14} />
          <span>{tipShort(m.startTime)}</span>
        </div>
      </div>
      <NbaTileNumbers pick={pick} />
      {why && <p className={h.pickWhy}><TeamText text={why} size={14} /></p>}
    </Link>
  );
}

export default function NbaPicks({ variant = 'home', games: gamesProp }) {
  const full = variant === 'full';
  const { buildPath } = useWorkspace();
  const { user, loading: authLoading } = useAuth();
  // A guest pass (an email given at the wall) opens the whole board.
  const pass = useGuestPass();
  const guest = !user && !authLoading && !pass;
  const [board, setBoard] = useState(undefined);
  const [ownGames, setOwnGames] = useState(null);
  const recent = useRecent('nba');
  const insights = buildPath('/insights');
  const needGames = gamesProp === undefined;

  useEffect(() => {
    let cancelled = false;
    fetchNbaPicks().then((d) => { if (!cancelled) setBoard(d || null); });
    if (needGames) fetchNbaGames().then((d) => { if (!cancelled) setOwnGames(d?.games || []); });
    return () => { cancelled = true; };
  }, [needGames]);

  const games = gamesProp ?? ownGames ?? [];
  const gameById = new Map(games.map((g) => [String(g.gameId), g]));
  const { toPlay, inPlay } = splitByStart(board, games);
  const leans = leanPicks(board).filter((p) => { const g = gameById.get(String(p.gameId)); return !g || g.status === 'upcoming'; });
  // Picks page, signed out: the first pick is free and the email ask sits right under it, where ad visitors still are.
  const shown = full ? (guest ? toPlay.slice(0, 1) : toPlay) : topPicksWithTeams(toPlay, HOME_MAX);
  const total = toPlay.length + leans.length;
  const gameCount = new Set((board?.fullSlatePicks?.length ? board.fullSlatePicks : [...toPlay, ...leans]).map((p) => String(p.gameId))).size;
  const title = 'Maximus’s picks for tonight';

  // One picks_board_view per mount, once the board has loaded with something on it.
  const viewTracked = useRef(false);
  useEffect(() => {
    if (viewTracked.current || !board || total === 0) return;
    viewTracked.current = true;
    trackPicksBoardView({ sport: 'nba', surface: full ? 'nba_picks' : 'nba_home', recommended: toPlay.length, leans: leans.length });
  }, [board, total, full, toPlay.length, leans.length]);

  const cards = shown.length > 0 && (
    <div className={full ? ev.tickets : `${h.picks} ${shown.length === 1 ? h.picksOne : shown.length === 2 || shown.length === 4 ? h.picksTwo : ''}`} role="list">
      {shown.map((p, i) => (
        <NbaPickCard
          key={p.id}
          pick={p}
          game={gameById.get(String(p.gameId)) || null}
          rank={i + 1}
          to={full ? undefined : insights}
          asOf={board?.generatedAt}
          reasoning={full}
          reasoningOpen={full && i === 0 && !guest}
        >
          {full && !hasReasoning(p) && <Numbers pick={p} />}
          {!full && <WhyList pick={p} skip={nbaPickSummary(p)} render={(t) => <TeamText text={t} abbrev size={14} />} />}
        </NbaPickCard>
      ))}
    </div>
  );

  const nothingYet = (
    <div className={h.empty}>
      <b>{total === 0 ? 'No picks yet for tonight' : 'No picks right now'}</b>
      {total === 0
        ? 'Picks appear once books have posted lines for the next slate, usually by late morning Eastern.'
        : 'Nothing on tonight’s board is likely enough to win to be a pick. The leans are still tracked and graded.'}
    </div>
  );

  // The picks page is never bare on a night with games: with no pick to
  // play, it leads with the board's strongest spread or total lean, marked
  // as a lean, with its full reasoning.
  const closest = full && toPlay.length === 0 && inPlay.length === 0
    ? (leans.find((p) => p.market?.type !== 'moneyline') || leans[0] || null)
    : null;
  const closestCall = closest && (
    <>
      <p className={h.sectionNote}>
        <b className={h.noteLead}>No pick clears the bar yet.</b>{' '}
        This is the closest call on tonight’s board: a lean, tracked and graded, not a pick.
      </p>
      <div className={ev.tickets} role="list">
        <NbaPickCard pick={closest} game={gameById.get(String(closest.gameId)) || null} asOf={board?.generatedAt} lean reasoning reasoningOpen>
          {!hasReasoning(closest) && <Numbers pick={closest} />}
        </NbaPickCard>
      </div>
    </>
  );

  if (full) {
    return (
      <>
        <section className={h.section} aria-label="Maximus's picks">
          <SectionHead title={title} countBelow count={toPlay.length > 0 ? `${toPlay.length} ${toPlay.length === 1 ? 'pick' : 'picks'}, ranked by conviction` : null} />
          {board === undefined
            ? <div className={h.skeleton} style={guest ? { minHeight: '70vh' } : undefined} aria-busy="true" data-gate-loading="" />
            : (cards || closestCall || (inPlay.length > 0 ? null : nothingYet))}
          {guest && board && total > 0 && (
            <aside className={h.inlineCapture} aria-label="Get every call by email" data-launcher-clear="">
              <div className={h.inlineCaptureText}>
                <b className={h.proTitle}>{gameCount > 1 ? `Get the call on all ${gameCount} games tonight` : 'Get the call on every game'}</b>
                <p className={h.proBody}>
                  {toPlay.length > 1
                    ? `${toPlay.length - 1} more ${toPlay.length === 2 ? 'pick' : 'picks'} tonight. Enter your email and the full board opens now: every spread, total and winner, with the reasons and the graded record.`
                    : 'Enter your email and the full board opens now: every spread, total and winner, with the reasons and the graded record.'}
                </p>
                <JoinProof sport="nba" placement="under_first_pick" part="line" />
              </div>
              <EmailCapture sport="nba" next={insights} placement="under_first_pick" note="Free. No password, no card." />
            </aside>
          )}
          {!guest && <NbaInPlay rows={inPlay} />}
        </section>
        {guest && total > 0 && (
          <GateStart
            title={gameCount > 1 ? `See the call on all ${gameCount} games` : 'See the call on every game'}
            sub="Enter your email to open every spread, total and winner tonight, with the reasons and the graded record."
            freePicks={shown.length}
          />
        )}
        {total > 0 && <NbaEveryGame picks={[...toPlay, ...leans]} />}
      </>
    );
  }

  const liveCount = inPlay.filter((r) => r.game.status === 'live').length;
  const doneCount = inPlay.length - liveCount;
  const nightCount = toPlay.length + inPlay.length;
  const countText = nightCount === 0 ? null : [
    `${nightCount} ${nightCount === 1 ? 'pick' : 'picks'} tonight`,
    [toPlay.length ? `${toPlay.length} to play` : null, liveCount ? `${liveCount} live` : null, doneCount ? `${doneCount} final` : null].filter(Boolean).join(', '),
  ].filter(Boolean).join(': ');
  const inPlayFirst = liveCount > 0;
  // Leans are spreads and totals; the most-likely-winner calls live on the game-by-game board.
  const homeLeans = leans.filter((p) => p.market?.type !== 'moneyline');
  const early = (board?.early || []).filter((e) => { const g = gameById.get(String(e.gameId)); return !g || g.status === 'upcoming'; });
  const loaded = board !== undefined;

  return (
    <section className={h.section} aria-label={title}>
      <SectionHead title={title} countBelow count={countText} to={insights} moreLabel="All picks and results" />
      {/* The last seven days of recommended picks, whole, before anything is asked of the reader. */}
      <WeekRecord recent={recent} to={insights} />

      {inPlayFirst && <NbaInPlay rows={inPlay} />}

      <GroupHead
        tone="pick"
        title="Recommended picks"
        count={loaded ? (toPlay.length === 0 ? 'none right now' : `${toPlay.length} to play`) : null}
        note="What we would bet tonight. Each one clears our bar on its record, and its reasons are on the card."
      />
      {!loaded
        ? <div className={h.skeleton} aria-busy="true" />
        : (cards || (
          <div className={h.empty}>
            <b>{total === 0 ? 'No picks yet for tonight' : 'No pick clears the bar right now'}</b>
            {total === 0
              ? 'Picks appear once books have posted lines for the next slate, usually by late morning Eastern.'
              : 'Nothing on tonight’s board is likely enough to win to recommend. The leans below are tracked and graded, not picks.'}
          </div>
        ))}
      {toPlay.length > shown.length && (
        <p className={h.sectionNote}><Link to={insights}>{`See all ${toPlay.length} picks`}</Link></p>
      )}

      {!inPlayFirst && <NbaInPlay rows={inPlay} />}

      <EarlyPicks
        early={early}
        nameOf={(t) => nbaNickname(t?.slug) || t?.name}
        when={tipShort}
        to={insights}
        note="Totals only, when the morning number sits 6 or more points from our projection. From 2022 to 2026 these went 340-288 at that number. Smaller gaps and early spreads were coin flips, so we do not show them. Each one counts only while the number holds, and it is graded apart from the picks above."
      />

      {(homeLeans.length > 0 || (recent?.leans?.won || 0) + (recent?.leans?.lost || 0) > 0) && (
        <GroupHead
          tone="lean"
          title="Leans"
          count={homeLeans.length > 0 ? `${homeLeans.length} tonight` : null}
          note="The side we prefer in the other games and markets. Tracked and graded, not recommended bets."
        />
      )}
      {homeLeans.length > 0 && (
        <Rail label="Leans" cap={6}>
          {homeLeans.slice(0, LEAN_MAX).map((p) => <LeanTile key={p.id} pick={p} to={insights} />)}
        </Rail>
      )}
      <LeanHits recent={recent} />

      {total > 0 && <ExploreLinks links={[{ to: insights, label: 'Every game, pick by pick' }, { to: buildPath('/games'), label: 'Tonight’s games' }]} />}
    </section>
  );
}
