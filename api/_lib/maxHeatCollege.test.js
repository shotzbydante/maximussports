import { describe, it, expect } from 'vitest';
import { buildCollegeHeat, collegeGame, easternDay, CARD_DAYS } from './maxHeatCollege.js';

const NOW = Date.parse('2027-01-02T15:00:00Z');

const team = (name, abbrev, id, score = null) => ({ slug: `ncaa-${id}`, name, abbrev, logo: `https://a.espncdn.com/i/teamlogos/ncaa/500/${id}.png`, score });
const slateGame = (over = {}) => ({
  gameId: '401918107', status: 'upcoming', startTime: '2027-01-02T21:00Z',
  teams: { away: team('North Carolina', 'UNC', 153), home: team('Boston College', 'BC', 103) },
  gameState: { periodLabel: null }, market: { pregameSpread: 1, pregameTotal: 148.5 },
  ...over,
});
const row = (over = {}) => ({
  id: 'a', game_id: '401918107', market_type: 'runline', selection_side: 'away', line_value: '1.5', price_american: -119,
  tier: 'tier1', book: 'DraftKings', locked_at: '2027-01-02T01:35:23Z', bet_score: '0.81', start_time: '2027-01-02T21:00:00Z',
  payload: { whyShort: '56% to win at DraftKings’s number', matchup: { startTime: '2027-01-02T21:00Z', awayTeam: { name: 'North Carolina', abbrev: 'UNC', slug: 'north-carolina-tar-heels', logo: 'x' }, homeTeam: { name: 'Boston College', abbrev: 'BC', slug: 'ncaa-103', logo: 'y' } } },
  ...over,
});
const card = (picks) => ({ published_at: '2027-01-02T02:00:00Z', picks });

describe('the college card', () => {
  it('prints a pick with the school, the college game page and the number now', () => {
    const out = buildCollegeHeat({ card: card([{ pick_id: 'a', why: 'Because.' }]), rows: [row()], games: [slateGame()], now: NOW });
    expect(out).toMatchObject({ ok: true, sport: 'ncaam', published: true, slateDay: 'Saturday' });
    const [p] = out.picks;
    expect(p).toMatchObject({ n: 1, label: 'North Carolina +1.5', price: -119, book: 'DraftKings', role: 'recommended', heatLabel: 'Hottest', why: 'Because.' });
    expect(p.game).toMatchObject({ path: '/ncaam/games/401918107', matchup: 'North Carolina at Boston College' });
    expect(p.current).toMatchObject({ text: '-1', moved: true });
    expect(p.asks[0]).toBe('Why North Carolina +1.5 in North Carolina at Boston College?');
  });

  it('grades a finished game from the slate', () => {
    const final = slateGame({ status: 'final', teams: { away: team('North Carolina', 'UNC', 153, 70), home: team('Boston College', 'BC', 103, 71) } });
    const out = buildCollegeHeat({ card: card([{ pick_id: 'a' }]), rows: [row()], games: [final], now: NOW });
    expect(out.picks[0].result).toMatchObject({ state: 'final', verdict: 'won' });
    expect(out.summary.won).toBe(1);
  });

  it('keeps a pick whose game the slate does not list, from what was stored at the lock', () => {
    const out = buildCollegeHeat({ card: card([{ pick_id: 'a' }]), rows: [row()], games: [], now: NOW });
    expect(out.picks[0].game).toMatchObject({ matchup: 'North Carolina at Boston College', status: 'upcoming' });
    expect(out.picks[0].current).toBeNull();
  });

  it('keeps the day before off the five but in the weekend record', () => {
    const sunday = row({ id: 'b', game_id: '9', start_time: '2027-01-03T18:00:00Z', payload: { matchup: { startTime: '2027-01-03T18:00Z', awayTeam: { name: 'Butler', abbrev: 'BUT' }, homeTeam: { name: 'Xavier', abbrev: 'XAV' } } } });
    const final = slateGame({ status: 'final', teams: { away: team('North Carolina', 'UNC', 153, 60), home: team('Boston College', 'BC', 103, 71) } });
    const out = buildCollegeHeat({ card: card([{ pick_id: 'b' }, { pick_id: 'a', group: 'earlier' }]), rows: [row(), sunday], games: [final], now: NOW });
    expect(out.picks.map((p) => p.id)).toEqual(['b']);
    expect(out.slateDay).toBe('Sunday');
    expect(out.earlier.map((p) => [p.id, p.result.verdict])).toEqual([['a', 'lost']]);
    expect(out.weekSummary).toMatchObject({ lost: 1, upcoming: 1 });
  });

  it('shows nothing when there is no card or the card is last weekend\'s', () => {
    expect(buildCollegeHeat({ card: null, now: NOW }).published).toBe(false);
    const old = { published_at: new Date(NOW - (CARD_DAYS + 1) * 86_400_000).toISOString(), picks: [{ pick_id: 'a' }] };
    expect(buildCollegeHeat({ card: old, rows: [row()], games: [slateGame()], now: NOW }).published).toBe(false);
  });
});

describe('helpers', () => {
  it('files a late game under its Eastern day', () => {
    expect(easternDay('2027-01-03T02:00:00Z')).toBe('2027-01-02');
  });
  it('calls the number closed once the game has tipped', () => {
    expect(collegeGame(slateGame({ status: 'live' })).lines.kind).toBe('closed');
  });
});
