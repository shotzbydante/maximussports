import { describe, it, expect } from 'vitest';
import { quoteAtBook, priceForReader, writeQuote, isBetter } from './bookPrice.js';

const book = (key, title, spread, total, h2h) => ({ key, title, spread, total, h2h });
const books = [
  book('fanduel', 'FanDuel', { homeLine: -3.5, homePrice: -110, awayPrice: -108 }, { line: 141.5, overPrice: -112, underPrice: -108 }, { home: -170, away: 145 }),
  book('betmgm', 'BetMGM', { homeLine: -4, homePrice: -105, awayPrice: -115 }, { line: 141, overPrice: -110, underPrice: -110 }, { home: -165, away: 150 }),
  book('draftkings', 'DraftKings', { homeLine: -4, homePrice: -110, awayPrice: -110 }, { line: 142, overPrice: -105, underPrice: -115 }, null),
];
const away = { market: { type: 'runline', line: 3.5 }, selection: { side: 'away' } };
const over = { market: { type: 'total', line: 141.5 }, selection: { side: 'over' } };
const under = { market: { type: 'total', line: 141.5 }, selection: { side: 'under' } };
const ml = { market: { type: 'moneyline' }, selection: { side: 'away' } };

describe('a pick priced at one book', () => {
  it('reads the right side of each market', () => {
    expect(quoteAtBook(away, books[0])).toEqual({ line: 3.5, price: -108 });
    expect(quoteAtBook(over, books[1])).toEqual({ line: 141, price: -110 });
    expect(quoteAtBook(ml, books[0])).toEqual({ line: null, price: 145 });
    expect(quoteAtBook(ml, books[2])).toBeNull();
  });
});

describe('the best number', () => {
  it('takes more points first, then the better price', () => {
    const r = priceForReader(away, books, { key: 'fanduel' });
    expect(r.best).toEqual({ book: 'DraftKings', line: 4, price: -110 });
    expect(r.mine).toEqual({ book: 'FanDuel', line: 3.5, price: -108 });
    expect(r.mineIsBest).toBe(false);
    expect(r.books).toBe(3);
  });

  it('wants a low total for an over and a high one for an under', () => {
    expect(priceForReader(over, books).best.book).toBe('BetMGM');
    expect(priceForReader(under, books).best.book).toBe('DraftKings');
  });

  it('says when your book is the best (a tie counts)', () => {
    expect(priceForReader(ml, books, { key: 'betmgm' }).mineIsBest).toBe(true);
    expect(isBetter(away, { line: 4, price: -110 }, { line: 4, price: -110 })).toBe(false);
  });

  it('finds a book by its feed title too, and has nothing when the book is not in the feed', () => {
    expect(priceForReader(away, books, { key: 'caesars-x', titles: ['FanDuel'] }).mine.book).toBe('FanDuel');
    expect(priceForReader(away, books, { key: 'hardrockbet', titles: ['Hard Rock Bet'] }).mine).toBeNull();
  });

  it('writes a quote the way a ticket does', () => {
    expect(writeQuote(away, { line: 4, price: -110 })).toBe('+4 (-110)');
    expect(writeQuote(over, { line: 141, price: -110 })).toBe('Over 141 (-110)');
    expect(writeQuote(ml, { line: null, price: 145 })).toBe('+145');
  });
});
