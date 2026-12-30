import { describe, it, expect } from 'vitest';
import { spreadProbs, totalProbs, homeWinProb, fairMarginFromSpread, fairTotalFromLine, expectedValue } from './distribution.js';
import { buildConsensus, priceOffers, bestOffer } from './market.js';
import { buildRatings, projectGame } from './ratings.js';
import { buildNcaamPicks, convictionFromProb, leanScore, tierForEdge, NCAAM_DEFAULT_CONFIG } from './buildNcaamPicks.js';
import { ratingsSideOutcome, calibratedMargin, shrunkProbability, winChance, SIDE_SCALE_PLAIN } from './outcome.js';
import { team, book, game, roundRobin } from './fixtures.js';

const NOW = new Date('2026-11-30T20:05:00Z');
const sum = (p) => p.win + p.push + p.lose;

describe('ncaam distribution', () => {
  it('splits every bet into win, push and lose that add to one', () => {
    for (const line of [-6.5, -7, 0, 3, 12.5]) {
      expect(sum(spreadProbs(5, line, 'home'))).toBeCloseTo(1, 6);
      expect(sum(spreadProbs(5, line, 'away'))).toBeCloseTo(1, 6);
    }
    expect(sum(totalProbs(146, 145, 'over'))).toBeCloseTo(1, 6);
  });

  it('only lets a whole-number line push', () => {
    expect(spreadProbs(7, -6.5, 'home').push).toBe(0);
    expect(spreadProbs(7, -7, 'home').push).toBeGreaterThan(0.02);
    expect(totalProbs(145, 145.5, 'over').push).toBe(0);
  });

  it('is even money when the line is the fair number', () => {
    const p = spreadProbs(6.5, -6.5, 'home');
    expect(p.win).toBeCloseTo(0.5, 6);
    expect(totalProbs(145.5, 145.5, 'under').win).toBeCloseTo(0.5, 6);
    expect(homeWinProb(0)).toBeCloseTo(0.5, 6);
  });

  it('gives the two sides of a bet mirrored chances', () => {
    const h = spreadProbs(4, -6.5, 'home');
    const a = spreadProbs(4, -6.5, 'away');
    expect(h.win).toBeCloseTo(a.lose, 9);
    expect(a.win).toBeGreaterThan(h.win);
  });

  it('recovers the margin and total a balanced price implies', () => {
    expect(fairMarginFromSpread({ line: -6.5, homePrice: -110, awayPrice: -110 })).toBeCloseTo(6.5, 2);
    expect(fairTotalFromLine({ line: 145.5, overPrice: -110, underPrice: -110 })).toBeCloseTo(145.5, 2);
    // Juice on the favorite means the market thinks it is more than the number.
    expect(fairMarginFromSpread({ line: -6.5, homePrice: -125, awayPrice: 105 })).toBeGreaterThan(6.5);
  });

  it('prices a fair bet at -110 as a loser by the vig', () => {
    expect(expectedValue({ win: 0.5, push: 0, lose: 0.5 }, -110)).toBeCloseTo(-0.045, 3);
  });
});

describe('ncaam market', () => {
  const books = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => book(k));

  it('needs five books for a consensus', () => {
    expect(buildConsensus(books.slice(0, 4)).fairMargin).toBeNull();
    const c = buildConsensus(books);
    expect(c.fairMargin).toBeCloseTo(6.5, 1);
    expect(c.spreadHome).toBe(-6.5);
    expect(c.total).toBe(145.5);
    expect(c.fairHomeWin).toBeGreaterThan(0.65);
  });

  it('finds no value when every book agrees', () => {
    const c = buildConsensus(books);
    const offers = priceOffers({ market: 'spread', side: 'away', books, fair: { margin: c.fairMargin }, consensus: c });
    expect(offers[0].ev).toBeLessThan(0);
  });

  it('finds the book that is half a point off the market', () => {
    const slow = [...books, book('slow', { spread: -7.5 })];
    const c = buildConsensus(slow);
    const best = bestOffer(priceOffers({ market: 'spread', side: 'away', books: slow, fair: { margin: c.fairMargin }, consensus: c }));
    expect(best.book).toBe('slow');
    expect(best.line).toBe(7.5);
    expect(best.ev).toBeGreaterThan(0);
  });

  it('never names an offshore book and flags a stale one', () => {
    const list = [...books, book('bovada', { spread: -8 }), book('old', { spread: -7.5, at: '2026-11-30T18:00:00Z' })];
    const c = buildConsensus(list);
    const offers = priceOffers({ market: 'spread', side: 'away', books: list, fair: { margin: c.fairMargin }, consensus: c });
    expect(offers.some((o) => o.book === 'bovada')).toBe(false);
    expect(offers.find((o) => o.book === 'old').flags.stale).toBe(true);
    expect(bestOffer(offers).book).not.toBe('old');
  });

  it('ignores a line far from the market as an alternate', () => {
    const list = [...books, book('alt', { spread: -10.5 })];
    const c = buildConsensus(list);
    const offers = priceOffers({ market: 'spread', side: 'away', books: list, fair: { margin: c.fairMargin }, consensus: c });
    expect(offers.some((o) => o.book === 'alt')).toBe(false);
  });
});

describe('ncaam ratings', () => {
  const truth = { a: [8, -6], b: [4, -2], c: [0, 0], d: [-3, 2], e: [-4, 3], f: [-5, 3] };

  it('recovers the order and rough size of known team strengths', () => {
    const r = buildRatings(roundRobin(truth), { ridge: 0.5 });
    expect(r.teamCount).toBe(6);
    expect(r.teams.a.rank).toBe(1);
    expect(r.teams.f.rank).toBe(6);
    expect(r.teams.a.rating - r.teams.c.rating).toBeGreaterThan(10);
    expect(r.teams.a.offRank).toBe(1);
    expect(r.teams.a.defRank).toBe(1);
  });

  it('pulls a team with few games toward average', () => {
    const light = buildRatings(roundRobin(truth), { ridge: 0.5 });
    const heavy = buildRatings(roundRobin(truth), { ridge: 20 });
    expect(Math.abs(heavy.teams.a.rating)).toBeLessThan(Math.abs(light.teams.a.rating));
  });

  it('caps a blowout', () => {
    const base = roundRobin(truth);
    const wild = [...base, { home: 'a', away: 'f', homeScore: 130, awayScore: 40 }];
    const tame = [...base, { home: 'a', away: 'f', homeScore: 100, awayScore: 72 }];
    expect(buildRatings(wild).teams.a.rating).toBeCloseTo(buildRatings(tame).teams.a.rating, 5);
  });

  it('drops one-off opponents once the season is under way', () => {
    const r = buildRatings([...roundRobin(truth), { home: 'a', away: 'naia', homeScore: 110, awayScore: 50 }]);
    expect(r.teams.naia).toBeUndefined();
  });

  it('projects a game, with home court unless the floor is neutral', () => {
    const r = buildRatings(roundRobin(truth), { ridge: 0.5 });
    const home = projectGame({ home: 'a', away: 'c' }, r);
    const neutral = projectGame({ home: 'a', away: 'c', neutral: true }, r);
    expect(home.margin - neutral.margin).toBeCloseTo(3, 1);
    expect(home.total).toBeCloseTo(neutral.total, 1);
    expect(projectGame({ home: 'a', away: 'zzz' }, r)).toBeNull();
  });

  it('makes no projection from a handful of games', () => {
    const r = buildRatings([{ home: 'a', away: 'b', homeScore: 80, awayScore: 70 }, { home: 'b', away: 'a', homeScore: 70, awayScore: 75 }]);
    expect(projectGame({ home: 'a', away: 'b' }, r)).toBeNull();
  });
});

describe('buildNcaamPicks', () => {
  const duke = team('duke-blue-devils', 'Duke', { rank: 13 });
  const kansas = team('kansas-jayhawks', 'Kansas', { rank: 9 });
  const flat = ['fanduel', 'draftkings', 'betmgm', 'caesars', 'espnbet', 'betrivers'].map((k) => book(k));
  const ratings = buildRatings(roundRobin({
    'duke-blue-devils': [8, -6], 'kansas-jayhawks': [4, -2], c: [0, 0], d: [-3, 2], e: [-4, 3], f: [-5, 3],
  }), { ridge: 0.5 });

  it('recommends nothing when no book beats the market, and still leans', () => {
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, flat)], ratings, now: NOW });
    expect(board.heroPicks).toHaveLength(0);
    expect(board.meta.flags).toContain('no_qualified_edges');
    const spread = board.fullSlatePicks.find((p) => p.market.type === 'runline');
    expect(spread.pickRole).toBe('tracking');
    expect(spread.conviction.score).toBeGreaterThanOrEqual(25);
    expect(spread.conviction.score).toBeLessThanOrEqual(49);
    expect(spread.why).toMatch(/Maximus ratings make Duke/);
    // The moneyline is the most likely winner, tracked and never recommended.
    const ml = board.fullSlatePicks.find((p) => p.market.type === 'moneyline');
    expect(ml.pickRole).toBe('tracking');
    expect(ml.lowSignalReason).toBe('winner_only');
    expect(ml.selection.side).toBe('home');
    expect(ml.why).toMatch(/^Most likely winner: Duke/);
  });

  it('recommends the book that is off the market, with its price and book', () => {
    const books = [...flat, book('slowbook', { spread: -8 })];
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, books)], ratings, now: NOW });
    expect(board.heroPicks).toHaveLength(1);
    const p = board.heroPicks[0];
    expect(p.id).toBe('ncaam-1-runline-away');
    expect(p.selection.label).toBe('Kansas +8');
    expect(p.book.title).toBe('SLOWBOOK');
    expect(p.market.priceAmerican).toBe(-110);
    expect(p.modelProb).toBeGreaterThanOrEqual(NCAAM_DEFAULT_CONFIG.probThresholds.tier3);
    expect(p.displayMetrics.hitProbabilityLabel).toBe('Win chance');
    expect(p.conviction.score).toBeGreaterThanOrEqual(62);
    expect(p.why).toMatch(/SLOWBOOK has Kansas \+8 at -110; the market across seven books is at \+6\.5\. At this number it wins 5\d\.\d% of the time/);
    // The recommended side bet is the only spread call on the game.
    expect(board.fullSlatePicks.filter((x) => x.gameId === '1' && x.market.type === 'runline')).toHaveLength(1);
  });

  it('holds a game that tips off more than a day out', () => {
    const books = [...flat, book('slowbook', { spread: -8 })];
    const later = game(1, duke, kansas, books, { startTime: '2026-12-03T00:00:00Z' });
    const board = buildNcaamPicks({ games: [later], ratings, now: NOW });
    expect(board.heroPicks).toHaveLength(0);
    expect(board.meta.heldByReason.outside_window).toBe(1);
  });

  it('holds a price that is too good to be true', () => {
    const books = [...flat, book('typo', { spread: -8, sp: [-150, 130] })];
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, books)], ratings, now: NOW });
    expect(board.heroPicks).toHaveLength(0);
    expect(board.meta.heldByReason.price_outlier).toBe(1);
  });

  it('never recommends a moneyline, however good the price', () => {
    const books = [...flat, book('generous', { ml: [-260, 260] })];
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, books)], ratings, now: NOW });
    expect(board.heroPicks).toHaveLength(0);
    expect(board.fullSlatePicks.find((p) => p.market.type === 'moneyline').selection.side).toBe('home');
  });

  it('does not buy a better number with a steep price', () => {
    const books = [...flat, book('steep', { spread: -8, sp: [-105, -135] })];
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, books)], ratings, now: NOW });
    expect(board.heroPicks).toHaveLength(0);
    expect(board.meta.heldByReason.juice).toBe(1);
  });

  it('caps one night\'s card, counting picks already locked, and keeps the biggest edges (v2.2.0)', () => {
    const mk = (id, spread) => game(id, team(`a${id}`, `A${id}`), team(`h${id}`, `H${id}`), [...flat, book('slowbook', { spread }), book('near', { spread: spread + 0.5 })]);
    const games = [mk(1, -8), mk(2, -8.5), mk(3, -8)];
    const open = buildNcaamPicks({ games, ratings, now: NOW });
    expect(open.heroPicks).toHaveLength(3);
    expect(open.meta.model.nightCap).toBe(NCAAM_DEFAULT_CONFIG.nightCap);
    const capped = buildNcaamPicks({ games, ratings, now: NOW, config: { nightCap: 2 } });
    expect(capped.heroPicks.map((p) => p.gameId)).toContain('2'); // two points better: the biggest edge stays
    expect(capped.heroPicks).toHaveLength(2);
    expect(capped.meta.heldByReason.card_full).toBe(1);
    const held = capped.fullSlatePicks.find((p) => p.lowSignalReason === 'card_full');
    expect(held).toMatchObject({ pickRole: 'tracking', tier: 'tracking' });
    // One pick already locked for that night leaves one place; a pick that is itself locked takes none.
    const day = '2026-11-30';
    const one = buildNcaamPicks({ games, ratings, now: NOW, config: { nightCap: 2 }, lockedHeroes: { counts: { [day]: 1 }, keys: [] } });
    expect(one.heroPicks).toHaveLength(1);
    const same = buildNcaamPicks({ games, ratings, now: NOW, config: { nightCap: 2 }, lockedHeroes: { counts: { [day]: 2 }, keys: ['1|runline', '3|runline'] } });
    expect(same.heroPicks.map((p) => p.gameId).sort()).toEqual(['1', '3']);
  });

  it('saves the line, the opening line and the book tests with a pick (v2.2.0)', () => {
    const g = game(1, duke, kansas, [...flat, book('slowbook', { spread: -8 })]);
    const board = buildNcaamPicks({ games: [g], ratings, now: NOW, opens: { 1: { spreadHome: -5.5, total: 150 } } });
    const m = board.heroPicks[0].betScore.components.measure;
    expect(m).toMatchObject({ line: -6.5, open: -5.5 });
    // We took the road team; the home team going from -5.5 to -6.5 is a point against it.
    expect(m).toMatchObject({ move: -1, against: true });
    expect(m.sharpBook).toBeUndefined();
  });

  it('ranks recommended picks by win chance, not by price', () => {
    // Game 1: two points better, confirmed by a second book. Game 2: a point and a half better at +100.
    const g1 = game(1, duke, kansas, [...flat, book('slowbook', { spread: -8.5 }), book('near', { spread: -8 })]);
    const g2 = game(2, team('x', 'X'), team('y', 'Y'), [...flat, book('plus', { spread: -8, sp: [-110, 100] })]);
    const board = buildNcaamPicks({ games: [g2, g1], ratings, now: NOW });
    const ids = board.heroPicks.map((p) => p.id);
    expect(ids[0]).toBe('ncaam-1-runline-away');
    for (let i = 1; i < board.heroPicks.length; i += 1) {
      expect(board.heroPicks[i - 1].modelProb).toBeGreaterThanOrEqual(board.heroPicks[i].modelProb);
    }
  });

  it('needs a point and a half on a spread and on a total (v2.2.0)', () => {
    expect(tierForEdge(1, 'runline')).toBeNull();
    expect(tierForEdge(1.5, 'runline')).toBe('tier2');
    expect(tierForEdge(2, 'runline')).toBe('tier1');
    expect(tierForEdge(1, 'total')).toBeNull();
    expect(tierForEdge(1.5, 'total')).toBe('tier2');
    expect(tierForEdge(0.5, 'total')).toBeNull();
    // One point better on the spread: likely enough by the win chance, but not a pick any more.
    const thin = buildNcaamPicks({ games: [game(1, duke, kansas, [...flat, book('slowbook', { spread: -7.5 })])], ratings, now: NOW });
    expect(thin.heroPicks).toHaveLength(0);
    expect(thin.meta.heldByReason.thin_edge).toBe(1);
    // v2.2.0: one point better on the total is held too (those went 32-30; a point and a half or more went 36-27).
    const totGame = game(1, duke, kansas, [...flat, book('slowbook', { total: 146.5 })]);
    const floors = { tier1: 0.555, tier2: 0.545, tier3: 0.525 };
    const tot = buildNcaamPicks({ games: [totGame], ratings, now: NOW, config: { probThresholds: floors } });
    expect(tot.heroPicks).toHaveLength(0);
    expect(tot.meta.heldByReason.thin_edge).toBe(1);
    // The old one-point bar is still one config value away.
    const old = buildNcaamPicks({ games: [totGame], ratings, now: NOW, config: { minEdge: { runline: 1.5, total: 1 }, probThresholds: floors } });
    expect(old.heroPicks.map((p) => [p.id, p.tier])).toEqual([['ncaam-1-total-under', 'tier3']]);
  });

  it('tiers by points better than the market and tags the signal', () => {
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, [...flat, book('slowbook', { spread: -8 })])], ratings, now: NOW });
    const p = board.heroPicks[0];
    expect(p.tier).toBe('tier2');
    expect(p.marketEdge).toBe(1.5);
    expect(p.betScore.components.signal).toBe('ncaam_spread');
    expect(p.betScore.components.edgePoints).toBe(1.5);
    expect(p.rationale.bullets[0]).toMatch(/^1\.5 points better than the market/);
  });

  it('wants a second book near a number two points off the market', () => {
    const alone = buildNcaamPicks({ games: [game(1, duke, kansas, [...flat, book('slowbook', { spread: -8.5 })])], ratings, now: NOW });
    expect(alone.heroPicks).toHaveLength(0);
    expect(alone.meta.heldByReason.unconfirmed_line).toBe(1);
    const backed = buildNcaamPicks({ games: [game(1, duke, kansas, [...flat, book('slowbook', { spread: -8.5 }), book('near', { spread: -8 })])], ratings, now: NOW });
    expect(backed.heroPicks[0].selection.label).toBe('Kansas +8.5');
    expect(backed.heroPicks[0].tier).toBe('tier1');
    expect(backed.heroPicks[0].betScore.components.confirmed).toBe(true);
  });

  it('holds a number more than ten minutes behind the freshest book', () => {
    const old = book('slowbook', { spread: -8, at: '2026-11-30T19:48:00Z' });
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, [...flat, old])], ratings, now: NOW });
    expect(board.heroPicks).toHaveLength(0);
    expect(board.meta.heldByReason.stale_price).toBe(1);
  });

  it('keeps a signal on probation as a graded lean, on every game', () => {
    const small = game(2, team('ncaa-1', 'Rider', { hasPage: false }), team('ncaa-2', 'Iona', { hasPage: false }), [...flat, book('slowbook', { spread: -8 })], { featured: false });
    const board = buildNcaamPicks({ games: [small], ratings, now: NOW, signals: { ncaam_spread: { probation: true } } });
    expect(board.heroPicks).toHaveLength(0);
    expect(board.meta.heldByReason.signal_probation).toBe(1);
    const shadow = board.fullSlatePicks.find((p) => p.market.type === 'runline');
    expect(shadow.pickRole).toBe('tracking');
    expect(shadow.lowSignalReason).toBe('signal_probation');
    expect(shadow.betScore.components.signal).toBe('ncaam_spread');
    expect(shadow.conviction.score).toBeLessThanOrEqual(49);
    // The total signal is not on probation, so totals are still picks.
    const tot = game(3, duke, kansas, [...flat, book('slowbook', { total: 147 })]);
    expect(buildNcaamPicks({ games: [tot], ratings, now: NOW, signals: { ncaam_spread: { probation: true } } }).heroPicks).toHaveLength(1);
  });

  it('writes leans for featured games only, but looks for value everywhere', () => {
    const off = [...flat, book('slowbook', { total: 147 })];
    const small = game(2, team('ncaa-1', 'Rider', { hasPage: false }), team('ncaa-2', 'Iona', { hasPage: false }), off, { featured: false });
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, flat), small], ratings, now: NOW });
    expect(board.heroPicks.map((p) => p.id)).toEqual(['ncaam-2-total-under']);
    expect(board.fullSlatePicks.filter((p) => p.gameId === '2' && p.pickRole !== 'hero')).toHaveLength(0);
    expect(board.byGame.map((g) => g.gameId).sort()).toEqual(['1', '2']);
  });

  it('skips games that are live or final', () => {
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, flat, { status: 'live' })], ratings, now: NOW });
    expect(board.fullSlatePicks).toHaveLength(0);
  });

  it('flags ratings that are far from the line instead of leaning on them', () => {
    const lopsided = flat.map((b) => ({ ...b, spread: { ...b.spread, homeLine: 6.5 } }));
    const board = buildNcaamPicks({ games: [game(1, duke, kansas, lopsided)], ratings, now: NOW });
    const spread = board.fullSlatePicks.find((p) => p.market.type === 'runline');
    expect(spread.lowSignalReason).toBe('data_gap');
    expect(spread.conviction.score).toBe(25);
  });

  it('keeps every lean under every recommended pick', () => {
    expect(Math.round(leanScore(40, 0.6) * 100)).toBe(49);
    expect(Math.round(convictionFromProb(NCAAM_DEFAULT_CONFIG.probThresholds.tier3) * 100)).toBeGreaterThanOrEqual(62);
    expect(convictionFromProb(0.9)).toBe(0.89);
  });
});

describe('ncaam outcome', () => {
  it('undoes the ratings\' flatness before taking a side', () => {
    // Ratings say home by 8.6 on a 10-point line: raw, that is the underdog side; rescaled, it is the favourite.
    expect(calibratedMargin(8.6)).toBeCloseTo(9.5, 1);
    const o = ratingsSideOutcome(9.2, -10);
    expect(o.side).toBe('home');
    expect(o.prob).toBe(0.5);
    expect(o.strong).toBe(false);
    // The ratings that start from zero run flatter and keep their own scale.
    expect(calibratedMargin(7.4, SIDE_SCALE_PLAIN)).toBeCloseTo(9.9, 1);
    expect(ratingsSideOutcome(7.8, -10, undefined, SIDE_SCALE_PLAIN).side).toBe('home');
  });

  it('calls no ratings gap more than a coin flip (v2.3.0: 8+ went 63-55 on seven seasons)', () => {
    const big = ratingsSideOutcome(12, -2);
    expect(big.strong).toBe(false);
    expect(big.prob).toBe(0.5);
    expect(shrunkProbability({ won: 139, lost: 110 })).toBeLessThan(0.545);
    expect(shrunkProbability({ won: 40, lost: 60 })).toBe(0.5);
  });

  it('sets pushes aside in the win chance', () => {
    expect(winChance({ win: 0.5, push: 0.04, lose: 0.46 })).toBeCloseTo(0.521, 3);
  });
});
