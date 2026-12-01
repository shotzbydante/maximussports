/**
 * Each team's record against the spread, next to its actual record. Pure.
 *
 * Context and measurement only: nothing here moves a fair number or a pick.
 * The flags below are graded against the closing spread in the post-game
 * review, like every other input that has no weight yet.
 *
 * What 2011 to 2025 says (teams with five or more games that season, side
 * named by the flag, against the closing spread):
 *
 *   better ATS record by 20+ points   422-468   47.4%   no edge; if anything the other way
 *   team at 30% ATS or worse          276-243   53.2%   1.4 standard errors
 *   record over ATS                    82-54    60.3%   2.4 standard errors, about nine games a season
 *
 * "Record over ATS" backs a winning team the market has kept overpricing
 * (won 65%+, covered 40% or less) and goes against a losing team that has
 * kept covering (won 35% or less, covered 60%+). It was one of fourteen
 * splits tried, so one line that size is about what chance produces, and
 * all of it is 2018 to 2025 (66-37); 2011 to 2017 was 16-17.
 */

export const ATS_PARAMS = Object.freeze({
  minGames: 5,
  betterBy: 0.20,
  coldAts: 0.30,
  winningSu: 0.65, poorAts: 0.40,
  losingSu: 0.35, goodAts: 0.60,
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

function emptyRow(team) {
  return { team, games: 0, su: { w: 0, l: 0, t: 0 }, ats: { w: 0, l: 0, p: 0 }, coverSum: 0, lineSum: 0, results: [] };
}

/**
 * Season-to-date table from finished regular-season games.
 *
 * @param {object} args
 * @param {Array}  args.games  rows from parseGames (spreadHome: -3.5 = home favoured)
 * @param {{season:number, week?:number}} args.asOf  only games before `week` count when it is given
 * @returns {Object<string, object>} by team code
 */
export function buildAtsTable({ games = [], asOf }) {
  const rows = {};
  const add = (team, margin, line) => {
    const r = (rows[team] = rows[team] || emptyRow(team));
    const cover = margin + line;                    // the team's margin against its own line
    r.games += 1;
    if (margin > 0) r.su.w += 1; else if (margin < 0) r.su.l += 1; else r.su.t += 1;
    if (cover > 0) r.ats.w += 1; else if (cover < 0) r.ats.l += 1; else r.ats.p += 1;
    r.coverSum += cover;
    r.lineSum += line;
    r.results.push(cover > 0 ? 'W' : cover < 0 ? 'L' : 'P');
  };
  const list = games
    .filter((g) => g.season === asOf?.season && g.type === 'REG' && isNum(g.homeScore) && isNum(g.awayScore) && isNum(g.spreadHome))
    .filter((g) => !isNum(asOf?.week) || g.week < asOf.week)
    .sort((a, b) => a.week - b.week || String(a.date).localeCompare(String(b.date)));
  for (const g of list) {
    const m = g.homeScore - g.awayScore;
    add(g.home, m, g.spreadHome);
    add(g.away, -m, -g.spreadHome);
  }
  const out = {};
  for (const r of Object.values(rows)) {
    const suPct = (r.su.w + r.su.t / 2) / r.games;
    const atsPct = (r.ats.w + r.ats.p / 2) / r.games;
    out[r.team] = {
      team: r.team,
      games: r.games,
      su: r.su,
      ats: r.ats,
      suPct: r3(suPct),
      atsPct: r3(atsPct),
      /** Covering more (+) or less (-) often than winning. */
      gap: r3(atsPct - suPct),
      /** Average points better (+) or worse (-) than the spread. */
      avgCover: r1(r.coverSum / r.games),
      /** Average line: negative = usually the favourite. */
      avgLine: r1(r.lineSum / r.games),
      last5: r.results.slice(-5).join(''),
    };
  }
  return out;
}

/**
 * The two teams' rows for one game and the flags that apply.
 * A flag names the team it expects to cover.
 *
 * @param {object} args
 * @param {object} args.home   the home team's table row (or null)
 * @param {object} args.away   the away team's table row (or null)
 * @param {string} args.homeTeam  code to report for the home team
 * @param {string} args.awayTeam  code to report for the away team
 */
export function atsMatchup({ home, away, homeTeam, awayTeam }, params = ATS_PARAMS) {
  const p = { ...ATS_PARAMS, ...params };
  const out = { home: home || null, away: away || null, flags: [] };
  if (!home || !away || home.games < p.minGames || away.games < p.minGames) return out;
  const sides = [
    { row: home, team: homeTeam, other: awayTeam },
    { row: away, team: awayTeam, other: homeTeam },
  ];

  const diff = home.atsPct - away.atsPct;
  if (Math.abs(diff) >= p.betterBy) out.flags.push({ key: 'better', team: diff > 0 ? homeTeam : awayTeam });

  for (const s of sides) if (s.row.atsPct <= p.coldAts) out.flags.push({ key: 'cold', team: s.team });

  // Trust the record over the ATS record. Both teams can point the same way; one flag a game.
  const backs = new Set();
  for (const s of sides) {
    if (s.row.suPct >= p.winningSu && s.row.atsPct <= p.poorAts) backs.add(s.team);
    if (s.row.suPct <= p.losingSu && s.row.atsPct >= p.goodAts) backs.add(s.other);
  }
  if (backs.size === 1) out.flags.push({ key: 'recordOverAts', team: [...backs][0] });
  return out;
}

/** "8-2-1" */
export function fmtAts(rec) {
  if (!rec) return '';
  const third = rec.p ?? rec.t ?? 0;
  return `${rec.w}-${rec.l}${third ? `-${third}` : ''}`;
}
