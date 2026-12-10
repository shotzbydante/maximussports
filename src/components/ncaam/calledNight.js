/* Helpers for NcaamCalledNight: the ?called= link and how a graded night reads. */

/** `2026-12-09` → '2026-12-09', or null. */
export function parseNight(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!m) return null;
  const d = new Date(`${m[0]}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== m[0] ? null : m[0];
}

const RECOMMENDED = new Set(['tier1', 'tier2']);
const decided = (p) => p.status === 'won' || p.status === 'lost' || p.status === 'push';

/** Points past the number a pick finished by (negative when it missed), or null without a final. */
export function margin(p) {
  const a = Number(p.awayScore);
  const h = Number(p.homeScore);
  const line = Number(p.line);
  if (p.awayScore == null || p.homeScore == null || !Number.isFinite(line)) return null;
  if (p.market === 'total') return p.side === 'over' ? a + h - line : line - (a + h);
  if (p.market === 'runline') return (p.side === 'home' ? h - a : a - h) + line;
  return null;
}

function tally(picks) {
  const t = { won: 0, lost: 0, push: 0, units: 0 };
  for (const p of picks) {
    if (!decided(p)) continue;
    t[p.status] += 1;
    t.units += Number(p.units) || 0;
  }
  t.units = Math.round(t.units * 10) / 10;
  return t;
}

export const recordText = (t) => `${t.won}-${t.lost}${t.push ? `-${t.push}` : ''}`;
export const unitsText = (u) => `${u > 0 ? '+' : ''}${u.toFixed(1)} units`;

/**
 * One night of recommended picks (Top Plays = tier1, plus tier2), as the
 * Called It post counts them. Null when nothing from that night is graded.
 */
export function summarizeNight(scorecard, night) {
  const slate = (scorecard?.slates || []).find((s) => s.date === night);
  const picks = (slate?.picks || []).filter((p) => RECOMMENDED.has(p.tier) && p.pickRole !== 'tracking');
  const graded = picks.filter(decided);
  if (graded.length === 0) return null;
  const top = tally(picks.filter((p) => p.tier === 'tier1'));
  const all = tally(picks);
  const hits = graded
    .filter((p) => p.status === 'won')
    .map((p) => ({ ...p, margin: margin(p) }))
    .sort((a, b) => (a.tier === b.tier ? 0 : a.tier === 'tier1' ? -1 : 1) || ((b.margin ?? 0) - (a.margin ?? 0)));
  const best = [...hits].filter((p) => p.margin != null && p.margin > 0).sort((a, b) => b.margin - a.margin)[0] || null;
  // Top Plays lead only when they won the night, as on the post's cover.
  const topLeads = top.won > top.lost && top.units > 0;
  return { night, top, all, graded: graded.length, hits, best, topLeads };
}

/** "covered by 11.5", "under by 4.5", "over by 6.5". */
export function marginText(p) {
  if (p?.margin == null) return '';
  const n = Math.round(p.margin * 10) / 10;
  if (p.market === 'total') return `${p.side} by ${n}`;
  return `covered by ${n}`;
}

export function nightText(night) {
  try {
    return new Date(`${night}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
  } catch { return night; }
}
