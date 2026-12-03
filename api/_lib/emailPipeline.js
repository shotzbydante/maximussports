/**
 * emailPipeline — canonical email build pipeline.
 *
 * Single source of truth for:
 *   - template resolution
 *   - data assembly
 *   - sport-specific team lookup
 *   - subject generation
 *   - enrichment flags
 *
 * ALL send paths (run-daily, send-test, global-send, preview) MUST use
 * this module instead of maintaining independent template/data logic.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * EMAIL REGISTRY — config for every email type
 * ═══════════════════════════════════════════════════════════════════════
 */

import { assembleMlbEmailData } from './mlbEmailData.js';
import { assembleNbaEmailData } from './nbaEmailData.js';
import { resolveEmailDateContext } from './emailDateContext.js';
import { dedupeNewsItems } from './newsDedupe.js';
import { fetchScoresSource, fetchRankingsSource, fetchNewsAggregateSource, fetchOddsSource } from '../_sources.js';
import { getAtsLeadersPipeline } from '../home/atsPipeline.js';
import { WORKSPACES, SeasonState } from '../../src/workspaces/config.js';
import { TEAM_DIGEST_MAX_TEAMS } from './teamDigest.js';

/**
 * Email type registry. Every email type is defined here ONCE.
 * Send paths should NEVER duplicate this configuration.
 */
export const EMAIL_REGISTRY = {
  global_briefing: {
    template: 'globalBriefing',
    prefKey: 'global_briefing',
    sport: 'global',
    dataNeeds: ['ncaam', 'mlb', 'nba', 'nfl'],
    mlbFlags: { includeSummary: true, includePicks: true },
    nbaFlags: { includeSummary: true, includePicks: true },
    includePennantRace: true,
    includeWorldSeriesOutlook: true,
  },
  nfl_picks: {
    template: 'nflPicks',
    prefKey: 'nfl_picks',
    sport: 'nfl',
    seasonGated: true,
    dataNeeds: ['nfl'],
  },
  mlb_briefing: {
    template: 'mlbBriefing',
    prefKey: 'mlb_briefing',
    sport: 'mlb',
    seasonGated: true,
    dataNeeds: ['mlb'],
    mlbFlags: { includeSummary: true, includePicks: false },
  },
  mlb_team_digest: {
    template: 'mlbTeamDigest',
    prefKey: 'mlb_team_digest',
    sport: 'mlb',
    seasonGated: true,
    dataNeeds: ['mlb'],
    mlbFlags: { includeSummary: false, includePicks: false },
    isTeamDigest: true,
    enrichTeamIntel: true,
  },
  mlb_picks: {
    template: 'mlbPicks',
    prefKey: 'mlb_picks',
    sport: 'mlb',
    seasonGated: true,
    dataNeeds: ['mlb'],
    mlbFlags: { includeSummary: false, includePicks: true },
  },
  ncaam_briefing: {
    template: 'daily',
    prefKey: 'ncaam_briefing',
    sport: 'ncaam',
    dataNeeds: ['ncaam'],
    seasonGated: true,
  },
  ncaam_team_digest: {
    template: 'pinned',
    prefKey: 'ncaam_team_digest',
    sport: 'ncaam',
    dataNeeds: ['ncaam'],
    seasonGated: true,
    isTeamDigest: true,
  },
  ncaam_picks: {
    template: 'odds',
    prefKey: 'ncaam_picks',
    sport: 'ncaam',
    dataNeeds: ['ncaam'],
    seasonGated: true,
  },
};

export const VALID_EMAIL_TYPES = Object.keys(EMAIL_REGISTRY);

/**
 * Get the registry entry for an email type.
 */
export function getEmailConfig(type) {
  return EMAIL_REGISTRY[type] || null;
}

/**
 * Resolve template name for an email type. Single source of truth.
 */
export function resolveTemplate(type) {
  const config = EMAIL_REGISTRY[type];
  return config?.template || null;
}

/**
 * Resolve preference key for an email type.
 */
export function resolvePrefKey(type) {
  const config = EMAIL_REGISTRY[type];
  return config?.prefKey || null;
}

/**
 * Check if an email type is season-gated: a sport-specific email that only
 * makes sense while that sport is in season. Cross-sport emails are not.
 */
export function isSeasonGated(type) {
  return EMAIL_REGISTRY[type]?.seasonGated === true;
}

/** Email sport key → workspace id in src/workspaces/config.js */
/** Longest the email run waits for the NFL picks board. */
const NFL_PICKS_WAIT_MS = 25_000;

const SPORT_TO_WORKSPACE = { mlb: 'mlb', ncaam: 'cbb', nba: 'nba', nfl: 'nfl' };

/**
 * Is this sport's season over? Reads the canonical season state from the
 * workspace config, so emails follow the same switch as the app.
 */
export function isSportSeasonCompleted(sport, workspaces = WORKSPACES) {
  return workspaces[SPORT_TO_WORKSPACE[sport]]?.seasonState === SeasonState.COMPLETED;
}

/**
 * Should today's run of this email type be skipped for seasonal reasons?
 *
 *   - `<sport>_season_completed` — the sport is in its offseason, so there is
 *     no slate, no picks and no daily narrative to send.
 *   - `<sport>_emails_paused` — the season is live but the workspace has
 *     `emails.paused` set (sends are held until someone turns them back on).
 *     An email type listed in `emails.resumed` is sent anyway, so a sport's
 *     emails can come back one at a time.
 *
 * @returns {{ reason: string, message: string } | null} null when the run should proceed
 */
export function getSeasonGate(type, workspaces = WORKSPACES) {
  const config = EMAIL_REGISTRY[type];
  if (!config?.seasonGated) return null;
  const ws = workspaces[SPORT_TO_WORKSPACE[config.sport]];
  if (!ws) return null;
  const label = ws.shortLabel || config.sport.toUpperCase();

  if (ws.seasonState === SeasonState.COMPLETED) {
    return {
      reason: `${config.sport}_season_completed`,
      message: `${label} season is complete. ${label} email sends are suspended until next season.`,
    };
  }
  if (ws.emails?.paused && !(ws.emails.resumed || []).includes(type)) {
    return {
      reason: `${config.sport}_emails_paused`,
      message: `${label} email sends are paused in the workspace config (emails.paused).`,
    };
  }
  return null;
}

/**
 * Get the sport for an email type.
 */
export function getEmailSport(type) {
  return EMAIL_REGISTRY[type]?.sport || null;
}

/**
 * Load the sport-specific team lookup function.
 */
export async function loadTeamLookup(type) {
  const sport = getEmailSport(type);
  try {
    if (sport === 'mlb') {
      const mod = await import('../../src/sports/mlb/teams.js');
      return mod.getMLBTeamBySlug;
    }
    // NCAAM / default
    const mod = await import('../../src/data/teams.js');
    return mod.getTeamBySlug;
  } catch (err) {
    console.warn(`[emailPipeline] Failed to load teams for ${type}:`, err.message);
    return null;
  }
}

/**
 * Filter pinned team slugs to only the relevant sport.
 */
export function filterSportSlugs(slugs, getTeamBySlugFn) {
  if (!getTeamBySlugFn || !slugs?.length) return [];
  return slugs.filter(s => getTeamBySlugFn(s) != null);
}

/**
 * Assemble the shared data payload for an email type.
 * This is the canonical data assembly — all send paths should call this.
 *
 * @param {string} type — email type key
 * @param {string} baseUrl — e.g. "http://maximussports.ai"
 * @returns {object} assembled data for the email
 */
export async function assembleEmailData(type, baseUrl, opts = {}) {
  const config = EMAIL_REGISTRY[type];
  if (!config) throw new Error(`Unknown email type: ${type}`);

  // Single canonical date context — both MLB and NBA assemblers share this.
  // Tests can pass `opts.now` for deterministic dates.
  const dateCtx = opts.dateCtx || resolveEmailDateContext({ now: opts.now });
  console.log(`[emailPipeline] dateCtx for ${type}:`, JSON.stringify({
    sendDate: dateCtx.sendDate,
    yesterdayDate: dateCtx.yesterdayDate,
    tz: dateCtx.timezone,
  }));

  const result = {
    scoresToday: [],
    rankingsTop25: [],
    atsLeaders: { best: [], worst: [] },
    headlines: [],
    oddsGames: [],
    botIntelBullets: [],
    mlbData: null,
    nbaData: null,
    nflData: null,
    mlbNarrativeParagraph: '',
    picksBoard: null,
    briefingContext: {},
    modelSignals: [],
    tournamentMeta: {},
    pennantRace: null,
    dateCtx,  // canonical date context — template uses for date label
  };

  // A cross-sport email drops a sport that is in its offseason: there is no
  // slate, scorecard or daily narrative to report, and the template already
  // omits a sport block that has no data. Sport-specific emails are gated
  // upstream (see getSeasonGate) and keep their full data needs here.
  const needs = (config.dataNeeds || []).filter(
    (sport) => !(config.sport === 'global' && isSportSeasonCompleted(sport)),
  );

  // Fetch NCAAM data if needed
  if (needs.includes('ncaam')) {
    const [scoresTodayRaw, rankingsData, atsResult, newsData, oddsRaw] = await Promise.allSettled([
      fetchScoresSource(),
      fetchRankingsSource(),
      getAtsLeadersPipeline(),
      fetchNewsAggregateSource({ includeNational: true }),
      config.template === 'odds' ? fetchOddsSource() : Promise.resolve(null),
    ]);

    result.scoresToday = scoresTodayRaw.status === 'fulfilled' ? (scoresTodayRaw.value || []) : [];
    result.rankingsTop25 = rankingsData.status === 'fulfilled'
      ? (rankingsData.value?.rankings || []).slice(0, 25) : [];
    result.atsLeaders = atsResult.status === 'fulfilled'
      ? { best: atsResult.value?.best || [], worst: atsResult.value?.worst || [] }
      : { best: [], worst: [] };
    const headlinesRaw = newsData.status === 'fulfilled' ? (newsData.value?.items || []) : [];
    result.headlines = dedupeNewsItems(headlinesRaw);
    result.oddsGames = (oddsRaw?.status === 'fulfilled' && oddsRaw.value?.games)
      ? oddsRaw.value.games.map(g => ({ ...g, gameStatus: 'Scheduled', startTime: g.commenceTime || null }))
      : [];
  }

  // Fetch MLB data if needed
  if (needs.includes('mlb')) {
    const flags = config.mlbFlags || {};
    const mlbData = await assembleMlbEmailData(baseUrl, {
      includeSummary: flags.includeSummary ?? false,
      includePicks: flags.includePicks ?? false,
      dateCtx,
    });

    if (config.sport === 'mlb') {
      // For pure MLB emails, MLB data IS the primary data
      result.headlines = mlbData.headlines;
      result.scoresToday = mlbData.scoresToday;
      result.botIntelBullets = mlbData.botIntelBullets;
      result.mlbNarrativeParagraph = mlbData.narrativeParagraph;
      result.rankingsTop25 = mlbData.rankingsTop25;
      result.atsLeaders = mlbData.atsLeaders;
      result.oddsGames = mlbData.oddsGames;
      result.picksBoard = mlbData.picksBoard;
    }

    // For global briefing, MLB data is supplementary
    result.mlbData = mlbData;

    // Pennant race (top 3 per league)
    if (config.includePennantRace) {
      try {
        const { getSeasonProjections, filterTeams } = await import('../../src/data/mlb/seasonModel.js');
        const all = getSeasonProjections();
        const alTop = filterTeams(all, { league: 'AL' }).sort((a, b) => b.projectedWins - a.projectedWins).slice(0, 3);
        const nlTop = filterTeams(all, { league: 'NL' }).sort((a, b) => b.projectedWins - a.projectedWins).slice(0, 3);
        result.mlbData.pennantRace = { al: alTop, nl: nlTop };
      } catch (err) {
        console.warn(`[emailPipeline] Pennant race build failed: ${err.message}`);
      }
    }

    // World Series Outlook (top 5 per league with full projection details)
    if (config.includeWorldSeriesOutlook) {
      try {
        const { getSeasonProjections, filterTeams } = await import('../../src/data/mlb/seasonModel.js');
        const all = getSeasonProjections();
        const champOdds = mlbData.champOdds || {};

        const enrichTeam = (t) => {
          const oddsData = champOdds[t.slug];
          const oddsVal = oddsData?.bestChanceAmerican ?? oddsData?.american ?? null;
          const fullRat = t.rationale || '';
          const sents = fullRat.match(/[^.!?]*[.!?]+/g) || [];
          const driverS = sents.find(s => /strongest|primary|engine|firepower|rotation|bullpen|offense|lineup/i.test(s));
          const marketS = sents.find(s => /market|value signal|above.*market|below.*market/i.test(s));
          const closeS = sents.find(s => /range:|profile,/i.test(s));
          const distilled = [driverS, marketS || closeS]
            .filter(Boolean).map(s => s.trim()).join(' ')
            || sents.slice(0, 2).join(' ').trim() || '';

          return {
            ...t,
            champOdds: oddsVal,
            distilledRationale: distilled,
            rangeLabel: t.floor && t.ceiling ? `${t.floor}\u2013${t.ceiling}` : '',
          };
        };

        const alTop5 = filterTeams(all, { league: 'AL' }).sort((a, b) => b.projectedWins - a.projectedWins).slice(0, 5).map(enrichTeam);
        const nlTop5 = filterTeams(all, { league: 'NL' }).sort((a, b) => b.projectedWins - a.projectedWins).slice(0, 5).map(enrichTeam);
        result.mlbData.worldSeriesOutlook = { al: alTop5, nl: nlTop5 };
      } catch (err) {
        console.warn(`[emailPipeline] World Series Outlook build failed: ${err.message}`);
      }
    }
  }

  // Fetch NBA data if needed
  if (needs.includes('nba')) {
    try {
      const flags = config.nbaFlags || {};
      result.nbaData = await assembleNbaEmailData(baseUrl, {
        includeSummary: flags.includeSummary ?? false,
        // The registry asked for picks all along; the flag was never passed on,
        // which is why the NBA picks and scorecard blocks were always empty.
        includePicks: flags.includePicks ?? false,
        maxResults: config.sport === 'global' ? 15 : undefined,
        dateCtx,
      });
    } catch (err) {
      console.warn(`[emailPipeline] NBA assembly failed: ${err.message}`);
      result.nbaData = null;
    }
  }

  // NFL: this week's picks board, the same one /api/nfl/picks/built serves.
  // Capped so a slow feed can never hold up the send; the template omits
  // the NFL block when there is no board.
  if (needs.includes('nfl')) {
    try {
      const { buildNflPicksBoard } = await import('./nflPicksBuilder.js');
      const built = await Promise.race([
        buildNflPicksBoard({ modelWaitMs: 12_000 }),
        new Promise((resolve) => setTimeout(() => resolve(null), NFL_PICKS_WAIT_MS)),
      ]);
      result.nflData = { picksBoard: built?.board || null, picksSource: built?.source || 'timed_out' };
    } catch (err) {
      console.warn(`[emailPipeline] NFL assembly failed: ${err.message}`);
      result.nflData = null;
    }
  }

  // The Daily Brief is laid out from one view model, built here once for
  // every recipient.
  if (type === 'global_briefing') {
    try {
      const { assembleDailyBrief } = await import('./dailyBriefData.js');
      result.dailyBrief = await assembleDailyBrief(baseUrl, {
        nbaResults: result.nbaData?.yesterdayResults || [],
        nbaBoard: result.nbaData?.picksBoard || null,
        now: opts.now || new Date(),
      });
    } catch (err) {
      console.warn(`[emailPipeline] Daily Brief assembly failed: ${err.message}`);
      result.dailyBrief = null;
    }
  }

  return result;
}

/**
 * Enrich MLB team digest entries with projection data and intel summaries.
 */
export async function enrichMlbTeamDigests(teamDigests, getTeamBySlugFn) {
  if (!teamDigests?.length) return;
  try {
    const { getTeamProjection } = await import('../../src/data/mlb/seasonModel.js');
    const { getTeamMeta } = await import('../../src/data/mlb/teamMeta.js');
    const { buildMlbTeamIntelSummary } = await import('../../src/data/mlb/teamIntelSummary.js');

    for (const digest of teamDigests) {
      const slug = digest.team?.slug;
      if (!slug) continue;
      const proj = getTeamProjection(slug);
      const meta = getTeamMeta(slug);
      const teamData = getTeamBySlugFn?.(slug);
      if (proj) {
        digest.team.division = teamData?.division || proj.division || '';
        digest.team.conference = `${proj.projectedWins}W projected \u2022 ${proj.divOutlook || ''} \u2022 ${teamData?.division || ''}`;
        digest.maximusInsight = buildMlbTeamIntelSummary({
          team: teamData || digest.team,
          projection: proj,
          meta,
          odds: null,
        });
        digest._meta = meta;
        digest._projection = proj;
      }
    }
  } catch (err) {
    console.warn(`[emailPipeline] MLB digest enrichment failed: ${err.message}`);
  }
}

/**
 * Build the full emailData object for a template.
 *
 * @param {string} type — email type key
 * @param {object} assembledData — from assembleEmailData()
 * @param {object} recipientContext — { displayName, pinnedTeams, pinnedSlugs }
 * @returns {object} emailData ready to pass to template
 */
export function buildEmailData(type, assembledData, recipientContext = {}) {
  const { displayName = '', pinnedTeams = [], pinnedSlugs = [], isPro = false } = recipientContext;
  const maximusNote = assembledData.botIntelBullets?.[0] || '';

  return {
    displayName,
    isPro,
    scoresToday: assembledData.scoresToday,
    rankingsTop25: assembledData.rankingsTop25,
    atsLeaders: assembledData.atsLeaders,
    headlines: assembledData.headlines,
    pinnedTeams,
    pinnedSlugs,
    botIntelBullets: assembledData.botIntelBullets,
    maximusNote,
    oddsGames: assembledData.oddsGames,
    modelSignals: assembledData.modelSignals,
    tournamentMeta: assembledData.tournamentMeta,
    narrativeParagraph: assembledData.mlbNarrativeParagraph || assembledData.briefingContext?.narrativeParagraph || '',
    priorDayResults: assembledData.briefingContext?.priorDayResults || [],
    todayUpcoming: assembledData.briefingContext?.todayUpcoming || [],
    picksSummary: assembledData.briefingContext?.picksSummary || '',
    picksBoard: assembledData.picksBoard || null,
    mlbData: assembledData.mlbData || null,
    pennantRace: assembledData.mlbData?.pennantRace || null,
    worldSeriesOutlook: assembledData.mlbData?.worldSeriesOutlook || null,
    leadersCategories: assembledData.mlbData?.leadersCategories || {},
    champOdds: assembledData.mlbData?.champOdds || {},
    // NBA data for cross-sport hero email
    nbaData: assembledData.nbaData || null,
    nbaStandings: assembledData.nbaData?.standings || null,
    nbaTitleOutlook: assembledData.nbaData?.titleOutlook || [],
    nbaChampOdds: assembledData.nbaData?.champOdds || {},
    nbaHeadlines: assembledData.nbaData?.headlines || [],
    nbaYesterdayResults: assembledData.nbaData?.yesterdayResults || [],
    nbaPicksBoard: assembledData.nbaData?.picksBoard || null,
    nbaPicksScorecard: assembledData.nbaData?.picksScorecard || null,
    // NFL picks board: recommended picks, each with its reason.
    nflPicksBoard: assembledData.nflData?.picksBoard || null,
    // The Daily Brief's view model (see dailyBriefData.js).
    dailyBrief: assembledData.dailyBrief || null,
    // NBA picks/scorecard diagnostics — surface which source the email is
    // rendering from so missing sections never go unexplained.
    nbaPicksSource: assembledData.nbaData?.picksSource || 'not_requested',
    nbaPicksCounts: assembledData.nbaData?.picksCounts || null,
    nbaScorecardSource: assembledData.nbaData?.scorecardSource || 'not_requested',
    // Compact MLB fields for new Global Briefing structure
    mlbYesterdayResults: assembledData.mlbData?.yesterdayResults || [],
    mlbPicksScorecard: assembledData.mlbData?.picksScorecard || null,
    // Canonical date context — template uses for date label rendering
    dateCtx: assembledData.dateCtx || null,
  };
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * CANONICAL HERO EMAIL HELPER — prepareEmailPayload()
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Single source of truth for preparing a template-ready emailData payload
 * for ANY email type. Both production (run-daily.js) and test (send-test.js)
 * MUST call this function — no reimplementation, no reconstruction, no
 * field extraction.
 *
 * This guarantees prod/test parity by design: there is literally ONE
 * assembly+build path. Any drift would require bypassing this function.
 *
 * Hero-email critical sections (for global_briefing) are always derived
 * from the canonical assembled payload via buildEmailData().
 *
 * @param {string} type — email type key (e.g. 'global_briefing')
 * @param {string} baseUrl — e.g. "https://maximussports.ai"
 * @param {object} recipientContext — { displayName, pinnedTeams, pinnedSlugs }
 * @returns {Promise<{ assembled, emailData }>}
 */
export async function prepareEmailPayload(type, baseUrl, recipientContext = {}) {
  const assembled = await assembleEmailData(type, baseUrl);
  const emailData = buildEmailData(type, assembled, recipientContext);

  // Hero-email parity diagnostics — logs the exact section presence contract
  if (type === 'global_briefing') {
    const digest = globalBriefingSectionDigest(emailData);
    console.log('[prepareEmailPayload] global_briefing section digest:', JSON.stringify(digest));
    const missingDurable = expectedHeroSections(digest);
    if (missingDurable.length > 0) {
      console.warn(`[prepareEmailPayload] global_briefing MISSING DURABLE sections: ${missingDurable.join(', ')}`);
    }
    const missingDegradable = degradableHeroSections(digest);
    if (missingDegradable.length > 0) {
      console.log(`[prepareEmailPayload] global_briefing degradable sections unavailable: ${missingDegradable.join(', ')}`);
    }
  }

  return { assembled, emailData };
}

/**
 * ═══════════════════════════════════════════════════════════════
 * GLOBAL DAILY BRIEFING — HERO EMAIL CONTRACT
 * ═══════════════════════════════════════════════════════════════
 *
 * The Global Daily Briefing is a hero email with a formal section contract.
 * Sections are classified into three tiers:
 *
 *   TIER 1 — DURABLE (always-available, must be present):
 *     - pennantRace        (from seasonModel projections — static data)
 *     - worldSeriesOutlook (from seasonModel projections — static data)
 *     - leadersCategories  (from /api/mlb/leaders — ESPN, 30min cache)
 *     - champOdds          (from /api/mlb/odds/championship — 1hr cache)
 *
 *   TIER 2 — HERO-CRITICAL BUT DEGRADABLE (expected when source is available,
 *            graceful-degrade if source is truly unavailable):
 *     - narrative          (from /api/mlb/chat/homeSummary — AI-generated)
 *     - picks              (from /api/mlb/picks/built — canonical picks board)
 *     - headlines          (from /api/mlb/news/headlines — Google News RSS)
 *
 *   TIER 3 — ADDITIVE MONETIZATION (always appended when briefing has content):
 *     - partner module     (ACT ON TODAY'S BOARD — sportsbook CTAs)
 *
 * Diagnostic policy:
 *   - Missing TIER 1 section → WARN loudly (regression signal)
 *   - Missing TIER 2 section → INFO (may be legitimate, check source)
 */

/**
 * Returns the explicit section presence profile for a global_briefing payload.
 *
 * NEW CONTRACT (NBA Playoffs first, MLB second, parallel 5-section structure):
 *   NBA Playoffs:
 *     - HOTP / narrative
 *     - Yesterday's results
 *     - Picks scorecard (gap: not yet built for NBA)
 *     - Today's picks (gap: not yet built for NBA)
 *     - Championship odds
 *   MLB:
 *     - HOTP / narrative
 *     - Yesterday's results
 *     - Picks scorecard (gap: pipeline not yet built)
 *     - Today's picks (canonical board)
 *     - World Series odds
 *   Partner module
 *   Footer CTA
 */
export function globalBriefingSectionDigest(emailData) {
  const md = emailData?.mlbData || {};
  const nd = emailData?.nbaData || {};
  const picks = md.picksBoard?.categories || {};
  const picksCount = (picks.pickEms?.length || 0) + (picks.ats?.length || 0)
                   + (picks.leans?.length || 0) + (picks.totals?.length || 0);
  return {
    // ─── NBA sections (new compact structure) ───
    hasNbaNarrative: !!(nd.narrativeParagraph && nd.narrativeParagraph.length > 30),
    hasNbaResults: Array.isArray(emailData?.nbaYesterdayResults) && emailData.nbaYesterdayResults.length > 0,
    hasNbaScorecard: !!emailData?.nbaPicksScorecard,
    hasNbaPicks: !!emailData?.nbaPicksBoard,
    hasNflPicks: !!emailData?.nflPicksBoard,
    hasNbaChampOdds: !!(emailData?.nbaChampOdds && Object.keys(emailData.nbaChampOdds).length > 0),
    // ─── MLB sections (new compact structure) ───
    hasMlbNarrative: !!(md.narrativeParagraph && md.narrativeParagraph.length > 30),
    hasMlbResults: Array.isArray(emailData?.mlbYesterdayResults) && emailData.mlbYesterdayResults.length > 0,
    hasMlbScorecard: !!emailData?.mlbPicksScorecard,
    hasMlbPicks: picksCount > 0,
    hasMlbChampOdds: !!(emailData?.champOdds && Object.keys(emailData.champOdds).length > 0),
    // ─── Legacy aliases (kept for back-compat with older diagnostics) ───
    hasNarrative: !!(md.narrativeParagraph && md.narrativeParagraph.length > 30),
    hasHeadlines: Array.isArray(md.headlines) && md.headlines.length > 0,
    hasPicks: picksCount > 0,
    hasChampOdds: !!(emailData?.champOdds && Object.keys(emailData.champOdds).length > 0),
    hasNbaHeadlines: Array.isArray(emailData?.nbaHeadlines) && emailData.nbaHeadlines.length > 0,
  };
}

/**
 * Returns the list of TIER 1 (durable) hero sections that should be present
 * but are not. Under the new compact cross-sport contract:
 *   - MLB championship odds (durable, KV-backed)
 *   - NBA championship odds (durable, KV-backed)
 * are the only strictly-required durable sections.
 *
 * @returns {string[]} missing durable section names
 */
export function expectedHeroSections(digest) {
  const missing = [];
  if (!digest.hasMlbChampOdds) missing.push('mlbChampOdds');
  if (!digest.hasNbaChampOdds) missing.push('nbaChampOdds');
  return missing;
}

/**
 * Returns the list of TIER 2 (degradable) hero sections that are missing.
 * Missing Tier 2 sections are expected when their canonical source is truly
 * unavailable (e.g., narrative API down, no picks for the slate, no headlines).
 * Emitted as INFO, not WARN.
 *
 * @returns {string[]} missing degradable section names
 */
/**
 * TIER 2 sections — graceful-degrade when source is unavailable.
 * Under the new compact contract: HOTP narrative, yesterday's results,
 * scorecard, and today's picks for each sport.
 */
export function degradableHeroSections(digest) {
  const missing = [];
  // NBA
  if (!digest.hasNbaNarrative) missing.push('nbaNarrative');
  if (!digest.hasNbaResults) missing.push('nbaResults');
  if (!digest.hasNbaScorecard) missing.push('nbaScorecard');
  if (!digest.hasNbaPicks) missing.push('nbaPicks');
  // MLB
  if (!digest.hasMlbNarrative) missing.push('mlbNarrative');
  if (!digest.hasMlbResults) missing.push('mlbResults');
  if (!digest.hasMlbScorecard) missing.push('mlbScorecard');
  if (!digest.hasMlbPicks) missing.push('mlbPicks');
  return missing;
}

/**
 * Generate a debug summary for parity checking.
 */
export function emailPayloadDigest(type, emailData) {
  const config = EMAIL_REGISTRY[type];
  return {
    type,
    template: config?.template,
    sport: config?.sport,
    keys: Object.keys(emailData).filter(k => emailData[k] != null),
    hasMlbData: !!emailData.mlbData,
    mlbNarrativeLen: emailData.mlbData?.narrativeParagraph?.length || emailData.narrativeParagraph?.length || 0,
    mlbHeadlineCount: emailData.mlbData?.headlines?.length || 0,
    ncaamHeadlineCount: emailData.headlines?.length || 0,
    picksCount: emailData.picksBoard?.categories
      ? Object.values(emailData.picksBoard.categories).reduce((acc, arr) => acc + (arr?.length || 0), 0)
      : 0,
    hasPennant: !!emailData.pennantRace || !!emailData.mlbData?.pennantRace,
    pinnedTeamCount: emailData.pinnedTeams?.length || 0,
    pinnedSlugCount: emailData.pinnedSlugs?.length || 0,
  };
}
