/**
 * Maximus win model for men's college basketball. Pure.
 *
 * "Who wins this game?" answered from our own ratings, for every game, so it can be graded
 * against the market's answer and, in March, used for games that have no line yet (the later
 * rounds of a bracket).
 *
 * It is the same ratings as ratings.js with one change: a team starts the season from 90% of
 * where it finished the last one, not from average. Replayed on every final from 2017-18 to
 * Dec 28, 2026 (`node scripts/ncaam/winModelBacktest.mjs`):
 *
 *   41,703 games the old ratings could project: winners 70.9% -> 71.5%, Brier 0.1877 -> 0.1848
 *   535 NCAA tournament games:                  winners 69.5% -> 71.4%, Brier 0.1898 -> 0.1856
 *   7,702 early-season games the old ratings skipped (a team short of five games): 74.9%
 *   Closing-spread favorite on the 26,468 with a line: 71.6%, Brier 0.1823 (ours 71.1%, 0.1853)
 *
 * Where it is used (ncaam-picks-v2.3.0):
 *   - Every projection and lean is built from these ratings (winProjection).
 *   - Where books have the game, the "most likely winner" stays the market's team: the market
 *     is still the better caller. The model's chance is saved beside it
 *     (bet_score_components.winModel) and a call the model disagrees with is flagged.
 *   - Where no book has a price on the winner, the call is the model's own.
 */
import { projectGame, RATING_PARAMS } from './ratings.js';
import { homeWinProb } from './distribution.js';

export const WIN_MODEL_VERSION = 'ncaam-win-v1.0.0';

/** Passed to buildRatings with last season's ratings as the prior. */
export const WIN_RATING_PARAMS = Object.freeze({ ...RATING_PARAMS, priorCarry: 0.9 });

/**
 * Spread of final margins around the model's margin, fitted on 2017-18 to 2021-22.
 * Tighter than the market's 11.0 because these ratings run flat (big favorites are underrated).
 */
export const WIN_SD = 10.25;

/**
 * "Maximus disagrees": home-floor games with a listed spread where the model made the other team
 * the likelier winner (1,917 of 26,827, 2018-19 to Dec 28, 2026). The market's team still won
 * 55.1%, against the 58.6% its spread implied, so the flag is worth grading, not following.
 */
export const DISAGREE_RECORD = Object.freeze({ won: 1057, lost: 860 });

/**
 * Points the ratings total runs above the closing total (55,020 games, 2011-12 to Dec 2026, by
 * scripts/ncaam/boxBacktest.mjs; between 0.5 and 2.4 in every season). Taken off since
 * ncaam-picks-v2.4.0: without it 65% of total leans were overs. With it the side is still a coin
 * flip against the close (27,068-26,745), so a total lean stays a lean.
 */
export const TOTAL_BIAS = 1.4;

/** Games a team with no rating from last season needs before the model calls its games. */
export const MIN_GAMES_NO_PRIOR = 5;

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** [offense, defense] pairs by team (priorRatings2026.js) as the prior buildRatings takes. */
export function priorFromPairs(pairs) {
  const out = {};
  for (const [team, v] of Object.entries(pairs || {})) {
    if (Array.isArray(v) && isNum(v[0]) && isNum(v[1])) out[team] = { off: v[0], def: v[1] };
  }
  return out;
}

/**
 * The carried ratings' projection for one game (the shape projectGame returns), or null when
 * either team cannot be rated yet: a team new to the ratings needs MIN_GAMES_NO_PRIOR games.
 */
export function winProjection({ home, away, neutral = false }, winRatings, prior = null) {
  const h = winRatings?.teams?.[home];
  const a = winRatings?.teams?.[away];
  if (!h || !a) return null;
  const ready = (key, t) => t.games >= MIN_GAMES_NO_PRIOR || (t.games >= 1 && !!prior?.[key]);
  if (!ready(home, h) || !ready(away, a)) return null;
  const p = projectGame({ home, away, neutral }, winRatings, { minGamesToProject: 1 });
  if (!p || !isNum(p.margin)) return null;
  return {
    ...p, total: r1(p.total - TOTAL_BIAS),
    homePoints: r1(p.homePoints - TOTAL_BIAS / 2), awayPoints: r1(p.awayPoints - TOTAL_BIAS / 2),
  };
}

/**
 * The model's call for one game. Null when either team cannot be rated yet.
 * @param {{home:string, away:string, neutral?:boolean}} game  team keys as in the ratings
 * @param {object} winRatings  buildRatings(results, WIN_RATING_PARAMS, prior)
 * @param {object|null} prior  the prior those ratings were built with
 * @returns {{ homeWin:number, margin:number, games:number, version:string }|null}
 */
export function winModelFor(game, winRatings, prior = null) {
  const p = winProjection(game, winRatings, prior);
  if (!p) return null;
  return {
    homeWin: r3(Math.min(0.995, Math.max(0.005, homeWinProb(p.margin, WIN_SD)))),
    margin: r1(p.margin),
    games: p.sample,
    version: WIN_MODEL_VERSION,
  };
}

/** The model's call from one side's point of view, as saved on a moneyline row. */
export function winModelForSide(model, side) {
  if (!model || !isNum(model.homeWin)) return null;
  const home = side === 'home';
  const p = r3(home ? model.homeWin : 1 - model.homeWin);
  // `disagrees`: the model makes the other team the likelier winner. Graded as a shadow test.
  return { p, margin: r1(home ? model.margin : -model.margin), v: model.version, ...(p < 0.5 ? { disagrees: true } : {}) };
}
