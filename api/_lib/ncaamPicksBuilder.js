/**
 * NCAAM picks board: the one builder behind /api/ncaam/picks/built, the
 * scheduled build, the brief and Ask Maximus.
 *
 *   1. today's and tomorrow's Division I games, with every book's lines
 *   2. Maximus ratings from this season's finals
 *   3. the engine (src/features/ncaam/picks/buildNcaamPicks.js)
 *   4. stored locks laid over the result, so a recommended pick is shown at
 *      the line, price and book it was first published at
 *   5. in production: lock anything newly recommended, lock the leans on
 *      games about to tip, save the consensus as a closing-line snapshot
 *
 * Fallbacks: a fresh build, then the last board in KV (15 minutes), then
 * the last board that had a call on it (48 hours), then an empty board.
 */

import { buildNcaamPicks, NCAAM_DEFAULT_CONFIG, NCAAM_MODEL_VERSION } from '../../src/features/ncaam/picks/buildNcaamPicks.js';
import { applyLocks, startedPick } from '../../src/features/ncaam/picks/locks.js';
import { getJson, setJson } from '../_globalCache.js';
import { getNcaamSlate, shiftDay } from './ncaamSlate.js';
import { getNcaamRatings, WIN_PRIOR } from './ncaamResults.js';
import { canPersist, getLockedPicks, lockPicks, saveLineSnapshots } from './ncaamPicksStore.js';
import { todayET } from './dateWindows.js';
import { getSignals } from './pickSignals.js';
import { getOpeningLines, saveOpeningLines } from './openingLines.js';
import { etDayFromISO } from './dateWindows.js';
import { buildConsensus } from '../../src/features/ncaam/picks/market.js';

const KV_LATEST = `ncaam:picks:latest:${NCAAM_MODEL_VERSION}`;
const KV_LASTKNOWN = `ncaam:picks:lastknown:${NCAAM_MODEL_VERSION}`;
const LATEST_TTL_SEC = 15 * 60;
const LASTKNOWN_TTL_SEC = 48 * 3600;
/** Hours before tip-off at which the leans on a game are locked for grading. */
export const LEAN_LOCK_HOURS = 6;
const PERSIST_WAIT_MS = 9000;
const SNAPSHOT_THROTTLE_MS = 9 * 60_000;
let lastSnapshotAt = 0;

export function emptyBoard(now = new Date()) {
  return {
    sport: 'ncaam', date: todayET(now), modelVersion: NCAAM_MODEL_VERSION, configVersion: NCAAM_DEFAULT_CONFIG.version,
    generatedAt: now.toISOString(), topPick: null, tiers: { tier1: [], tier2: [], tier3: [] }, coverage: [],
    fullSlatePicks: [], heroPicks: [], trackingPicks: [], startedPicks: [], byGame: [], meta: { picksPublished: 0, flags: ['empty'] },
  };
}

/**
 * Recommended picks already locked, for the engine's nightly cap: how many per ET game night,
 * and which game|market pairs they are on. Pure; exported for tests.
 */
export function lockedHeroCounts(rows = []) {
  const counts = {};
  const keys = new Set();
  for (const r of rows) {
    if (!r || r.tier === 'tracking' || !r.locked_at) continue;
    const key = `${r.game_id}|${r.market_type}`;
    if (keys.has(key)) continue;
    keys.add(key);
    const day = etDayFromISO(r.start_time) || r.slate_date;
    if (day) counts[day] = (counts[day] || 0) + 1;
  }
  return { counts, keys: [...keys] };
}

const withTimeout = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

/** Each book's three markets for one game, small enough to ship with the board. */
function slimBooks(books = []) {
  return books.map((b) => ({
    key: b.key, title: b.title, lastUpdate: b.lastUpdate,
    spread: b.spread ? { homeLine: b.spread.homeLine, homePrice: b.spread.homePrice, awayPrice: b.spread.awayPrice } : null,
    total: b.total ? { line: b.total.line, overPrice: b.total.overPrice, underPrice: b.total.underPrice } : null,
    h2h: b.h2h ? { home: b.h2h.home, away: b.h2h.away } : null,
  }));
}

async function persist(board, locked, now) {
  const upcoming = (board.fullSlatePicks || []).filter((p) => Date.parse(p.matchup?.startTime || '') > now.getTime());
  const heroes = upcoming.filter((p) => p.pickRole === 'hero' && !p.lock);
  const soon = now.getTime() + LEAN_LOCK_HOURS * 3_600_000;
  const leans = upcoming.filter((p) => p.pickRole !== 'hero' && !p.lock && Date.parse(p.matchup.startTime) <= soon
    // A lean with no price cannot be graded in units; it still gets a result at -110.
    && p.lowSignalReason !== 'thin_market');
  const out = { heroes: 0, leans: 0, snapshots: 0 };
  if (heroes.length) out.heroes = (await lockPicks({ picks: heroes, role: 'hero', board, existing: locked, now })).locked.length;
  if (leans.length) out.leans = (await lockPicks({ picks: leans, role: 'tracking', board, existing: locked, now })).locked.length;
  if (Date.now() - lastSnapshotAt > SNAPSHOT_THROTTLE_MS) {
    lastSnapshotAt = Date.now();
    out.snapshots = (await saveLineSnapshots(board.byGame, { now })).saved;
  }
  return out;
}

/**
 * @param {object} [opts]
 * @param {boolean} [opts.preferFresh]  skip the KV snapshot
 * @returns {Promise<{ board:object, source:string, persisted?:object }>}
 */
export async function buildNcaamPicksBoard({ now = new Date() } = {}) {
  try {
    const today = todayET(now);
    const [slate, next, rated, signals, opens] = await Promise.all([
      getNcaamSlate({ date: today }),
      getNcaamSlate({ date: shiftDay(today, 1) }).catch(() => ({ games: [] })),
      getNcaamRatings({ now }),
      // Live records by signal from the calibration job; null (no probation) when there is none.
      getSignals(),
      // First numbers seen for each game, so every call is saved with the line move since.
      getOpeningLines('ncaam'),
    ]);
    const games = [...slate.games, ...next.games.filter((g) => g.status === 'upcoming')];
    if (games.length === 0) throw new Error('no games from the scoreboard');

    // Locks first: the nightly cap counts the picks already locked for each night.
    const startedGames = slate.games.filter((g) => g.status !== 'upcoming');
    const locks = await getLockedPicks(games.map((g) => g.gameId));
    const board = buildNcaamPicks({ games, ratings: rated.ratings, now, signals, opens, lockedHeroes: lockedHeroCounts(locks.rows), winRatings: rated.winRatings || null, winPrior: WIN_PRIOR });
    const byId = new Map(games.map((g) => [String(g.gameId), g]));
    for (const g of board.byGame) g.books = slimBooks(byId.get(String(g.gameId))?.market?.books);
    board.oddsAsOf = slate.oddsAsOf ? new Date(slate.oddsAsOf).toISOString() : null;

    // Locks: for the games on the board, and for today's games already under way.
    applyLocks(board, locks.rows);
    // Best effort, off the response path: remember the first number seen for games that have none yet.
    saveOpeningLines('ncaam', games.filter((g) => g.status === 'upcoming').map((g) => {
      const c = buildConsensus(g.market?.books || []);
      return { gameId: g.gameId, startTime: g.startTime, spreadHome: c.spreadHome, total: c.total };
    }), opens, now.getTime()).catch(() => {});

    // Picks whose games have tipped off: one per game and market, a recommended pick ahead of a lean.
    const started = new Map();
    const startedById = new Map(startedGames.map((g) => [String(g.gameId), g]));
    for (const r of [...locks.rows].sort((a, b) => String(a.locked_at).localeCompare(String(b.locked_at)))) {
      const g = startedById.get(String(r.game_id));
      if (!g) continue;
      const key = `${r.game_id}|${r.market_type}`;
      const cur = started.get(key);
      if (!cur || (cur.role === 'lean' && r.tier !== 'tracking')) {
        // The game rides along, so a pick on a game outside the featured slate can still be shown in play.
        started.set(key, { ...startedPick(r, g), game: { gameId: g.gameId, status: g.status, startTime: g.startTime, teams: g.teams, gameState: g.gameState, featured: g.featured } });
      }
    }
    board.startedPicks = [...started.values()];

    let persisted = null;
    if (canPersist() && locks.ok) {
      persisted = await withTimeout(persist(board, locks.rows, now).catch((e) => { console.error('[ncaamPicksBuilder] persist failed:', e?.message); return null; }), PERSIST_WAIT_MS);
    }

    await setJson(KV_LATEST, board, { exSeconds: LATEST_TTL_SEC }).catch(() => {});
    if (board.fullSlatePicks.length > 0) await setJson(KV_LASTKNOWN, board, { exSeconds: LASTKNOWN_TTL_SEC }).catch(() => {});
    return { board, source: 'fresh', persisted };
  } catch (err) {
    console.warn('[ncaamPicksBuilder] fresh build failed:', err?.message);
    const latest = await getJson(KV_LATEST).catch(() => null);
    if (latest?.modelVersion === NCAAM_MODEL_VERSION) return { board: latest, source: 'kv_latest' };
    const last = await getJson(KV_LASTKNOWN).catch(() => null);
    if (last?.modelVersion === NCAAM_MODEL_VERSION) return { board: last, source: 'kv_lastknown' };
    return { board: emptyBoard(now), source: 'empty' };
  }
}

/** The last board a build stored, without building. Null when there is none. */
export async function getLatestNcaamPicksBoard() {
  const latest = await getJson(KV_LATEST).catch(() => null);
  return latest?.modelVersion === NCAAM_MODEL_VERSION ? latest : null;
}
