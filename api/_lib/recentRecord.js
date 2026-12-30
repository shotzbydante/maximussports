/**
 * The last seven days on a sport's home page: how the recommended picks did,
 * how the leans did, and which leans hit.
 *
 * One call per game and market (calledIt.dedupe), graded calls only. A
 * recommended pick is a row stored at tier 1, 2 or 3; a lean is a spread or
 * total stored as tracking. Moneyline "most likely winner" calls are neither,
 * so they are left out. Both records are always shown whole, wins and
 * losses: the leans that hit are highlighted beside the leans' full record,
 * never in place of it.
 *
 * buildRecent is pure (recentRecord.test.js); loadRecent does the I/O.
 */
import { SPORTS, dedupe, loadTeams, pickLabel, reason, margin, teamFor } from './social/calledIt.js';
import { shiftDate } from './trackRecord.js';

export const RECENT_DAYS = 7;
export const MAX_LEAN_HITS = 8;
const REC = new Set(['tier1', 'tier2', 'tier3']);
const decided = (p) => p.status === 'won' || p.status === 'lost' || p.status === 'push';
const r1 = (v) => Math.round(v * 10) / 10;

function tally(list) {
  const t = { won: 0, lost: 0, push: 0, units: 0 };
  for (const p of list) {
    t[p.status] += 1;
    t.units += Number.isFinite(p.units) ? p.units : p.status === 'won' ? 0.91 : p.status === 'lost' ? -1 : 0;
  }
  t.units = r1(t.units);
  return t;
}
const byMarket = (list) => ({ runline: tally(list.filter((p) => p.market_type === 'runline')), total: tally(list.filter((p) => p.market_type === 'total')) });

/** Today in Pacific time. */
export function todayPacific(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** The graded spread and total calls in the window, split into picks and leans. */
export function splitRecent(picks, endDate, days = RECENT_DAYS) {
  const from = shiftDate(endDate, -(days - 1));
  const one = dedupe(picks.filter((p) => p.slate_date >= from && p.slate_date <= endDate && (p.market_type === 'runline' || p.market_type === 'total'))).filter(decided);
  return { from, recommended: one.filter((p) => REC.has(p.tier)), leans: one.filter((p) => !REC.has(p.tier)) };
}

/** The leans to highlight: wins, newest first, the widest margin first within a day. */
export function leanHits(leans, max = MAX_LEAN_HITS) {
  return leans.filter((p) => p.status === 'won').sort((a, b) => (a.slate_date < b.slate_date ? 1 : a.slate_date > b.slate_date ? -1 : margin(b) - margin(a))).slice(0, max);
}

export function buildRecent({ sport, endDate, picks = [], teams = new Map(), days = RECENT_DAYS }) {
  const { from, recommended, leans } = splitRecent(picks, endDate, days);
  const side = (p, ha) => { const t = teamFor(teams, p, ha); return { name: t.name, abbr: t.abbr, logo: t.logo || null }; };
  return {
    sport, days, from, to: endDate,
    recommended: { ...tally(recommended), byMarket: byMarket(recommended) },
    leans: {
      ...tally(leans), byMarket: byMarket(leans),
      hits: leanHits(leans).map((p) => ({
        gameId: String(p.game_id), date: p.slate_date, market: p.market_type, side: p.selection_side,
        pick: pickLabel(p, teams), reason: reason(p, teams),
        away: side(p, 'away'), home: side(p, 'home'), awayScore: p.awayScore, homeScore: p.homeScore,
      })),
    },
    generatedAt: new Date().toISOString(),
  };
}

function flatten(p) {
  const r = Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results;
  return { ...p, pick_results: undefined, status: r?.status ?? 'pending', awayScore: r?.final_away_score ?? null, homeScore: r?.final_home_score ?? null, units: r?.units == null ? null : Number(r.units) };
}

export async function loadRecent(db, sport, { now = new Date(), fetcher = fetch, days = RECENT_DAYS } = {}) {
  if (!SPORTS[sport]) throw new Error('unknown sport');
  const endDate = todayPacific(now);
  const from = shiftDate(endDate, -(days - 1));
  const rows = [];
  // Boards are rebuilt through the day, so a week holds thousands of rows: page through the graded ones.
  for (let page = 0; page < 8; page += 1) {
    const { data, error } = await db
      .from('picks')
      .select('id, sport, slate_date, game_id, tier, market_type, selection_side, line_value, price_american, away_team_slug, home_team_slug, start_time, locked_at, created_at, pick_results!inner(status, final_away_score, final_home_score, units)')
      .eq('sport', sport).gte('slate_date', from).lte('slate_date', endDate)
      .in('market_type', ['runline', 'total'])
      .in('pick_results.status', ['won', 'lost', 'push'])
      .order('id').range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(`picks query failed: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const picks = rows.map(flatten);
  const { leans } = splitRecent(picks, endDate, days);
  const ids = leanHits(leans).map((p) => p.game_id);
  const teams = ids.length ? await loadTeams(sport, ids, fetcher).catch(() => new Map()) : new Map();
  return buildRecent({ sport, endDate, picks, teams, days });
}
