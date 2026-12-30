/**
 * A second opinion on an NBA total: season-long scoring and defence, adjusted
 * for the opponent. Pure.
 *
 * The engine's own total comes from the last week of combined scores, which
 * mixes pace, shooting luck, opponent strength and who happened to play. This
 * is the slower, steadier number: how many points each team scores and allows
 * per game this season against the league average, shrunk toward the average
 * early in the season.
 *
 *   total = 2 x league average
 *         + home offence + away defence      (what the home team should score)
 *         + away offence + home defence      (what the road team should score)
 *
 * It is not a possession model: the history file the backtest runs on has
 * final scores and closing lines, not possessions, so pace and efficiency
 * cannot be separated and tested there. Scoring per game carries both.
 *
 * (Dec 30, 2026: that history file holds OPENING lines through 2022-23, so the
 * records below are against openers. See scripts/nba/replay.mjs for true closes.)
 *
 * What scripts/nba/backtest.mjs says about it (23,611 games, 2007-08 to
 * Jan 2026, against the closing total), run Dec 27, 2026:
 *
 *   gap 0-3    5298-5548 (48.8%)      gap 6-10   1646-1550 (51.5%)
 *   gap 3-6    3318-3345 (49.8%)      gap 10+     482-430  (52.9%), 214-197 since 2023
 *
 * That does not beat the closing line by enough to bet on, and neither does
 * agreeing with the engine's own total (4-6 points on both: 918-839 all
 * time, 218-227 since 2023). So it does not recommend a pick. It is saved
 * with every total (picks/measure.js `alt`) and the calibration job reports
 * how picks did when the two numbers agreed and when they did not.
 */

export const SEASON_TOTAL = Object.freeze({
  /** Games of league-average play mixed into each team's numbers. */
  shrinkGames: 10,
  /** Games a team needs before it is projected at all. */
  minGames: 5,
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r1 = (v) => Math.round(v * 10) / 10;

/**
 * @param {object} a
 * @param {{ pf:number, pa:number, games:number }} a.home  points for and against per game, games played
 * @param {{ pf:number, pa:number, games:number }} a.away
 * @param {number} a.league  league average points per team per game
 * @returns {number|null}
 */
export function projectSeasonTotal({ home, away, league }, params = SEASON_TOTAL) {
  if (!isNum(league)) return null;
  for (const t of [home, away]) {
    if (!t || !isNum(t.pf) || !isNum(t.pa) || !isNum(t.games) || t.games < params.minGames) return null;
  }
  const k = (t) => t.games / (t.games + params.shrinkGames);
  const off = (t) => (t.pf - league) * k(t);
  const def = (t) => (t.pa - league) * k(t);
  return r1(2 * league + off(home) + def(away) + off(away) + def(home));
}

/** League average points per team per game from a ratings table. */
export function leagueAverage(teams = {}) {
  let pts = 0, games = 0;
  for (const t of Object.values(teams)) {
    if (!t || !isNum(t.pf) || !isNum(t.games) || t.games <= 0) continue;
    pts += t.pf * t.games;
    games += t.games;
  }
  return games > 0 ? pts / games : null;
}
