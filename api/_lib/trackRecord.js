/**
 * Track record: the "We called it" card on the logged-out home page and the
 * one-line record on each sport's picks page (src/components/trackRecord).
 *
 * It is the daily Called It recap (social/calledIt.js) stretched over a
 * longer window, with the same rules, so the site never says more than the
 * posts do:
 *   - one pick per game and market, NBA/NCAAM recommended tiers, NFL tier1-3;
 *   - a market shows only with more wins than losses, 3+ wins and positive
 *     units; a losing market is never shown;
 *   - only graded picks count.
 * Each sport takes the shortest of 7, 14 or 30 days in which a market clears
 * that bar, and says which window it is. A sport with none is left out.
 *
 * buildTrackRecord is pure (tested in trackRecord.test.js); loadTrackRecord
 * does the I/O.
 */
import { SPORTS, SPORT_KEYS, dedupe, buildDeck, loadTeams } from './social/calledIt.js';

export const WINDOWS = [7, 14, 30];
export const MAX_HITS = 3;
const MAX_STATS = 2;
const LONGEST = WINDOWS[WINDOWS.length - 1];

const decided = (p) => p.status === 'won' || p.status === 'lost' || p.status === 'push';

export function shiftDate(ymd, days) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Yesterday in Pacific time: the last slate whose games are all over. */
export function lastSlate(now = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return shiftDate(p, -1);
}

function flatten(p) {
  const r = Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results;
  return { ...p, pick_results: undefined, status: r?.status ?? 'pending', awayScore: r?.final_away_score ?? null, homeScore: r?.final_home_score ?? null, units: r?.units == null ? null : Number(r.units) };
}

/** Graded picks for one sport over the longest window ending on endDate. */
export async function loadWindowPicks(db, sport, endDate) {
  const cfg = SPORTS[sport];
  const { data, error } = await db
    .from('picks')
    .select('id, sport, slate_date, game_id, tier, market_type, selection_side, line_value, price_american, away_team_slug, home_team_slug, start_time, bet_score, locked_at, created_at, pick_results(status, final_away_score, final_home_score, units)')
    .eq('sport', sport)
    .gte('slate_date', shiftDate(endDate, -(LONGEST - 1)))
    .lte('slate_date', endDate)
    .in('tier', cfg.tiers)
    .limit(4000);
  if (error) throw new Error(`picks query failed: ${error.message}`);
  return (data ?? []).map(flatten);
}

function rangeText(from, to) {
  const md = (ymd) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(`${ymd}T12:00:00Z`));
  return `${md(from)} – ${md(to)}`;
}

/**
 * The shortest window with a winning market, as a deck (calledIt.buildDeck),
 * or null. `picks` covers the longest window; dedupe runs per window.
 */
export function pickWindow(sport, endDate, picks, teams = new Map()) {
  for (const days of WINDOWS) {
    const from = shiftDate(endDate, -(days - 1));
    const inWindow = dedupe(picks.filter((p) => p.slate_date >= from && p.slate_date <= endDate)).filter(decided);
    if (!inWindow.length) continue;
    // days: 7 only shapes buildDeck's wording, which this card does not use.
    const deck = buildDeck({ sport, slateDate: endDate, picks: inWindow, teams, days: 7 });
    if (!deck.skip) return { days, from, deck, picks: inWindow };
  }
  return null;
}

const teamOut = (t) => (t ? { name: t.name, abbr: t.abbr, logo: t.logo || null } : null);

/** The card for one sport from a deck: its best lines and its best hits. */
export function cardFrom(sport, endDate, win) {
  const cfg = SPORTS[sport];
  const { deck, days, from } = win;
  // The best line leads; the second is another market when there is one, so "Unders" does not just repeat "totals".
  const [lead, ...rest] = deck.stats;
  const MARKETS = new Set(['runline', 'total', 'moneyline', 'top']);
  const second = rest.find((st) => MARKETS.has(st.id) && st.id !== lead.id) || rest[0];
  const stats = [lead, second].filter(Boolean).slice(0, MAX_STATS).map((s) => ({ id: s.id, label: s.label, record: s.record, units: s.units, sub: s.sub || null }));
  const hits = deck.rows
    .filter((r) => r.won && r.margin > 0)
    .slice(0, MAX_HITS)
    .map((r) => ({
      gameId: r.gameId, market: r.market, side: r.side, tier: r.tier, pick: r.pick, reason: r.reason,
      away: teamOut(r.away), home: teamOut(r.home), awayScore: r.awayScore, homeScore: r.homeScore,
    }));
  return {
    sport,
    label: sport === 'ncaam' ? 'College basketball' : cfg.label,
    short: sport === 'ncaam' ? 'NCAAM' : cfg.label,
    path: cfg.path,
    days,
    from,
    to: endDate,
    range: rangeText(from, endDate),
    stats,
    hits,
  };
}

/** Cards for every sport that has a winning market, in a fixed order. */
export function buildTrackRecord({ endDate, picksBySport, teamsBySport = {} }) {
  const sports = [];
  for (const sport of SPORT_KEYS) {
    const win = pickWindow(sport, endDate, picksBySport[sport] || [], teamsBySport[sport]);
    if (win) sports.push(cardFrom(sport, endDate, win));
  }
  return { endDate, sports, generatedAt: new Date().toISOString() };
}

/** Load, pick each sport's window, then fetch team names and logos for the hits only. */
export async function loadTrackRecord(db, { now = new Date(), fetcher = fetch } = {}) {
  const endDate = lastSlate(now);
  const picksBySport = {};
  await Promise.all(SPORT_KEYS.map(async (s) => {
    try { picksBySport[s] = await loadWindowPicks(db, s, endDate); } catch { picksBySport[s] = []; }
  }));
  const teamsBySport = {};
  await Promise.all(SPORT_KEYS.map(async (s) => {
    const win = pickWindow(s, endDate, picksBySport[s]);
    if (!win) return;
    const ids = win.deck.rows.filter((r) => r.won && r.margin > 0).slice(0, MAX_HITS).map((r) => r.gameId);
    teamsBySport[s] = ids.length ? await loadTeams(s, ids, fetcher).catch(() => new Map()) : new Map();
  }));
  return buildTrackRecord({ endDate, picksBySport, teamsBySport });
}
