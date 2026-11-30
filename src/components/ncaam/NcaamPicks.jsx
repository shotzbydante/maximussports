/**
 * NcaamPicks — Maximus's picks for today.
 *
 * The section opens with up to five calls as tickets (see NcaamPickCard):
 * every recommended pick first, topped up with the strongest leans so the
 * page always has a call, each lean marked as one. Then the calls already
 * in play, and the record.
 *
 *   variant="home"  up to five tickets, calls in play, the record line
 *   variant="full"  every recommended pick with its numbers, then a call on
 *                   every featured game
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchNcaamGames, fetchNcaamPicks, fetchNcaamScorecard } from '../../api/ncaam';
import NcaamPickCard from './NcaamPickCard';
import NcaamInPlay from './NcaamInPlay';
import NcaamEveryGame from './NcaamEveryGame';
import AskChips from '../ask/AskChips';
import EmailCapture from '../common/EmailCapture';
import { GateStart } from '../common/GatedContent';
import { useAuth } from '../../context/AuthContext';
import useGuestPass from '../../hooks/useGuestPass';
import { SectionHead } from '../nfl/home/HomeParts';
import { fmtLine } from './ncaamFormat';
import { freeCalls, isRecommended, leadCalls, leanPicks, recommendedPicks, recordText, splitByStart } from '../../features/ncaam/picks/pickHelpers';
import { trackPicksBoardView } from '../../analytics/sportEvents';
import h from '../nfl/home/home.module.css';

const HOME_MAX = 5;
const INSIGHTS = '/ncaam/insights';

/** The engine's own numbers behind a call, opened on demand on the picks page. */
function Numbers({ pick, detail }) {
  const rows = [...(pick.rationale?.bullets || [])];
  const m = detail?.market;
  if (m?.books) rows.push(`Market consensus across ${m.books} books: ${detail.homeTeam.name} ${fmtLine(m.spreadHome)}, total ${m.total ?? 'not posted'}.`);
  const r = detail?.ratings;
  if (r?.away && r?.home) {
    rows.push(`Maximus ratings: ${detail.awayTeam.name} ${r.away.rating > 0 ? '+' : ''}${r.away.rating} (No. ${r.away.rank} of ${r.teams}), ${detail.homeTeam.name} ${r.home.rating > 0 ? '+' : ''}${r.home.rating} (No. ${r.home.rank}). Points better than an average team, from this season’s scores.`);
  }
  if (rows.length === 0) return null;
  return (
    <details className={`${h.why} ${h.whyInCard}`}>
      <summary>The numbers behind it</summary>
      <ul>{rows.map((x) => <li key={x}>{x}</li>)}</ul>
    </details>
  );
}

export default function NcaamPicks({ variant = 'home', games: gamesProp }) {
  const full = variant === 'full';
  const { user, loading: authLoading } = useAuth();
  // A guest pass (an email given at the wall) opens the whole board.
  const pass = useGuestPass();
  const guest = !user && !authLoading && !pass;
  const [board, setBoard] = useState(undefined);
  const [card, setCard] = useState(undefined);
  const [ownGames, setOwnGames] = useState(null);
  const needGames = gamesProp === undefined;

  useEffect(() => {
    let cancelled = false;
    fetchNcaamPicks().then((d) => { if (!cancelled) setBoard(d || null); });
    fetchNcaamScorecard().then((d) => { if (!cancelled) setCard(d || null); });
    if (needGames) fetchNcaamGames().then((d) => { if (!cancelled) setOwnGames(d?.games || []); });
    return () => { cancelled = true; };
  }, [needGames]);

  const games = gamesProp ?? ownGames ?? [];
  // A call in play carries its own game; the live feed's copy is newer when it has one.
  const gameById = new Map([...(board?.startedPicks || []).map((p) => p.game).filter(Boolean), ...games].map((g) => [String(g.gameId), g]));
  const detailById = new Map((board?.byGame || []).map((g) => [String(g.gameId), g]));
  const { inPlay } = splitByStart(board, [...gameById.values()]);
  // Read once per mount: a call whose game has tipped off belongs to the in-play list, not the board.
  const [now] = useState(() => Date.now());
  const recommended = recommendedPicks(board).filter((p) => Date.parse(p.matchup?.startTime) > now);
  const leans = leanPicks(board);
  // Home: up to five calls, picks first, topped up with leans. Picks page: every pick, or the three best leans when there are none.
  // Signed out: the recommended picks, topped up to three with leans. The rest is behind the wall.
  const lead = guest
    ? freeCalls(board, { now })
    : full
      ? (recommended.length > 0 ? recommended : leadCalls(board, 3, { now }))
      : leadCalls(board, HOME_MAX, { now });
  const gameCount = new Set((board?.fullSlatePicks || []).map((p) => p.gameId)).size;
  const shownLeans = lead.filter((p) => !isRecommended(p)).length;
  const total = recommended.length + leans.length;
  const title = 'Maximus’s picks for today';

  const viewTracked = useRef(false);
  useEffect(() => {
    if (viewTracked.current || !board || total === 0) return;
    viewTracked.current = true;
    trackPicksBoardView({ sport: 'ncaam', surface: full ? 'ncaam_picks' : 'ncaam_home', recommended: recommended.length, leans: leans.length });
  }, [board, total, full, recommended.length, leans.length]);

  const cards = lead.length > 0 && (
    <div className={`${h.picks} ${lead.length === 1 ? h.picksOne : lead.length === 2 || lead.length === 4 ? h.picksTwo : ''}`} role="list">
      {lead.map((p, i) => (
        <NcaamPickCard
          key={p.id}
          pick={p}
          detail={detailById.get(String(p.gameId))}
          game={gameById.get(String(p.gameId)) || null}
          rank={i + 1}
          to={full ? undefined : INSIGHTS}
          asOf={board?.oddsAsOf || board?.generatedAt}
          surface={full ? 'ncaam_picks' : 'ncaam_home'}
        >
          {full && !guest && <Numbers pick={p} detail={detailById.get(String(p.gameId))} />}
          {full && (
            <AskChips
              sport="ncaam"
              items={[`Why ${p.selection?.label}?`, `Break down ${p.matchup?.awayTeam?.name} at ${p.matchup?.homeTeam?.name}`]}
              source="ncaam_pick_card"
              detail={{ market: p.market?.type, rank: i + 1 }}
            />
          )}
        </NcaamPickCard>
      ))}
    </div>
  );

  const nothingYet = (
    <div className={h.empty}>
      <b>No calls yet for today</b>
      Calls appear once books have posted lines, usually the evening before for the bigger games and the morning of for the rest.
    </div>
  );

  const leanNote = shownLeans > 0 && (
    <p className={h.sectionNote}>
      {recommended.length > 0
        ? `${recommended.length === 1 ? 'One price beats' : `${recommended.length} prices beat`} the market by enough to recommend. The ${shownLeans === 1 ? 'other call is a lean' : `other ${shownLeans} are leans`}: the side Maximus ratings prefer, at lower conviction, tracked and graded.`
        : 'No book’s price beats the market by enough to recommend a bet right now. These are our strongest leans instead: the side Maximus ratings prefer, at lower conviction, tracked and graded.'}
    </p>
  );

  const liveCount = inPlay.filter((r) => r.game.status === 'live').length;
  const countText = [
    recommended.length ? `${recommended.length} ${recommended.length === 1 ? 'pick' : 'picks'}` : null,
    shownLeans ? `${shownLeans} ${shownLeans === 1 ? 'lean' : 'leans'}` : null,
    liveCount ? `${liveCount} live` : null,
  ].filter(Boolean).join(', ') || null;

  if (full) {
    return (
      <>
        <section className={h.section} aria-label="Maximus's picks">
          <SectionHead title={title} countBelow count={countText} />
          {board && total > 0 && (
            <div className={h.askRow}>
              <AskChips sport="ncaam" items={['What are your best college basketball bets today?', 'Which college basketball lean do you like most?']} source="ncaam_picks_top" />
            </div>
          )}
          {leanNote}
          {board === undefined
            ? <div className={h.skeleton} style={!user ? { minHeight: '70vh' } : undefined} aria-busy="true" />
            : (cards || (inPlay.length > 0 ? null : nothingYet))}
          {guest && board && total > 0 && (
            <aside className={h.inlineCapture} aria-label="Get every call by email">
              <div className={h.inlineCaptureText}>
                <b className={h.proTitle}>{gameCount > 1 ? `Get the call on all ${gameCount} games` : 'Get the call on every game'}</b>
                <p className={h.proBody}>Enter your email and the full board opens now: every spread and total, the reasons, and the graded record.</p>
              </div>
              <EmailCapture sport="ncaam" next={INSIGHTS} placement="under_first_pick" note="Free. No password, no card." />
            </aside>
          )}
          {!guest && <NcaamInPlay rows={inPlay} />}
        </section>
        {guest && total > 0 && (
          <GateStart
            title={gameCount > 1 ? `See the call on all ${gameCount} games` : 'See the call on every game'}
            sub="Enter your email to open every spread, total and moneyline today, with the reasons, the prices at each sportsbook and the graded record."
            freePicks={lead.length}
          />
        )}
        {total > 0 && <NcaamEveryGame picks={board.fullSlatePicks || []} valueFloor={board.meta?.model?.evThresholds?.thin} />}
      </>
    );
  }

  const season = recordText(card?.season?.byPickRole?.hero);
  const recent = recordText(card?.byPickRole?.hero);
  const leanRecord = recordText(card?.season?.byPickRole?.tracking || card?.byPickRole?.tracking);
  const inPlayFirst = liveCount > 0;

  return (
    <section className={h.section} aria-label={title}>
      <SectionHead title={title} countBelow count={countText} to={INSIGHTS} moreLabel="All picks and results" />
      {inPlayFirst && <NcaamInPlay rows={inPlay} />}
      {leanNote}
      {board === undefined ? <div className={h.skeleton} aria-busy="true" /> : (cards || (inPlay.length > 0 ? null : nothingYet))}
      {!inPlayFirst && <NcaamInPlay rows={inPlay} />}

      {board && (total > 0 || inPlay.length > 0) && (
        <div className={h.askRow}>
          <AskChips
            sport="ncaam"
            items={inPlay.length > 0
              ? ['How are today’s college basketball picks doing?', 'What are your best college basketball bets still to play?']
              : ['What are your best college basketball bets today?', 'Which college basketball game is the closest call today?']}
            source="ncaam_home_picks"
          />
        </div>
      )}

      {(season || recent || leanRecord) ? (
        <Link to={INSIGHTS} className={h.recordLine}>
          {recent && <span><b>{recent}</b> recommended, last 7 days</span>}
          {season && <span><b>{season}</b> recommended, season</span>}
          {leanRecord && <span><b>{leanRecord}</b> leans</span>}
        </Link>
      ) : card !== undefined && total > 0 ? (
        <p className={h.fine}>
          No graded results yet. Each call is locked at its line, price and book before tip-off, then graded against the final score.
        </p>
      ) : null}
    </section>
  );
}
