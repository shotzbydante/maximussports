/**
 * The long-form reasoning saved with every NBA pick (v2/reasoning.js).
 */

import { describe, it, expect } from 'vitest';
import { buildNbaPicksV2, NBA_DEFAULT_CONFIG } from './buildNbaPicksV2.js';
import { nbaReasoning, restSentence } from './reasoning.js';
import { CALIBRATION, shrunkProbability } from './outcome.js';
import { nbaPickSummary, maximusPicks } from '../pickSummary.js';

const form = (slug, pf, pa, sample = 5) => ({
  teamSlug: slug, sample, recentScoringAvg: pf, recentAllowedAvg: pa, recentTotalAvg: pf + pa, recentMarginAvg: pf - pa, marginVolatility: 8,
});

const TOTAL_PICK = {
  id: 'g-1-total-over',
  gameId: 'g-1',
  market: { type: 'total', line: 224.5, priceAmerican: -110 },
  priceSource: 'Consensus (4 books)',
  selection: { side: 'over', label: 'Over 224.5' },
  matchup: { awayTeam: { slug: 'nyk', name: 'New York Knicks' }, homeTeam: { slug: 'bos', name: 'Boston Celtics' } },
  modelSource: 'team_recent_v1',
  totalDebug: { marketTotal: 224.5, fairTotal: 231.2, delta: 6.7 },
  awayTeamForm: form('nyk', 118, 114),
  homeTeamForm: form('bos', 120, 111),
  totalsTrendAgreement: { agreement: 'agree' },
};

describe('nba reasoning', () => {
  it('gives a recommended total the projection, both teams, the record, the price and what is missing', () => {
    const rec = CALIBRATION.liveTotals.tier1;
    const prob = shrunkProbability(rec);
    const r = nbaReasoning(TOTAL_PICK, { kind: 'total', tier: 'tier1', prob, record: rec, rest: { homePlayedYesterday: true, awayPlayedYesterday: false } });
    expect(r.bullets.length).toBeGreaterThanOrEqual(6);
    const text = r.bullets.join(' ');
    expect(text).toMatch(/Our projection is 231\.2 points, from each team’s recent scoring, against a total of 224\.5: 6\.7 higher\./);
    expect(text).toMatch(/Knicks’ last 5 games averaged 232 combined points and the Celtics’ last 5 averaged 231/);
    expect(text).toMatch(/Both teams’ recent games have run over this number/);
    expect(text).toMatch(new RegExp(`Top Play NBA totals have gone ${rec.won}-${rec.lost} `));
    expect(text).toMatch(new RegExp(`Win chance ${(prob * 100).toFixed(1)}%`));
    expect(text).toMatch(/The Celtics played last night and the Knicks did not\./);
    expect(text).toMatch(/Price -110, the consensus of 4 books/);
    expect(text).toMatch(/not tonight’s injury report/);
    expect(r.why).toMatch(/Our projection is 231\.2 points against a total of 224\.5, and both teams’ recent games have run over it\./);
    expect(r.whyShort).toBe('Projection 231.2, total 224.5');
  });

  it('never states a number the pick does not carry', () => {
    const bare = { market: { type: 'total', line: 224.5 }, selection: { side: 'under', label: 'Under 224.5' }, matchup: {} };
    const r = nbaReasoning(bare, { kind: 'total', tier: 'tier2', prob: 0.54, record: { won: 19, lost: 12 } });
    for (const b of r.bullets) expect(b).not.toMatch(/undefined|NaN|null/);
    expect(r.bullets.join(' ')).not.toMatch(/projection|Price/i);
    expect(r.why).toMatch(/^Under 224\.5\./);
  });

  it('leads a lean with why it is not a pick', () => {
    const r = nbaReasoning(TOTAL_PICK, { kind: 'total' });
    expect(r.bullets[0]).toMatch(/^A lean, not a pick/);
    expect(r.bullets.join(' ')).not.toMatch(/Win chance/);
  });

  it('says who played last night only when someone did', () => {
    expect(restSentence(null, 'Knicks', 'Celtics')).toBeNull();
    expect(restSentence({ homePlayedYesterday: false, awayPlayedYesterday: false }, 'Knicks', 'Celtics')).toBeNull();
    expect(restSentence({ homePlayedYesterday: true, awayPlayedYesterday: true }, 'Knicks', 'Celtics')).toMatch(/Both teams/);
    expect(restSentence({ homePlayedYesterday: false, awayPlayedYesterday: true }, 'Knicks', 'Celtics')).toBe('The Knicks played last night and the Celtics did not.');
  });

  it('explains the rest spot with its record against the close, era by era', () => {
    const rec = CALIBRATION.restSpot;
    const pick = { ...TOTAL_PICK, market: { type: 'runline', line: 4.5, priceAmerican: -108 }, selection: { side: 'away', label: 'NYK +4.5' } };
    const r = nbaReasoning(pick, { kind: 'spread', tier: null, prob: shrunkProbability(rec), record: rec, driver: 'rest', rest: { homePlayedYesterday: true, awayPlayedYesterday: false } });
    const text = r.bullets.join(' ');
    expect(text).toMatch(/805-764/);
    expect(text).toMatch(/52\.5% \(2012 to 2015\), 48\.5% \(2016 to 2019\), 50\.6% \(2020 to 2023\) and 53\.1% since/);
    expect(text).toMatch(/Lately, the Knicks are plus 4 a game over their last 5 and the Celtics are plus 9 a game over their last 5\./);
  });
});

describe('nba reasoning on the board', () => {
  const NBA = [['uta', 'lal'], ['okc', 'ind'], ['bkn', 'min'], ['mil', 'tor'], ['por', 'phi']];
  const games = NBA.map(([away, home], i) => ({
    gameId: `g-${i}`,
    startTime: new Date(Date.now() + (i + 2) * 3600 * 1000).toISOString(),
    status: 'upcoming',
    gameState: { isLive: false, isFinal: false },
    teams: {
      away: { slug: away, name: away.toUpperCase(), abbrev: away.toUpperCase() },
      home: { slug: home, name: home.toUpperCase(), abbrev: home.toUpperCase() },
    },
    market: { moneyline: { away: +160, home: -190 }, pregameSpread: -4.5, pregameTotal: 224.5, totalPrices: { over: -110, under: -110 }, booksCount: 4 },
    model: { confidence: 0.7, fairTotal: 233.5, fairTotalSource: 'team_recent_v1', awayTeamForm: form(away, 119, 115), homeTeamForm: form(home, 121, 114) },
    signals: { importanceScore: 60, watchabilityScore: 50, marketDislocationScore: 55 },
  }));

  it('saves at least five lines of reasoning with every recommended NBA pick', () => {
    const r = buildNbaPicksV2({ games, config: NBA_DEFAULT_CONFIG, gameContext: { 'g-3': { rest: { homePlayedYesterday: true, awayPlayedYesterday: false } } } });
    const picks = maximusPicks(r);
    expect(picks.length).toBeGreaterThan(0);
    for (const p of picks) {
      expect(p.rationale.bullets.length).toBeGreaterThanOrEqual(5);
      expect(p.rationale.pickRole).toBe('hero');
      for (const b of p.rationale.bullets) expect(b).not.toMatch(/undefined|NaN|null/);
    }
    const total = picks.find((p) => p.market.type === 'total');
    expect(nbaPickSummary(total)).toMatch(/Our projection is 233\.5 points against a total of 224\.5/);
    expect(nbaPickSummary(total)).not.toMatch(/^Model leans/);
    expect(total.rationale.why).toBe(total.outcome.why);
  });

  it('gives every lean and winner call more than its headline', () => {
    const r = buildNbaPicksV2({ games, config: NBA_DEFAULT_CONFIG });
    for (const p of r.fullSlatePicks) {
      expect(p.rationale.bullets.length).toBeGreaterThanOrEqual(2);
      for (const b of p.rationale.bullets) expect(b).not.toMatch(/undefined|NaN|null/);
    }
  });
});
