import { describe, expect, it } from 'vitest';
import { findVoiceIssues } from '../../../src/features/contentStudio/voice.js';
import { MIN_CLOSE_PICKS, buildBeatCloseCaption, buildBeatCloseDeck, buildBeatCloseXText, closeRows, summarizeClose } from './beatClose.js';
import { slidesFor } from './formatSlides.js';
import { SPORTS } from './calledIt.js';
import { pickXSlides } from '../../../src/features/social/calledItStyle.js';
import { xLength, X_TEXT_TARGET } from './x.js';

const NOW = new Date('2026-12-15T18:00:00Z');
let n = 0;
function pick(o = {}) {
  n += 1;
  return {
    id: `c${n}`, sport: o.sport ?? 'ncaam', game_id: `g${n}`, tier: 'tier2', market_type: o.market ?? 'total', selection_side: o.side ?? 'under',
    line_value: o.line ?? 144, closing_line: o.close ?? 142.5, clv_points: o.clv ?? 1.5, price_american: -110,
    away_team_slug: 'duke', home_team_slug: 'unc', locked_at: '2026-12-10T18:00:00Z', status: 'won',
  };
}
const week = () => [
  pick({ clv: 3.5, line: 221.5, close: 218, sport: 'nba' }), pick({ clv: 1.5 }), pick({ clv: 1 }), pick({ clv: 1, market: 'runline', side: 'home', line: 3.5, close: 2.5 }),
  pick({ clv: 0.5 }), pick({ clv: 0 }), pick({ clv: -1.5, line: 156, close: 154.5, side: 'over' }), pick({ clv: 2 }),
];

describe('Beat the Close', () => {
  it('counts picks that beat, matched and missed the close', () => {
    const s = summarizeClose(closeRows(week()));
    expect(s.all).toMatchObject({ n: 8, beat: 6, same: 1, worse: 1 });
    expect(s.all.avg).toBe(1);
    expect(s.bySport.map((x) => x.sport)).toEqual(['nba', 'ncaam']);
    expect(s.skip).toBeNull();
  });

  it('makes no post for a thin week or one that closed worse more often than better', () => {
    expect(buildBeatCloseDeck({ slateDate: '2026-12-14', picks: week().slice(0, MIN_CLOSE_PICKS - 1), now: NOW }).skip).toBe('too_few_closed');
    const bad = week().map((p) => ({ ...p, clv_points: -Math.abs(p.clv_points) - 0.5 }));
    expect(buildBeatCloseDeck({ slateDate: '2026-12-14', picks: bad, now: NOW }).skip).toBe('did_not_beat_close');
  });

  const deck = buildBeatCloseDeck({ slateDate: '2026-12-14', picks: week(), now: NOW });

  it('builds a week, best first, with the ones that closed worse kept', () => {
    expect(deck.kind).toBe('beat_close');
    expect(deck.day).toBe('Dec 8–14');
    expect(deck.best[0]).toMatchObject({ pick: 'Under 221.5', locked: '221.5', closed: '218', clv: 3.5 });
    expect(deck.short.map((r) => r.clv)).toEqual([-1.5]);
    expect(deck.best.find((r) => r.market === 'runline')).toMatchObject({ locked: '+3.5', closed: '+2.5' });
  });

  it('leads with the number, explains it, names the misses and passes the voice check', () => {
    const c = buildBeatCloseCaption(deck);
    expect(c.split('\n')[0]).toMatch(/^📉 6 of 8 recommended picks beat the closing line, Dec 8–14\. Average: \+1 pts a pick\./);
    expect(c).toMatch(/1 closed on a worse number/);
    expect(c).toMatch(/1-800-GAMBLER/);
    expect(findVoiceIssues(c)).toEqual([]);
    expect(c.trim().split('\n').at(-1).split(' ').filter((t) => t.startsWith('#')).length).toBeLessThanOrEqual(5);
    const x = buildBeatCloseXText(deck);
    expect(xLength(x)).toBeLessThanOrEqual(X_TEXT_TARGET);
    expect(x).toContain('utm_campaign=beat_the_close_20261214');
    expect(findVoiceIssues(x)).toEqual([]);
  });

  it('draws five slides, the ones that closed worse among them, and sends four to X', () => {
    const a = { font500: '', font700: '', font800: '', logo: '', mascot: null, logos: {} };
    const slides = slidesFor({ ...deck, style: { theme: 'paper' } }, a, SPORTS.nba);
    expect(slides.map((s) => s.name)).toEqual(['cover', 'clv', 'beat', 'short', 'cta']);
    expect(slides.find((s) => s.name === 'short').html).toContain('1 closed worse');
    expect(pickXSlides(slides.map((s) => s.name))).toEqual(['cover', 'beat', 'short', 'cta']);
  });
});
