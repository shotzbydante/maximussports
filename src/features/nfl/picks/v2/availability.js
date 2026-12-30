/**
 * Who is missing, weighted by how much he plays. Pure.
 *
 * The ratings know the quarterback and nothing else about who is on the
 * field. The Dec 30, 2026 audit added the injury report: every player
 * listed Out or Doubtful, other than a quarterback, counted by the share of
 * his side's snaps he had been playing (the average of his last four games,
 * within the last five weeks). A team's total is its "starters out".
 *
 * On 3,500 games since 2013 each starter-equivalent out was worth 0.57
 * points of margin beyond the ratings. It makes the projection a little
 * more accurate. It does not beat the closing line (the market has the
 * injury report too), so it changes the number behind a lean, not what is
 * recommended.
 *
 * Injured reserve is left out on purpose: those absences are weeks old and
 * already in the results the ratings are built from.
 */

export const AVAILABILITY = Object.freeze({
  /** Points of margin per starter-equivalent out. */
  pointsPerStarter: 0.57,
  /** Games averaged for a player's snap share. */
  window: 4,
  /** A share older than this many weeks is not used. */
  maxWeeksOld: 5,
  /** Cap on the adjustment either way, in points. */
  cap: 3,
  statuses: Object.freeze(['out', 'doubtful']),
});

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r2 = (v) => Math.round(v * 100) / 100;
export const snapName = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

/**
 * Each player's recent snap share, by team.
 * @param {Array<{ team:string, week:number, player:string, position:string, offPct:number, defPct:number }>} rows  one season of snap counts
 * @param {{ week:number }} asOf   shares use games before this week
 * @returns {Record<string, Record<string, { share:number, name:string, position:string, week:number }>>}
 */
export function buildSnapShares(rows = [], { week }, cfg = AVAILABILITY) {
  const by = new Map();
  for (const r of rows) {
    if (!isNum(r.week) || r.week >= week) continue;
    const k = `${r.team}|${snapName(r.player)}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  }
  const out = {};
  for (const list of by.values()) {
    list.sort((a, b) => a.week - b.week);
    const last = list[list.length - 1];
    if (week - last.week > cfg.maxWeeksOld) continue;
    const recent = list.slice(-cfg.window);
    const share = recent.reduce((s, r) => s + Math.max(r.offPct || 0, r.defPct || 0), 0) / recent.length;
    if (!(share > 0)) continue;
    (out[last.team] ||= {})[snapName(last.player)] = { share: r2(share), name: last.player, position: last.position, week: last.week };
  }
  return out;
}

/**
 * A team's starters out.
 * @param {Array<{ name:string, position?:string, status:string }>} sidelined  the injury report's players
 * @param {Record<string, { share:number }>} shares  buildSnapShares()[team]
 * @returns {{ out:number, players:Array<{ name:string, share:number, status:string }> }}
 */
export function startersOut(sidelined = [], shares = {}, cfg = AVAILABILITY) {
  const players = [];
  for (const p of sidelined) {
    if (!cfg.statuses.includes(p?.status) || String(p.position || '').toUpperCase() === 'QB') continue;
    const s = shares?.[snapName(p.name)];
    if (!s || s.position === 'QB') continue;
    players.push({ name: p.name, share: s.share, status: p.status });
  }
  players.sort((a, b) => b.share - a.share);
  return { out: r2(players.reduce((s, p) => s + p.share, 0)), players: players.slice(0, 5) };
}

/** Points of margin (home minus away) from the two teams' starters out. */
export function availabilityEdge(home, away, cfg = AVAILABILITY) {
  if (!isNum(home?.out) || !isNum(away?.out)) return 0;
  return r2(Math.max(-cfg.cap, Math.min(cfg.cap, cfg.pointsPerStarter * (away.out - home.out))));
}
