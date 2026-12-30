/**
 * Early lines from The Odds API's historical snapshots. Pure.
 *
 * The one edge the Dec 30, 2026 audit found is against the number a game
 * OPENS at, and the free archives that showed it stop in 2021-22. These are
 * the rules for pulling an early number for every game since:
 *
 *   NFL  one snapshot each Tuesday at noon Eastern, September to mid-February
 *   NBA  one snapshot a day at 10 AM Eastern, mid-October to late June
 *        (every other day with `every: 2`)
 *
 * A game's early number is the median across the books in the first
 * snapshot that has it. Used by scripts/odds/early-lines.mjs (a laptop with
 * the key) and api/_lib/oddsBackfill.js (the production job).
 */

export const ODDS_SPORT_KEY = Object.freeze({ nfl: 'americanfootball_nfl', nba: 'basketball_nba' });
/** How far ahead of a snapshot a game can start and still take its number from it. */
export const HORIZON_MS = Object.freeze({ nfl: 7 * 864e5, nba: 1.5 * 864e5 });

/** A wall-clock hour Eastern on a calendar day, as a UTC instant. */
export function eastern(y, m, d, hour) {
  const probe = new Date(Date.UTC(y, m - 1, d, 12));
  const off = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(probe)) - 12;
  return new Date(Date.UTC(y, m - 1, d, hour - off));
}

/** The moments to ask for. Season `y` is the one that starts in the autumn of year y. Past moments only. */
export function snapshotMoments({ sport, from, to, every = 1, now = Date.now() }) {
  const out = [];
  for (let y = from; y <= to; y += 1) {
    const [start, end] = sport === 'nfl' ? [Date.UTC(y, 8, 1), Date.UTC(y + 1, 1, 15)] : [Date.UTC(y, 9, 15), Date.UTC(y + 1, 5, 25)];
    let n = 0;
    for (let t = start; t <= end; t += 864e5) {
      const d = new Date(t);
      if (sport === 'nfl' && d.getUTCDay() !== 2) continue;
      n += 1;
      if (sport === 'nba' && (n - 1) % Math.max(1, every)) continue;
      const at = eastern(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), sport === 'nfl' ? 12 : 10);
      if (at.getTime() < now) out.push(at);
    }
  }
  return out;
}

const median = (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const half = (v) => Math.round(v * 2) / 2;
export const etDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

/** One event's median spread (home line) and total, and Pinnacle's when it is there. */
export function eventLines(ev) {
  const spreads = [], totals = [];
  let sharpSpread = null, sharpTotal = null;
  for (const bm of ev.bookmakers || []) {
    for (const mk of bm.markets || []) {
      if (mk.key === 'spreads') {
        const h = (mk.outcomes || []).find((o) => o.name === ev.home_team);
        if (h && Number.isFinite(h.point)) { spreads.push(h.point); if (bm.key === 'pinnacle') sharpSpread = h.point; }
      } else if (mk.key === 'totals') {
        const o = (mk.outcomes || []).find((x) => x.name === 'Over');
        if (o && Number.isFinite(o.point)) { totals.push(o.point); if (bm.key === 'pinnacle') sharpTotal = o.point; }
      }
    }
  }
  return {
    spreadHome: spreads.length ? half(median(spreads)) : null, total: totals.length ? half(median(totals)) : null,
    books: Math.max(spreads.length, totals.length), sharpSpread, sharpTotal,
  };
}

/**
 * The games in one snapshot that take their early number from it.
 * @param {'nfl'|'nba'} sport
 * @param {{ timestamp?:string, data?:Array }} snap   the API's answer
 * @param {Date} at                                   the moment asked for
 */
export function snapshotGames(sport, snap, at) {
  const taken = Date.parse(snap?.timestamp || at.toISOString());
  const out = [];
  for (const ev of snap?.data || []) {
    const start = Date.parse(ev.commence_time);
    if (!(start > taken) || start - taken > HORIZON_MS[sport]) continue;
    const l = eventLines(ev);
    if (l.spreadHome == null && l.total == null) continue;
    out.push({
      sport, eventId: ev.id, snapshot: new Date(taken).toISOString(), commence: ev.commence_time, dateEt: etDay(ev.commence_time),
      home: ev.home_team, away: ev.away_team, spreadHome: l.spreadHome, total: l.total, books: l.books, sharpSpreadHome: l.sharpSpread, sharpTotal: l.sharpTotal,
    });
  }
  return out;
}

export const EARLY_CSV_HEAD = 'sport,snapshot,commence,date_et,home,away,spread_home,total,books,sharp_spread_home,sharp_total';
export const earlyCsvRow = (g) => [g.sport, g.snapshot, g.commence, g.dateEt, g.home, g.away, g.spreadHome ?? '', g.total ?? '', g.books ?? '', g.sharpSpreadHome ?? '', g.sharpTotal ?? ''].join(',');
