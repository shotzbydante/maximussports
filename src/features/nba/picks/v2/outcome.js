/**
 * Outcome probabilities for the NBA. Pure.
 *
 * The question here is "how likely is this pick to win?", not "does one
 * input disagree with the price". Every number below comes from
 * `node scripts/nba/backtest.mjs`, which replays 23,611 games with closing
 * lines (2007-08 to Jan 2026), using only games already played, through the
 * same inputs the live engine has. Rerun it after changing an input and
 * paste its output here.
 *
 * What it says, plainly:
 *
 *   - The closing spread and total are right about half the time either
 *     way. The season ratings (shrunk scoring margin, seasonRatings.js)
 *     never beat the spread at any gap size (the 0-2 point bucket is
 *     5,112-5,270). The recent-scoring fair total the engine used for its
 *     top plays never beat the total either; since 2023 its biggest gaps
 *     went 413-492. Neither is a reason to recommend a bet, so both only
 *     rank leans at a coin flip.
 *   - Live is a different story for totals. Our recommended NBA totals
 *     (tiers 1 and 2 of the v2.7 conviction layer) went 34-17 graded live
 *     this season, and the record falls tier by tier (tier 3 13-17,
 *     tracked 4-14). v3.1.0 recommends those again and shrinks the live
 *     record toward 50% like everything else here.
 *   - One spot has held up in every era: the road team when the home team
 *     played the night before and the road team did not. 991-869 (53.3%)
 *     against the closing spread; 537-490 to 2019 and 454-379 since.
 *
 * Every record is shrunk toward 50% by SHRINK_GAMES imaginary coin flips,
 * so a small sample cannot claim a big number.
 */

export const SHRINK_GAMES = 100;

export const CALIBRATION = Object.freeze({
  asOf: '2026-12-09',
  games: 23611,
  seasons: '2007-08 to 2025-26',
  /** Road team against the spread when the home team played yesterday and the road team did not. */
  restSpot: Object.freeze({ won: 991, lost: 869 }),
  /**
   * v3.1.0: our own recommended NBA totals, graded live this season
   * (Nov 22 to Dec 7, 2026, one pick per game, pushes left out). The tiers
   * come from the v2.7 conviction layer. Tier 3 totals went 13-17 and stay leans.
   */
  liveTotals: Object.freeze({
    tier1: Object.freeze({ won: 15, lost: 5 }),
    tier2: Object.freeze({ won: 19, lost: 12 }),
    asOf: '2026-12-12',
  }),
});

/** Win chance a recommended pick needs, by tier. The same bars as the NFL (nfl-picks-v3.0.0). */
export const PROB_BARS = Object.freeze({ tier1: 0.555, tier2: 0.535, tier3: 0.525 });

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A record as a probability, shrunk toward 50%, never below it. */
export function shrunkProbability({ won, lost }, k = SHRINK_GAMES) {
  const n = won + lost;
  if (!n) return 0.5;
  return r3(Math.max(0.5, 0.5 + (won / n - 0.5) * (n / (n + k))));
}

export function tierForProb(p, bars = PROB_BARS) {
  if (!isNum(p)) return null;
  if (p >= bars.tier1) return 'tier1';
  if (p >= bars.tier2) return 'tier2';
  if (p >= bars.tier3) return 'tier3';
  return null;
}

/**
 * Did each team play the day before this game (ET calendar days)?
 * @param {{ startTime:string, teams:{home:{slug},away:{slug}} }} game
 * @param {Array<{ startTime:string, teams:{home:{slug},away:{slug}} }>} pastGames  recent games, any status
 */
export function restFor(game, pastGames = []) {
  const day = etDate(game?.startTime);
  if (!day) return null;
  const prev = etDate(new Date(Date.parse(`${day}T12:00:00Z`) - 864e5).toISOString());
  const played = (slug) => !!slug && pastGames.some((g) => g && etDate(g.startTime) === prev
    && (g.teams?.home?.slug === slug || g.teams?.away?.slug === slug));
  return { homePlayedYesterday: played(game.teams?.home?.slug), awayPlayedYesterday: played(game.teams?.away?.slug) };
}

function etDate(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}

/**
 * The spread side the data favours, and how often it has won.
 * @param {{ homePlayedYesterday?:boolean, awayPlayedYesterday?:boolean }|null} rest
 * @returns {{ side:'away', prob:number, record:{won,lost}, driver:'rest', strong:true }|null}
 */
export function spreadOutcome(rest, cal = CALIBRATION) {
  if (rest?.homePlayedYesterday === true && rest?.awayPlayedYesterday === false) {
    return { side: 'away', prob: shrunkProbability(cal.restSpot), record: { ...cal.restSpot }, driver: 'rest', strong: true };
  }
  return null;
}

/** Straight-up winner: the side the market (vig removed) makes likelier to win. */
export function winnerOutcome(noVigHome) {
  if (!isNum(noVigHome)) return null;
  return noVigHome >= 0.5 ? { side: 'home', prob: r3(noVigHome) } : { side: 'away', prob: r3(1 - noVigHome) };
}

/** Conviction for a recommended pick from its win chance: 52.5% is 65, 55.5% is 83, capped at 89. */
export function convictionFromProb(p) {
  return Math.min(0.89, Math.max(0, 0.5 + 6 * ((isNum(p) ? p : 0.5) - 0.5)));
}

/** Conviction for a lean or a tracked call: 25 to 49, rising with any win chance above 50%. */
export function leanScore(prob = 0.5, base = 0.3) {
  return Math.min(0.49, base + 2 * Math.max(0, (isNum(prob) ? prob : 0.5) - 0.5));
}

/** "991-869 (53.3%)" */
export function recordText({ won, lost }) {
  const n = won + lost;
  return `${won}-${lost}${n ? ` (${((100 * won) / n).toFixed(1)}%)` : ''}`;
}
