/**
 * Engine 2.7.0: prices stored on every pick, tier 3 totals held to
 * tracking, pick locking and closing-line value. Measurement changes no
 * pick; the tier 3 totals hold is the one change to what is recommended.
 */

import { describe, it, expect } from 'vitest';
import { buildNbaPicksV2, NBA_DEFAULT_CONFIG, ticketPrice, NBA_LEGACY_CONFIG } from './buildNbaPicksV2.js';
import { closingValue, closingValueDue, fairAtClose, ticketProbs, NBA_DIST } from './closingValue.js';
import { parseOddsEvent, pricesAtLine } from '../../../../../api/nba/live/_odds.js';
import { snapshotOf, foldSnapshots, picksToLock } from '../../../../../api/_lib/nbaPicksStore.js';
import { picksOfRecord, buildPickRow } from '../../../../../api/_lib/picksHistory.js';
import { tippingSoon } from '../../../../../api/cron/nba/close-lines.js';

const T = [['uta', 'lal'], ['okc', 'ind'], ['bkn', 'min'], ['mil', 'tor'], ['por', 'phi'], ['bos', 'nyk'], ['den', 'phx'], ['mia', 'orl']];
const HOUR = 3600 * 1000;
function mkGame(i, delta) {
  return {
    gameId: `g-${i}`,
    startTime: new Date(Date.now() + (i + 2) * HOUR).toISOString(),
    status: 'upcoming',
    gameState: { isLive: false, isFinal: false },
    teams: {
      away: { slug: T[i][0], name: T[i][0], abbrev: T[i][0].toUpperCase() },
      home: { slug: T[i][1], name: T[i][1], abbrev: T[i][1].toUpperCase() },
    },
    market: {
      moneyline: { away: +120, home: -142 }, pregameSpread: -2.5, pregameTotal: 224.5, booksCount: 8,
      spreadPrices: { home: -108, away: -112, books: 6 },
      totalPrices: { over: -105, under: -115, books: 7 },
    },
    model: { confidence: 0.7, fairTotal: 224.5 + delta, fairTotalSource: 'team_recent_v1', fairTotalConfidence: 0.7, fairTotalLowSignal: false },
    signals: { importanceScore: 60, watchabilityScore: 50, marketDislocationScore: 55 },
  };
}
const SLATE = [8, 6.5, 5, 4, 3.5, -3, -4.5, -7].map((d, i) => mkGame(i, d));
const withTier3Totals = { ...NBA_LEGACY_CONFIG, hero: { ...(NBA_DEFAULT_CONFIG.hero || {}), tier3Totals: true } };

describe('stored prices', () => {
  const board = buildNbaPicksV2({ games: SLATE, config: NBA_LEGACY_CONFIG });

  it('puts the consensus price for the picked side on every spread and total', () => {
    for (const p of board.fullSlatePicks) {
      if (p.market.type === 'total') expect(p.market.priceAmerican).toBe(p.selection.side === 'over' ? -105 : -115);
      if (p.market.type === 'runline') expect(p.market.priceAmerican).toBe(p.selection.side === 'home' ? -108 : -112);
      expect(p.priceSource).toMatch(/^Consensus/);
      expect(p.book).toBeUndefined();
    }
  });

  it('leaves the spread pick showing its line, not its price', () => {
    const sp = board.fullSlatePicks.find((p) => p.market.type === 'runline');
    expect(Math.abs(sp.pick.value)).toBe(2.5);
    expect(sp.selection.label).not.toMatch(/11[0-9]/);
  });

  it('stores the price and its source on the row', () => {
    const total = board.fullSlatePicks.find((p) => p.market.type === 'total');
    const { row, issues } = buildPickRow({ pick: total, runId: 'r', sport: 'nba', slateDate: '2026-12-01', modelVersion: 'm', configVersion: 'c' });
    expect(issues).toEqual([]);
    expect(row.price_american).toBe(total.market.priceAmerican);
    expect(row.book).toBe('Consensus (7 books)');
  });

  it('has no price when the feed had none, and never invents one', () => {
    const bare = SLATE.map((g) => ({ ...g, market: { ...g.market, spreadPrices: null, totalPrices: null } }));
    const b = buildNbaPicksV2({ games: bare, config: NBA_LEGACY_CONFIG });
    for (const p of b.fullSlatePicks.filter((x) => x.market.type !== 'moneyline')) {
      expect(p.market.priceAmerican).toBeNull();
      expect(p.priceSource).toBeNull();
    }
    expect(ticketPrice({ market: {} }, { marketType: 'total', side: 'over' })).toBeNull();
  });

  it('does not change which picks are made', () => {
    const bare = SLATE.map((g) => ({ ...g, market: { ...g.market, spreadPrices: null, totalPrices: null } }));
    const sig = (b) => b.fullSlatePicks.map((p) => `${p.id}|${p.tier}|${p.pickRole}|${p.betScore.total}`).sort();
    expect(sig(buildNbaPicksV2({ games: bare, config: NBA_LEGACY_CONFIG }))).toEqual(sig(board));
  });
});

describe('tier 3 totals', () => {
  it('are tracked, not recommended', () => {
    const board = buildNbaPicksV2({ games: SLATE, config: NBA_LEGACY_CONFIG });
    const tier3Totals = board.fullSlatePicks.filter((p) => p.tier === 'tier3' && p.market.type === 'total');
    expect(tier3Totals.length).toBeGreaterThan(0);
    for (const p of tier3Totals) {
      expect(p.pickRole).toBe('tracking');
      expect(p.rationale.pickRole).toBe('tracking');
    }
    expect(board.meta.flags).toContain('tier3_totals_tracking');
    expect(board.meta.tier3TotalsHeld).toBe(tier3Totals.length);
  });

  it('leaves totals in tiers 1 and 2 recommended', () => {
    const board = buildNbaPicksV2({ games: SLATE, config: NBA_LEGACY_CONFIG });
    const upper = board.fullSlatePicks.filter((p) => p.market.type === 'total' && (p.tier === 'tier1' || p.tier === 'tier2'));
    expect(upper.length).toBeGreaterThan(0);
    for (const p of upper) expect(p.pickRole).toBe('hero');
  });

  it('were recommended before, which the config switch restores', () => {
    const before = buildNbaPicksV2({ games: SLATE, config: withTier3Totals });
    const heroes = before.fullSlatePicks.filter((p) => p.tier === 'tier3' && p.market.type === 'total' && p.pickRole === 'hero');
    expect(heroes.length).toBeGreaterThan(0);
    expect(before.meta.flags).not.toContain('tier3_totals_tracking');
  });

  it('does not touch tier 3 team picks', () => {
    const a = buildNbaPicksV2({ games: SLATE, config: NBA_LEGACY_CONFIG });
    const b = buildNbaPicksV2({ games: SLATE, config: withTier3Totals });
    const sides = (x) => x.fullSlatePicks.filter((p) => p.market.type !== 'total').map((p) => `${p.id}|${p.pickRole}`).sort();
    expect(sides(a)).toEqual(sides(b));
  });
});

describe('prices at the consensus number', () => {
  const ev = {
    home_team: 'Los Angeles Lakers', away_team: 'Utah Jazz', commence_time: '2026-12-02T03:00:00Z',
    bookmakers: [
      { title: 'A', markets: [
        { key: 'spreads', outcomes: [{ name: 'Los Angeles Lakers', point: -4.5, price: -110 }, { name: 'Utah Jazz', point: 4.5, price: -110 }] },
        { key: 'totals', outcomes: [{ name: 'Over', point: 226.5, price: -108 }, { name: 'Under', point: 226.5, price: -112 }] },
      ] },
      { title: 'B', markets: [
        { key: 'spreads', outcomes: [{ name: 'Los Angeles Lakers', point: -4.5, price: -105 }, { name: 'Utah Jazz', point: 4.5, price: -115 }] },
        { key: 'totals', outcomes: [{ name: 'Over', point: 226.5, price: -112 }, { name: 'Under', point: 226.5, price: -108 }] },
      ] },
      { title: 'C', markets: [
        { key: 'spreads', outcomes: [{ name: 'Los Angeles Lakers', point: -5, price: +100 }, { name: 'Utah Jazz', point: 5, price: -120 }] },
        { key: 'totals', outcomes: [{ name: 'Over', point: 227, price: -110 }, { name: 'Under', point: 227, price: -110 }] },
      ] },
    ],
  };

  it('reads the price only from books posting that number', () => {
    const o = parseOddsEvent(ev);
    expect(o.spread).toBe(-4.5);
    expect(o.spreadPrices.books).toBe(2);
    // The book at -5 pays +100; it is a different bet and is left out.
    expect(o.spreadPrices.home).toBeLessThan(0);
    expect(o.spreadPrices.home).toBeGreaterThanOrEqual(-110);
    expect(o.spreadPrices.away).toBeLessThanOrEqual(-110);
    expect(o.total).toBe(226.5);
    expect(o.totalPrices).toMatchObject({ books: 2 });
    expect(o.totalPrices.over).toBe(-110);
  });

  it('gives nothing when no book posts the number', () => {
    expect(pricesAtLine([{ point: 5, home: -110, away: -110 }], 4.5, 'home', 'away')).toBeNull();
    expect(pricesAtLine([], null, 'home', 'away')).toBeNull();
  });
});

describe('closing-line value', () => {
  const close = { spreadHome: -6.5, total: 223, mlHome: -260, mlAway: +215, spreadPrices: { home: -110, away: -110 }, totalPrices: { over: -110, under: -110 } };

  it('counts points better than the close as positive, either side', () => {
    const home = closingValue({ market_type: 'runline', selection_side: 'home', line_value: -4.5, price_american: -110 }, close);
    expect(home.closingLine).toBe(-6.5);
    expect(home.clvPoints).toBe(2);
    expect(home.clvEv).toBeGreaterThan(0);
    const away = closingValue({ market_type: 'runline', selection_side: 'away', line_value: 4.5, price_american: -110 }, close);
    expect(away.closingLine).toBe(6.5);
    expect(away.clvPoints).toBe(-2);
    expect(away.clvEv).toBeLessThan(-0.045);
  });

  it('handles totals for the over and the under', () => {
    const over = closingValue({ market_type: 'total', selection_side: 'over', line_value: 220, price_american: -110 }, close);
    expect(over.clvPoints).toBe(3);
    expect(over.clvEv).toBeGreaterThan(0);
    const under = closingValue({ market_type: 'total', selection_side: 'under', line_value: 220, price_american: -110 }, close);
    expect(under.clvPoints).toBe(-3);
    expect(under.clvEv).toBeLessThan(over.clvEv);
  });

  it('is the vig and nothing else for a ticket at the closing number and price', () => {
    const v = closingValue({ market_type: 'total', selection_side: 'over', line_value: 223, price_american: -110 }, close);
    expect(v.clvPoints).toBe(0);
    expect(v.clvEv).toBeCloseTo(-0.045, 2);
  });

  it('values a moneyline against the no-vig closing price', () => {
    const fair = fairAtClose(close);
    expect(fair.homeWin).toBeGreaterThan(0.65);
    const dog = closingValue({ market_type: 'moneyline', selection_side: 'away', line_value: null, price_american: +260 }, close);
    expect(dog.clvPoints).toBeNull();
    expect(dog.clvEv).toBeGreaterThan(0);          // +260 on a team that closed +215
    const same = closingValue({ market_type: 'moneyline', selection_side: 'away', line_value: null, price_american: +215 }, close);
    expect(same.clvEv).toBeLessThan(0);
  });

  it('lets a whole-number line push', () => {
    const p = ticketProbs({ market: 'runline', side: 'home', line: -6, fair: { margin: 6 } });
    expect(p.push).toBeGreaterThan(0.02);
    expect(p.win).toBeCloseTo(p.lose, 5);
    expect(p.win + p.push + p.lose).toBeCloseTo(1, 6);
    const half = ticketProbs({ market: 'total', side: 'under', line: 223.5, fair: { total: 223.5 } });
    expect(half.push).toBe(0);
    expect(half.win).toBeCloseTo(0.5, 3);
  });

  it('uses -110 for a spread or total stored without a price, and gives nothing without a close', () => {
    const noPrice = closingValue({ market_type: 'runline', selection_side: 'home', line_value: -6.5, price_american: null }, close);
    expect(noPrice.clvEv).toBeCloseTo(-0.045, 2);
    expect(closingValue({ market_type: 'runline', selection_side: 'home', line_value: -6.5 }, null)).toEqual({ closingLine: null, clvPoints: null, clvEv: null });
    expect(NBA_DIST.marginSd).toBeGreaterThan(10);
  });

  it('waits for tip-off, and does not redo a pick that has a value', () => {
    const now = Date.parse('2026-12-02T03:00:00Z');
    expect(closingValueDue({ start_time: '2026-12-02T02:30:00Z', clv_ev: null }, now)).toBe(true);
    expect(closingValueDue({ start_time: '2026-12-02T03:30:00Z', clv_ev: null }, now)).toBe(false);
    expect(closingValueDue({ start_time: '2026-12-02T02:30:00Z', clv_ev: 0.01 }, now)).toBe(false);
  });
});

describe('closing snapshots', () => {
  const now = Date.parse('2026-12-02T00:00:00Z');
  const game = (id, tipMin, spread) => ({
    gameId: id, startTime: new Date(now + tipMin * 60000).toISOString(),
    market: { pregameSpread: spread, pregameTotal: 224.5, moneyline: { home: -142, away: 120 }, spreadPrices: { home: -110, away: -110, books: 5 }, booksCount: 8 },
  });

  it('keeps the line for games still to tip off', () => {
    const { map, saved } = foldSnapshots(null, [game('a', 15, -3.5), game('b', -5, -1.5)], now);
    expect(saved).toBe(1);
    expect(map.a.spreadHome).toBe(-3.5);
    expect(map.b).toBeUndefined();
  });

  it('never overwrites a game that has tipped off, and drops old games', () => {
    const stored = {
      a: { gameId: 'a', startTime: new Date(now - 10 * 60000).toISOString(), capturedAt: new Date(now - 15 * 60000).toISOString(), spreadHome: -3.5 },
      old: { gameId: 'old', startTime: new Date(now - 5 * 24 * HOUR).toISOString(), spreadHome: -1 },
    };
    const { map } = foldSnapshots(stored, [game('a', -10, -5.5), game('c', 30, 2)], now);
    expect(map.a.spreadHome).toBe(-3.5);
    expect(map.old).toBeUndefined();
    expect(map.c.spreadHome).toBe(2);
  });

  it('has nothing to keep for a game with no market', () => {
    expect(snapshotOf({ gameId: 'x', market: {} }, now)).toBeNull();
  });

  it('wakes the cron only for games inside the window', () => {
    const games = [game('a', 15, -3), game('b', 45, -3), game('c', -5, -3), { ...game('d', 10, -3), gameState: { isLive: true } }];
    expect(tippingSoon(games, now).map((g) => g.gameId)).toEqual(['a']);
  });
});

describe('locking and the pick of record', () => {
  const tip = '2026-12-02T00:30:00Z';             // Dec 1, 7:30 PM Eastern
  const pick = (id, gameId, type, role, startTime = tip) => ({ id, gameId, pickRole: role, market: { type }, matchup: { startTime } });

  it('locks a recommended pick once per game and market, on its own slate only', () => {
    const board = { date: '2026-12-01', fullSlatePicks: [
      pick('g1-total-over', 'g1', 'total', 'hero'),
      pick('g1-runline-home', 'g1', 'runline', 'tracking'),
      pick('g2-total-under', 'g2', 'total', 'hero'),
      pick('g3-total-over', 'g3', 'total', 'hero', '2026-12-03T00:30:00Z'),   // tomorrow's game
    ] };
    expect(picksToLock(board).map((p) => p.id)).toEqual(['g1-total-over', 'g2-total-under']);
    expect(picksToLock(board, new Set(['g1|total'])).map((p) => p.id)).toEqual(['g2-total-under']);
  });

  it('counts the locked row for a market and nothing else on it', () => {
    const rows = [
      { id: 1, game_id: 'g1', market_type: 'total', pick_key: 'g1-total-over', bet_score: 0.66, locked_at: '2026-12-01T15:00:00Z' },
      { id: 2, game_id: 'g1', market_type: 'total', pick_key: 'g1-total-over', bet_score: 0.71, locked_at: null },
      { id: 3, game_id: 'g1', market_type: 'total', pick_key: 'g1-total-under', bet_score: 0.52, locked_at: null },
      { id: 4, game_id: 'g1', market_type: 'runline', pick_key: 'g1-runline-home', bet_score: 0.4, locked_at: null },
      { id: 5, game_id: 'g1', market_type: 'runline', pick_key: 'g1-runline-home', bet_score: 0.5, locked_at: null },
    ];
    expect(picksOfRecord(rows).map((r) => r.id).sort()).toEqual([1, 5]);
  });

  it('grades as before where nothing is locked', () => {
    const rows = [
      { id: 1, game_id: 'g1', market_type: 'moneyline', pick_key: 'g1-moneyline-away', bet_score: 0.3 },
      { id: 2, game_id: 'g1', market_type: 'moneyline', pick_key: 'g1-moneyline-away', bet_score: 0.5 },
      { id: 3, game_id: 'g1', market_type: 'moneyline', pick_key: 'g1-moneyline-home', bet_score: 0.4 },
    ];
    expect(picksOfRecord(rows).map((r) => r.id).sort()).toEqual([2, 3]);
  });
});
