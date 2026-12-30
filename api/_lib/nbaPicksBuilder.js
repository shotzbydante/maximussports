/**
 * nbaPicksBuilder — direct in-process NBA picks board builder.
 *
 * Mirrors `api/_lib/mlbPicksBuilder.js` exactly. Replaces HTTP self-fetches
 * which are unreliable on Vercel serverless (cold starts, timeouts,
 * circular invocations). Both the HTTP handler and any autopost/email
 * pipeline should call this function — single source of truth.
 *
 * Fallback precedence:
 *   1. Fresh build from ESPN scoreboard + NBA odds enrichment
 *   2. KV latest snapshot (nba:picks:built:latest, 15min TTL)
 *   3. KV last-known-good snapshot (nba:picks:built:lastknown, 48hr TTL)
 *      — written whenever a fresh build yields ≥1 pick
 *   4. Empty board (true last resort)
 *
 * NBA-specific notes:
 *   - Uses the V2 engine (buildNbaPicksV2) which returns both `categories`
 *     (legacy pickEms/ats/leans/totals shape the caption builder consumes)
 *     AND `tiers` (V2 output). Downstream caption/normalize code reads
 *     `categories` — identical contract to MLB.
 *   - NBA scoreboard endpoint has no `includeYesterday` flag, so we fetch
 *     today + tomorrow directly (same window MLB uses).
 */

import { getSignals } from './pickSignals.js';
import { getOpeningLines, saveOpeningLines } from './openingLines.js';
import { openFor } from '../../src/features/picks/measure.js';
import { getInjuries } from './gameInjuries.js';
import { keyPlayersOut } from '../../src/features/nba/picks/v2/injuryGuard.js';
import { projectSeasonTotal, leagueAverage } from '../../src/features/nba/picks/v2/seasonTotal.js';
import { normalizeEvent, ESPN_SCOREBOARD, FETCH_TIMEOUT_MS } from '../nba/live/_normalize.js';
import { enrichGamesWithOdds } from '../nba/live/_odds.js';
import { restFor } from '../../src/features/nba/picks/v2/outcome.js';
import { buildNbaPicksV2, NBA_DEFAULT_CONFIG, NBA_MODEL_VERSION } from '../../src/features/nba/picks/v2/buildNbaPicksV2.js';
import { buildNbaPlayoffContext, findSeriesForGame } from '../../src/data/nba/playoffContext.js';
import { getJson, setJson, tryAcquireLock, isKvAvailable } from '../_globalCache.js';
import { writePicksRun, getActiveConfig, getScorecard, getLatestGradedScorecard } from './picksHistory.js';
import { yesterdayET } from './dateWindows.js';
import { resolveFairTotalForGame } from './seriesPaceFairTotal.js';
import { adjustFairTotal } from './nbaTotalsHistory.js';
import { computeTeamForm } from '../../src/features/nba/picks/v2/teamForm.js';
import { nbaPickSummary } from '../../src/features/nba/picks/pickSummary.js';
import { getNbaSeasonRatings } from './nbaSeasonRatings.js';
import { saveLineSnapshots, lockRecommended } from './nbaPicksStore.js';
import { getNbaModel } from './nbaModel.js';
import { gameModelContext, finalsForModel } from '../../src/features/nba/picks/v2/modelContext.js';
import { recordLines, earlyPicksFor } from './lineHistory.js';

// v10: KV cache keys are namespaced by NBA_MODEL_VERSION. A model bump
// (e.g., v2.0.0 → v2.1.0) automatically invalidates all prior cached
// payloads — they live under the old key and are simply unread. The
// "legacy" key (without the version suffix) is still written so older
// deploys reading old infra continue to function during a rollout.
const KV_LATEST_LEGACY = 'nba:picks:built:latest';
const KV_LASTKNOWN_LEGACY = 'nba:picks:built:lastknown';
const KV_LATEST = `nba:picks:built:latest:${NBA_MODEL_VERSION}`;
const KV_LASTKNOWN = `nba:picks:built:lastknown:${NBA_MODEL_VERSION}`;
const LATEST_TTL_SEC = 15 * 60;
const LASTKNOWN_TTL_SEC = 48 * 60 * 60;

function isVersionMatch(payload) {
  return payload?.modelVersion === NBA_MODEL_VERSION;
}

function getDateStrings(days = 2) {
  const dates = [];
  for (let i = 0; i <= days; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    dates.push(d.toISOString().slice(0, 10).replace(/-/g, ''));
  }
  return dates;
}

/**
 * Past-window date strings (YYYYMMDD) for the last N days. Used to load
 * recent finals so playoff context (series scores, elimination labels)
 * can be derived for the picks engine.
 */
function getPastDateStrings(days = 7) {
  const dates = [];
  for (let i = 1; i <= days; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dates.push(d.toISOString().slice(0, 10).replace(/-/g, ''));
  }
  return dates;
}

/**
 * Build per-game playoff context (`{[gameId]: { isElimination, isGameSeven, eliminationFor }}`)
 * from a multi-day scoreboard window. Drives the discipline rules for elim
 * + Game 7 spots in buildNbaPicksV2.
 */
function buildPicksGameContext(upcomingGames, windowGames) {
  const ctx = {};
  if (!Array.isArray(upcomingGames) || upcomingGames.length === 0) return ctx;
  let pc;
  try {
    pc = buildNbaPlayoffContext({ liveGames: upcomingGames, windowGames });
  } catch (err) {
    console.warn(`[nbaPicksBuilder] playoff context derive failed: ${err.message}`);
    return ctx;
  }
  if (!pc) return ctx;
  for (const g of upcomingGames) {
    const found = findSeriesForGame(g, pc);
    if (!found?.series) continue;
    const s = found.series;
    // v13b: always attach the series + matchup info (not just elimination)
    // so the builder can compute a per-side seriesContextPrior. Keeps
    // backward-compat with the v12b elimination/G7 fields above.
    ctx[g.gameId] = {
      isElimination: !!s.isElimination,
      isGameSeven:   !!s.isGameSeven,
      eliminationFor: s.eliminationFor || null,
      eliminationLabel: s.eliminationLabel || null,
      series: {
        topTeam:    s.topTeam || null,
        bottomTeam: s.bottomTeam || null,
        seriesScore: s.seriesScore || null,
        games: Array.isArray(s.games) ? s.games : [],
      },
    };
  }
  return ctx;
}

async function fetchScoreboardForDate(dateStr) {
  const url = `${ESPN_SCOREBOARD}?dates=${dateStr}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: controller.signal });
    if (!r.ok) return [];
    const data = await r.json();
    return (Array.isArray(data.events) ? data.events : []).map(normalizeEvent).filter(Boolean);
  } catch (err) {
    console.warn(`[nbaPicksBuilder] scoreboard fetch failed for ${dateStr}: ${err.message}`);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const LEDGER_TTL_SEC = 36 * 60 * 60;
const STARTED_WINDOW_MS = 14 * 60 * 60 * 1000;
const ledgerKey = (date) => `nba:picks:slate:${date}`;

/** The few fields needed to show a pick beside a live score and say where it stands. */
export function slimPick(p) {
  return {
    id: p.id,
    gameId: String(p.gameId),
    market: p.market?.type || null,
    side: p.selection?.side || null,
    line: p.market?.line ?? null,
    price: p.market?.priceAmerican ?? null,
    label: p.selection?.label || '',
    conviction: p.conviction?.score ?? Math.round((p.betScore?.total || 0) * 100),
    away: p.matchup?.awayTeam?.slug || null,
    home: p.matchup?.homeTeam?.slug || null,
    startTime: p.matchup?.startTime || null,
    // The reason as published, so the page and the brief can still give it once the game is on.
    why: nbaPickSummary(p) || null,
  };
}

/**
 * Fold the board's picks into the day's ledger and return the ones whose
 * games have started. Pure, so it can be tested without KV.
 *
 * A game leaves the board at tip-off and takes its pick with it, which made
 * a pick vanish from the page at the moment people want to see it. The
 * ledger keeps each of Maximus's picks as last published before tip. A pick
 * withdrawn while its game is still to be played is dropped, so the ledger
 * never holds a pick that was not standing at tip-off.
 */
export function foldLedger(ledger, board, upcomingIds, now = Date.now()) {
  const next = { ...(ledger || {}) };
  const heroes = (board?.fullSlatePicks || []).filter((p) => p.pickRole === 'hero');
  const heroIds = new Set(heroes.map((p) => p.id));
  for (const p of heroes) next[p.id] = slimPick(p);
  for (const [id, p] of Object.entries(next)) {
    if (upcomingIds.has(String(p.gameId)) && !heroIds.has(id)) delete next[id];
  }
  const started = Object.values(next).filter((p) => {
    if (upcomingIds.has(String(p.gameId))) return false;
    const t = Date.parse(p.startTime);
    return Number.isFinite(t) && t <= now && now - t < STARTED_WINDOW_MS;
  });
  return { ledger: next, started };
}

/** Picks from tonight's slate whose games are under way or over. Never throws. */
async function startedPicksFor(board, upcomingIds) {
  try {
    const today = board?.date;
    if (!today) return [];
    const [mine, prior] = await Promise.all([
      getJson(ledgerKey(today)).catch(() => null),
      // Late West-coast games are still on after the Eastern date has turned.
      getJson(ledgerKey(yesterdayET())).catch(() => null),
    ]);
    const { ledger, started } = foldLedger(mine, board, upcomingIds);
    await setJson(ledgerKey(today), ledger, { exSeconds: LEDGER_TTL_SEC }).catch(() => {});
    const carried = foldLedger(prior, null, upcomingIds).started;
    const seen = new Set(started.map((p) => p.id));
    return [...started, ...carried.filter((p) => !seen.has(p.id))];
  } catch (err) {
    console.warn(`[nbaPicksBuilder] started picks: ${err?.message}`);
    return [];
  }
}

const PERSIST_EVERY_SEC = 20 * 60;
const PERSIST_WAIT_MS = 8000;

/**
 * Write the board's picks to Supabase, waited on. Returns a short summary
 * for `_debug.persisted`; never throws.
 */
async function persistBoard(board) {
  try {
    const slate = board?.date || 'unknown';
    // Without KV there is no way to space the saves out, so save every build.
    if (await isKvAvailable().catch(() => false)) {
      const first = await tryAcquireLock(`nba:picks:persist:${NBA_MODEL_VERSION}:${slate}`, PERSIST_EVERY_SEC);
      if (!first) return { skipped: 'saved_recently' };
    }
    const r = await Promise.race([
      writePicksRun(board),
      new Promise((resolve) => setTimeout(() => resolve({ ok: false, reason: 'timeout' }), PERSIST_WAIT_MS)),
    ]);
    if (!r) return { ok: false, reason: 'no_result' };
    if (!r.ok) {
      console.error(
        `[nbaPicksBuilder] persist failed reason=${r.reason} ` +
        `inserted=${r.picksInserted ?? 0}/${r.picksAttempted ?? 0} ` +
        `first="${r.failures?.[0]?.message || 'n/a'}"`
      );
    }
    // Mark the first recommendation on each market as the ticket of record.
    let locked = 0;
    if (r.runId && (r.picksInserted ?? 0) > 0) {
      const l = await lockRecommended({ board, runId: r.runId });
      locked = l.locked;
      if (!l.ok) console.warn(`[nbaPicksBuilder] lock skipped: ${l.reason}`);
    }
    return { ok: !!r.ok, reason: r.reason || null, inserted: r.picksInserted ?? 0, attempted: r.picksAttempted ?? 0, locked };
  } catch (err) {
    console.error(`[nbaPicksBuilder] persist threw: ${err?.message}`);
    return { ok: false, reason: 'exception' };
  }
}

function countPicks(board) {
  const c = board?.categories || {};
  return (c.pickEms?.length || 0) + (c.ats?.length || 0)
       + (c.leans?.length || 0) + (c.totals?.length || 0);
}

/**
 * Whether a board has anything to show or save. Since nba-picks-v3.0.0 most
 * slates have no recommended picks at all (only the rest spot can reach a
 * tier), so the headline categories are often empty while every game still
 * carries a lean or a tracked call in fullSlatePicks. Counting only the
 * categories made every build look empty from Dec 9 2026: nothing was cached
 * and nothing was saved or graded.
 */
export function boardSize(board) {
  return countPicks(board) || (Array.isArray(board?.fullSlatePicks) ? board.fullSlatePicks.length : 0);
}

function getCounts(board) {
  const c = board?.categories || {};
  return {
    pickEms: c.pickEms?.length || 0,
    ats: c.ats?.length || 0,
    leans: c.leans?.length || 0,
    totals: c.totals?.length || 0,
    total: countPicks(board),
  };
}

/**
 * Build NBA picks board directly (no HTTP self-fetch).
 *
 * @param {object} [opts]
 * @param {boolean} [opts.preferFresh=false] — force fresh rebuild, ignore KV latest
 * @returns {Promise<{ board, source, counts }>}
 */
export async function buildNbaPicksBoard(opts = {}) {
  const { preferFresh = false } = opts;

  let freshBoard = null;
  let freshError = null;
  try {
    const dateStrings = getDateStrings(2);
    const allGamesArrays = await Promise.all(dateStrings.map(fetchScoreboardForDate));
    let allGames = allGamesArrays.flat();

    // Dedupe
    const seen = new Set();
    allGames = allGames.filter(g => {
      if (seen.has(g.gameId)) return false;
      seen.add(g.gameId);
      return true;
    });

    // Past-week finals — needed only for playoff context derivation
    // (series scores, elimination labels). Best-effort; non-fatal on failure.
    let pastGames = [];
    try {
      const pastArrays = await Promise.all(getPastDateStrings(7).map(fetchScoreboardForDate));
      pastGames = pastArrays.flat().filter(g => {
        if (!g?.gameId) return false;
        if (seen.has(g.gameId)) return false;
        seen.add(g.gameId);
        return true;
      });
    } catch (err) {
      console.warn(`[nbaPicksBuilder] past-window fetch failed: ${err.message}`);
    }
    const windowGames = [...allGames, ...pastGames];

    const upcoming = allGames.filter(g =>
      g.status === 'upcoming' && !g.gameState?.isLive && !g.gameState?.isFinal
    );

    let enriched = upcoming;
    try {
      enriched = await enrichGamesWithOdds(upcoming);
    } catch (err) {
      console.warn(`[nbaPicksBuilder] odds enrichment failed: ${err.message}`);
    }

    // Keep the current line for every game still to tip off; the last one
    // before tip-off is the closing line. Not waited on for the board.
    const snapshots = saveLineSnapshots(enriched).catch(() => ({ ok: false, saved: 0 }));

    // ── Fair-total signal (v7 chain) ──
    // The odds enricher leaves `model.fairTotal === null`. Run the fall-
    // back chain so EVERY game has a fair total (even if low-signal):
    //   1. seriesPaceFairTotal (≥ 2 same-pair priors)
    //   2. teamRecentTotalAverage (each team's last finals)
    //   3. slatePaceBaseline (last-resort directional prior)
    // The resolver tags `source` + `confidence` + `lowSignal`. Builder +
    // discipline use those to label conviction honestly. v6 mirrored
    // market_total when no signal — that's gone; we always show a real
    // signal with honest data quality.
    // v3.4.0: the model (ratings from every game of the last 14 months, rest, who sat out each
    // team's last game). When it is on hand its total replaces the recent-scoring chain below and
    // its margin replaces the season-margin ratings; the old total is kept as `recentTotal` and logged.
    const [nbaModel, injuries] = await Promise.all([
      getNbaModel({ buildIfMissing: true }),
      getInjuries('nba').catch(() => null),
    ]);
    const modelFinals = finalsForModel(windowGames);
    const modelByGame = {};
    if (nbaModel) {
      for (const g of enriched) {
        const mc = gameModelContext({ game: g, model: nbaModel, finals: modelFinals, injuries: injuries?.ok !== false ? injuries?.teams : null });
        if (mc) modelByGame[g.gameId] = mc;
      }
    }
    const totalsSourceCounts = { ratings_blend_v1: 0, series_pace_v1: 0, team_recent_v1: 0, slate_baseline_v1: 0, none: 0 };
    let totalsTrendAdjusted = 0;
    enriched = enriched.map(g => {
      const a = g?.teams?.away?.slug;
      const h = g?.teams?.home?.slug;
      const sig = resolveFairTotalForGame({ awaySlug: a, homeSlug: h, windowGames });
      const mc = modelByGame[g.gameId];
      if (mc && Number.isFinite(mc.total)) {
        totalsSourceCounts.ratings_blend_v1 += 1;
        return {
          ...g,
          model: {
            ...g.model,
            fairTotal: Math.round(mc.total * 10) / 10,
            fairTotalSample: nbaModel.ratings?.games ?? null,
            fairTotalConfidence: 1,
            fairTotalSource: 'ratings_blend_v1',
            fairTotalLowSignal: false,
            fairTotalAdjustment: 0,
            recentTotal: sig.fairTotal ?? null,
            awayTeamForm: computeTeamForm({ teamSlug: a, windowGames }),
            homeTeamForm: computeTeamForm({ teamSlug: h, windowGames }),
          },
        };
      }
      const key = sig.source || 'none';
      totalsSourceCounts[key] = (totalsSourceCounts[key] || 0) + 1;
      if (sig.fairTotal == null) return g;

      // v9: layer historical totals trend on top of the baseline. The
      // closingHistory channel is empty in-process today (no Odds API
      // historical store wired up), so this collapses to a recent-
      // scoring-trend adjustment. Effect is capped to ±3.0 points.
      const trend = adjustFairTotal({
        baseFairTotal: sig.fairTotal,
        baseSource: sig.source,
        baseConfidence: sig.confidence,
        awaySlug: a,
        homeSlug: h,
        windowGames,
        closingHistory: [],
      });
      if (trend.adjustment && Math.abs(trend.adjustment) >= 0.1) totalsTrendAdjusted += 1;

      // v12: per-team recent form (margin / scoring trend / volatility)
      // from the same windowGames. Bounded prior used by the v12 hero +
      // briefing guardrails to require a real recent-form reason for
      // long-shot ML dogs and large-favorite spreads.
      const awayForm = computeTeamForm({ teamSlug: a, windowGames });
      const homeForm = computeTeamForm({ teamSlug: h, windowGames });

      return {
        ...g,
        model: {
          ...g.model,
          fairTotal: trend.fairTotal ?? sig.fairTotal,
          fairTotalSample: sig.sample,
          fairTotalConfidence: trend.confidence ?? sig.confidence,
          fairTotalSource: trend.source ?? sig.source,
          fairTotalLowSignal: sig.lowSignal,
          fairTotalAdjustment: trend.adjustment ?? 0,
          fairTotalTrendComponents: trend.components ?? null,
          awayTeamForm: awayForm,
          homeTeamForm: homeForm,
        },
      };
    });
    console.log(
      `[nbaPicksBuilder] fair-total chain: series=${totalsSourceCounts.series_pace_v1}, team-recent=${totalsSourceCounts.team_recent_v1}, slate-baseline=${totalsSourceCounts.slate_baseline_v1}, none=${totalsSourceCounts.none}, trend-adjusted=${totalsTrendAdjusted}`
    );

    // Resolve active NBA tuning config (DB > default)
    let activeConfig = NBA_DEFAULT_CONFIG;
    try {
      const dbCfg = await getActiveConfig({ sport: 'nba' });
      if (dbCfg) activeConfig = dbCfg;
    } catch (e) { console.warn(`[nbaPicksBuilder] getActiveConfig failed: ${e?.message}`); }

    // Attach the most recent graded NBA scorecard. We prefer "yesterday" when
    // it actually has results, but fall back to the most recent slate that
    // produced real graded data so the UI never shows a dead blank state when
    // an earlier slate did finish (e.g. yesterday was an off-day).
    let scorecardSummary = null;
    try {
      const ymd = yesterdayET();
      let card = await getScorecard({ sport: 'nba', slateDate: ymd });
      const graded = card?.record
        ? ((card.record.won ?? 0) + (card.record.lost ?? 0) + (card.record.push ?? 0))
        : 0;
      if (!card || graded === 0) {
        const fallback = await getLatestGradedScorecard({ sport: 'nba', lookbackDays: 14 });
        if (fallback) card = fallback;
      }
      if (card) {
        scorecardSummary = {
          date: card.slate_date,
          overall: card.record,
          byMarket: card.by_market,
          byTier: card.by_tier,
          topPlayResult: card.top_play_result,
          streak: card.streak,
          note: card.note,
          // Flag whether this is yesterday or an older fallback slate
          isFallback: card.slate_date !== ymd,
        };
      }
    } catch { /* non-fatal */ }

    // Per-game playoff context (Game 7 / elimination flags) — only attached
    // for games that match a tracked playoff series. The discipline layer
    // uses these to suppress / cap chalk picks in volatile spots.
    const gameContext = buildPicksGameContext(enriched, windowGames);
    if (Object.keys(gameContext).length > 0) {
      console.log(`[nbaPicksBuilder] playoff context attached to ${Object.keys(gameContext).length} game(s)`);
    }
    // v3.0.0: who played last night. The engine's one tested spread spot
    // (src/features/nba/picks/v2/outcome.js) is a home team on the second
    // night of a back-to-back against a road team that did not play.
    for (const g of enriched) {
      const rest = restFor(g, windowGames);
      if (rest) gameContext[g.gameId] = { ...(gameContext[g.gameId] || {}), rest };
    }

    // Season scoring margins for the spread side (best effort; {} on failure).
    const teamRatings = await getNbaSeasonRatings();

    // v3.3.0: three things the engine did not know before.
    //   keyOut      a leading player out or in doubt (the injury guard)
    //   open        the first line we saw for the game, to measure which way the market moved
    //   seasonTotal a second, slower total from season scoring, logged beside the engine's
    const opens = await getOpeningLines('nba');
    const league = leagueAverage(teamRatings);
    for (const g of enriched) {
      const extra = {};
      const open = { runline: openFor(opens, g.gameId, 'runline'), total: openFor(opens, g.gameId, 'total') };
      if (open.runline != null || open.total != null) extra.open = open;
      if (injuries?.ok !== false && injuries?.teams) {
        const keyOut = {};
        for (const side of ['away', 'home']) {
          const t = g.teams?.[side];
          const list = keyPlayersOut(t?.leaders || [], injuries.teams[t?.slug] || []);
          if (list.length) keyOut[side] = list;
        }
        if (Object.keys(keyOut).length) extra.keyOut = keyOut;
      }
      const seasonTotal = projectSeasonTotal({
        home: teamRatings[g.teams?.home?.slug], away: teamRatings[g.teams?.away?.slug], league,
      });
      if (seasonTotal != null) extra.seasonTotal = seasonTotal;
      if (modelByGame[g.gameId]) extra.model = modelByGame[g.gameId];
      if (Number.isFinite(g.model?.recentTotal)) extra.recentTotal = g.model.recentTotal;
      if (Number.isFinite(g.market?.sharp?.spreadHome) || Number.isFinite(g.market?.sharp?.total)) extra.sharp = g.market.sharp;
      if (Object.keys(extra).length) gameContext[g.gameId] = { ...(gameContext[g.gameId] || {}), ...extra };
    }
    saveOpeningLines('nba', enriched.map((g) => ({
      gameId: g.gameId, startTime: g.startTime,
      spreadHome: g.market?.pregameSpread ?? null, total: g.market?.pregameTotal ?? null,
    })), opens).catch(() => {});
    // Every change in a game's line, kept for good, and our call the first time we see a number
    // (api/_lib/lineHistory.js). Production only; not waited on for the board.
    const lineHistory = recordLines('nba', enriched.map((g) => ({
      gameId: g.gameId, startTime: g.startTime, home: g.teams?.home?.slug, away: g.teams?.away?.slug,
      spreadHome: g.market?.pregameSpread ?? null, total: g.market?.pregameTotal ?? null,
      homeMl: g.market?.moneyline?.home ?? g.market?.homeMoneyline ?? null, awayMl: g.market?.moneyline?.away ?? g.market?.awayMoneyline ?? null,
      sharpSpreadHome: g.market?.sharp?.spreadHome ?? null, sharpTotal: g.market?.sharp?.total ?? null,
      projMargin: modelByGame[g.gameId]?.margin ?? null, projTotal: modelByGame[g.gameId]?.total ?? null,
      modelVersion: NBA_MODEL_VERSION,
    }))).catch(() => ({ ok: false }));

    const result = buildNbaPicksV2({
      games: enriched,
      config: activeConfig,
      scorecardSummary,
      gameContext,
      teamRatings,
      // The injury feed now drives the guard in the outcome stage (gameContext.keyOut).
      // The older discipline layer keeps its no-feed haircut, so the scores under the
      // recommended totals do not shift with this release.
      injuryDataAvailable: false,
      signals: await getSignals(),
    });
    freshBoard = {
      ...result,
      _debug: { totalGames: allGames.length, upcoming: upcoming.length, enriched: enriched.length, engine: 'v2' },
    };

    const upcomingIds = new Set(upcoming.map((g) => String(g.gameId)));
    freshBoard.startedPicks = await startedPicksFor(freshBoard, upcomingIds);
    // v3.5.0: early picks, each with where it stands against the number on the board now.
    const teamOf = (t) => (t ? { slug: t.slug || null, name: t.name || null, abbrev: t.abbrev || t.shortName || null, logo: t.logo || null } : null);
    freshBoard.early = await Promise.race([
      earlyPicksFor('nba', enriched.map((g) => ({
        gameId: g.gameId, startTime: g.startTime, spreadHome: g.market?.pregameSpread ?? null, total: g.market?.pregameTotal ?? null,
        home: teamOf(g.teams?.home), away: teamOf(g.teams?.away),
      }))),
      new Promise((r) => setTimeout(() => r([]), 3000)),
    ]);

    const freshCount = boardSize(freshBoard);
    console.log(
      `[nbaPicksBuilder] fresh V2 build: total=${freshCount} ` +
      `t1=${freshBoard.tiers?.tier1?.length || 0} ` +
      `t2=${freshBoard.tiers?.tier2?.length || 0} ` +
      `t3=${freshBoard.tiers?.tier3?.length || 0} ` +
      `coverage=${freshBoard.coverage?.length || 0} ` +
      `upcoming=${upcoming.length} enriched=${enriched.length}`
    );

    if (freshCount > 0) {
      setJson(KV_LATEST, freshBoard, { exSeconds: LATEST_TTL_SEC }).catch(() => {});
      setJson(KV_LASTKNOWN, freshBoard, { exSeconds: LASTKNOWN_TTL_SEC }).catch(() => {});
      // Best-effort write to the legacy unversioned keys so any older
      // worker still reading those gets a fresh payload too.
      setJson(KV_LATEST_LEGACY, freshBoard, { exSeconds: LATEST_TTL_SEC }).catch(() => {});
      setJson(KV_LASTKNOWN_LEGACY, freshBoard, { exSeconds: LASTKNOWN_TTL_SEC }).catch(() => {});

      // Save the board before answering. A write left running after the
      // response never finishes on Vercel (the function is frozen), which is
      // why runs were recorded this season with no pick rows under them. The
      // save is waited on, capped, and taken at most once per window so a
      // busy night does not write a run on every rebuild.
      freshBoard._debug.persisted = await persistBoard(freshBoard);
      freshBoard._debug.lineSnapshots = (await snapshots).saved;
      freshBoard._debug.lineHistory = await lineHistory;
      freshBoard._debug.model = nbaModel ? { asOf: nbaModel.asOf, dataThrough: nbaModel.dataThrough, games: Object.keys(modelByGame).length } : null;

      return { board: freshBoard, source: 'fresh', counts: getCounts(freshBoard) };
    }
  } catch (err) {
    freshError = err.message;
    console.warn(`[nbaPicksBuilder] fresh build failed: ${err.message}`);
  }

  if (!preferFresh) {
    try {
      const latest = await getJson(KV_LATEST);
      const latestCount = boardSize(latest);
      if (latestCount > 0 && isVersionMatch(latest)) {
        console.log(`[nbaPicksBuilder] using KV latest snapshot: total=${latestCount}`);
        // An older board still lists games that have since tipped off; the
        // fresh build knows which of tonight's picks are now in play.
        if (freshBoard?.startedPicks) latest.startedPicks = freshBoard.startedPicks;
        return { board: latest, source: 'kv_latest', counts: getCounts(latest) };
      }
      if (latestCount > 0 && !isVersionMatch(latest)) {
        console.warn(
          `[nbaPicksBuilder] KV latest version mismatch: cached=${latest?.modelVersion} expected=${NBA_MODEL_VERSION} — bypassing`
        );
      }
    } catch (err) {
      console.warn(`[nbaPicksBuilder] KV latest read failed: ${err.message}`);
    }
  }

  try {
    const lastknown = await getJson(KV_LASTKNOWN);
    const lastknownCount = boardSize(lastknown);
    if (lastknownCount > 0 && isVersionMatch(lastknown)) {
      console.log(`[nbaPicksBuilder] using KV last-known-good: total=${lastknownCount}`);
      if (freshBoard?.startedPicks) lastknown.startedPicks = freshBoard.startedPicks;
      return { board: lastknown, source: 'kv_lastknown', counts: getCounts(lastknown) };
    }
    if (lastknownCount > 0 && !isVersionMatch(lastknown)) {
      console.warn(
        `[nbaPicksBuilder] KV lastknown version mismatch: cached=${lastknown?.modelVersion} expected=${NBA_MODEL_VERSION} — bypassing`
      );
    }
  } catch (err) {
    console.warn(`[nbaPicksBuilder] KV lastknown read failed: ${err.message}`);
  }

  const emptyBoard = freshBoard || {
    categories: { pickEms: [], ats: [], leans: [], totals: [] },
    meta: { totalCandidates: 0, qualifiedGames: 0, skippedGames: 0 },
    generatedAt: new Date().toISOString(),
    _error: freshError || 'no data available',
  };
  console.warn(`[nbaPicksBuilder] all sources empty — returning empty board (last resort)`);
  return { board: emptyBoard, source: 'empty', counts: getCounts(emptyBoard) };
}
