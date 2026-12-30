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
import { fetchNcaamGames, fetchNcaamPicks } from '../../api/ncaam';
import NcaamPickCard from './NcaamPickCard';
import NcaamInPlay from './NcaamInPlay';
import NcaamEveryGame from './NcaamEveryGame';
import AskChips from '../ask/AskChips';
import EmailCapture from '../common/EmailCapture';
import JoinProof from '../marketing/JoinProof';
import { GateStart } from '../common/GatedContent';
import { useAuth } from '../../context/AuthContext';
import useGuestPass from '../../hooks/useGuestPass';
import { SectionHead, Rail } from '../nfl/home/HomeParts';
import { GroupHead, WeekRecord, WhyList, LeanHits, LeanTileLite, ExploreLinks } from '../picks/PicksFirst';
import useRecent from '../../features/picks/useRecent';
import { liveRank } from '../../features/picks/liveNumber';
import { tipShort } from './ncaamFormat';
import { freeCalls, isRecommended, leadCalls, leanPicks, ncaamLiveNumber, recommendedPicks, splitByStart } from '../../features/ncaam/picks/pickHelpers';
import { trackPicksBoardView } from '../../analytics/sportEvents';
import { NcaamEvidenceFold } from './NcaamEvidence';
import ev from '../picks/pickEvidence.module.css';
import h from '../nfl/home/home.module.css';

const HOME_MAX = 5;
const LEAN_MAX = 6;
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
  const [ownGames, setOwnGames] = useState(null);
  const needGames = gamesProp === undefined;
  const recent = useRecent('ncaam');

  useEffect(() => {
    let cancelled = false;
    fetchNcaamPicks().then((d) => { if (!cancelled) setBoard(d || null); });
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
  // Picks a reader can still bet come first; a locked pick whose number is gone follows, marked as such.
  const rankOf = (p) => liveRank(ncaamLiveNumber(p, detailById.get(String(p.gameId))));
  const recommended = recommendedPicks(board)
    .filter((p) => Date.parse(p.matchup?.startTime) > now)
    .map((p, i) => ({ p, i, r: rankOf(p) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.p);
  const goneCount = recommended.filter((p) => rankOf(p) === 1).length;
  const toPlay = recommended.length - goneCount;
  const leans = leanPicks(board);
  // Home: up to five calls, picks first, topped up with leans. Picks page: every pick, or the three best leans when there are none.
  // Signed out: the recommended picks, topped up to three with leans. The rest is behind the wall.
  const lead = guest
    ? freeCalls(board, { now })
    : full
      ? (recommended.length > 0 ? recommended : leadCalls(board, 3, { now }))
      : recommended.slice(0, HOME_MAX);
  // Home: the picks lead on their own, and the leans sit below them under their own heading.
  // Signed out, both come from the free calls; the rest is behind the wall.
  const picksShown = full ? lead : lead.filter(isRecommended).slice(0, HOME_MAX);
  const homeLeans = full ? [] : guest
    ? lead.filter((p) => !isRecommended(p))
    : leadCalls({ ...board, heroPicks: [] }, LEAN_MAX, { now }).filter((p) => !isRecommended(p));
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

  const cards = picksShown.length > 0 && (
    <div className={full ? ev.tickets : `${h.picks} ${picksShown.length === 1 ? h.picksOne : picksShown.length === 2 || picksShown.length === 4 ? h.picksTwo : ''}`} role="list">
      {picksShown.map((p, i) => (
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
          {!full && <WhyList pick={p} skip={p.rationale?.headline} />}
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
        {total > 0 && <NcaamEveryGame picks={board.fullSlatePicks || []} valueFloor={board.meta?.model?.evThresholds?.thin} liveOf={(p) => ncaamLiveNumber(p, detailById.get(String(p.gameId)))} />}
      </>
    );
  }

  const inPlayFirst = liveCount > 0;
  const loaded = board !== undefined;
  const hasLeanRecord = (recent?.leans?.won || 0) + (recent?.leans?.lost || 0) > 0;
  const homeCount = [
    recommended.length ? `${recommended.length} ${recommended.length === 1 ? 'pick' : 'picks'}` : null,
    liveCount ? `${liveCount} live` : null,
  ].filter(Boolean).join(', ') || null;

  return (
    <section className={h.section} aria-label={title}>
      <SectionHead title={title} countBelow count={homeCount} to={INSIGHTS} moreLabel="All picks and results" />
      {/* The last seven days of recommended picks, whole, before anything is asked of the reader. */}
      <WeekRecord recent={recent} to={INSIGHTS} />
      {inPlayFirst && <NcaamInPlay rows={inPlay} />}

      <GroupHead
        tone="pick"
        title="Recommended picks"
        count={loaded ? (recommended.length === 0 ? 'none right now' : [toPlay ? `${toPlay} to play` : null, goneCount ? `${goneCount} past ${goneCount === 1 ? 'its' : 'their'} number` : null].filter(Boolean).join(', ')) : null}
        note="Each one beat the market’s number by enough to clear our bar when we locked it. Lines move, so every card shows the best number on offer now and says when the locked one is gone."
      />
      {!loaded
        ? <div className={h.skeleton} aria-busy="true" />
        : (cards || (
          <div className={h.empty}>
            <b>{total === 0 ? 'No calls yet for today' : 'No pick clears the bar right now'}</b>
            {total === 0
              ? 'Calls appear once books have posted lines, usually the evening before for the bigger games and the morning of for the rest.'
              : 'No number on the board is likely enough to win to recommend. The leans below are tracked and graded, not picks.'}
          </div>
        ))}
      {recommended.length > picksShown.length && (
        <p className={h.sectionNote}><Link to={INSIGHTS}>{`See all ${recommended.length} picks`}</Link></p>
      )}
      {!inPlayFirst && <NcaamInPlay rows={inPlay} />}

      {(homeLeans.length > 0 || hasLeanRecord) && (
        <GroupHead
          tone="lean"
          title="Leans"
          count={leans.length > 0 ? `${leans.filter((p) => p.market?.type !== 'moneyline').length} today` : null}
          note="The side our ratings prefer in the other games. Lower conviction, tracked and graded, not recommended bets."
        />
      )}
      {homeLeans.length > 0 && (
        <Rail label="Leans" cap={6}>
          {homeLeans.map((p) => <LeanTileLite key={p.id} pick={p} to={INSIGHTS} when={tipShort} />)}
        </Rail>
      )}
      <LeanHits recent={recent} />

      {total > 0 && <ExploreLinks links={[{ to: INSIGHTS, label: 'Every game, pick by pick' }, { to: '/ncaam/games', label: 'Today’s games' }]} />}
    </section>
  );
}
