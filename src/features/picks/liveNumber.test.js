import { describe, it, expect } from 'vitest';
import { liveNumber, liveNumberText, liveRank } from './liveNumber.js';
import { spreadProbs, totalProbs, expectedValue } from '../ncaam/picks/distribution.js';

const book = (title, homeLine, homePrice, awayPrice, total = null) => ({
  key: title.toLowerCase(), title,
  spread: { homeLine, homePrice, awayPrice },
  total: total ? { line: total[0], overPrice: total[1], underPrice: total[2] } : null,
});
const spreadPick = (side, lock) => ({ market: { type: 'runline', line: lock.line }, selection: { side }, lock });
const priceSpread = (fairMargin, side) => ({ line, price }) => {
  const p = spreadProbs(fairMargin, side === 'home' ? line : -line, side);
  return { win: p.win / (p.win + p.lose), ev: expectedValue(p, price) };
};

describe('liveNumber', () => {
  // The Dec 30 2026 case: Davidson locked at -1.5, every book at -3.5 or worse a day later.
  const davidson = spreadPick('away', { line: -1.5, price: -120, book: 'BetRivers', lockedAt: '2026-12-30T00:33:14Z' });
  const books = [book('FanDuel', 3.5, -105, -115), book('Bovada', 4, -115, -105), book('BetMGM', 4.5, -118, -102)];

  it('calls the number gone when the best line now is worse and no longer worth a bet', () => {
    const live = liveNumber(davidson, books, { priceTicket: priceSpread(-4, 'away') });
    expect(live.status).toBe('gone');
    expect(live.now).toMatchObject({ book: 'FanDuel', line: -3.5, price: -115 });
    expect(live.points).toBe(2);
    expect(live.win).toBeLessThan(live.need);
    const t = liveNumberText(davidson, live);
    expect(t.head).toBe('The number has moved. Best now: -3.5 (-115) at FanDuel, 2 points worse than we locked.');
    expect(t.body).toMatch(/needs 53\.5% to break even, so we would not bet it now\. Our record grades the locked ticket\./);
    expect(liveRank(live)).toBe(1);
  });

  it('is open when a book still has the locked number or better, whatever the price', () => {
    const live = liveNumber(davidson, [book('BetRivers', 1.5, -105, -125), ...books], { priceTicket: priceSpread(-4, 'away') });
    expect(live.status).toBe('open');
    expect(live.points).toBe(0);
    expect(liveNumberText(davidson, live).head).toBe('Still there: -1.5 (-125) at BetRivers.');
    expect(liveRank(live)).toBe(0);
  });

  it('is smaller when the number is worse and still has value at today\u2019s fair number', () => {
    const live = liveNumber(davidson, [book('FanDuel', 2, -110, -110)], { priceTicket: priceSpread(-4, 'away') });
    expect(live.status).toBe('smaller');
    expect(live.points).toBe(0.5);
    expect(liveNumberText(davidson, live).head).toBe('Best now: -2 (-110) at FanDuel, half a point worse than we locked.');
  });

  it('reads an underdog and both sides of a total the right way round', () => {
    const dog = spreadPick('away', { line: 19.5, price: -125, book: 'BetRivers' });
    expect(liveNumber(dog, [book('LowVig', -17.5, -103, -103)]).points).toBe(2);
    const under = { market: { type: 'total' }, selection: { side: 'under' }, lock: { line: 144.5, price: -125 } };
    const over = { market: { type: 'total' }, selection: { side: 'over' }, lock: { line: 148.5, price: -115 } };
    const b = [book('A', -5, -110, -110, [142.5, -110, -110])];
    expect(liveNumber(under, b).points).toBe(2);
    expect(liveNumber(under, b).status).toBe('gone');
    expect(liveNumber(over, b).points).toBe(-6);
    expect(liveNumber(over, b).status).toBe('open');
    const priced = liveNumber(under, b, { priceTicket: ({ line, price }) => { const p = totalProbs(142.5, line, 'under'); return { win: p.win / (p.win + p.lose), ev: expectedValue(p, price) }; } });
    expect(priced.status).toBe('gone');
  });

  it('falls back to the consensus when the board has no book prices', () => {
    const live = liveNumber(davidson, [], { consensus: { spreadHome: 4 } });
    expect(live.now).toMatchObject({ book: null, line: -4, price: null });
    expect(liveNumberText(davidson, live).head).toBe('The number has moved. Best now: -4 at the market consensus, 2.5 points worse than we locked.');
  });

  it('compares a moneyline by price', () => {
    const ml = { market: { type: 'moneyline' }, selection: { side: 'home' }, lock: { line: null, price: 150 } };
    expect(liveNumber(ml, [{ title: 'A', h2h: { home: 148, away: -170 } }]).status).toBe('open');
    expect(liveNumber(ml, [{ title: 'A', h2h: { home: 120, away: -140 } }]).status).toBe('gone');
  });

  it('answers nothing for a pick that is not locked or has no number to compare', () => {
    expect(liveNumber({ market: { type: 'runline', line: -3 }, selection: { side: 'home' } }, books)).toBeNull();
    expect(liveNumber(davidson, [])).toBeNull();
    expect(liveNumberText(davidson, null)).toBeNull();
  });
});

import { ncaamLiveNumber } from '../ncaam/picks/pickHelpers.js';
import { nflLiveNumber } from '../../components/nfl/home/pickHelpers.js';

describe('the sports\u2019 wrappers', () => {
  it('college: prices the best number now at the board\u2019s fair number', () => {
    const pick = { pickRole: 'hero', market: { type: 'runline', line: -1.5 }, selection: { side: 'home' }, lock: { line: -1.5, price: -113, book: 'BetRivers' } };
    const detail = { market: { spreadHome: -3, fairMargin: 3, fairTotal: 150 }, books: [book('BetRivers', -2.5, -115, -108), book('Bovada', -3, -115, -105)] };
    const live = ncaamLiveNumber(pick, detail);
    expect(live).toMatchObject({ status: 'gone', points: 1, now: { book: 'BetRivers', line: -2.5 } });
    expect(live.win).toBeGreaterThan(0.5);
    expect(ncaamLiveNumber({ ...pick, lock: null }, detail)).toBeNull();
    // Worse than the lock, cheap enough to be positive value, but level with the market: not the engine's bet any more.
    const dog = { pickRole: 'hero', market: { type: 'runline' }, selection: { side: 'away' }, lock: { line: 19.5, price: -125 } };
    const d2 = { market: { spreadHome: -17.5, fairMargin: 17.5 }, books: [book('LowVig', -17.5, -103, 100)] };
    expect(ncaamLiveNumber(dog, d2).ev).toBeGreaterThan(0);
    expect(ncaamLiveNumber(dog, d2).status).toBe('gone');
    expect(ncaamLiveNumber(dog, { ...d2, market: { spreadHome: -16, fairMargin: 16 } }).status).toBe('smaller');
  });

  it('NFL: reads the games feed market and the board\u2019s fair number', () => {
    const pick = { market: { type: 'total', line: 44.5 }, selection: { side: 'under' }, lock: { line: 44.5, price: -110, book: 'FanDuel' } };
    const market = { pregameTotal: 42.5, books: [book('FanDuel', -3, -110, -110, [42.5, -110, -110])] };
    expect(nflLiveNumber(pick, market, { margin: 3, total: 42.5 })).toMatchObject({ status: 'gone', points: 2 });
    expect(nflLiveNumber(pick, { pregameTotal: 45 }, null)).toMatchObject({ status: 'open', now: { line: 45, book: null } });
  });
});

import { liveNumberShort, liveForSlip } from './liveNumber.js';
import { slipSnapshot } from '../slip/pickRef.js';
import { nowNote } from '../slip/slipFormat.js';

describe('tables and the bet slip', () => {
  const pick = {
    id: 'ncaam-1-runline-away', gameId: '1', tier: 'tier2',
    market: { type: 'runline', line: -1.5, priceAmerican: -120 }, selection: { side: 'away', label: 'Davidson -1.5' },
    book: { title: 'BetRivers' }, lock: { line: -1.5, price: -120, book: 'BetRivers', lockedAt: '2026-12-30T00:33:14Z' },
    matchup: { startTime: '2026-12-31T00:00Z' },
  };
  const gone = liveNumber(pick, [book('FanDuel', 3.5, -105, -115)]);
  const open = liveNumber(pick, [book('BetRivers', 1.5, -105, -118)]);

  it('says in a few words where a moved number stands, and nothing while it is still there', () => {
    expect(liveNumberShort(pick, gone)).toBe('Number gone, best now -3.5 (-115) at FanDuel');
    expect(liveNumberShort(pick, open)).toBeNull();
    expect(liveNumberShort(pick, null)).toBeNull();
  });

  it('saves the locked ticket with the number that was on offer beside it', () => {
    const snap = slipSnapshot(pick, 'ncaam', { now: liveForSlip(pick, gone) });
    expect(snap).toMatchObject({ label: 'Davidson -1.5', line: -1.5, price: -120, book: 'BetRivers', locked_at: '2026-12-30T00:33:14Z' });
    expect(snap.now).toEqual({ status: 'gone', line: -3.5, price: -115, book: 'FanDuel', points: 2, quote: '-3.5 (-115)' });
    expect(nowNote(snap)).toBe('Our locked number. When you saved it the best on offer was -3.5 (-115) at FanDuel, 2 points worse.');
    expect(nowNote(slipSnapshot(pick, 'ncaam', { now: liveForSlip(pick, open) }))).toBeNull();
    expect(slipSnapshot({ ...pick, lock: null }, 'ncaam').now).toBeUndefined();
    expect(nowNote({ label: 'Old item' })).toBeNull();
  });
});
