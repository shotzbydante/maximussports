/**
 * The NCAAM slate: one Eastern day of Division I games with every book's
 * lines merged in. Shared by the games endpoint, the picks builder, the
 * brief and Ask Maximus, so they cannot disagree about a score or a line.
 */

import { createCache, coalesce } from '../_cache.js';
import { fetchScoreboard } from '../ncaam/live/_normalize.js';
import { enrichGamesWithOdds } from '../ncaam/live/_odds.js';
import { todayET, etDateCompact } from './dateWindows.js';

const cache = createCache(30_000);

/** Live first, then by tip-off, then finals; a ranked matchup ahead of others at the same time. */
function order(a, b) {
  const rank = { live: 0, upcoming: 1, final: 2 };
  const best = (g) => Math.min(g.teams.home.rank ?? 99, g.teams.away.rank ?? 99);
  return (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
    || Date.parse(a.startTime || 0) - Date.parse(b.startTime || 0)
    || best(a) - best(b);
}

/**
 * @param {object} [opts]
 * @param {string} [opts.date]  'YYYY-MM-DD' Eastern; default today
 * @returns {Promise<{ date:string, games:Array, oddsAsOf:number|null, asOf:number }>}
 */
export async function getNcaamSlate({ date = null, force = false } = {}) {
  const day = date || todayET();
  const key = `ncaam:slate:${day}`;
  if (!force) {
    const hit = cache.get(key);
    if (hit) return hit;
  }
  return coalesce(key, async () => {
    let games = await fetchScoreboard({ dateStr: etDateCompact(day) });
    if (games.length === 0) {
      const stale = cache.getMaybeStale(key);
      if (stale?.value?.games?.length) return stale.value;
    }
    const enriched = await enrichGamesWithOdds(games);
    games = [...enriched.games].sort(order);
    const out = { date: day, games, oddsAsOf: enriched.oddsAsOf, asOf: Date.now() };
    if (games.length > 0) cache.set(key, out);
    return out;
  });
}

/** 'YYYY-MM-DD' shifted by whole days. */
export function shiftDay(ymd, days) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
