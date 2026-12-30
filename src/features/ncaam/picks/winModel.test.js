import { describe, it, expect } from 'vitest';
import { buildRatings } from './ratings.js';
import { buildNcaamPicks } from './buildNcaamPicks.js';
import { winModelFor, winModelForSide, priorFromPairs, WIN_RATING_PARAMS, WIN_MODEL_VERSION } from './winModel.js';
import { PRIOR_RATINGS } from './priorRatings2026.js';
import { team, book, game, roundRobin } from './fixtures.js';

const NOW = new Date('2026-11-30T20:05:00Z');
const strengths = { a: [8, -6], b: [2, -1], c: [-3, 2], d: [-7, 5] };
const season = roundRobin(strengths);

describe('ratings with last season carried in', () => {
  it('changes nothing when no prior is passed', () => {
    expect(buildRatings(season, WIN_RATING_PARAMS, null).teams).toEqual(buildRatings(season).teams);
  });

  it('starts a team near last season after one game, and lets the games take over', () => {
    const prior = { a: { off: 10, def: -10 }, d: { off: -10, def: 10 } };
    const one = [{ home: 'a', away: 'd', homeScore: 72, awayScore: 72 }];
    const early = buildRatings(one, WIN_RATING_PARAMS, prior);
    expect(early.teams.a.rating).toBeGreaterThan(10);
    expect(buildRatings(one).teams.a.rating).toBeLessThan(3);
    // Same true strengths, a prior that has them backwards: twelve games each outweigh it.
    const many = [...season, ...season];
    const late = buildRatings(many, WIN_RATING_PARAMS, { a: { off: -10, def: 10 }, d: { off: 10, def: -10 } });
    expect(late.teams.a.rating).toBeGreaterThan(late.teams.d.rating);
  });

  it('reads the saved prior file', () => {
    const prior = priorFromPairs(PRIOR_RATINGS);
    expect(Object.keys(prior).length).toBeGreaterThan(300);
    for (const v of Object.values(prior)) { expect(Number.isFinite(v.off)).toBe(true); expect(Number.isFinite(v.def)).toBe(true); }
  });
});

describe('win model', () => {
  const prior = { a: { off: 8, def: -6 }, b: { off: 2, def: -1 } };
  const ratings = buildRatings([...season, ...season], WIN_RATING_PARAMS, prior);

  it('gives the better team the better chance, and more of it at home', () => {
    const home = winModelFor({ home: 'a', away: 'b' }, ratings, prior);
    const neutral = winModelFor({ home: 'a', away: 'b', neutral: true }, ratings, prior);
    const road = winModelFor({ home: 'b', away: 'a' }, ratings, prior);
    expect(home.homeWin).toBeGreaterThan(neutral.homeWin);
    expect(neutral.homeWin).toBeGreaterThan(0.5);
    expect(1 - road.homeWin).toBeLessThan(neutral.homeWin);
    expect(home.version).toBe(WIN_MODEL_VERSION);
  });

  it('waits for five games from a team it has no rating for, and one from a team it has', () => {
    const one = buildRatings([{ home: 'a', away: 'b', homeScore: 80, awayScore: 70 }, { home: 'c', away: 'd', homeScore: 70, awayScore: 60 }], WIN_RATING_PARAMS, prior);
    expect(winModelFor({ home: 'a', away: 'b' }, one, prior)).not.toBeNull();
    expect(winModelFor({ home: 'a', away: 'c' }, one, prior)).toBeNull();
    expect(winModelFor({ home: 'a', away: 'zzz' }, one, prior)).toBeNull();
  });

  it('turns to the side asked for', () => {
    const m = { homeWin: 0.7, margin: 5.4, version: WIN_MODEL_VERSION };
    expect(winModelForSide(m, 'home')).toEqual({ p: 0.7, margin: 5.4, v: WIN_MODEL_VERSION });
    expect(winModelForSide(m, 'away')).toEqual({ p: 0.3, margin: -5.4, v: WIN_MODEL_VERSION, disagrees: true });
    expect(winModelForSide(null, 'home')).toBeNull();
  });

  it('flags the side the model makes the less likely winner', () => {
    const m = { homeWin: 0.7, margin: 5.4, version: WIN_MODEL_VERSION };
    expect(winModelForSide(m, 'away').disagrees).toBe(true);
    expect(winModelForSide(m, 'home').disagrees).toBeUndefined();
  });

  const a = team('a', 'Alpha'); const b = team('b', 'Beta');
  const books = (ml) => ['fanduel', 'draftkings', 'betmgm', 'caesars', 'espnbet', 'betrivers'].map((k) => book(k, ml ? { ml, spread: 6.5 } : {}));
  const plain = buildRatings([...season, ...season]);

  it('is saved on the most likely winner call and on the game', () => {
    const without = buildNcaamPicks({ games: [game(1, a, b, books())], ratings: plain, now: NOW });
    const withModel = buildNcaamPicks({ games: [game(1, a, b, books())], ratings: plain, now: NOW, winRatings: ratings, winPrior: prior });
    const ml = withModel.byGame[0].picks.moneyline;
    expect(ml.betScore.components.winModel.v).toBe(WIN_MODEL_VERSION);
    expect(ml.betScore.components.winModel.p).toBeGreaterThan(0.5);
    expect(ml.betScore.components.winModel.disagrees).toBeUndefined();
    expect(ml.why).not.toMatch(/Maximus disagrees/);
    expect(withModel.byGame[0].winModel.homeWin).toBeGreaterThan(0.5);
    expect(without.byGame[0].picks.moneyline.betScore.components.winModel).toBeUndefined();
  });

  it('projects from the carried ratings, and from the plain ones when they are missing (v2.3.0)', () => {
    const tilted = buildRatings(season, WIN_RATING_PARAMS, { a: { off: 14, def: -12 }, b: { off: -6, def: 6 } });
    const withModel = buildNcaamPicks({ games: [game(1, a, b, books())], ratings: plain, now: NOW, winRatings: tilted, winPrior: prior });
    const without = buildNcaamPicks({ games: [game(1, a, b, books())], ratings: plain, now: NOW });
    expect(withModel.byGame[0].projection.margin).toBe(withModel.byGame[0].winModel.margin);
    expect(withModel.byGame[0].projection.margin).toBeGreaterThan(without.byGame[0].projection.margin);
    expect(withModel.byGame[0].ratings.home.rating).toBe(tilted.teams.a.rating);
    expect(without.byGame[0].ratings.home.rating).toBe(plain.teams.a.rating);
  });

  it('keeps the market\'s team and says so when the model takes the other one', () => {
    // The books make Beta (away) the favorite; the ratings make Alpha the better team.
    const board = buildNcaamPicks({ games: [game(1, a, b, books([210, -260]))], ratings: plain, now: NOW, winRatings: ratings, winPrior: prior });
    const ml = board.byGame[0].picks.moneyline;
    expect(ml.selection.side).toBe('away');
    expect(ml.modelSource).toBe('market');
    expect(ml.betScore.components.winModel.disagrees).toBe(true);
    expect(ml.why).toMatch(/Maximus disagrees: our ratings make Alpha \d+% to win/);
    expect(ml.whyShort).toMatch(/Maximus disagrees/);
    expect(ml.tier).toBe('tracking');
  });

  it('calls the winner from the ratings when no book has the game', () => {
    const board = buildNcaamPicks({ games: [game(1, a, b, [])], ratings: plain, now: NOW, winRatings: ratings, winPrior: prior });
    const ml = board.byGame[0].picks.moneyline;
    expect(ml.selection.side).toBe('home');
    expect(ml.modelSource).toBe('ratings');
    expect(ml.lowSignalReason).toBe('model_winner');
    expect(ml.tier).toBe('tracking');
    expect(ml.market.priceAmerican).toBeNull();
    expect(ml.modelProb).toBe(board.byGame[0].winModel.homeWin);
    expect(ml.betScore.components.winModel.called).toBe(true);
    expect(ml.why).toMatch(/by Maximus ratings/);
    // Without the carried ratings there is still no call.
    const none = buildNcaamPicks({ games: [game(1, a, b, [])], ratings: plain, now: NOW });
    expect(none.byGame[0].picks.moneyline).toBeNull();
  });
});
