/** Formatting helpers shared by the NCAAM home, games, matchup and picks pages. */

export { fmtLine, fmtOdds, timeAgo, stampShort } from '../nfl/home/format.js';

/** Tip-off in the viewer's own time zone: "7:00 PM" today, "Tue 7:00 PM" on another day. */
export function tipShort(iso, now = new Date()) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const sameDay = d.toDateString() === now.toDateString();
    return d.toLocaleString('en-US', sameDay ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'short', hour: 'numeric', minute: '2-digit' }).replace(',', '');
  } catch { return ''; }
}

/** "Mon 7:00 PM PST": for a line that cites a time. */
export function tipLong(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).replace(',', '');
  } catch { return ''; }
}

/** "2nd 4:12", "Half", "Final", "Final, overtime": the game's status in words. */
export function statusText(game) {
  const gs = game?.gameState || {};
  if (gs.isFinal) return gs.isOvertime ? (gs.overtimeCount > 1 ? `Final, ${gs.overtimeCount} overtimes` : 'Final, overtime') : 'Final';
  if (gs.isLive) {
    const label = String(gs.periodLabel || '');
    if (/half/i.test(label) && !/\d:\d\d/.test(label)) return 'Half';
    const clock = /(\d{1,2}:\d{2})/.exec(gs.clock || label)?.[1];
    if (!clock || /[AP]M/i.test(label)) return 'Live';
    const period = gs.period === 1 ? '1st' : gs.period === 2 ? '2nd' : gs.period > 2 ? (gs.period === 3 ? 'OT' : `${gs.period - 2}OT`) : '';
    return `${period} ${clock}`.trim();
  }
  return '';
}

/** "No. 13 Duke" for a ranked team, "Rider" otherwise. */
export const rankedName = (t) => (t?.rank ? `No. ${t.rank} ${t.name}` : t?.name || '');

const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Split text into plain strings and team mentions, so a logo can sit next
 * to every team name. College has 360 teams, so the names to look for are
 * the teams on screen, passed in, not a fixed list.
 *
 * Matching is case-sensitive and whole-word, longest name first, which is
 * enough in sports copy: "Rice" is a team, "rice" is not. The character
 * before a name is matched as a group, not with a lookbehind: Safari before
 * 16.4 cannot compile one.
 *
 * @param {string} text
 * @param {Array<{name:string, logo?:string, abbrev?:string}>} teams
 * @returns {Array<{text:string, team?:object}>}
 */
export function splitTeamMentions(text, teams = []) {
  if (!text) return [];
  const byName = new Map();
  for (const t of teams) {
    if (t?.name && t.name.length >= 3 && !byName.has(t.name)) byName.set(t.name, t);
    if (t?.fullName && !byName.has(t.fullName)) byName.set(t.fullName, t);
  }
  if (byName.size === 0) return [{ text }];
  const re = new RegExp(`(^|[^A-Za-z0-9])(${[...byName.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})(?![A-Za-z0-9])`, 'g');
  const out = [];
  let last = 0;
  for (const m of String(text).matchAll(re)) {
    const start = m.index + m[1].length;
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: m[2], team: byName.get(m[2]) });
    last = start + m[2].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** The two teams of a game or a pick, for splitTeamMentions. */
export function teamsOf(...sources) {
  const out = [];
  for (const s of sources) {
    if (!s) continue;
    const pair = s.teams ? [s.teams.away, s.teams.home] : s.matchup ? [s.matchup.awayTeam, s.matchup.homeTeam] : [s.awayTeam, s.homeTeam];
    for (const t of pair) if (t?.name) out.push(t);
  }
  return out;
}
