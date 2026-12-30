/**
 * Outcome probabilities for the NBA. Pure.
 *
 * The question here is "how likely is this pick to win?", not "does one
 * input disagree with the price". The numbers below come from
 * `node scripts/nba/replay.mjs`, which replays every game since 2009-10
 * using only games already played and grades against TRUE closing lines
 * (scripts/nba/data/lines.csv.gz; 16,583 games with a closing spread,
 * 2011-12 to Dec 2026). Rerun it after changing an input and paste its
 * output here.
 *
 * Until Dec 30, 2026 these records came from scripts/nba/backtest.mjs. Its
 * history file turned out to hold OPENING lines through 2022-23, so what
 * was written here as "against the close" was against the opener. Against
 * the real close:
 *
 *   - Nothing we project beats the closing spread or total. The model
 *     (v2/model.js) misses the margin by 10.19 points a game against the
 *     market's 9.90; its sides are 50 to 51% at every gap size and its
 *     totals 49 to 50%. Both only rank leans at a coin flip.
 *   - The rest spot, the road team when the home team played the night
 *     before and the road team did not, is 805-764 (51.3%), by era 52.5%,
 *     48.5%, 50.6%, 53.1%. That is under the 52.4% a bet needs, so it is a
 *     lean again (it was a recommended pick from v3.0.0 to v3.3.0 on the
 *     strength of 991-869 against openers).
 *   - Live is a different story for totals. Our recommended NBA totals
 *     (tiers 1 and 2 of the v2.7 conviction layer) are 79-59-1 graded live
 *     through Dec 28, 2026, and they beat the closing number 63% of the
 *     time. They stay picks, on the calibration job's live record, shrunk
 *     toward 50% and benched if the record or the closing line turns.
 *
 * Every record is shrunk toward 50% by SHRINK_GAMES imaginary coin flips,
 * so a small sample cannot claim a big number.
 */

export const SHRINK_GAMES = 100;

export const CALIBRATION = Object.freeze({
  asOf: '2026-12-30',
  games: 16583,
  seasons: '2011-12 to Dec 2026',
  /** Road team against the CLOSING spread when the home team played yesterday and the road team did not. */
  restSpot: Object.freeze({ won: 805, lost: 764 }),
  /**
   * v3.5.0: two or more of {fade the more short-handed team, opponent
   * three-point luck, rested road team} on one side and none against,
   * against the CLOSING spread since 2012 (scripts/nba/replay.mjs).
   * By era 57.3%, 53.6%, 53.0%, 55.1%; about 115 games a season.
   */
  agree: Object.freeze({ won: 539, lost: 446 }),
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
 * @returns {{ side:'away', prob:number, record:{won,lost}, driver:'rest', strong:boolean }|null}
 */
export function spreadOutcome(rest, cal = CALIBRATION) {
  if (rest?.homePlayedYesterday === true && rest?.awayPlayedYesterday === false) {
    return { side: 'away', prob: shrunkProbability(cal.restSpot), record: { ...cal.restSpot }, driver: 'rest', strong: tierForProb(shrunkProbability(cal.restSpot)) != null };
  }
  return null;
}

/** Straight-up winner: the side the market (vig removed) makes likelier to win. */
/** v3.5.0: the side two or more spread signals agree on, or null. */
export function agreeOutcome(side, cal = CALIBRATION) {
  if (side !== 'home' && side !== 'away') return null;
  const prob = shrunkProbability(cal.agree);
  return { side, prob, record: { ...cal.agree }, driver: 'agree', strong: tierForProb(prob) != null };
}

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
