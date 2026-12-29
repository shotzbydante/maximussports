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
import JoinProof from '../marketing/JoinProof';
import { GateStart } from '../common/GatedContent';
import { useAuth } from '../../context/AuthContext';
import useGuestPass from '../../hooks/useGuestPass';
import { SectionHead } from '../nfl/home/HomeParts';
import { freeCalls, isRecommended, leadCalls, leanPicks, recommendedPicks, recordText, splitByStart } from '../../features/ncaam/picks/pickHelpers';
import { trackPicksBoardView } from '../../analytics/sportEvents';
import { NcaamEvidenceFold } from './NcaamEvidence';
import ev from '../picks/pickEvidence.module.css';
import h from '../nfl/home/home.module.css';

const HOME_MAX = 5;
const INSIGHTS = '/ncaam/insights';

/** The engine's own numbers behind a call, opened on demand on the picks page. */
function Numbers({ pick, detail, open = false }) {
  return <NcaamEvidenceFold pick={pick} detail={detail} open={open} label="The numbers behind it" className={ev.foldInCard} />;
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

  // Signed out, the email box sits inside the first pick card, as on the NFL page. Below every free pick
  // it was six screens down on a phone when the board was full.
  const cardAsk = full && guest && lead.length > 0 && (
    <aside className={h.cardAsk} aria-label="Get every call by email" data-launcher-clear="">
      <b className={h.cardAskTitle}>{gameCount > 1 ? `See the call on all ${gameCount} games` : 'See the call on every game'}</b>
      <EmailCapture row sport="ncaam" next={INSIGHTS} placement="under_first_pick" label="Unlock" note="Free. No password, no card." />
      <JoinProof sport="ncaam" placement="under_first_pick" part="line" />
    </aside>
  );

  const cards = lead.length > 0 && (
    <div className={full ? ev.tickets : `${h.picks} ${lead.length === 1 ? h.picksOne : lead.length === 2 || lead.length === 4 ? h.picksTwo : ''}`} role="list">
      {lead.map((p, i) => (
        <NcaamPickCard
          key={p.id}
          pick={p}
          detail={detailById.get(String(p.gameId))}
          game={gameById.get(String(p.gameId)) || null}
          rank={i + 1}
          to={full ? undefined : INSIGHTS}
          compact={!full}
          asOf={board?.oddsAsOf || board?.generatedAt}
          surface={full ? 'ncaam_picks' : 'ncaam_home'}
          ask={i === 0 ? cardAsk || null : null}
        >
          {full && !guest && <Numbers pick={p} detail={detailById.get(String(p.gameId))} open={i === 0} />}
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
        ? `${recommended.length === 1 ? 'One price beats' : `${recommended.length} prices beat`} the market. The ${shownLeans === 1 ? 'other call is a lean' : `other ${shownLeans} are leans`}: lower conviction, still graded.`
        : 'No number on the board is likely enough to win to recommend right now, so these are leans: the side our ratings prefer, at lower conviction, still graded.'}
    </p>
  );

  const liveCount = inPlay.filter((r) => r.game.status === 'live').length;
  const countText = [
    recommended.length ? `${recommended.length} ${recommended.length === 1 ? 'pick' : 'picks'}` : null,
    shownLeans ? `${shownLeans} ${shownLeans === 1 ? 'lean' : 'leans'}` : null,
    liveCount ? `${liveCount} live` : null,
  ].filter(Boolean).join(', ') || null;

  if (full) {
    const askRow = board && total > 0 && (
      <div className={h.askRow}>
        <AskChips sport="ncaam" items={['What are your best college basketball bets today?', 'Which college basketball lean do you like most?']} source="ncaam_picks_top" />
      </div>
    );
    return (
      <>
        <section className={h.section} aria-label="Maximus's picks">
          <SectionHead title={title} countBelow count={countText} />
          {/* Signed out, the questions follow the picks, so the first pick and its email box sit higher. */}
          {!cardAsk && askRow}
          {leanNote}
          {board === undefined
            ? <div className={h.skeleton} style={!user ? { minHeight: '70vh' } : undefined} aria-busy="true" data-gate-loading="" />
            : (cards || (inPlay.length > 0 ? null : nothingYet))}
          {guest && !cardAsk && board && total > 0 && (
            <aside className={h.inlineCapture} aria-label="Get every call by email" data-launcher-clear="">
              <div className={h.inlineCaptureText}>
                <b className={h.proTitle}>{gameCount > 1 ? `Get the call on all ${gameCount} games` : 'Get the call on every game'}</b>
                <p className={h.proBody}>Enter your email and the full board opens now: every spread and total, the reasons, and the graded record.</p>
                <JoinProof sport="ncaam" placement="under_first_pick" part="line" />
              </div>
              <EmailCapture sport="ncaam" next={INSIGHTS} placement="under_first_pick" note="Free. No password, no card." />
            </aside>
          )}
          {cardAsk && askRow}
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
      {/* The record as one quiet line under the title, so the picks lead. */}
      {(season || recent || leanRecord) && (
        <Link to={INSIGHTS} className={h.recordInline}>
          {season && <span><b>{season}</b> recommended, season</span>}
          {recent && <span><b>{recent}</b> last 7 days</span>}
          {leanRecord && <span><b>{leanRecord}</b> leans</span>}
        </Link>
      )}
      {inPlayFirst && <NcaamInPlay rows={inPlay} />}
      {leanNote}
      {board === undefined ? <div className={h.skeleton} aria-busy="true" /> : (cards || (inPlay.length > 0 ? null : nothingYet))}
      {!inPlayFirst && <NcaamInPlay rows={inPlay} />}

      {!(season || recent || leanRecord) && card !== undefined && total > 0 ? (
        <p className={h.fine}>
          No graded results yet. Every call locks before tip-off and is graded on the final score.
        </p>
      ) : null}
    </section>
  );
}
