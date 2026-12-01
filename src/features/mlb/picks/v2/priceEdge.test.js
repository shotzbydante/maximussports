/**
 * Engine 2.1.0: recommended picks come from a book's price against the
 * market's fair price. The model's sides are leans.
 */

import { describe, it, expect } from 'vitest';
import { buildMlbPicksV2 } from './buildMlbPicksV2.js';
import {
  MLB_PRICE_GATE, medianAmerican, consensusPoint, priceTwoWay, sideEdge, holdReason, selectRecommended,
} from './priceEdge.js';
import { scoreMlbMatchup } from '../scoreMlbMatchup.js';
import { normalizeMlbMatchup } from '../normalizeMlbMatchup.js';
import { parseOddsEvent } from '../../../../../api/mlb/live/_odds.js';
import { buildPickRow } from '../../../../../api/_lib/picksHistory.js';
import { MLB_MODEL_VERSION } from '../../../picks/tuning/defaultConfig.js';

const PAIRS = [['lad', 'col'], ['nyy', 'chw'], ['atl', 'mia'], ['hou', 'oak'], ['phi', 'wsh'], ['sd', 'pit'], ['sea', 'laa'], ['bal', 'kc']];
const books = (n, home, away) => Array.from({ length: n }, (_, i) => ({ book: `Book ${i + 1}`, home, away }));

function mkGame(i, priced = null) {
  const [away, home] = PAIRS[i];
  return {
    gameId: `g-${i}`,
    startTime: new Date(Date.now() + (i + 1) * 3600 * 1000).toISOString(),
    status: 'upcoming',
    gameState: { isLive: false, isFinal: false },
    teams: { away: { slug: away, name: away.toUpperCase(), abbrev: away.toUpperCase() }, home: { slug: home, name: home.toUpperCase(), abbrev: home.toUpperCase() } },
    market: { moneyline: +130, pregameSpread: 1.5, pregameTotal: 8.5, priced },
    model: { pregameEdge: 2.4, confidence: 0.75 },
  };
}
/** The side the model takes on the moneyline for game i, with no prices in play. */
function modelSide(i) {
  const b = buildMlbPicksV2({ games: [mkGame(i)] });
  return b.fullSlatePicks.find((p) => p.market.type === 'moneyline')?.selection.side;
}
/** Six books at -150 / +130, with one more paying `price` on `side`. */
function mlPriced(side, price) {
  const quotes = [...books(6, -150, +130), { book: 'Sharp Shop', home: side === 'home' ? price : -150, away: side === 'away' ? price : +130 }];
  return { moneyline: priceTwoWay(quotes, 'home', 'away', { power: true }), runLine: null, total: null };
}

describe('pricing a market', () => {
  it('takes the middle price on win probability, not on the odds', () => {
    expect(Math.abs(medianAmerican([-105, +105]))).toBe(100);
    expect(medianAmerican([-150, -140, -160])).toBe(-150);
    expect(medianAmerican([])).toBeNull();
  });

  it('uses the number most books post', () => {
    expect(consensusPoint([8.5, 8.5, 9, 8.5, 8])).toBe(8.5);
    expect(consensusPoint([-1.5, 1.5, -1.5])).toBe(-1.5);
    expect(consensusPoint([])).toBeNull();
  });

  it('removes the vig and finds the best price on each side', () => {
    const m = priceTwoWay([...books(5, -150, +130), { book: 'X', home: -165, away: +150 }], 'home', 'away', { power: true });
    expect(m.books).toBe(6);
    expect(m.fair.home + m.fair.away).toBeCloseTo(1, 3);
    expect(m.best.away).toEqual({ price: 150, book: 'X' });
    expect(m.best.home.price).toBe(-150);
    const e = sideEdge(m, 'away');
    expect(e.ev).toBeGreaterThan(0.02);
    expect(sideEdge(m, 'home').ev).toBeLessThan(0);
  });

  it('gives a negative return at the middle price: the vig', () => {
    const m = priceTwoWay(Array.from({ length: 6 }, (_, i) => ({ book: `B${i}`, over: -110, under: -110 })), 'over', 'under');
    expect(sideEdge(m, 'over').ev).toBeCloseTo(-0.045, 2);
  });
});

describe('the gate', () => {
  const pick = (id, gameId, ev, extra = {}) => ({ id, gameId, betScore: { total: 0.6 }, priceEdge: { ev, bestPrice: 120, books: 6, fair: 0.47, book: 'X' }, ...extra });

  it('names why a pick is held', () => {
    expect(holdReason({ id: 'a' })).toBe('no_price');
    expect(holdReason(pick('a', 'g', 0.03, { priceEdge: { ev: 0.03, bestPrice: 120, books: 2 } }))).toBe('few_books');
    expect(holdReason(pick('a', 'g', 0.03, { signalAgainst: true }))).toBe('signal_against');
    expect(holdReason(pick('a', 'g', 0.03, { priceEdge: { ev: 0.03, bestPrice: 320, books: 6 } }))).toBe('price_range');
    expect(holdReason(pick('a', 'g', 0.14))).toBe('price_outlier');
    expect(holdReason(pick('a', 'g', 0.01))).toBe('no_price_edge');
    expect(holdReason(pick('a', 'g', 0.03))).toBeNull();
  });

  it('caps the day, takes one pick a game, and has two tiers', () => {
    const c = [
      pick('a', 'g1', 0.05), pick('b', 'g1', 0.03), pick('c', 'g2', 0.026), pick('d', 'g3', 0.045),
      pick('e', 'g4', 0.03), pick('f', 'g5', 0.031), pick('g', 'g6', 0.028), pick('h', 'g7', 0.01),
    ];
    const r = selectRecommended(c);
    expect(r.published.map((p) => p.id)).toEqual(['a', 'd', 'f', 'e', 'g']);
    expect(r.published.length).toBe(MLB_PRICE_GATE.maxPerDay);
    expect(r.tier1.map((p) => p.id)).toEqual(['a', 'd']);
    expect(r.held.get('b')).toBe('one_per_game');
    expect(r.held.get('c')).toBe('daily_cap');
    expect(r.held.get('h')).toBe('no_price_edge');
  });
});

describe('the engine', () => {
  it('is on engine 2.1.0', () => {
    expect(MLB_MODEL_VERSION).toBe('mlb-picks-v2.1.0');
  });

  it('recommends nothing when no book prices are available, and tracks the model sides', () => {
    const b = buildMlbPicksV2({ games: PAIRS.map((_, i) => mkGame(i)) });
    expect(b.heroPicks).toEqual([]);
    expect(b.tiers.tier3).toEqual([]);
    expect(b.topPick).toBeNull();
    expect(b.fullSlatePicks.length).toBeGreaterThan(0);
    for (const p of b.fullSlatePicks) {
      expect(p.tier).toBe('tracking');
      expect(p.rationale.pickRole).toBe('tracking');
      expect(p.heldReason).toBe('no_price');
    }
    expect(b.meta.heldReasons.no_price).toBe(b.fullSlatePicks.length);
  });

  it('recommends the model side when a book pays enough over the fair price', () => {
    const side = modelSide(0);
    const price = side === 'home' ? -128 : +152;          // the market is -150 / +130
    const b = buildMlbPicksV2({ games: [mkGame(0, mlPriced(side, price))] });
    expect(b.heroPicks.length).toBe(1);
    const p = b.heroPicks[0];
    expect(p.market.type).toBe('moneyline');
    expect(p.selection.side).toBe(side);
    expect(p.market.priceAmerican).toBe(price);
    expect(p.book).toEqual({ title: 'Sharp Shop' });
    expect(p.ev).toBeGreaterThanOrEqual(MLB_PRICE_GATE.minEv);
    expect(['tier1', 'tier2']).toContain(p.tier);
    expect(p.rationale.pickRole).toBe('hero');
    expect(p.rationale.headline).toMatch(/Sharp Shop is paying/);
    expect(b.topPick.id).toBe(p.id);
    expect(b.categories.pickEms.map((x) => x.id)).toEqual([p.id]);
    const { row, issues } = buildPickRow({ pick: p, runId: 'r', sport: 'mlb', slateDate: '2027-04-01', modelVersion: 'm', configVersion: 'c' });
    expect(issues).toEqual([]);
    expect(row.price_american).toBe(price);
    expect(row.book).toBe('Sharp Shop');
  });

  it('does not recommend a price that is only a little better', () => {
    const side = modelSide(0);
    const b = buildMlbPicksV2({ games: [mkGame(0, mlPriced(side, side === 'home' ? -146 : +134))] });
    expect(b.heroPicks).toEqual([]);
    const lean = b.fullSlatePicks.find((p) => p.market.type === 'moneyline');
    expect(lean.heldReason).toBe('no_price_edge');
    // A lean is stored at the market's middle price, with its source.
    expect(lean.market.priceAmerican).toBe(side === 'home' ? -150 : 130);
    expect(lean.priceSource).toBe('Consensus (7 books)');
    expect(lean.rationale.heldNote).toMatch(/Tracked, not recommended/);
  });

  it('never recommends the side the model did not take, whatever the price', () => {
    const side = modelSide(0);
    const other = side === 'home' ? 'away' : 'home';
    const b = buildMlbPicksV2({ games: [mkGame(0, mlPriced(other, other === 'home' ? -120 : +165))] });
    expect(b.heroPicks).toEqual([]);
  });

  it('recommends at most five picks a day', () => {
    const games = PAIRS.map((_, i) => {
      const side = modelSide(i);
      return mkGame(i, mlPriced(side, side === 'home' ? -128 : +152));
    });
    const b = buildMlbPicksV2({ games });
    expect(b.heroPicks.length).toBe(5);
    const moneylines = b.fullSlatePicks.filter((p) => p.market.type === 'moneyline').length;
    expect(moneylines).toBeGreaterThan(5);
    expect(b.meta.heldReasons.daily_cap).toBe(moneylines - 5);
    expect(new Set(b.heroPicks.map((p) => p.gameId)).size).toBe(5);
  });
});

describe('the model inputs', () => {
  it('no longer reads the market-derived edge, in either direction', () => {
    const m = (edge) => scoreMlbMatchup({ ...normalizeMlbMatchup(mkGame(0)).matchup, modelEdge: edge });
    expect(m(3).awayWinProb).toBe(m(-3).awayWinProb);
    expect(m(3).awayWinProb).toBe(m(null).awayWinProb);
    expect(m(3).topSignals.join(' ')).not.toMatch(/Market edge/);
  });

  it('reports which team its strongest input favours', () => {
    const s = scoreMlbMatchup(normalizeMlbMatchup(mkGame(0)).matchup);
    expect(['home', 'away']).toContain(s.topSignalSide);
    expect(s.topSignals[0]).toMatch(new RegExp(`${s.topSignalSide} edge`));
  });
});

describe('the odds feed', () => {
  const book = (title, mlHome, mlAway, rl = -1.5, rlHome = +140, rlAway = -165, tot = 8.5) => ({
    title,
    markets: [
      { key: 'h2h', outcomes: [{ name: 'Colorado Rockies', price: mlHome }, { name: 'Los Angeles Dodgers', price: mlAway }] },
      { key: 'spreads', outcomes: [{ name: 'Colorado Rockies', point: rl, price: rlHome }, { name: 'Los Angeles Dodgers', point: -rl, price: rlAway }] },
      { key: 'totals', outcomes: [{ name: 'Over', point: tot, price: -110 }, { name: 'Under', point: tot, price: -110 }] },
    ],
  });
  const ev = {
    home_team: 'Colorado Rockies', away_team: 'Los Angeles Dodgers', commence_time: '2027-04-01T20:10:00Z',
    bookmakers: [book('A', +160, -190, 1.5, -130, +110), book('B', +165, -195, 1.5, -125, +105), book('C', +158, -188, 1.5, -128, +108), book('D', +180, -200, 2.5, -200, +165, 9)],
  };

  it('prices each market from the books on the same number', () => {
    const o = parseOddsEvent(ev);
    expect(o.priced.moneyline.books).toBe(4);
    expect(o.priced.moneyline.best.home).toEqual({ price: 180, book: 'D' });
    expect(o.priced.moneyline.consensus.away).toBeLessThan(-185);
    expect(o.priced.runLine.homeLine).toBe(1.5);
    expect(o.priced.runLine.books).toBe(3);                 // the book at +2.5 is a different bet
    expect(o.priced.total.line).toBe(8.5);
    expect(o.priced.total.books).toBe(3);
  });

  it('gives the engine both real moneyline prices', () => {
    const o = parseOddsEvent(ev);
    const { matchup } = normalizeMlbMatchup({ ...mkGame(0), market: { moneyline: o.moneyline, pregameSpread: o.spread, pregameTotal: o.total, priced: o.priced } });
    expect(matchup.market.moneyline.home).toBe(o.priced.moneyline.consensus.home);
    expect(matchup.market.moneyline.away).toBe(o.priced.moneyline.consensus.away);
    expect(matchup.market.runLine.homePrice).toBe(o.priced.runLine.consensus.home);
    expect(matchup.market.total.overPrice).toBe(-110);
  });
});
