import { describe, it, expect } from 'vitest';
import { nbaEvidence, nflEvidence, ncaamEvidence } from './evidence.js';

const allText = (ev) => ev.groups.flatMap((g) => g.lines.map((l) => l.text));

describe('pick evidence', () => {
  const NFL = {
    pickRole: 'hero', market: { type: 'total', line: 36, priceAmerican: -110 }, selection: { side: 'under', label: 'Under 36' },
    expectedTotal: 35.2, ev: 0.031, book: { title: 'Circa Sports' },
    outcome: { gap: -0.6, prob: 0.563, driver: 'wind', record: { won: 341, lost: 253 } },
    why: '12 mph wind is forecast. Unders in wind like that have won 341-253 (57.4%) since 2011.',
    rationale: { bullets: [
      'Locked Fri, 12:00 PM EST at -110 (Circa Sports). This is the ticket that gets graded.',
      '12 mph wind is forecast at Huntington Bank Field. Since 2011, unders in 10+ mph wind have won 341-253 (57.4%) when our projection also says under. Win chance 56.3%.',
      'Our projection is 35.2 points against a market of 36.',
      'Maximus ratings: ATL -3.3, CLE -2.0; projection CLE -4.6, total 35.2.',
      'Quarterback: Andy Dalton starts for ATL. Worth -2.2 points.',
      'Conditions: Outdoors at Huntington Bank Field: 12 mph wind, 48°F.',
      'Todd Monken is in his first season as a head coach. First-year coaches in that matchup are 488-503 against the spread since 2003 (49.2%).',
    ] },
  };

  it('keeps every NFL sentence, once, under a head', () => {
    const ev = nflEvidence(NFL);
    const text = allText(ev);
    for (const b of [NFL.why, ...NFL.rationale.bullets]) expect(text.filter((t) => t === b)).toHaveLength(1);
    const group = (re) => ev.groups.find((g) => g.lines.some((l) => re.test(l.text))).key;
    expect(group(/Win chance 56\.3%/)).toBe('read');
    expect(group(/^Our projection/)).toBe('read');
    expect(group(/^Locked/)).toBe('check');
    expect(group(/^Quarterback/)).toBe('check');
    expect(group(/^Maximus ratings/)).toBe('matchup');
    expect(group(/head coach/)).toBe('matchup');
  });

  it('draws the NFL projection and record from the pick, not from the text', () => {
    const ev = nflEvidence(NFL);
    expect(ev.groups.find((g) => g.key === 'read').chart).toMatchObject({ type: 'scale', line: 36, fair: 35.2 });
    expect(ev.groups.find((g) => g.key === 'record').chart).toMatchObject({ type: 'record', record: { won: 341, lost: 253 }, prob: 0.563 });
    expect(ev.stats.map((s) => s.value)).toEqual(['35.2', '341-253', '56.3%']);
  });

  it('adds the college market and ratings lines the picks page always showed', () => {
    const pick = {
      pickRole: 'hero', market: { type: 'runline', line: -1.5, priceAmerican: -108 }, selection: { side: 'home', label: 'McNeese -1.5' },
      ev: 0.024, modelProb: 0.536, outcome: { prob: 0.536, driver: 'market' }, book: { title: 'FanDuel' },
      rationale: { bullets: ['Win chance 53.6% at -1.5, from the consensus of 5 books with the vig removed.', 'Maximus ratings: McNeese by 3.1. Context only.'] },
    };
    const detail = {
      awayTeam: { name: 'Lamar' }, homeTeam: { name: 'McNeese' },
      market: { books: 5, spreadHome: -1.5, total: 141.5 },
      ratings: { teams: 365, away: { rating: -1.2, rank: 201 }, home: { rating: 4.4, rank: 96 } },
    };
    const ev = ncaamEvidence(pick, detail);
    expect(allText(ev)).toHaveLength(4);
    expect(allText(ev).join(' ')).toMatch(/Market consensus across 5 books: McNeese -1\.5, total 141\.5\./);
    expect(ev.groups.find((g) => g.key === 'matchup').chart.rows.map((r) => r.cells[0].v)).toEqual(['-1.2', '+4.4']);
    expect(ev.stats.map((s) => s.label)).toEqual(['Win chance', 'Graded price', 'Expected value']);
    // Without the board's detail the ticket still has its own lines.
    expect(allText(ncaamEvidence(pick))).toHaveLength(2);
  });

  it('returns nothing for a pick with no reasoning', () => {
    expect(nbaEvidence({ rationale: {} })).toBeNull();
    expect(nflEvidence({ rationale: { bullets: [] } })).toBeNull();
    expect(ncaamEvidence({ rationale: {} })).toBeNull();
  });

  it('marks an NBA lean as a coin flip and keeps its warning first', () => {
    const ev = nbaEvidence({
      pickRole: 'tracking', market: { type: 'total', line: 218 }, selection: { side: 'under' }, totalDebug: { marketTotal: 218, fairTotal: 215.5 },
      rationale: { sections: [{ key: 'lean', text: 'A lean, not a pick.' }, { key: 'projection', text: 'Our projection is 215.5 points.' }, { key: 'injuries', text: 'No injury report.' }] },
    });
    expect(ev.stats.at(-1)).toMatchObject({ value: '≈ 50%', tone: 'quiet' });
    expect(ev.groups[0].lines[0]).toMatchObject({ key: 'lean', tone: 'warn' });
    expect(ev.groups.find((g) => g.key === 'record')).toBeUndefined();
  });
});
