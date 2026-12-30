import { describe, expect, it } from 'vitest';
import { breakEven, driverTag, testedLine, whyLines, whyShort } from './why.js';
import { buildTeaseCaption, buildTeaseDeck, chooseTease } from './formats.js';
import { buildBoardCaption, buildBoardDeck } from './board.js';
import { buildPreviewCaption, buildPreviewDeck } from './preview.js';
import { EXPLAINERS, EXPLAINER_KEYS, buildExplainerCaption, buildExplainerDeck, nextExplainer } from './explainers.js';
import { findVoiceIssues } from '../../../src/features/contentStudio/voice.js';
import fixture from './preview.fixture.json';

const NBA_TOTAL = [
  'Our projection is 222.5 points, from each team’s scoring and defense over the season, against a total of 218: 4.5 higher.',
  'The Pelicans’ last 3 games averaged 211 combined points and the Pistons’ last 3 averaged 218.',
  'Only one of the two teams’ recent games points over, so the two do not fully agree.',
  'Pelicans, last 3 games: 101 scored and 110 allowed a game.',
  'Recommended NBA totals have gone 42-29 (59.2%) this season, graded live. Win chance 53.8% after shrinking that record toward 50%.',
  'Price -110, the consensus of 7 books. Your book may differ, so take it only near that number.',
  'The model counts who sat out each team’s last game, not tonight’s injury report, so check the report on this game before tip.',
];
const AGREE = [
  'Two of our three spread signals point to the Knicks -4.5, and none point the other way.',
  'The Jazz were the more short-handed team in their last game. Teams coming off a short-handed game have covered less often than the line expects.',
  'Opponents have shot unusually well from three against the Knicks over the last ten games. That tends to even out, and the line has not fully caught up.',
  'Since 2012, when two or more of these agree and none disagrees, that side has covered the closing spread 539-446 (54.7%). Win chance 54.3% after shrinking that toward 50%. A bet needs 52.4% to break even.',
  'Price -110, the consensus of 7 books. Your book may differ, so take it only near that number.',
];
const now = new Date('2026-12-30T18:00:00Z');
const agreePick = {
  id: 's1', sport: 'nba', slate_date: '2026-12-30', game_id: 'g1', tier: 'tier2', market_type: 'runline', selection_side: 'away', line_value: -4.5,
  price_american: -110, away_team_slug: 'nyk', home_team_slug: 'uta', start_time: '2026-12-31T02:00:00Z', bet_score: 0.74, model_prob: 0.543, implied_prob: null,
  locked_at: '2026-12-30T17:00:00Z', created_at: '2026-12-30T17:00:00Z', status: 'pending', top_signals: AGREE,
  rationale: { whyShort: 'Signals agree, 54% to cover' }, payload: { outcome: { driver: 'agree' }, modelSource: 'signal_agree_v1' },
};

describe('whyLines', () => {
  it('keeps the read and the tested record, and drops the price and injury lines', () => {
    const lines = whyLines({ top_signals: NBA_TOTAL }, 3);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/^Our projection is 222\.5/);
    expect(lines.some((l) => /42-29/.test(l))).toBe(true);
    expect(lines.join(' ')).not.toMatch(/Price|injury|after shrinking/);
  });

  it('gives the agreement pick its signal line and its record against the closing spread', () => {
    const [lead, tested] = whyLines({ top_signals: AGREE }, 2);
    expect(lead).toMatch(/Two of our three spread signals/);
    expect(tested).toBe('Since 2012, when two or more of these agree and none disagrees, that side has covered the closing spread 539-446 (54.7%).');
    expect(testedLine({ top_signals: AGREE })).toBe(tested);
  });

  it('reads the board\'s own pick shape and an empty pick', () => {
    expect(whyLines({ pick: { topSignals: ['One.', 'Price -110.'] } })).toEqual(['One.']);
    expect(whyLines({})).toEqual([]);
    expect(whyLines(null)).toEqual([]);
  });

  it('names the kind of pick and its short reason', () => {
    expect(driverTag(agreePick)).toBe('Signals agree');
    expect(driverTag({ payload: { outcome: { driver: 'wind' } } })).toBe('Wind under');
    expect(driverTag({ payload: {} })).toBeNull();
    expect(whyShort(agreePick)).toBe('Signals agree, 54% to cover');
    expect(whyShort({ rationale: { why: 'Our projection is 214 against 220. More.' } })).toBe('Our projection is 214 against 220');
  });

  it('turns a price into its break-even chance', () => {
    expect(breakEven(-110)).toBeCloseTo(0.5238, 4);
    expect(breakEven(150)).toBeCloseTo(0.4, 4);
    expect(breakEven(null)).toBeCloseTo(0.5238, 4);
  });
});

describe('the new engines in the posts', () => {
  it('teases an NBA pick that stores no implied chance, with the tested record', () => {
    expect(chooseTease([agreePick], now)?.id).toBe('s1');
    const deck = buildTeaseDeck({ sport: 'nba', slateDate: '2026-12-30', pick: agreePick, now });
    expect(deck.breakEven).toBeCloseTo(0.5238, 4);
    expect(deck.tag).toBe('Signals agree');
    expect(deck.reasons[1]).toMatch(/539-446/);
    const caption = buildTeaseCaption(deck);
    expect(caption.split('\n')[0]).toMatch(/^🎯 .* -4\.5/);
    expect(caption).toContain('🧠 Why: Two of our three spread signals');
    expect(caption).toContain('What -110 implies: 52.4%');
    expect(caption.match(/👇/g)).toHaveLength(1);
    expect(findVoiceIssues(caption)).toEqual([]);
  });

  it('says why the top pick leads the Top 5', () => {
    const picks = [0, 1, 2].map((i) => ({ ...agreePick, id: `p${i}`, game_id: `g${i}`, model_prob: 0.543 - i / 1000 }));
    const deck = buildBoardDeck({ date: '2026-12-30', picks, now });
    expect(deck.top.reasons).toHaveLength(3);
    expect(deck.top.reasons.join(' ')).toMatch(/539-446/);
    const caption = buildBoardCaption(deck);
    expect(caption).toContain('🧠 Why it leads: Two of our three spread signals');
    expect(caption).toContain('Recommended, signals agree, 54.3% win chance');
    expect(caption.match(/👇/g)).toHaveLength(1);
  });

  it('carries a game\'s early pick into the NFL preview, apart from the recommended picks', () => {
    const g = Array.isArray(fixture) ? fixture[0] : (fixture.game ?? fixture);
    const base = buildPreviewDeck({ game: g, date: g.startTime.slice(0, 10), now: new Date(Date.parse(g.startTime) - 36e5 * 30) });
    expect(base.early).toEqual([]);
    const early = [{ gameId: g.gameId, market: 'runline', side: 'away', openLine: -3.5, nowLine: -4.5, state: 'gone', label: 'x' }, { gameId: g.gameId, market: 'total', side: 'under', openLine: 47, nowLine: 47, state: 'open', label: 'y' }];
    const deck = buildPreviewDeck({ game: { ...g, early }, date: g.startTime.slice(0, 10), now: new Date(Date.parse(g.startTime) - 36e5 * 30) });
    expect(deck.early.map((e) => [e.call, e.state])).toEqual([[`${deck.away.name} +3.5`, 'gone'], ['Under 47', 'open']]);
    const caption = buildPreviewCaption(deck);
    expect(caption).toContain('⏱ Early pick (a call at the opening number, tracked apart from recommended picks):');
    expect(caption).toContain('Under 47, still at that number.');
    expect(caption.match(/👇/g)).toHaveLength(1);
  });

  it('explains the closing-line test, signal agreement and early picks', () => {
    expect(EXPLAINER_KEYS.slice(0, 5)).toEqual(['how_we_pick', 'graded_public', 'tiers', 'variance', 'units']);
    expect(EXPLAINER_KEYS).toContain('signals_agree');
    expect(nextExplainer('units')).toBe('signals_agree');
    expect(nextExplainer('early_picks')).toBe('how_we_pick');
    expect(JSON.stringify(EXPLAINERS.tiers)).not.toMatch(/Tier 3/);
    for (const topic of EXPLAINER_KEYS) {
      const deck = buildExplainerDeck({ topic, slateDate: '2026-12-30' });
      expect(deck.pages.length).toBeGreaterThanOrEqual(3);
      for (const p of deck.pages) expect(p.body.length).toBeLessThanOrEqual(190);
      expect(findVoiceIssues(buildExplainerCaption(deck))).toEqual([]);
    }
  });
});
