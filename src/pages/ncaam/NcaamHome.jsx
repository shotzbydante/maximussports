/**
 * NCAAM Home — the briefing page for men's college basketball, laid out
 * like the NFL and NBA ones.
 *
 * Order: Maximus's picks for today → the brief → games → headlines beside
 * the Top 25 and your teams. Sections are rails on phones and grids on wide
 * screens; the detail lives on the pages each section links to.
 */

import { useState, useEffect, useCallback } from 'react';
import SEOHead, { buildOgImageUrl } from '../../components/seo/SEOHead';
import NcaamSectionTabs from '../../components/ncaam/NcaamSectionTabs';
import NcaamPicks from '../../components/ncaam/NcaamPicks';
import NcaamBrief from '../../components/ncaam/NcaamBrief';
import NcaamGameTile from '../../components/ncaam/NcaamGameTile';
import NcaamYourTeams from '../../components/ncaam/NcaamYourTeams';
import { NcaamTop25, NcaamHeadlines } from '../../components/ncaam/NcaamSide';
import { TeamText } from '../../components/ncaam/NcaamTeamTag';
import AskChips from '../../components/ask/AskChips';
import { SectionHead, Rail } from '../../components/nfl/home/HomeParts';
import { fetchNcaamGames, fetchNcaamPicks } from '../../api/ncaam';
import { bestPerGame, freeCalls } from '../../features/ncaam/picks/pickHelpers';
import { useAuth } from '../../context/AuthContext';
import useGuestPass from '../../hooks/useGuestPass';
import { rankedName } from '../../components/ncaam/ncaamFormat';
import { mascotFor } from '../../brand/mascots';
import { trackBriefingRefresh } from '../../analytics/sportEvents';
import h from '../../components/nfl/home/home.module.css';
import n from '../../components/ncaam/ncaam.module.css';

const LLM_TTL_MS = 60_000;
// A brief that is out of date is rewritten before the server answers, which can take a while.
const CLIENT_TIMEOUT_MS = 35_000;
const LIVE_SLATE_POLL_MS = 60_000;
const LIVE_BRIEF_POLL_MS = 5 * 60_000;
const BOARD_PREVIEW = 9;

const _llmCache = { data: null, ts: 0 };

function fetchWithTimeout(url, timeoutMs = CLIENT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

/** One line shown when the written brief is unavailable. */
function slateSummary(slate) {
  if (!slate || slate.games.length === 0) return null;
  const { counts, games } = slate;
  const parts = [`${games.length} featured ${games.length === 1 ? 'game' : 'games'} today: ${counts.final} final, ${counts.live} live, ${counts.upcoming} to play.`];
  const tight = games
    .filter((g) => g.status === 'upcoming' && g.market?.pregameSpread != null)
    .sort((a, b) => Math.abs(a.market.pregameSpread) - Math.abs(b.market.pregameSpread))[0];
  if (tight) {
    const s = tight.market.pregameSpread;
    const fav = s <= 0 ? tight.teams.home : tight.teams.away;
    parts.push(`The tightest line is ${rankedName(tight.teams.away)} at ${rankedName(tight.teams.home)} (${fav.name} ${s === 0 ? 'pick’em' : `-${Math.abs(s)}`}).`);
  }
  return parts.join(' ');
}

export default function NcaamHome() {
  const { user, loading: authLoading } = useAuth();
  const pass = useGuestPass();
  const guest = !user && !authLoading && !pass;
  const [briefing, setBriefing] = useState(() => (
    _llmCache.data && Date.now() - _llmCache.ts < LLM_TTL_MS ? _llmCache.data : null
  ));
  const brief = briefing?.brief || null;
  const [summaryState, setSummaryState] = useState(briefing ? 'ready' : 'loading');
  const [refreshing, setRefreshing] = useState(false);
  const [slate, setSlate] = useState(null);
  const [board, setBoard] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchNcaamGames().then((d) => { if (!cancelled) setSlate(d); });
    fetchNcaamPicks().then((d) => { if (!cancelled) setBoard(d || null); });
    return () => { cancelled = true; };
  }, []);

  const loadSummary = useCallback((force) => fetchWithTimeout(`/api/ncaam/chat/homeSummary${force ? '?force=1' : ''}`)
    .then((r) => r.json())
    .then((d) => {
      if (!d?.brief) return false;
      const next = { brief: d.brief, generatedAt: d.generatedAt || null };
      _llmCache.data = next;
      _llmCache.ts = Date.now();
      setBriefing(next);
      setSummaryState('ready');
      return true;
    })
    .catch(() => false), []);

  useEffect(() => {
    if (briefing) return undefined;
    let cancelled = false;
    loadSummary(false).then((ok) => { if (!cancelled && !ok) setSummaryState('failed'); });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = useCallback(() => {
    if (refreshing) return;
    trackBriefingRefresh({ sport: 'ncaam' });
    setRefreshing(true);
    loadSummary(true).then((ok) => {
      setRefreshing(false);
      if (!ok && !briefing) setSummaryState('failed');
    });
  }, [refreshing, loadSummary, briefing]);

  // While games are on, keep the scores and the brief moving without a reload.
  const liveNow = (slate?.counts?.live || 0) > 0;
  useEffect(() => {
    if (!liveNow) return undefined;
    const slateTimer = setInterval(() => { fetchNcaamGames({ force: true }).then((d) => { if (d?.games?.length) setSlate(d); }); }, LIVE_SLATE_POLL_MS);
    const briefTimer = setInterval(() => { loadSummary(false); }, LIVE_BRIEF_POLL_MS);
    return () => { clearInterval(slateTimer); clearInterval(briefTimer); };
  }, [liveNow, loadSummary]);

  const seoTitle = 'College Basketball Picks Today: Spreads, Totals & Best Prices';
  const seoDescription =
    'College basketball picks for today from Maximus Sports: the sportsbook prices that beat the market, a lean on every ranked game, live scores and lines, and a public graded record.';

  const games = slate?.games || [];
  // Signed out, a game tile names our call only when it is one of the free ones.
  const callByGame = new Map((guest ? freeCalls(board) : bestPerGame(board?.fullSlatePicks || [])).map((p) => [String(p.gameId), p]));
  const fallback = slateSummary(slate);
  const all = slate?.totalGames || 0;

  return (
    <div className={`${h.page} ${n.home}`}>
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        canonicalPath="/ncaam"
        ogImage={buildOgImageUrl({ title: 'College Basketball Picks', subtitle: 'Prices that beat the market, graded in public', type: 'Sports Intelligence' })}
        jsonLd={{ '@context': 'https://schema.org', '@type': 'WebPage', name: seoTitle, description: seoDescription, url: 'https://maximussports.ai/ncaam' }}
      />

      <header className={h.header}>
        <div>
          <h1 className={h.title}>College basketball today</h1>
          <p className={h.meta}>
            {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
            {slate && games.length > 0 && (
              <>
                {'. '}
                {slate.counts.live > 0 && <span className={h.metaLive}>{slate.counts.live} live, </span>}
                {games.length} featured {games.length === 1 ? 'game' : 'games'}
                {all > games.length ? `, ${all} in Division I` : ''}
              </>
            )}
          </p>
        </div>
        <img className={h.mascot} src={mascotFor('ncaam').flat} alt="" width="64" height="64" />
      </header>

      <NcaamSectionTabs />

      {/* One row of questions, first thing on the page: the quickest way into the day is to ask. */}
      <div className={`${h.askRow} ${n.askTop}`}>
        <AskChips
          sport="ncaam"
          items={liveNow
            ? ['How are today’s college basketball picks doing?', 'What are your best college basketball bets still to play?', 'Which ranked team is on upset watch today?', 'What is the biggest college basketball news today?']
            : ['What are your best college basketball bets today?', 'Which college basketball game is the closest call today?', 'Which ranked team is on upset watch today?', 'What is the biggest college basketball news today?']}
          source="ncaam_home_top"
        />
      </div>

      <NcaamPicks games={slate ? games : undefined} />

      <section className={h.section} aria-label="The brief">
        <SectionHead title="The brief" />
        {brief ? (
          <NcaamBrief brief={brief} games={games} generatedAt={briefing?.generatedAt} onRefresh={handleRefresh} refreshing={refreshing} />
        ) : summaryState === 'loading' ? (
          <div className={h.skeleton} aria-busy="true" aria-label="Writing the brief" />
        ) : (
          <div className={h.card}>
            <div className={h.briefBody}>
              {fallback
                ? <p><TeamText text={fallback} teams={games.flatMap((g) => [g.teams.away, g.teams.home])} /></p>
                : <p>The brief can’t load right now. Picks and games on this page are still current.</p>}
            </div>
          </div>
        )}
      </section>

      <section className={h.section} aria-label="Today's games">
        <SectionHead title="Games" count={games.length > 0 ? games.length : null} to="/ncaam/games" moreLabel={all > games.length ? `All ${all} games` : 'All games'} />
        {slate === null ? (
          <div className={h.skeleton} aria-busy="true" />
        ) : games.length === 0 ? (
          <div className={h.empty}>
            <b>No games today</b>
            The next slate shows up here as soon as the schedule and lines are posted.
          </div>
        ) : (
          <Rail label="Today's games" cap={6}>
            {games.slice(0, BOARD_PREVIEW).map((g) => (
              <NcaamGameTile key={g.gameId} game={g} call={g.status === 'upcoming' ? callByGame.get(String(g.gameId)) : null} />
            ))}
          </Rail>
        )}
      </section>

      <div className={h.split}>
        <NcaamHeadlines max={7} />
        <div className={h.sideCol}>
          <NcaamYourTeams games={games} />
          <NcaamTop25 top25={slate?.top25} limit={10} />
        </div>
      </div>

      <p className={h.fine}>For entertainment only. Please bet responsibly. 21+.</p>
    </div>
  );
}
