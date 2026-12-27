/**
 * The NBA injury guard. Pure.
 *
 * The engine's total comes from the last week of scores, and the rest spot
 * from an 18-season average. Neither knows who is playing tonight. The
 * market does. So when one of a team's leading players is out or in doubt,
 * a gap between our number and the line is more likely the injury than an
 * edge, and the pick is held as a lean until the model accounts for it.
 *
 * "Leading player" is whoever ESPN's scoreboard lists as a team's leader in
 * points, rebounds, assists or its overall rating: two to four names a team.
 *
 * A player who has been out for more than a week is not counted: the last
 * week of scores was already played without him.
 */

export const INJURY_GUARD = Object.freeze({
  /** Statuses that put tonight in doubt. */
  statuses: Object.freeze(['out', 'doubtful', 'questionable', 'dayToDay']),
  /** An "out" older than this is already in the recent scores. */
  staleOutDays: 7,
});

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();

/** The distinct leaders ESPN lists for one scoreboard competitor. */
export function leadersOf(comp) {
  const seen = new Map();
  for (const cat of Array.isArray(comp?.leaders) ? comp.leaders : []) {
    const top = cat?.leaders?.[0];
    const name = top?.athlete?.displayName;
    if (!name || seen.has(norm(name))) continue;
    seen.set(norm(name), { name, id: top.athlete.id ? String(top.athlete.id) : null, stat: cat.abbreviation || cat.name || null, value: top.displayValue || null });
  }
  return [...seen.values()];
}

/**
 * The leading players in doubt for one team.
 * @param {Array<{name:string}>} leaders   from leadersOf
 * @param {Array<{name:string,status:string,statusLabel?:string,updatedAt?:string}>} injuries  the team's injury list
 * @returns {Array<{ name:string, status:string, statusLabel:string }>}
 */
export function keyPlayersOut(leaders = [], injuries = [], { now = Date.now(), guard = INJURY_GUARD } = {}) {
  if (!leaders.length || !injuries.length) return [];
  const byName = new Map(injuries.map((p) => [norm(p.name), p]));
  const out = [];
  for (const l of leaders) {
    const p = byName.get(norm(l.name));
    if (!p || !guard.statuses.includes(p.status)) continue;
    if (p.status === 'out' && p.updatedAt) {
      const age = (now - Date.parse(p.updatedAt)) / 864e5;
      if (Number.isFinite(age) && age > guard.staleOutDays) continue;
    }
    out.push({ name: l.name, status: p.status, statusLabel: p.statusLabel || p.status });
  }
  return out;
}

/** "Luka Doncic (questionable) and Jalen Brunson (out)" */
export function injuryText(list = []) {
  const parts = list.map((p) => `${p.name} (${String(p.statusLabel || p.status).toLowerCase()})`);
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
