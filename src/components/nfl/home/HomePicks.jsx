/**
 * HomePicks — Maximus's picks for the week.
 *
 * A recommended pick is a specific book's line and price that beats the
 * market's fair number. The section shows the highest-conviction ones as
 * tickets (see HomePickCard). It never pads the list: if the engine
 * recommends two picks, two are shown. Everything else on the board is a
 * lean: tracked and graded, never recommended.
 *
 *   variant="home"  up to five tickets and one line for the record
 *   variant="full"  every recommended pick with its reasons, then a call on
 *                   every game (see HomeEveryGame)
 */

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../../../workspaces/WorkspaceContext';
import { fetchNflGames, fetchNflPicksInPlay } from '../../../api/nfl';
import NflLogo from '../NflLogo';
import HomePickCard from './HomePickCard';
import HomeInPlay from './HomeInPlay';
import { Matchup } from './NflTeamTag';
import { SectionHead, Rail, ScoreRing, ModelMarketBars } from './HomeParts';
import { kickoffShort } from './format';
import HomeEveryGame from './HomeEveryGame';
import { MARKET, HELD_BACK, score, byConviction, pickedTeam, whyShortOf, sentence, freeLeans, lockedGames, draftLabel, nflLiveNumber } from './pickHelpers';
import { useAuth } from '../../../context/AuthContext';
import { GateStart } from '../../common/GatedContent';
import { trackSignupCtaClicked } from '../../../analytics/onboarding';
import { focusEmailCapture } from '../../common/focusEmailCapture';
import useGuestPass from '../../../hooks/useGuestPass';
import { usePlan } from '../../../hooks/usePlan';
import ProAlerts from './ProAlerts';
import EmailCapture from '../../common/EmailCapture';
import JoinProof from '../../marketing/JoinProof';
import AskChips from '../../ask/AskChips';
import { getNflTeamBySlug } from '../../../sports/nfl/teams';
import { pickQuestions, boardQuestions } from '../../ask/askPrompts';
import { NflEvidenceFold, NflTileNumbers } from './NflEvidence';
import ev from '../../picks/pickEvidence.module.css';
import h from './home.module.css';
import { trackPicksBoardView } from '../../../analytics/sportEvents';
import { GroupHead, WeekRecord, WhyList, LeanHits, EarlyPicks, ExploreLinks } from '../../picks/PicksFirst';
import useRecent from '../../../features/picks/useRecent';

const ENDPOINT = '/api/nfl/picks/built';
const HOME_MAX = 5;
const LEAN_MAX = 6;
const LOCKED_MAX = 4;

function LockIcon() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
      <path d="M3.5 5V3.75a2.5 2.5 0 0 1 5 0V5h.25A1.25 1.25 0 0 1 10 6.25v3.5A1.25 1.25 0 0 1 8.75 11h-5.5A1.25 1.25 0 0 1 2 9.75v-3.5A1.25 1.25 0 0 1 3.25 5h.25Zm1.25 0h2.5V3.75a1.25 1.25 0 0 0-2.5 0V5Z" />
    </svg>
  );
}
function Reasons({ pick, open = false }) {
  return <NflEvidenceFold pick={pick} open={open} label="All the numbers behind it" className={ev.foldInCard} />;
}

/** A lean, shown on the home page only when nothing is recommended. `compact` drops the probability bars. */
function LeanTile({ pick, to, onClick, compact = false }) {
  const m = pick.matchup || {};
  const team = pickedTeam(pick);
  return (
    <Link to={to} className={h.tile} role="listitem" onClick={onClick}>
      <div className={h.pickTop}>
        <span className={h.chipRow}>
          <span className={h.chip}>{MARKET[pick.market?.type] || 'Pick'}</span>
          <span className={h.chip}>Lean</span>
          {HELD_BACK[pick.lowSignalReason] && (
            <span className={`${h.chip} ${h.chipWarn}`}>{HELD_BACK[pick.lowSignalReason]}</span>
          )}
        </span>
        <ScoreRing value={score(pick)} small />
      </div>
      <div>
        <div className={h.team}>
          {team && <NflLogo slug={team.slug} src={team.logo} size={24} />}
          <span className={h.pickLabel}>{pick.selection?.label}</span>
        </div>
        <div className={h.pickGame}>
          <Matchup away={m.awayTeam} home={m.homeTeam} size={14} />
          <span>{kickoffShort(m.startTime)}</span>
        </div>
      </div>
      {!compact && <ModelMarketBars model={pick.modelProb} market={pick.impliedProb} />}
      <NflTileNumbers pick={pick} />
      {whyShortOf(pick) && <p className={h.pickWhy}>{sentence(whyShortOf(pick))}</p>}
    </Link>
  );
}

export default function HomePicks({ variant = 'home', games: gamesProp, weekLabel }) {
  const full = variant === 'full';
  const { buildPath } = useWorkspace();
  const { user, loading: authLoading } = useAuth();
  // A guest pass (an email given at the wall) opens the whole page, so that reader gets the full board.
  const pass = useGuestPass();
  const guest = !user && !authLoading && !pass;
  const { planTier } = usePlan();
  const [board, setBoard] = useState(undefined);
  const [inPlay, setInPlay] = useState([]);
  const [ownGames, setOwnGames] = useState(null);
  const recent = useRecent('nfl');
  const insights = buildPath('/insights');
  const needGames = gamesProp === undefined;

  useEffect(() => {
    let cancelled = false;
    fetch(ENDPOINT)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled) setBoard(d || null); })
      .catch(() => { if (!cancelled) setBoard(null); });
    if (!full) fetchNflPicksInPlay().then((d) => { if (!cancelled) setInPlay(d?.picks || []); });
    if (needGames) fetchNflGames().then((d) => { if (!cancelled) setOwnGames(d?.games || []); });
    return () => { cancelled = true; };
  }, [needGames, full]);

  const games = gamesProp ?? ownGames ?? [];
  const gameById = new Map(games.map((g) => [String(g.gameId), g]));
  const gameFor = (p) => gameById.get(String(p.gameId)) || null;
  // The board's fair number per game, to price what a locked pick is worth at the line on offer now.
  const fairById = new Map((board?.byGame || []).map((g) => [String(g.gameId), g.fair || null]));

  const tiers = board?.tiers || {};
  const recommended = [...(tiers.tier1 || []), ...(tiers.tier2 || []), ...(tiers.tier3 || [])].sort(byConviction);
  const recommendedIds = new Set(recommended.map((p) => p.id));
  const leans = (board?.fullSlatePicks || board?.coverage || [])
    .filter((p) => !recommendedIds.has(p.id))
    .sort(byConviction);
  const total = recommended.length + leans.length;
  // Signed out, the picks page opens with three calls: the recommended picks, topped up with the strongest leans.
  const free = full && guest ? freeLeans(leans, recommended, 3) : [];
  const gameCount = new Set((board?.fullSlatePicks || [...recommended, ...leans]).map((p) => p.gameId)).size;
  // What the email opens: the games with no call showing above the box, in kickoff order. Same words on both asks.
  const locked = full && guest ? lockedGames(board?.fullSlatePicks || [...recommended, ...leans], [...recommended, ...free]) : [];
  const unlockLabel = gameCount > 1 ? `Unlock all ${gameCount} games` : 'Unlock every game';
  const signupHref = `/settings?next=${encodeURIComponent(insights)}`;
  const shown = full ? recommended : recommended.slice(0, HOME_MAX);
  // Pro's value on a pick card: the upgrade for a free account, the fact alone before there is one. Never while the plan is still loading.
  const proNudge = user ? (planTier === 'free' ? 'checkout' : null) : (authLoading ? null : 'note');
  const week = weekLabel || (board?.week ? `Week ${board.week}` : null);
  const title = week ? `Maximus’s picks for ${week}` : 'Maximus’s picks for the week';

  // One picks_board_view per mount, once the board has loaded with something on it.
  const viewTracked = useRef(false);
  useEffect(() => {
    if (viewTracked.current || !board || total === 0) return;
    viewTracked.current = true;
    trackPicksBoardView({
      sport: 'nfl',
      surface: full ? 'nfl_picks' : 'nfl_home',
      recommended: recommended.length,
      leans: leans.length,
    });
  }, [board, total, full, recommended.length, leans.length]);

  // Signed out, the email box sits inside the first pick card. Under the card it was three screens down
  // on a phone, and Instagram visitors leave without scrolling.
  const cardAsk = full && guest && shown.length > 0 && (
    <aside className={h.cardAsk} aria-label="Unlock every game" data-launcher-clear="">
      <b className={h.cardAskTitle}>
        {locked.length > 0
          ? `See our call on ${locked.length} more ${locked.length === 1 ? 'game' : 'games'}`
          : (gameCount > 1 ? `See the call on all ${gameCount} games` : 'See the call on every game')}
      </b>
      <EmailCapture row sport="nfl" next={insights} placement="under_first_pick" label="Unlock" note="Free. No password, no card." />
      {/* Below the field, so the field stays on the first phone screen. */}
      <JoinProof sport="nfl" placement="under_first_pick" part="line" />
    </aside>
  );

  const cards = shown.length > 0 && (
    <div className={full ? ev.tickets : `${h.picks} ${shown.length === 1 ? h.picksOne : shown.length === 2 || shown.length === 4 ? h.picksTwo : ''}`} role="list">
      {shown.map((p, i) => (
        <HomePickCard
          key={p.id}
          pick={p}
          game={gameFor(p)}
          fair={fairById.get(String(p.gameId)) || null}
          rank={i + 1}
          to={full ? undefined : insights}
          asOf={board?.generatedAt}
          proNudge={proNudge}
          userId={user?.id || null}
          ask={i === 0 ? cardAsk || null : null}
        >
          {full && <Reasons pick={p} open={i === 0 && !guest} />}
          {!full && <WhyList pick={p} skip={p.rationale?.headline} />}
          {full && (
            <AskChips
              items={pickQuestions({ label: p.selection?.label, away: getNflTeamBySlug(p.matchup?.awayTeam?.slug), home: getNflTeamBySlug(p.matchup?.homeTeam?.slug) })}
              source="pick_card"
              detail={{ market: p.market?.type, rank: i + 1 }}
            />
          )}
        </HomePickCard>
      ))}
    </div>
  );

  const nothingYet = (
    <div className={h.empty}>
      <b>{total === 0 ? `No picks yet for ${week || 'this week'}` : 'Nothing recommended right now'}</b>
      {total === 0
        ? 'Picks are recommended and locked inside three days of kickoff, once enough books have posted lines.'
        : 'No book is beating the market’s fair price by enough to recommend a bet. A pick shows up here the moment one does.'}
    </div>
  );

  const freeTile = (p) => (
    <LeanTile
      key={p.id}
      pick={p}
      to={signupHref}
      onClick={(e) => {
        // The email box on this page has the inline code step; /settings does not, and Instagram readers left there.
        const inline = focusEmailCapture();
        if (inline) e.preventDefault();
        trackSignupCtaClicked({ placement: 'free_lean', sport: 'nfl', destination: inline ? 'inline_capture' : 'settings' });
      }}
    />
  );

  if (full) {
    return (
      <>
        <section className={h.section} aria-label="Recommended picks">
          <SectionHead title={title} countBelow count={recommended.length > 0 ? `${recommended.length} ${recommended.length === 1 ? 'pick' : 'picks'}, ranked by conviction` : null} />
          {/* Signed out, the chat chips wait until after the picks: on a phone they pushed the first pick off the first screen. */}
          {!guest && board && total > 0 && <div className={h.askRow}><AskChips items={boardQuestions()} source="picks_top" /></div>}
          {/* Signed out, the wall sits right under this section: a short placeholder would put the wall on the first screen before any pick. */}
          {board === undefined
            ? <div className={h.skeleton} style={!user ? { minHeight: '70vh' } : undefined} aria-busy="true" data-gate-loading="" />
            : (cards || (free.length > 0 ? null : nothingYet))}
          {/* Nothing recommended: the strongest lean on the next game is the first pick a visitor sees. */}
          {free.length > 0 && !cards && (
            <>
              <p className={h.sectionNote}>Our strongest leans this week, tracked and graded.</p>
              <div className={h.picksStack} role="list">{freeTile(free[0])}</div>
            </>
          )}
          {/* Signed out: the games an email opens. With a pick card above, its box is the one to fill in and the button here goes to it. */}
          {guest && board && total > 0 && (
            <aside className={h.inlineCapture} aria-label="Unlock every game" data-launcher-clear="">
              <div className={h.inlineCaptureText}>
                <b className={h.proTitle}>
                  {locked.length > 0
                    ? `${locked.length} more ${locked.length === 1 ? 'game' : 'games'} this week`
                    : (gameCount > 1 ? `Get the call on all ${gameCount} games` : 'Get the call on every game')}
                </b>
                <p className={h.proBody}>Enter your email and every call opens now: spread, total and moneyline, with the reasons.</p>
                {locked.length > 0 && (
                  <ul className={h.lockedList}>
                    {locked.slice(0, LOCKED_MAX).map((g) => (
                      <li key={g.gameId} className={h.lockedRow}>
                        <span className={h.lockedGame}>
                          <Matchup away={g.matchup.awayTeam} home={g.matchup.homeTeam} size={14} />
                          <span className={h.lockedWhen}>{kickoffShort(g.matchup.startTime)}</span>
                        </span>
                        <span className={h.lockedCall}><LockIcon />Our call</span>
                      </li>
                    ))}
                    {locked.length > LOCKED_MAX && <li className={h.lockedMore}>{`and ${locked.length - LOCKED_MAX} more`}</li>}
                  </ul>
                )}
                {!cardAsk && <JoinProof sport="nfl" placement="under_first_pick" part="line" />}
              </div>
              {cardAsk
                ? (
                  <button
                    type="button"
                    className={h.proBtn}
                    onClick={() => {
                      trackSignupCtaClicked({ placement: 'locked_games', sport: 'nfl', destination: 'inline_capture' });
                      focusEmailCapture();
                    }}
                  >
                    {unlockLabel}
                  </button>
                )
                : <EmailCapture sport="nfl" next={insights} placement="under_first_pick" label={unlockLabel} note="Free. No password, no card." />}
            </aside>
          )}
          {cards && free.length > 0 && (
            <p className={h.sectionNote}>
              {`The ratings’ strongest ${free.length === 1 ? 'lean' : 'leans'} in the other markets. Tracked and graded, not recommended.`}
            </p>
          )}
          {(cards ? free : free.slice(1)).length > 0 && (
            <div className={h.picksStack} role="list">{(cards ? free : free.slice(1)).map(freeTile)}</div>
          )}
          {guest && board && total > 0 && <div className={h.askRow}><AskChips items={boardQuestions()} source="picks_top" /></div>}
        </section>

        {user && planTier && board && (
          <ProAlerts isPro={planTier === 'pro'} userId={user.id} recommended={recommended} byGame={board.byGame || []} />
        )}

        {guest && total > 0 && (
          <GateStart
            title={gameCount > 1 ? `See the call on all ${gameCount} games` : 'See the call on every game'}
            sub="Enter your email to open every spread, total and moneyline this week, with the reasons and the graded record. The picks also reach your inbox Thursday and Sunday."
            button={unlockLabel}
            freePicks={recommended.length + free.length}
          />
        )}

        {total > 0 && (
          <HomeEveryGame
            picks={board.fullSlatePicks || [...recommended, ...leans]}
            valueFloor={board.meta?.model?.evThresholds?.thin}
            recommendBar={board.meta?.model?.evThresholds?.tier3}
            liveOf={(p) => nflLiveNumber(p, gameFor(p)?.market, fairById.get(String(p.gameId)) || null)}
          />
        )}
      </>
    );
  }

  // A pick leaves the board at kickoff, so the week's count is the board plus what has kicked off.
  const liveCount = inPlay.filter((p) => p.gameStatus === 'live').length;
  const doneCount = inPlay.length - liveCount;
  const weekCount = recommended.length + inPlay.length;
  const countText = weekCount === 0 ? null : [
    `${weekCount} ${weekCount === 1 ? 'pick' : 'picks'} this week`,
    [recommended.length ? `${recommended.length} to play` : null, liveCount ? `${liveCount} live` : null, doneCount ? `${doneCount} final` : null]
      .filter(Boolean).join(', '),
  ].filter(Boolean).join(': ');
  const inPlayFirst = liveCount > 0;
  const loaded = board !== undefined;
  // Leans are spreads and totals; the most-likely-winner calls live on the game-by-game board.
  const homeLeans = leans.filter((p) => p.market?.type !== 'moneyline');
  const hasLeanRecord = (recent?.leans?.won || 0) + (recent?.leans?.lost || 0) > 0;
  const teamName = (t) => getNflTeamBySlug(t?.slug)?.name || t?.abbrev || t?.name;

  return (
    <section className={h.section} aria-label={title}>
      <SectionHead
        title={title}
        countBelow
        count={countText}
        to={insights}
        moreLabel="All picks and results"
      />
      {/* The last seven days of recommended picks, whole, before anything is asked of the reader. */}
      <WeekRecord recent={recent} to={insights} />

      {inPlayFirst && <HomeInPlay picks={inPlay} />}

      <GroupHead
        tone="pick"
        title="Recommended picks"
        count={loaded ? (recommended.length === 0 ? 'none right now' : `${recommended.length} to play`) : null}
        note="What we would bet this week. Each one clears our bar on its record, and its reasons are on the card."
      />
      {!loaded
        ? <div className={h.skeleton} aria-busy="true" />
        : (cards || (
          <div className={h.empty}>
            <b>{total === 0 ? `No picks yet for ${week || 'this week'}` : 'No bet clears the bar right now'}</b>
            {total === 0
              ? 'Picks are recommended and locked inside three days of kickoff, once enough books have posted lines.'
              : 'Nothing on the board has a record behind it strong enough to recommend. The leans below are tracked and graded, not picks.'}
          </div>
        ))}
      {recommended.length > shown.length && (
        <p className={h.sectionNote}><Link to={insights}>{`See all ${recommended.length} picks`}</Link></p>
      )}

      {!inPlayFirst && <HomeInPlay picks={inPlay} />}

      {recommended.some((p) => draftLabel(p)) && (
        <p className={h.sectionNote}>
          {week ? `${week} is a draft. ` : 'This board is a draft. '}
          Picks can change until each game locks: Thursday games on Wednesday at 9 AM PT, every other game on Friday at 9 AM PT.
          Only locked picks count in the record.
        </p>
      )}

      <EarlyPicks
        early={board?.early || []}
        nameOf={teamName}
        when={kickoffShort}
        to={insights}
        note="Totals only. Our side of the total at the early-week number, when it sat 3 or more points from our projection. From 2022 to 2026 these went 146-122 at that number and 142-130 at the close, so each one counts only while the number holds. Early spreads went 175-185, so we do not show them. Graded apart from the picks above."
      />

      {(homeLeans.length > 0 || hasLeanRecord) && (
        <GroupHead
          tone="lean"
          title="Leans"
          count={homeLeans.length > 0 ? `${homeLeans.length} this week` : null}
          note="The side we prefer in the other games and markets. Tracked and graded, not recommended bets."
        />
      )}
      {homeLeans.length > 0 && (
        <Rail label="Leans" cap={6}>
          {homeLeans.slice(0, LEAN_MAX).map((p) => <LeanTile key={p.id} pick={p} to={insights} compact />)}
        </Rail>
      )}
      <LeanHits recent={recent} />

      {total > 0 && <ExploreLinks links={[{ to: insights, label: 'Every game, pick by pick' }, { to: buildPath('/games'), label: 'This week’s games' }]} />}
    </section>
  );
}
