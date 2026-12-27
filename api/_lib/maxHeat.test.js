import { describe, it, expect } from 'vitest';
import { selectMaxHeat, heatFor, currentLine, heatPick, heatSummary, buildMaxHeat, publishMaxHeat, pickQuestions, cardQuestions, HEAT_TOP } from './maxHeat.js';
import { week } from '../seo/_fixtures/nflWeek.js';

const NOW = Date.parse('2026-11-28T20:00:00Z');
const KICK = '2026-11-29T18:00:00Z';
let seq = 0;
const row = (extra = {}) => ({
  id: `p${++seq}`, game_id: 'g1', market_type: 'runline', selection_side: 'home', line_value: '3.5', price_american: -110,
  tier: 'tracking', book: 'BetRivers', locked_at: '2026-11-28T18:00:00Z', bet_score: '0.5', rationale: { why: 'Lean only.' }, start_time: KICK, ...extra,
});
const game = (id) => week.games.find((g) => g.gameId === id);
const RAIDERS_BROWNS = game('401873086');
const SEAHAWKS_49ERS = game('401873091');
const withScore = (g, away, home, status, label) => ({
  ...g, status, state: { ...g.state, label, live: status === 'live', final: status === 'final' },
  teams: { away: { ...g.teams.away, score: away }, home: { ...g.teams.home, score: home } },
});

describe('selectMaxHeat', () => {
  const board = [
    row({ id: 'o38', game_id: 'a', market_type: 'total', selection_side: 'over', line_value: '38', tier: 'tier2', bet_score: '0.725' }),
    row({ id: 'mia', game_id: 'b', tier: 'tier3', bet_score: '0.646' }),
    row({ id: 'u42', game_id: 'c', market_type: 'total', selection_side: 'under', line_value: '42.5', tier: 'tier3', bet_score: '0.64' }),
    row({ id: 'o41', game_id: 'e', market_type: 'total', selection_side: 'over', line_value: '41.5', bet_score: '0.49' }),
    row({ id: 'ind', game_id: 'd', bet_score: '0.485' }),
    row({ id: 'lac', game_id: 'f', bet_score: '0.415', rationale: { why: 'Held back: a starting quarterback is in doubt.' } }),
    row({ id: 'ari', game_id: 'e', bet_score: '0.415' }),
    row({ id: 'no', game_id: 'h', bet_score: '0.34' }),
    row({ id: 'ml', game_id: 'i', market_type: 'moneyline', line_value: null, tier: 'tier1', bet_score: '0.9' }),
  ];
  it('takes three spreads and two totals, one a game, strongest first', () => {
    const ids = selectMaxHeat(board, { now: NOW }).map((r) => r.id);
    expect(ids).toEqual(['o38', 'mia', 'u42', 'ind', 'ari']);
  });
  it('leaves out moneylines, held-back picks, unlocked rows and games that have kicked off', () => {
    const ids = selectMaxHeat([
      ...board,
      row({ id: 'late', game_id: 'z', tier: 'tier1', bet_score: '0.99', start_time: '2026-11-28T18:00:00Z' }),
      row({ id: 'open', game_id: 'y', tier: 'tier1', bet_score: '0.99', locked_at: null }),
    ], { now: NOW }).map((r) => r.id);
    expect(ids).not.toContain('ml');
    expect(ids).not.toContain('lac');
    expect(ids).not.toContain('late');
    expect(ids).not.toContain('open');
  });
  it('fills from the other market when one cannot make its share', () => {
    const spreadsOnly = ['a', 'b', 'c', 'd', 'e', 'f'].map((g, i) => row({ id: `s${i}`, game_id: g, bet_score: String(0.6 - i * 0.05) }));
    expect(selectMaxHeat(spreadsOnly, { now: NOW })).toHaveLength(5);
  });
  it('takes at most one spread underdog of 10 or more points', () => {
    const dogs = [
      row({ id: 'd1', game_id: 'a', line_value: '16.5', bet_score: '0.6' }),
      row({ id: 'd2', game_id: 'b', line_value: '10', bet_score: '0.55' }),
      row({ id: 'fav', game_id: 'c', line_value: '-3', bet_score: '0.5' }),
      row({ id: 'd3', game_id: 'd', line_value: '9.5', bet_score: '0.45' }),
      row({ id: 't1', game_id: 'e', market_type: 'total', selection_side: 'over', line_value: '43', bet_score: '0.4' }),
      row({ id: 't2', game_id: 'f', market_type: 'total', selection_side: 'under', line_value: '41', bet_score: '0.35' }),
    ];
    expect(selectMaxHeat(dogs, { now: NOW }).map((r) => r.id)).toEqual(['d1', 'fav', 'd3', 't1', 't2']);
  });
  it('returns what there is when the board is thin', () => {
    expect(selectMaxHeat([row({ game_id: 'a' }), row({ game_id: 'a' })], { now: NOW })).toHaveLength(1);
  });
});

describe('the heat-o-meter', () => {
  it('is relative to the strongest pick and never prints a probability', () => {
    const heats = heatFor([0.725, 0.646, 0.64, 0.485, 0.415]);
    expect(heats.map((h) => h.heat)).toEqual([HEAT_TOP, 82, 81, 62, 53]);
    expect(heats.map((h) => h.heatLabel)).toEqual(['Hottest', 'Hot', 'Hot', 'Warm', 'Warm']);
  });
  it('copes with an empty or zero board', () => {
    expect(heatFor([])).toEqual([]);
    expect(heatFor([0])[0].heat).toBe(0);
  });
});

describe('heatPick', () => {
  const over = row({ id: 'o38', game_id: '401873086', market_type: 'total', selection_side: 'over', line_value: '38', tier: 'tier2', book: 'Circa Sports' });
  const meta = { n: 1, heat: 92, heatLabel: 'Hottest', short: 'Locked at 38.', why: 'Locked at 38 when 12 sportsbooks had 39.5.' };

  it('prints an upcoming total with an arrow, its game and the links', () => {
    const p = heatPick(over, RAIDERS_BROWNS, meta);
    expect(p).toMatchObject({ n: 1, market: 'total', label: 'Over 38', arrow: 'up', team: null, role: 'recommended', price: -110, book: 'Circa Sports' });
    expect(p.game.path).toBe('/nfl/games/raiders-at-browns');
    expect(p.game.matchup).toBe('Raiders at Browns');
    expect(p.asks[0]).toBe('Why Over 38 in Raiders at Browns?');
    expect(p.asks).toHaveLength(3);
    expect(p.result).toMatchObject({ state: 'upcoming', verdict: null });
    expect(p.why).toBe(meta.why);
  });
  it('names the team on a spread and marks a lean', () => {
    const p = heatPick(row({ game_id: '401873091', selection_side: 'home', line_value: '1' }), SEAHAWKS_49ERS, { n: 4, heat: 60, heatLabel: 'Warm' });
    expect(p.label).toBe('49ers +1');
    expect(p.team.abbrev).toBe('SF');
    expect(p.arrow).toBeNull();
    expect(p.role).toBe('lean');
  });
  it('grades a live total that has already gone over as won', () => {
    const p = heatPick(over, withScore(RAIDERS_BROWNS, 24, 17, 'live', 'Q3 4:12'), meta);
    expect(p.result).toMatchObject({ state: 'live', verdict: 'won' });
  });
  it('grades a final', () => {
    const p = heatPick(over, withScore(RAIDERS_BROWNS, 13, 10, 'final', 'Final'), meta);
    expect(p.result).toMatchObject({ state: 'final', verdict: 'lost' });
  });
  it('shows where the line is now and whether it moved', () => {
    const lines = { spreadHome: 5.5, total: 38.5, kind: 'current' };
    expect(currentLine(over, { lines })).toMatchObject({ line: 38.5, text: '38.5', moved: true });
    expect(currentLine(row({ selection_side: 'home', line_value: '6.5' }), { lines })).toMatchObject({ text: '+5.5', moved: true });
    expect(currentLine(row({ selection_side: 'away', line_value: '-5.5' }), { lines })).toMatchObject({ text: '-5.5', moved: false });
    expect(currentLine(over, { lines: null })).toBeNull();
  });
});

describe('buildMaxHeat', () => {
  const rows = [
    row({ id: 'a', game_id: '401873086', market_type: 'total', selection_side: 'over', line_value: '38', tier: 'tier2', bet_score: '0.725' }),
    row({ id: 'b', game_id: '401873091', market_type: 'total', selection_side: 'under', line_value: '42.5', tier: 'tier3', bet_score: '0.64' }),
  ];
  const card = { published_at: '2026-11-29T05:55:00Z', picks: [{ pick_id: 'a', short: 's', why: 'w' }, { pick_id: 'b' }, { pick_id: 'gone' }] };

  it('keeps the stored order, numbers the picks and drops ones it cannot find', () => {
    const out = buildMaxHeat({ card, rows, week, now: NOW });
    expect(out.published).toBe(true);
    expect(out.picks.map((p) => [p.n, p.id])).toEqual([[1, 'a'], [2, 'b']]);
    expect(out.picks[0]).toMatchObject({ short: 's', why: 'w', heatLabel: 'Hottest' });
    expect(out.summary).toEqual({ won: 0, lost: 0, push: 0, live: 0, upcoming: 2 });
  });
  it('keeps picks settled earlier in the week off the five but in the week\'s record', () => {
    const early = { published_at: card.published_at, picks: [{ pick_id: 'a', group: 'earlier' }, { pick_id: 'b' }] };
    const final = withScore(RAIDERS_BROWNS, 24, 21, 'final', 'Final');
    const out = buildMaxHeat({ card: early, rows, week: { ...week, games: week.games.map((g) => (g.gameId === final.gameId ? final : g)) }, now: NOW });
    expect(out.picks.map((p) => [p.n, p.id, p.heatLabel])).toEqual([[1, 'b', 'Hottest']]);
    expect(out.earlier.map((p) => [p.id, p.result.verdict])).toEqual([['a', 'won']]);
    expect(out.summary).toEqual({ won: 0, lost: 0, push: 0, live: 0, upcoming: 1 });
    expect(out.weekSummary).toEqual({ won: 1, lost: 0, push: 0, live: 0, upcoming: 1 });
    expect(out.slateDay).toBe(new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'America/New_York' }).format(Date.parse(SEAHAWKS_49ERS.startTime)));
  });
  it('says so when the week has no card', () => {
    const out = buildMaxHeat({ card: null, week, now: NOW });
    expect(out).toMatchObject({ ok: true, published: false, picks: [], label: week.label });
  });
  it('counts settled and live picks', () => {
    expect(heatSummary([
      { result: { state: 'final', verdict: 'won' } }, { result: { state: 'live', verdict: 'lost' } },
      { result: { state: 'live', verdict: 'ahead' } }, { result: { state: 'upcoming', verdict: null } }, { result: { state: 'final', verdict: 'push' } },
    ])).toEqual({ won: 1, lost: 1, push: 1, live: 1, upcoming: 1 });
  });
});

describe('publishMaxHeat', () => {
  function fakeDb({ existing = null, picks = [] } = {}) {
    const inserted = [];
    const q = (result) => { const c = { select: () => c, eq: () => c, in: () => c, not: () => Promise.resolve(result), maybeSingle: () => Promise.resolve(result) }; return c; };
    return {
      inserted,
      from(table) {
        if (table === 'max_heat_cards') return { ...q({ data: existing, error: null }), insert: (r) => { inserted.push(r); return Promise.resolve({ error: null }); } };
        return q({ data: picks, error: null });
      },
    };
  }
  const five = ['a', 'b', 'c', 'd', 'e'].map((g, i) => row({ id: `k${i}`, game_id: g, market_type: i < 2 ? 'total' : 'runline', selection_side: i < 2 ? 'over' : 'home', bet_score: String(0.7 - i * 0.05) }));

  it('stores five pick ids for the week', async () => {
    const db = fakeDb({ picks: five });
    expect(await publishMaxHeat({ now: NOW, sb: db, week })).toEqual({ ok: true, published: true, picks: 5 });
    expect(db.inserted[0]).toMatchObject({ sport: 'nfl', week: week.week, season_year: week.seasonYear });
    expect(db.inserted[0].picks).toHaveLength(5);
  });
  it('never replaces a card that is already out', async () => {
    const db = fakeDb({ existing: { picks: [], published_at: 'x' }, picks: five });
    expect(await publishMaxHeat({ now: NOW, sb: db, week })).toMatchObject({ published: false, reason: 'already_published' });
    expect(db.inserted).toHaveLength(0);
  });
  it('waits when the board has fewer than five', async () => {
    const db = fakeDb({ picks: five.slice(0, 3) });
    expect(await publishMaxHeat({ now: NOW, sb: db, week })).toMatchObject({ published: false, reason: 'not_enough_picks', picks: 3 });
  });
});

describe('the questions offered', () => {
  const base = { label: 'Over 38', matchup: 'Raiders at Browns' };
  it('fit where the game is', () => {
    expect(pickQuestions({ ...base, state: 'upcoming' })[0]).toBe('Why Over 38 in Raiders at Browns?');
    expect(pickQuestions({ ...base, state: 'live' })[0]).toBe('How is Over 38 doing in Raiders at Browns?');
    expect(pickQuestions({ ...base, state: 'final' })[0]).toBe('What happened in Raiders at Browns?');
  });
  it('always name the pick or the game, so each stands on its own in the chat', () => {
    for (const state of ['upcoming', 'live', 'final']) {
      for (const q of pickQuestions({ ...base, state })) expect(q).toMatch(/Raiders at Browns/);
    }
  });
  it('lead with results once any game has started', () => {
    expect(cardQuestions({ upcoming: 5 })[0]).toBe('Walk me through the MAX HEAT 5');
    expect(cardQuestions({ live: 1, upcoming: 4 })[0]).toBe('How are the MAX HEAT 5 doing?');
    expect(cardQuestions({ won: 2, lost: 3 })[0]).toBe('How are the MAX HEAT 5 doing?');
  });
});
