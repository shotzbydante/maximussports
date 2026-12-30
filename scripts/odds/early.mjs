/** Read scripts/odds/early-lines.mjs output, and grade a projection's side at an early number. */
import fs from 'node:fs';

/** @returns {Map<string, { spreadHome:number|null, total:number|null }>} keyed `${date_et}|${home}|${away}` (team names as The Odds API spells them) */
export function readEarly(file) {
  const [head, ...rows] = fs.readFileSync(file, 'utf8').trim().split('\n');
  const cols = head.split(',');
  const out = new Map();
  for (const row of rows) {
    const c = row.split(',');
    const o = Object.fromEntries(cols.map((k, i) => [k, c[i]]));
    const n = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    out.set(`${o.date_et}|${o.home}|${o.away}`, { spreadHome: n(o.spread_home), total: n(o.total), sharpSpreadHome: n(o.sharp_spread_home), sharpTotal: n(o.sharp_total) });
  }
  return out;
}

/** A game's early line, allowing the date to be a day off (late tips, London games). */
export function findEarly(map, ymd, home, away) {
  const t = Date.parse(`${ymd}T12:00:00Z`);
  for (const d of [0, 1, -1]) {
    const hit = map.get(`${new Date(t + d * 864e5).toISOString().slice(0, 10)}|${home}|${away}`);
    if (hit) return hit;
  }
  return null;
}

/**
 * Won-lost of the side a projection takes at an early number.
 * @param {Array<{ proj:number, early:number, close:number|null, actual:number }>} rows   all in the same units (home margin, or total)
 * @param {number} min   smallest gap, in points, that makes a call
 */
export function earlyRecord(rows, min, shade = 0) {
  const tally = () => ({ won: 0, lost: 0 });
  const out = { early: tally(), shaded: tally(), close: tally(), movedFor: 0, movedAgainst: 0, n: 0 };
  const add = (b, v) => { if (v > 0) b.won += 1; else if (v < 0) b.lost += 1; };
  for (const r of rows) {
    const gap = r.proj - r.early;
    if (!(Math.abs(gap) >= min)) continue;
    const s = Math.sign(gap);
    out.n += 1;
    add(out.early, (r.actual - r.early) * s);
    add(out.shaded, (r.actual - r.early) * s - shade);
    if (Number.isFinite(r.close)) {
      add(out.close, (r.actual - r.close) * s);
      const mv = (r.close - r.early) * s;
      if (mv > 0) out.movedFor += 1; else if (mv < 0) out.movedAgainst += 1;
    }
  }
  return out;
}

export const recText = ({ won, lost }) => `${won}-${lost}${won + lost ? ` (${((100 * won) / (won + lost)).toFixed(1)}%)` : ''}`;
