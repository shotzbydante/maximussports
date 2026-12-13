import { describe, it, expect } from 'vitest';
import { matchupText, priceText, startText, winChanceText, slipSummary, fmtPrice } from './slipFormat.js';
import { getSubject, renderHTML, renderText } from '../../emails/templates/betSlip.js';
import { safeTimeZone, rowToItem } from '../../../api/slip/email.js';

const items = [
  { sport: 'nba', pick_key: '401-total-over', label: 'Over 223.5', price: -110, book: 'Consensus (10 books)', recommended: true,
    away: { name: 'Toronto Raptors' }, home: { name: 'Oklahoma City Thunder' }, start_time: '2026-12-13T20:30Z',
    win_chance: 0.542, conviction: 75, why: 'Our projection is 231.2.',
    reasoning: [{ key: 'projection', text: 'Our projection is 231.2.' }, { key: 'rest', text: 'Neither team played last night.' }] },
  { sport: 'nfl', pick_key: '402-total-under', label: 'Under 36', price: -110, book: 'Circa Sports', recommended: true,
    away: { short: 'ATL' }, home: { short: 'CLE' }, why: '12 mph wind <script>', reasoning: [] },
  { sport: 'ncaam', pick_key: 'ncaam-403-runline-home', label: 'Arkansas -22.5', price: 105, recommended: false,
    away: { name: 'UT Arlington' }, home: { name: 'Arkansas' } },
];

describe('slip formatting', () => {
  it('formats prices, matchups and the summary line', () => {
    expect(fmtPrice(105)).toBe('+105');
    expect(fmtPrice(null)).toBeNull();
    expect(priceText(items[0])).toBe('-110 at the consensus line');
    expect(priceText(items[1])).toBe('-110 at Circa Sports');
    expect(priceText(items[2])).toBe('+105');
    expect(matchupText(items[1])).toBe('ATL at CLE');
    expect(slipSummary(items)).toBe('3 picks across 3 sports');
    expect(slipSummary([items[0]])).toBe('1 pick');
    expect(slipSummary([])).toBe('No picks yet');
    expect(winChanceText(0.542)).toBe('54.2%');
    expect(winChanceText(54)).toBeNull();
  });
  it('shows a game time in the reader zone and nothing for a bad date', () => {
    expect(startText('2026-12-13T20:30Z', 'America/Los_Angeles')).toMatch(/Dec 13.*12:30.*PST/);
    expect(startText('nope')).toBeNull();
  });
});

describe('bet slip email', () => {
  const html = renderHTML({ items, userId: 'u1', timeZone: 'America/New_York' });
  it('carries every pick from every sport with its reasoning', () => {
    expect(getSubject({ items })).toBe('Your bet slip: 3 picks across 3 sports');
    for (const t of ['Over 223.5', 'Under 36', 'Arkansas -22.5', 'NBA', 'NFL', 'College basketball', 'Neither team played last night.', '54.2% win chance', 'Lean, not a pick']) {
      expect(html).toContain(t);
    }
  });
  it('does not repeat the lead sentence and escapes pick text', () => {
    expect(html.split('Our projection is 231.2.').length - 1).toBe(1);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
  it('links back to the slip and has a plain-text version', () => {
    expect(html).toContain('/slip');
    expect(html).toContain('utm_campaign=bet_slip');
    const text = renderText({ items });
    expect(text).toContain('Under 36, -110 at Circa Sports');
    expect(text).toContain('- Neither team played last night.');
  });
});

describe('slip email endpoint helpers', () => {
  it('accepts only a real time zone', () => {
    expect(safeTimeZone('America/Chicago')).toBe('America/Chicago');
    expect(safeTimeZone('Not/AZone')).toBeUndefined();
    expect(safeTimeZone({})).toBeUndefined();
  });
  it('takes sport and key from the row, not from the saved snapshot', () => {
    expect(rowToItem({ sport: 'nba', pick_key: 'a', snapshot: { sport: 'nfl', pick_key: 'x', label: 'Over 1' } }))
      .toEqual({ sport: 'nba', pick_key: 'a', label: 'Over 1' });
    expect(rowToItem({ sport: 'nba', pick_key: 'a', snapshot: null })).toEqual({ sport: 'nba', pick_key: 'a' });
  });
});
