/**
 * NFL Home — the briefing page for the NFL workspace.
 *
 * Order: Maximus's picks for the week → the brief → games →
 * headlines beside your teams and Super Bowl odds → videos. Sections are rails on phones and grids
 * on wide screens; the detail lives on the pages each section links to.
 */

import { useState, useEffect, useCallback } from 'react';
import { useWorkspace } from '../../workspaces/WorkspaceContext';
import SEOHead, { buildOgImageUrl } from '../../components/seo/SEOHead';
import NflPinnedTeamSection from '../../components/nfl/NflPinnedTeamSection';
import HomeGameTile from '../../components/nfl/home/HomeGameTile';
import NflSectionTabs from '../../components/nfl/home/NflSectionTabs';
import HomePicks from '../../components/nfl/home/HomePicks';
import HomeTitleRace from '../../components/nfl/home/HomeTitleRace';
import { HomeVideos, HomeHeadlines } from '../../components/nfl/home/HomeFeed';
import { SectionHead, Rail } from '../../components/nfl/home/HomeParts';
import { TeamTag, TeamText } from '../../components/nfl/home/NflTeamTag';
import NflProse from '../../components/nfl/home/NflProse';
import NflBrief from '../../components/nfl/home/NflBrief';
import { fetchNflGames } from '../../api/nfl';
import { mascotFor } from '../../brand/mascots';
import s from '../../components/nfl/nfl.module.css';
import h from '../../components/nfl/home/home.module.css';
import AskChips from '../../components/ask/AskChips';
import { briefQuestions, slateQuestions } from '../../components/ask/askPrompts';
import { trackBriefingRefresh, trackBriefingExpand } from '../../analytics/sportEvents';

const SPLASH_MS = 1400;
const LLM_TTL_MS = 60_000;
// A brief that is out of date is rewritten before the server answers, which can take a while.
const CLIENT_TIMEOUT_MS = 35_000;
const LIVE_SLATE_POLL_MS = 60_000;
const LIVE_BRIEF_POLL_MS = 5 * 60_000;
const BOARD_PREVIEW = 8;

const _llmCache = { data: null, ts: 0 };

function fetchWithTimeout(url, timeoutMs = CLIENT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

function Splash({ theme }) {
  return (
    <div className={s.splash} style={{ background: theme.gradientBg }} role="status" aria-live="polite">
      <img src={theme.mascot} alt="" onError={(e) => { e.target.style.display = 'none'; }} />
      <span className={s.splashTitle}>{theme.loadingTitle}</span>
      <div className={s.splashBar}><div className={s.splashFill} /></div>
      <span className={s.splashSub}>{theme.loadingSubtext}</span>
    </div>
  );
}

/** Deterministic summary shown when the written briefing is unavailable. */
function slateSummary(slate) {
  if (!slate || slate.games.length === 0) return null;
  const { counts, week, games } = slate;
  const parts = [];
  parts.push(`Week ${week ?? ''}`.trim() + ` has ${games.length} games: ${counts.final} final, ${counts.live} live, ${counts.upcoming} to play.`);
  const tight = games
    .filter((g) => g.status === 'upcoming' && g.market?.pregameSpread != null)
    .sort((a, b) => Math.abs(a.market.pregameSpread) - Math.abs(b.market.pregameSpread))[0];
  if (tight) {
    parts.push(`The tightest line on the board is ${tight.teams.away.name} at ${tight.teams.home.name} (${tight.betting.spreadDisplay}).`);
  }
  const lean = games
    .filter((g) => g.status === 'upcoming' && g.model?.pregameEdge != null)
    .sort((a, b) => Math.abs(b.model.pregameEdge) - Math.abs(a.model.pregameEdge))[0];
  if (lean && Math.abs(lean.model.pregameEdge) >= 2) {
    const side = lean.model.pregameEdge > 0 ? lean.teams.home : lean.teams.away;
    parts.push(`The ratings disagree with the market most on ${lean.teams.away.abbrev} at ${lean.teams.home.abbrev}, leaning ${side.name}.`);
  }
  return parts.join(' ');
}

export default function NflHome() {
  const { workspace, buildPath } = useWorkspace();
  const splashKey = workspace.theme.splashKey;

  const [showSplash, setShowSplash] = useState(() => {
    try { return sessionStorage.getItem(splashKey) !== '1'; } catch { return false; }
  });
  const [briefing, setBriefing] = useState(() => (
    _llmCache.data && Date.now() - _llmCache.ts < LLM_TTL_MS ? _llmCache.data : null
  ));
  const brief = briefing?.brief || null;
  const summary = briefing?.summary || null;
  const [summaryState, setSummaryState] = useState(briefing ? 'ready' : 'loading');
  const [refreshing, setRefreshing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [slate, setSlate] = useState(null);

  useEffect(() => {
    if (!showSplash) return undefined;
    const timer = setTimeout(() => {
      setShowSplash(false);
      try { sessionStorage.setItem(splashKey, '1'); } catch { /* private mode */ }
    }, SPLASH_MS);
    return () => clearTimeout(timer);
  }, [showSplash, splashKey]);

  useEffect(() => {
    let cancelled = false;
    fetchNflGames().then((d) => { if (!cancelled) setSlate(d); });
    return () => { cancelled = true; };
  }, []);

  const loadSummary = useCallback((force) => {
    return fetchWithTimeout(`/api/nfl/chat/homeSummary${force ? '?force=1' : ''}`)
      .then((r) => r.json())
      .then((d) => {
        if (d?.brief || d?.summary) {
          const next = { brief: d.brief || null, summary: d.summary || null, generatedAt: d.generatedAt || null };
          _llmCache.data = next;
          _llmCache.ts = Date.now();
          setBriefing(next);
          setSummaryState('ready');
          return true;
        }
        return false;
      })
      .catch(() => false);
  }, []);

  useEffect(() => {
    if (briefing) return undefined;
    let cancelled = false;
    let retry;
    loadSummary(false).then((ok) => {
      if (cancelled || ok) return;
      // First request may only have kicked off generation; try once more.
      retry = setTimeout(() => {
        loadSummary(false).then((ok2) => { if (!cancelled && !ok2) setSummaryState('failed'); });
      }, 4000);
    });
    return () => { cancelled = true; clearTimeout(retry); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = useCallback(() => {
    if (refreshing) return;
    trackBriefingRefresh({ sport: 'nfl' });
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
    const slateTimer = setInterval(() => { fetchNflGames().then((d) => { if (d?.games?.length) setSlate(d); }); }, LIVE_SLATE_POLL_MS);
    const briefTimer = setInterval(() => { loadSummary(false); }, LIVE_BRIEF_POLL_MS);
    return () => { clearInterval(slateTimer); clearInterval(briefTimer); };
  }, [liveNow, loadSummary]);

  if (showSplash) return <Splash theme={workspace.theme} />;

  const seoTitle = 'NFL Betting Picks, Spreads, Totals & Power Ratings';
  const seoDescription =
    'Model-graded NFL picks against the spread, moneylines and totals, with power ratings, playoff odds and a transparent weekly scorecard from Maximus Sports.';

  const games = slate?.games || [];
  // Lead with what is live, then what is next, then what just finished.
  const order = { live: 0, upcoming: 1, final: 2, postponed: 3 };
  const board = [...games].sort((a, b) =>
    (order[a.status] ?? 9) - (order[b.status] ?? 9)
    || Date.parse(a.startTime) - Date.parse(b.startTime));
  const fallback = slateSummary(slate);
  const weekLabel = slate?.week != null
    ? `${slate.seasonType === 3 ? 'Playoffs' : `Week ${slate.week}`}`
    : null;

  return (
    <div className={h.page}>
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        canonicalPath="/nfl"
        ogImage={buildOgImageUrl({
          title: 'NFL Picks',
          subtitle: 'Model-graded spreads, moneylines and totals',
          type: 'Sports Intelligence',
        })}
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: seoTitle,
          description: seoDescription,
          url: 'https://maximussports.ai/nfl',
        }}
      />

      <header className={h.header}>
        <div>
          <h1 className={h.title}>{weekLabel ? `NFL ${weekLabel}` : 'NFL'}</h1>
          <p className={h.meta}>
            {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
            {slate && games.length > 0 && (
              <>
                {'. '}
                {slate.counts.live > 0 && <span className={h.metaLive}>{slate.counts.live} live, </span>}
                {slate.counts.upcoming} to play, {slate.counts.final} final
              </>
            )}
          </p>
        </div>
        <img className={h.mascot} src={mascotFor('nfl').flat} alt="" width="64" height="64" />
      </header>

      <NflSectionTabs />

      <HomePicks games={slate ? games : undefined} weekLabel={weekLabel || undefined} />

      <section className={h.section} aria-label="The brief">
        <SectionHead title="The brief" />
        {brief ? (
          <NflBrief brief={brief} games={games} generatedAt={briefing?.generatedAt} onRefresh={handleRefresh} refreshing={refreshing} />
        ) : summary ? (
          <div className={h.card}>
            <div className={`${h.briefBody} ${!expanded ? h.briefClamp : ''}`}><NflProse text={summary} /></div>
            <button type="button" className={h.linkBtn} onClick={() => { trackBriefingExpand({ sport: 'nfl', expanded: !expanded }); setExpanded((v) => !v); }} aria-expanded={expanded}>
              {expanded ? 'Show less' : 'Read it all'}
            </button>
          </div>
        ) : summaryState === 'loading' ? (
          <div className={h.skeleton} aria-busy="true" aria-label="Writing the brief" />
        ) : (
          <div className={h.card}>
            <div className={h.briefBody}>
              {fallback
                ? <p><TeamText text={fallback} /></p>
                : <p className={s.muted}>The brief can’t load right now. Picks and games on this page are still current.</p>}
            </div>
          </div>
        )}
        {(brief || summary) && <div className={h.askRow}><AskChips items={briefQuestions()} source="home_brief" /></div>}
      </section>

      <section className={h.section} aria-label="This week's games">
        <SectionHead
          title="Games"
          count={games.length > 0 ? games.length : null}
          to={buildPath('/games')}
          moreLabel="All games"
        />
        {slate === null ? (
          <div className={h.skeleton} aria-busy="true" />
        ) : board.length === 0 ? (
          <div className={h.empty}>
            <b>No games this week</b>
            The next slate shows up here as soon as the schedule and lines are posted.
          </div>
        ) : (
          <Rail label="This week's games" cap={6}>
            {board.slice(0, BOARD_PREVIEW).map((g) => <HomeGameTile key={g.gameId} game={g} />)}
          </Rail>
        )}
        {board.length > 0 && <div className={h.askRow}><AskChips items={slateQuestions()} source="home_games" /></div>}
        {slate?.byeTeams?.length > 0 && (
          <p className={h.byes}>
            <span>On bye</span>
            {slate.byeTeams.map((t) => <TeamTag key={t} slug={t} size={16} />)}
          </p>
        )}
      </section>

      <div className={h.split}>
        <HomeHeadlines max={7} />
        <div className={h.sideCol}>
          <NflPinnedTeamSection />
          <HomeTitleRace limit={5} />
        </div>
      </div>

      <HomeVideos max={6} />

      <p className={h.fine}>For entertainment only. Please bet responsibly. 21+.</p>
    </div>
  );
}
