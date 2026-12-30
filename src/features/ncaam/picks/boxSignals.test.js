import { describe, it, expect } from 'vitest';
import { createBoxTracker, boxFeatures, boxEdge, fitBox, edgeOf, BOX_FEATURES, BOX_COEF, BOX_MEAN } from './boxSignals.js';
import { buildNcaamPicks, NCAAM_DEFAULT_CONFIG } from './buildNcaamPicks.js';
import { applyLocks } from './locks.js';
import { totalProbs, spreadProbs } from './distribution.js';
import { buildRatings } from './ratings.js';
import { WIN_RATING_PARAMS, winProjection, TOTAL_BIAS } from './winModel.js';
import { projectGame } from './ratings.js';
import { team, book, game, roundRobin } from './fixtures.js';
import { buildBoxNotes, easternDay } from '../../../../api/_lib/ncaamBox.js';
import { consensusRows, lineHistoryRow } from '../../../../api/_lib/ncaamPicksBuilder.js';
import { dueInterval } from '../../../../api/cron/ncaam/build-picks.js';
import { buildSignalScorecard } from '../../picks/signals.js';

const NOW = new Date('2026-11-30T20:05:00Z'); // the fixtures tip at 7 PM Eastern that day
const five = (skip = null) => ['a', 'b', 'c', 'd', 'e', 'f'].filter((k) => k !== skip).map((k, i) => ({ id: k, name: `Player ${k}`, min: 32, pts: 20 - 2 * i }));
const shot = { tpm: 7, tpa: 20, ftm: 14, fta: 20 };

function season(n, last = {}) {
  const t = createBoxTracker();
  for (let i = 0; i < n; i += 1) t.update({ team: 'x', day: 100 + 3 * i, margin: 5, own: shot, opp: shot, players: five(), ...(i === n - 1 ? last : {}) });
  return t.note('x');
}

describe('college box score tracker', () => {
  it('needs five games and a box score for the last one', () => {
    expect(season(4)).toBeNull();
    expect(season(5)).toMatchObject({ games: 5, star: 0, outPts: 0, luck: 0, ft: 0, lastMar: 5 });
    expect(season(6, { players: [] })).toBeNull();
  });

  it('knows the leading scorer sat out the last game, and not one who came back', () => {
    const n = season(8, { players: five('a') });
    expect(n.star).toBe(1);
    expect(n.outPts).toBe(20);
    expect(n.out[0]).toEqual({ name: 'Player a', ppg: 20 });
    const t = createBoxTracker();
    for (let i = 0; i < 8; i += 1) t.update({ team: 'x', day: i, margin: 1, own: shot, opp: shot, players: five(i === 6 ? 'a' : null) });
    expect(t.note('x').star).toBe(0);
  });

  it('counts opponents shooting hot as bad luck and its own as good luck', () => {
    const t = createBoxTracker();
    for (let i = 0; i < 10; i += 1) t.update({ team: 'x', day: i, margin: 0, own: { ...shot, tpm: 5 }, opp: { ...shot, tpm: 9 }, players: five() });
    expect(t.note('x').luck).toBeCloseTo(12, 5); // four threes a game
  });
});

describe('college box score edge', () => {
  const flat = { luck: 0, ft: 0, star: 0, outPts: 0, lastMar: 0, lastDay: 1 };
  it('mirrors when home and away swap, apart from the averages it is measured from', () => {
    const a = boxFeatures({ home: { ...flat, luck: 10 }, away: flat, day: 5, projMargin: 4, spreadHome: -4 });
    const b = boxFeatures({ home: flat, away: { ...flat, luck: 10 }, day: 5, projMargin: -4, spreadHome: 4 });
    const zero = Object.fromEntries(BOX_FEATURES.map((k) => [k, 0]));
    expect(edgeOf(a, BOX_COEF, zero)).toBeCloseTo(-edgeOf(b, BOX_COEF, zero), 9);
  });

  it('fades a team without its star last time and one that played yesterday', () => {
    const e = boxEdge({ home: { ...flat, star: 1, outPts: 18, lastDay: 9 }, away: flat, day: 10, projMargin: 0, spreadHome: 0 });
    expect(e).toMatchObject({ side: 'away', call: true });
    expect(e.reasons.slice(0, 2).sort()).toEqual(['b2b', 'outPts']);
    expect(boxEdge({ home: null, away: flat, day: 10, projMargin: 0, spreadHome: 0 })).toBeNull();
  });

  it('caps the ratings gap, and recovers weights it is given', () => {
    expect(boxFeatures({ home: flat, away: flat, day: 5, projMargin: 30, spreadHome: 0 }).gap).toBe(8);
    const rows = [];
    for (let i = 0; i < 4000; i += 1) {
      const f = Object.fromEntries(BOX_FEATURES.map((k, j) => [k, Math.sin(i * (j + 1.37))]));
      rows.push({ f, y: 3 * f.luck - 2 * f.b2b });
    }
    const { coef } = fitBox(rows, { ridge: 0 });
    expect(coef.luck).toBeCloseTo(3, 2);
    expect(coef.b2b).toBeCloseTo(-2, 2);
    expect(coef.star).toBeCloseTo(0, 2);
    expect(Object.keys(BOX_MEAN).sort()).toEqual([...BOX_FEATURES].sort());
  });
});

describe('box score notes from the files', () => {
  const now = new Date('2026-11-30T14:00:00Z');
  const schedules = [], teamBox = [], playerBox = [];
  const add = (id, date, home, away, done = true) => {
    schedules.push({ id, game_date: date, home_id: home, away_id: away, home_score: done ? 80 : 0, away_score: done ? 70 : 0, status_type_completed: done, neutral_site: false });
    if (!done) return;
    for (const t of [home, away]) {
      teamBox.push({ game_id: id, team_id: t, three_point_field_goals_made: 7, three_point_field_goals_attempted: 20, free_throws_made: 14, free_throws_attempted: 20 });
      five().forEach((p, i) => playerBox.push({ game_id: id, team_id: t, athlete_id: t * 10 + i, athlete_display_name: p.name, minutes: p.min, points: p.pts }));
    }
  };
  for (let i = 0; i < 6; i += 1) { add(100 + i, `2026-11-${10 + 3 * i}`, 1, 2); add(200 + i, `2026-11-${10 + 3 * i}`, 3, 4); }
  add(300, '2026-11-29', 3, 9, false); // played last night, no result on file yet
  add(301, '2026-11-30', 1, 2); // today: must not be read
  it('reads games before today and leaves out a team whose last result has not posted', () => {
    const b = buildBoxNotes({ schedules, teamBox, playerBox }, { now });
    expect(b.notes['1']).toMatchObject({ games: 6, lastMar: 10 });
    expect(b.notes['2'].lastMar).toBe(-10);
    expect(b.notes['3']).toBeUndefined();
    expect(b.notes['4']).toBeDefined();
    expect(b.dataThrough).toBe('2026-11-25');
    expect(b.ok).toBe(false); // four teams is not a field
    expect(easternDay(new Date('2026-12-01T03:00:00Z'))).toBe(easternDay(now));
  });
});

describe('engine v2.4.0', () => {
  const duke = team('duke-blue-devils', 'Duke', { espnId: '150' });
  const kansas = team('kansas-jayhawks', 'Kansas', { espnId: '2305' });
  const flatBooks = ['fanduel', 'draftkings', 'betmgm', 'caesars', 'espnbet', 'betrivers'].map((k) => book(k));
  const results = roundRobin({ 'duke-blue-devils': [8, -6], 'kansas-jayhawks': [4, -2], c: [0, 0], d: [-3, 2], e: [-4, 3], f: [-5, 3] });
  const ratings = buildRatings(results, { ridge: 0.5 });
  const winRatings = buildRatings(results, { ...WIN_RATING_PARAMS, ridge: 0.5 });
  const today = easternDay(NOW);
  const calm = { games: 9, luck: 0, ft: 0, star: 0, outPts: 0, lastMar: 0, lastDay: today - 3, out: [] };
  const box = (home, away, asOf = '2026-11-30T14:00:00Z') => ({ ok: true, asOf, notes: { 150: { ...calm, ...home }, 2305: { ...calm, ...away } } });
  const small = { featured: false };

  it('prices totals on the measured spread of results', () => {
    expect(totalProbs(147, 145.5, 'over').win).toBeCloseTo(0.536, 3);
    expect(spreadProbs(8, -6.5, 'home').win).toBeCloseTo(0.554, 3);
  });

  it('keeps a game with a locked pick on the board after the edge is gone', () => {
    const g = game(7, duke, kansas, flatBooks, small);
    const gone = buildNcaamPicks({ games: [g], ratings, now: NOW });
    expect(gone.byGame).toHaveLength(0);
    const keep = { counts: { '2026-11-30': 1 }, keys: ['7|total'] };
    const board = buildNcaamPicks({ games: [g], ratings, now: NOW, lockedHeroes: keep });
    expect(board.byGame.map((x) => x.gameId)).toEqual(['7']);
    const row = { game_id: '7', market_type: 'total', selection_side: 'under', line_value: 147, price_american: -110, tier: 'tier2', book: 'Slow', locked_at: '2026-11-30T15:00:00Z', pick_key: 'ncaam-7-total-under', payload: { id: 'ncaam-7-total-under', gameId: '7', market: { type: 'total', line: 147 }, conviction: { score: 63 } } };
    applyLocks(board, [row]);
    expect(board.heroPicks.map((p) => p.id)).toEqual(['ncaam-7-total-under']);
    // Even with every book off the board.
    expect(buildNcaamPicks({ games: [game(7, duke, kansas, [], small)], ratings, now: NOW, lockedHeroes: keep }).byGame).toHaveLength(1);
  });

  it('does not recommend a better number at a price that eats it', () => {
    const at = (price) => buildNcaamPicks({ games: [game(1, duke, kansas, [...flatBooks, book('slow', { total: 147, tp: [-100 - (120 + price), price] })])], ratings, now: NOW });
    expect(at(-110).heroPicks.map((p) => p.id)).toEqual(['ncaam-1-total-under']);
    expect(at(-125).heroPicks).toHaveLength(0);
    for (const p of at(-110).heroPicks) expect(p.ev).toBeGreaterThanOrEqual(NCAAM_DEFAULT_CONFIG.minEv);
  });

  it('writes the box score side as a graded lean on any game, never as a pick', () => {
    const g = game(3, duke, kansas, flatBooks, small);
    const notes = box({ star: 1, outPts: 18, lastDay: today - 1, out: [{ name: 'Star Guard', ppg: 18 }] }, {});
    const board = buildNcaamPicks({ games: [g], ratings, winRatings, now: NOW, box: notes });
    expect(board.heroPicks).toHaveLength(0);
    const p = board.fullSlatePicks.find((x) => x.market.type === 'runline');
    expect(p).toMatchObject({ pickRole: 'tracking', tier: 'tracking', lowSignalReason: 'box_shadow', marketEdge: null });
    expect(p.selection.side).toBe('away');
    expect(p.betScore.components.signal).toBe('ncaam_box');
    expect(p.betScore.components.measure.box.side).toBe('away');
    expect(p.rationale.bullets.join(' ')).toMatch(/Star Guard/);
    expect(p.why).toMatch(/575-508/);
    expect(p.conviction.score).toBeLessThanOrEqual(49);
    // Yesterday's notes do not describe today's game.
    expect(buildNcaamPicks({ games: [g], ratings, winRatings, now: NOW, box: { ...notes, asOf: '2026-11-29T14:00:00Z' } }).fullSlatePicks).toHaveLength(0);
  });

  it('leaves a recommended spread alone and notes which side the box scores took', () => {
    const notes = box({ star: 1, outPts: 18, lastDay: today - 1 }, {});
    const board = buildNcaamPicks({ games: [game(4, duke, kansas, [...flatBooks, book('slow', { spread: -5 })])], ratings, winRatings, now: NOW, box: notes });
    expect(board.heroPicks.map((p) => p.id)).toEqual(['ncaam-4-runline-home']);
    expect(board.heroPicks[0].betScore.components.measure.box.side).toBe('away');
    expect(board.fullSlatePicks.filter((p) => p.market.type === 'runline')).toHaveLength(1);
  });

  it('takes the lean toward overs out of the ratings total, and leaves the margin alone', () => {
    const m = { home: 'duke-blue-devils', away: 'kansas-jayhawks', neutral: false };
    const raw = projectGame(m, winRatings, { minGamesToProject: 1 });
    const fixed = winProjection(m, winRatings);
    expect(raw.total - fixed.total).toBeCloseTo(TOTAL_BIAS, 5);
    expect(fixed.margin).toBe(raw.margin);
    expect(fixed.homePoints + fixed.awayPoints).toBeCloseTo(fixed.total, 0);
  });

  it('snapshots and records every upcoming game with a line, on the board or not', () => {
    const rows = consensusRows([game(1, duke, kansas, flatBooks, small), game(2, duke, kansas, []), game(3, duke, kansas, flatBooks, { status: 'live' })]);
    expect(rows.map((r) => r.gameId)).toEqual(['1']);
    expect(rows[0].market.spreadHome).toBe(-6.5);
    const h = lineHistoryRow(rows[0], winRatings, null);
    expect(h).toMatchObject({ gameId: '1', spreadHome: -6.5, total: 145.5 });
    expect(h.projMargin).toBeGreaterThan(0);
    // One early book is not a market yet.
    const early = consensusRows([game(1, duke, kansas, flatBooks.slice(0, 2))])[0];
    expect(lineHistoryRow(early, winRatings, null)).toMatchObject({ spreadHome: null, total: null });
  });

  it('builds every ten minutes when any game is about to tip', () => {
    const t = Date.parse('2026-12-01T00:00:00Z');
    const g = (min, featured) => ({ status: 'upcoming', featured, startTime: new Date(t + min * 60000).toISOString() });
    expect(dueInterval([g(30, false)], t)).toBe(10);
    expect(dueInterval([g(90, false)], t)).toBe(30);
    expect(dueInterval([g(90, true)], t)).toBe(10);
    expect(dueInterval([], t)).toBe(60);
  });

  it('grades the trial on its own and never puts it on probation', () => {
    const row = (i, status, o = {}) => ({ sport: 'ncaam', game_id: String(i), slate_date: '2027-01-02', market_type: 'runline', selection_side: 'home', tier: 'tracking', model_version: 'ncaam-picks-v2.4.0', status, bet_score_components: { signal: 'ncaam_box' }, ...o });
    const hero = (i, status, side) => row(i, status, { tier: 'tier2', bet_score_components: { signal: 'ncaam_spread', measure: { box: { side, pts: 1.2 } } } });
    const card = buildSignalScorecard([row(1, 'won'), row(2, 'lost'), hero(3, 'won', 'home'), hero(4, 'lost', 'away')]);
    expect(card.signals.ncaam_box).toMatchObject({ record: { won: 1, lost: 1, push: 0 }, probation: false, held: true });
    expect(card.tests.box_signals.ncaam).toMatchObject({ agree: { won: 1, lost: 0 }, disagree: { won: 0, lost: 1 } });
  });
});
