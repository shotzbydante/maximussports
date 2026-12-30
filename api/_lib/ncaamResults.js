/**
 * This season's Division I final scores, for the Maximus ratings.
 *
 * A finished day never changes, so each day's finals are stored in KV once
 * and read from there afterwards. A build fetches only the days it has not
 * seen, a few at a time, inside a time budget; the first builds of a season
 * (or on a cold cache) return ratings from the days fetched so far and
 * fill in the rest on later builds.
 *
 * Without KV the last `NO_KV_DAYS` days are fetched and kept in memory.
 */

import { getJson, setJson, isKvAvailable } from '../_globalCache.js';
import { fetchScoreboard } from '../ncaam/live/_normalize.js';
import { buildRatings } from '../../src/features/ncaam/picks/ratings.js';
import { WIN_RATING_PARAMS, priorFromPairs } from '../../src/features/ncaam/picks/winModel.js';
import { PRIOR_RATINGS } from '../../src/features/ncaam/picks/priorRatings2026.js';
import { todayET, etDateCompact } from './dateWindows.js';
import { shiftDay } from './ncaamSlate.js';

/** First day of the 2026-27 season. Update each November. */
export const SEASON_START = '2026-11-02';
const SEASON_KEY = 'ncaam:results:2026-27:v1';
const SEASON_TTL_SEC = 200 * 24 * 3600;
const RATINGS_TTL_MS = 30 * 60_000;
const BATCH = 6;
const BUDGET_MS = 6000;
const NO_KV_DAYS = 21;

/** Last season's final ratings: where the shadow win model starts each team. */
export const WIN_PRIOR = priorFromPairs(PRIOR_RATINGS);

let memo = { at: 0, ratings: null, winRatings: null, days: 0, missing: 0 };
let memoryStore = null;

const slim = (g) => ({
  h: g.teams.home.slug, a: g.teams.away.slug, hs: g.teams.home.score, as: g.teams.away.score, n: g.venue?.neutralSite ? 1 : 0,
});

function daysBetween(from, to) {
  const out = [];
  for (let d = from; d <= to; d = shiftDay(d, 1)) out.push(d);
  return out;
}

/**
 * Finals for every day from the season start to yesterday.
 * @returns {Promise<{ results:Array, days:number, missing:number }>}
 */
export async function loadSeasonResults({ now = new Date(), budgetMs = BUDGET_MS } = {}) {
  const yesterday = shiftDay(todayET(now), -1);
  if (yesterday < SEASON_START) return { results: [], days: 0, missing: 0 };
  const kv = await isKvAvailable().catch(() => false);
  const store = (kv ? await getJson(SEASON_KEY).catch(() => null) : memoryStore) || { days: {} };
  const from = kv ? SEASON_START : (shiftDay(yesterday, -NO_KV_DAYS) > SEASON_START ? shiftDay(yesterday, -NO_KV_DAYS) : SEASON_START);
  const wanted = daysBetween(from, yesterday);
  // Newest first: recent games matter most while the cache is filling.
  const todo = wanted.filter((d) => !store.days[d]).reverse();

  const t0 = Date.now();
  let added = 0;
  while (todo.length > 0 && Date.now() - t0 < budgetMs) {
    const batch = todo.splice(0, BATCH);
    const fetched = await Promise.all(batch.map((d) => fetchScoreboard({ dateStr: etDateCompact(d) }).then((games) => [d, games])));
    for (const [d, games] of fetched) {
      const finals = games.filter((g) => g.status === 'final' && g.teams.home.score != null && g.teams.away.score != null);
      // A day that comes back empty is not stored unless it is old enough to be a real off day
      // (Christmas Eve), so a failed fetch is tried again on the next build.
      if (finals.length === 0 && d > shiftDay(yesterday, -2)) continue;
      store.days[d] = finals.map(slim);
      added += 1;
    }
  }
  if (added > 0) {
    if (kv) await setJson(SEASON_KEY, store, { exSeconds: SEASON_TTL_SEC }).catch(() => {});
    else memoryStore = store;
  }

  const results = [];
  for (const d of wanted) {
    for (const g of store.days[d] || []) results.push({ home: g.h, away: g.a, homeScore: g.hs, awayScore: g.as, neutral: !!g.n });
  }
  return { results, days: wanted.length - todo.length, missing: todo.length };
}

/** Ratings for every Division I team, rebuilt at most every half hour per instance. */
export async function getNcaamRatings({ now = new Date(), force = false } = {}) {
  if (!force && memo.ratings && Date.now() - memo.at < RATINGS_TTL_MS && memo.missing === 0) return memo;
  try {
    const { results, days, missing } = await loadSeasonResults({ now });
    const ratings = buildRatings(results);
    // The same finals, each team starting from last season: what the board projects from (v2.3.0). Never fails the build.
    let winRatings = null;
    try { winRatings = { ...buildRatings(results, WIN_RATING_PARAMS, WIN_PRIOR), daysLoaded: days, daysMissing: missing, asOf: new Date().toISOString() }; } catch (err) { console.warn('[ncaamResults] win ratings failed:', err?.message); }
    memo = { at: Date.now(), ratings: { ...ratings, daysLoaded: days, daysMissing: missing, asOf: new Date().toISOString() }, winRatings, days, missing };
  } catch (err) {
    console.warn('[ncaamResults] ratings failed:', err?.message);
    if (!memo.ratings) memo = { at: Date.now(), ratings: null, winRatings: null, days: 0, missing: 0 };
  }
  return memo;
}
